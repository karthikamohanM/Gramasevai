from datetime import UTC, datetime, timedelta
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import generate_reset_code, hash_reset_code
from app.models.password_reset import PasswordResetToken
from app.models.user import User


def invalidate_open_reset_tokens(db: Session, user_id: uuid.UUID, now: datetime) -> None:
    """Mark any active unused password reset tokens for a user as used."""
    open_tokens = db.scalars(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user_id,
            PasswordResetToken.used_at.is_(None),
        )
    ).all()
    for token in open_tokens:
        token.used_at = now


def issue_password_reset_code(
    db: Session,
    user: User,
    issued_by_id: uuid.UUID | None = None,
) -> tuple[str, datetime]:
    """Invalidate prior tokens and issue a new hashed 6-digit reset code."""
    now = datetime.now(UTC)
    invalidate_open_reset_tokens(db, user.id, now)

    code = generate_reset_code()
    expires_at = now + timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=hash_reset_code(code),
            expires_at=expires_at,
            issued_by=issued_by_id,
        )
    )
    return code, expires_at
