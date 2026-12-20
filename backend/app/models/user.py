from __future__ import annotations

import enum
import uuid
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Enum as SAEnum, ForeignKey, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base_class import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.complaint import Complaint, ComplaintAssignment, ComplaintStatusHistory
    from app.models.organization import Organization


class UserRole(str, enum.Enum):
    """Supported user roles within an organization."""

    RESIDENT = "resident"
    STAFF = "staff"
    ADMIN = "admin"


user_role_enum = SAEnum(
    UserRole,
    name="user_role",
    values_callable=lambda enum_cls: [member.value for member in enum_cls],
)


class User(TimestampMixin, Base):
    """Represents a resident, panchayat staff member, or administrator."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone_number: Mapped[str] = mapped_column(
        String(20),
        unique=True,
        index=True,
        nullable=False,
    )
    role: Mapped[UserRole] = mapped_column(
        user_role_enum,
        default=UserRole.RESIDENT,
        server_default=UserRole.RESIDENT.value,
        nullable=False,
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    hashed_password: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=text("true"),
        nullable=False,
    )

    organization: Mapped[Organization] = relationship(back_populates="users")
    complaints: Mapped[list[Complaint]] = relationship(
        back_populates="submitter",
        foreign_keys="Complaint.user_id",
    )
    assignments_received: Mapped[list[ComplaintAssignment]] = relationship(
        back_populates="assignee",
        foreign_keys="ComplaintAssignment.assigned_to",
    )
    assignments_made: Mapped[list[ComplaintAssignment]] = relationship(
        back_populates="assigner",
        foreign_keys="ComplaintAssignment.assigned_by",
    )
    status_changes: Mapped[list[ComplaintStatusHistory]] = relationship(
        back_populates="changer",
        foreign_keys="ComplaintStatusHistory.changed_by",
    )
