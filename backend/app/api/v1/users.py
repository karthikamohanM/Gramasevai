from datetime import UTC, datetime
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.security import hash_password
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.auth import (
    AdminResetPasswordRequest,
    AdminResetPasswordResponse,
    StaffCreateRequest,
    UserRead,
)
from app.services.password_reset import (
    invalidate_open_reset_tokens,
    issue_password_reset_code,
)

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("", response_model=list[UserRead])
def list_organization_users(
    role: UserRole | None = Query(default=None),
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[UserRead]:
    """List active users in the administrator's organization with optional search."""
    stmt = select(User).where(
        User.organization_id == current_user.organization_id,
        User.is_active.is_(True),
    )
    if role is not None:
        stmt = stmt.where(User.role == role)
    if search:
        term = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(User.name.ilike(term), User.phone_number.ilike(term))
        )
    stmt = stmt.order_by(User.role.asc(), User.name.asc()).limit(limit)
    users = db.scalars(stmt).all()
    return [UserRead.model_validate(item) for item in users]


@router.get("/staff", response_model=list[UserRead])
def list_staff_members(
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[UserRead]:
    """List active staff and admin users in the current user's organization."""
    members = db.scalars(
        select(User)
        .where(
            User.organization_id == current_user.organization_id,
            User.is_active.is_(True),
            User.role.in_([UserRole.STAFF, UserRole.ADMIN]),
        )
        .order_by(User.role.asc(), User.name.asc())
    ).all()
    return [UserRead.model_validate(member) for member in members]


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_staff_member(
    payload: StaffCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> UserRead:
    """Create a new staff or admin user inside the administrator's organization."""
    existing = db.scalar(select(User).where(User.phone_number == payload.phone_number))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Phone number is already registered",
        )

    user = User(
        name=payload.name,
        phone_number=payload.phone_number,
        role=payload.role,
        organization_id=current_user.organization_id,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.post("/{user_id}/reset-password", response_model=AdminResetPasswordResponse)
def admin_reset_user_password(
    user_id: uuid.UUID,
    payload: AdminResetPasswordRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminResetPasswordResponse:
    """Allow an admin to set a temporary password or issue a 6-digit reset code."""
    target_user = db.scalar(
        select(User).where(
            User.id == user_id,
            User.organization_id == current_user.organization_id,
            User.is_active.is_(True),
        )
    )
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active user not found in your organization",
        )

    if payload.new_password:
        target_user.hashed_password = hash_password(payload.new_password)
        invalidate_open_reset_tokens(db, target_user.id, datetime.now(UTC))
        db.commit()
        return AdminResetPasswordResponse(
            message=f"Temporary password updated for {target_user.name}",
            mode="direct",
        )

    code, expires_at = issue_password_reset_code(
        db, target_user, issued_by_id=current_user.id
    )
    db.commit()
    return AdminResetPasswordResponse(
        message=f"Generated 6-digit reset code for {target_user.name}",
        mode="code",
        reset_code=code,
        expires_at=expires_at,
    )
