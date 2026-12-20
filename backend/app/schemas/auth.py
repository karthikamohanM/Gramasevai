from datetime import datetime
import re
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.user import UserRole

PHONE_PATTERN = re.compile(r"^\+?\d{10,15}$")


def normalize_phone_number(value: str) -> str:
    """Strip formatting characters and validate phone number length."""
    cleaned = re.sub(r"[\s\-()]", "", value.strip())
    if not PHONE_PATTERN.fullmatch(cleaned):
        raise ValueError("Phone number must contain 10 to 15 digits (optional leading +)")
    return cleaned


class RegisterRequest(BaseModel):
    """Payload to register a new resident account."""

    name: str = Field(min_length=2, max_length=150)
    phone_number: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=6, max_length=128)
    organization_slug: str = Field(default="thiruchitrambalam", min_length=2, max_length=100)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Name must be at least 2 characters")
        return stripped

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone_number(value)


class LoginRequest(BaseModel):
    """Payload for phone-number and password authentication."""

    phone_number: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone_number(value)


class UserRead(BaseModel):
    """Public representation of an authenticated user."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    phone_number: str
    role: UserRole
    organization_id: uuid.UUID
    is_active: bool
    created_at: datetime


class TokenResponse(BaseModel):
    """JWT access token response."""

    access_token: str
    token_type: str = "bearer"
    user: UserRead


class StaffCreateRequest(BaseModel):
    """Payload for an administrator to create a staff or admin account."""

    name: str = Field(min_length=2, max_length=150)
    phone_number: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=6, max_length=128)
    role: UserRole = Field(default=UserRole.STAFF)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Name must be at least 2 characters")
        return stripped

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone_number(value)

    @field_validator("role")
    @classmethod
    def validate_staff_role(cls, value: UserRole) -> UserRole:
        if value not in {UserRole.STAFF, UserRole.ADMIN}:
            raise ValueError("Staff creation role must be 'staff' or 'admin'")
        return value


class ForgotPasswordRequest(BaseModel):
    """Payload to request a one-time password reset code."""

    phone_number: str = Field(min_length=10, max_length=20)

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone_number(value)


class ForgotPasswordResponse(BaseModel):
    """Response for a password reset request (includes dev preview only in dev mode)."""

    message: str
    expires_in_minutes: int
    dev_reset_code: str | None = None


class ResetPasswordRequest(BaseModel):
    """Payload to verify a reset code and set a new password."""

    phone_number: str = Field(min_length=10, max_length=20)
    reset_code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=6, max_length=128)

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone_number(value)

    @field_validator("reset_code")
    @classmethod
    def validate_code(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise ValueError("Reset code must be a 6-digit number")
        return cleaned


class MessageResponse(BaseModel):
    """Simple confirmation message response."""

    message: str


class AdminResetPasswordRequest(BaseModel):
    """Payload for an admin to set a temporary password or issue a one-time reset code."""

    new_password: str | None = Field(default=None, min_length=6, max_length=128)


class AdminResetPasswordResponse(BaseModel):
    """Result of an admin-assisted password reset."""

    message: str
    mode: str
    reset_code: str | None = None
    expires_at: datetime | None = None
