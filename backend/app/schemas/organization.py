import uuid

from pydantic import BaseModel, ConfigDict


class OrganizationRead(BaseModel):
    """Public view of an organization (village/panchayat)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    district: str
    state: str
    is_active: bool


class DepartmentRead(BaseModel):
    """Public view of a panchayat service department."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    organization_id: uuid.UUID
    is_active: bool
