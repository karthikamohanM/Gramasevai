from __future__ import annotations

import enum
import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    String,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base_class import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.department import Department
    from app.models.organization import Organization
    from app.models.user import User


class ComplaintStatus(str, enum.Enum):
    """Lifecycle statuses for a resident complaint."""

    SUBMITTED = "submitted"
    VERIFIED = "verified"
    ASSIGNED = "assigned"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"


complaint_status_enum = SAEnum(
    ComplaintStatus,
    name="complaint_status",
    values_callable=lambda enum_cls: [member.value for member in enum_cls],
)


class AttachmentStage(str, enum.Enum):
    """Lifecycle stage at which an evidence photo was uploaded."""

    REPORTED = "reported"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"


attachment_stage_enum = SAEnum(
    AttachmentStage,
    name="attachment_stage",
    values_callable=lambda enum_cls: [member.value for member in enum_cls],
)


class Complaint(TimestampMixin, Base):
    """Represents a village service complaint submitted by a resident."""

    __tablename__ = "complaints"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[ComplaintStatus] = mapped_column(
        complaint_status_enum,
        default=ComplaintStatus.SUBMITTED,
        server_default=ComplaintStatus.SUBMITTED.value,
        index=True,
        nullable=False,
    )
    location_details: Mapped[str | None] = mapped_column(String(255), nullable=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("departments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )

    organization: Mapped[Organization] = relationship(back_populates="complaints")
    department: Mapped[Department | None] = relationship(back_populates="complaints")
    submitter: Mapped[User] = relationship(
        back_populates="complaints",
        foreign_keys=[user_id],
    )
    assignments: Mapped[list[ComplaintAssignment]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintAssignment.created_at",
    )
    status_history: Mapped[list[ComplaintStatusHistory]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintStatusHistory.created_at",
    )
    attachments: Mapped[list[ComplaintAttachment]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintAttachment.created_at",
    )


class ComplaintAssignment(TimestampMixin, Base):
    """Tracks assignment of a complaint to staff by an administrator."""

    __tablename__ = "complaint_assignments"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    complaint_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("complaints.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    assigned_to: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    assigned_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=text("true"),
        nullable=False,
    )

    complaint: Mapped[Complaint] = relationship(back_populates="assignments")
    assignee: Mapped[User] = relationship(
        back_populates="assignments_received",
        foreign_keys=[assigned_to],
    )
    assigner: Mapped[User] = relationship(
        back_populates="assignments_made",
        foreign_keys=[assigned_by],
    )


class ComplaintStatusHistory(Base):
    """Immutable audit trail of status transitions for a complaint."""

    __tablename__ = "complaint_status_history"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    complaint_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("complaints.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    status: Mapped[ComplaintStatus] = mapped_column(
        complaint_status_enum,
        nullable=False,
    )
    changed_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    complaint: Mapped[Complaint] = relationship(back_populates="status_history")
    changer: Mapped[User | None] = relationship(
        back_populates="status_changes",
        foreign_keys=[changed_by],
    )
    attachments: Mapped[list[ComplaintAttachment]] = relationship(
        back_populates="status_history",
        order_by="ComplaintAttachment.created_at",
    )


class ComplaintAttachment(Base):
    """Stores metadata for an image uploaded during complaint reporting or resolution."""

    __tablename__ = "complaint_attachments"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    complaint_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("complaints.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    status_history_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("complaint_status_history.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    stage: Mapped[AttachmentStage] = mapped_column(
        attachment_stage_enum,
        default=AttachmentStage.REPORTED,
        server_default=AttachmentStage.REPORTED.value,
        nullable=False,
    )
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    original_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    caption: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    complaint: Mapped[Complaint] = relationship(back_populates="attachments")
    status_history: Mapped[ComplaintStatusHistory | None] = relationship(
        back_populates="attachments"
    )
    uploader: Mapped[User | None] = relationship(foreign_keys=[uploaded_by])
