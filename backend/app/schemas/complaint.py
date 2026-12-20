from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.complaint import AttachmentStage, ComplaintStatus


class ComplaintCreate(BaseModel):
    """Payload for submitting a new village complaint."""

    title: str = Field(min_length=3, max_length=255)
    description: str = Field(min_length=5, max_length=5000)
    department_id: uuid.UUID | None = None
    location_details: str | None = Field(default=None, max_length=255)

    @field_validator("title", "description")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped

    @field_validator("location_details")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ComplaintStatusUpdate(BaseModel):
    """Payload for staff/admin to advance or update complaint status."""

    status: ComplaintStatus
    notes: str | None = Field(default=None, max_length=2000)
    department_id: uuid.UUID | None = None


class ComplaintAssignRequest(BaseModel):
    """Payload for admin to assign a complaint to a staff member."""

    assigned_to: uuid.UUID
    department_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)


class ComplaintAttachmentRead(BaseModel):
    """Metadata and public URL for an uploaded complaint photo."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    complaint_id: uuid.UUID
    status_history_id: uuid.UUID | None
    uploaded_by: uuid.UUID | None
    uploaded_by_name: str | None = None
    stage: AttachmentStage
    url: str
    original_filename: str | None
    content_type: str
    file_size: int
    caption: str | None
    created_at: datetime


class ComplaintStatusHistoryRead(BaseModel):
    """Audit entry for a complaint status transition."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: ComplaintStatus
    changed_by: uuid.UUID | None
    changed_by_name: str | None = None
    notes: str | None
    created_at: datetime
    attachments: list[ComplaintAttachmentRead] = []


class ComplaintAssignmentRead(BaseModel):
    """Assignment record for a complaint."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    assigned_to: uuid.UUID
    assigned_to_name: str | None = None
    assigned_by: uuid.UUID
    assigned_by_name: str | None = None
    notes: str | None
    is_active: bool
    created_at: datetime


class ComplaintRead(BaseModel):
    """Summary representation of a complaint."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str
    status: ComplaintStatus
    location_details: str | None
    user_id: uuid.UUID
    submitter_name: str | None = None
    department_id: uuid.UUID | None
    department_name: str | None = None
    organization_id: uuid.UUID
    created_at: datetime
    updated_at: datetime


class ComplaintDetailRead(ComplaintRead):
    """Detailed representation of a complaint including assignment, photos, and history."""

    assignments: list[ComplaintAssignmentRead] = []
    status_history: list[ComplaintStatusHistoryRead] = []
    attachments: list[ComplaintAttachmentRead] = []


class DepartmentComplaintCount(BaseModel):
    """Aggregated complaint count for a department."""

    department_id: uuid.UUID | None
    department_name: str
    count: int


class ComplaintSummaryRead(BaseModel):
    """Organization-wide complaint metrics for admin/staff dashboards."""

    total: int
    unassigned: int
    by_status: dict[ComplaintStatus, int]
    by_department: list[DepartmentComplaintCount]
