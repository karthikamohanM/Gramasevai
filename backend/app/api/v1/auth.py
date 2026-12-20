from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.security import (
    create_access_token,
    hash_password,
    verify_password,
    verify_reset_code,
)
from app.db.session import get_db
from app.models.organization import Organization
from app.models.password_reset import PasswordResetToken
from app.models.user import User, UserRole
from app.schemas.auth import (
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserRead,
)
from app.services.password_reset import issue_password_reset_code

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _build_token_response(user: User) -> TokenResponse:
    """Create a JWT token response payload for an authenticated user."""
    token = create_access_token(
        subject=str(user.id),
        extra_claims={
            "role": user.role.value,
            "organization_id": str(user.organization_id),
        },
    )
    return TokenResponse(access_token=token, user=UserRead.model_validate(user))


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_resident(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Register a new resident user under an active organization."""
    organization = db.scalar(
        select(Organization).where(
            Organization.slug == payload.organization_slug.strip().lower(),
            Organization.is_active.is_(True),
        )
    )
    if organization is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization not found",
        )

    existing_user = db.scalar(
        select(User).where(User.phone_number == payload.phone_number)
    )
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Phone number is already registered",
        )

    user = User(
        name=payload.name,
        phone_number=payload.phone_number,
        role=UserRole.RESIDENT,
        organization_id=organization.id,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _build_token_response(user)


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Authenticate a user with phone number and password."""
    user = db.scalar(select(User).where(User.phone_number == payload.phone_number))
    if (
        user is None
        or not user.is_active
        or not user.hashed_password
        or not verify_password(payload.password, user.hashed_password)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid phone number or password",
        )
    return _build_token_response(user)


@router.get("/me", response_model=UserRead)
def read_current_user(current_user: User = Depends(get_current_user)) -> UserRead:
    """Return the currently authenticated user's profile."""
    return UserRead.model_validate(current_user)


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> ForgotPasswordResponse:
    """Generate a one-time 6-digit password reset code for an active user."""
    user = db.scalar(select(User).where(User.phone_number == payload.phone_number))
    dev_code: str | None = None

    if user is not None and user.is_active:
        code, _ = issue_password_reset_code(db, user)
        db.commit()
        if settings.ENVIRONMENT.lower() == "development":
            dev_code = code

    return ForgotPasswordResponse(
        message="If an account exists for this mobile number, a 6-digit reset code has been generated.",
        expires_in_minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES,
        dev_reset_code=dev_code,
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Verify a 6-digit reset code and update the user's password."""
    invalid_exc = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid or expired reset code",
    )

    user = db.scalar(select(User).where(User.phone_number == payload.phone_number))
    if user is None or not user.is_active:
        raise invalid_exc

    now = datetime.now(UTC)
    token = db.scalar(
        select(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .order_by(PasswordResetToken.created_at.desc())
    )
    if (
        token is None
        or token.expires_at < now
        or token.attempts >= settings.PASSWORD_RESET_MAX_ATTEMPTS
    ):
        raise invalid_exc

    if not verify_reset_code(payload.reset_code, token.token_hash):
        token.attempts += 1
        db.commit()
        raise invalid_exc

    user.hashed_password = hash_password(payload.new_password)
    token.used_at = now
    db.commit()
    return MessageResponse(message="Password has been reset successfully")
