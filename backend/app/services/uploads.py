from pathlib import Path
import uuid

from fastapi import HTTPException, UploadFile, status

from app.core.config import settings

ALLOWED_IMAGE_TYPES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def detect_image_format(data: bytes) -> tuple[str, str] | None:
    """Identify JPEG, PNG, or WebP from file magic bytes."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", ".webp"
    return None


async def save_complaint_image(
    upload: UploadFile,
    complaint_id: uuid.UUID,
) -> tuple[str, str, int]:
    """Validate and save an uploaded image under UPLOAD_DIR/complaints/<id>/."""
    content_type = (upload.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only JPEG, PNG, and WebP images are supported",
        )

    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    raw = await upload.read(max_bytes + 1)
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty",
        )
    if len(raw) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Image exceeds maximum size of {settings.MAX_UPLOAD_SIZE_MB} MB",
        )

    detected = detect_image_format(raw)
    if detected is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content is not a valid JPEG, PNG, or WebP image",
        )
    canonical_mime, ext = detected

    relative_path = Path("complaints") / str(complaint_id) / f"{uuid.uuid4().hex}{ext}"
    upload_root = settings.UPLOAD_DIR.resolve()
    target_path = (upload_root / relative_path).resolve()
    target_path.relative_to(upload_root)
    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(raw)

    return relative_path.as_posix(), canonical_mime, len(raw)


def delete_saved_files(relative_paths: list[str]) -> None:
    """Best-effort cleanup of uploaded files if a database transaction fails."""
    upload_root = settings.UPLOAD_DIR.resolve()
    for rel in relative_paths:
        candidate = (upload_root / rel).resolve()
        if candidate.is_file() and candidate.is_relative_to(upload_root):
            candidate.unlink(missing_ok=True)
