import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.config import settings
from app.db.session import get_db
from app.models.complaint import (
    AttachmentStage,
    Complaint,
    ComplaintAssignment,
    ComplaintAttachment,
    ComplaintStatus,
    ComplaintStatusHistory,
)
from app.models.department import Department
from app.models.user import User, UserRole
from app.schemas.complaint import (
    ComplaintAssignmentRead,
    ComplaintAssignRequest,
    ComplaintAttachmentRead,
    ComplaintCreate,
    ComplaintDetailRead,
    ComplaintRead,
    ComplaintStatusHistoryRead,
    ComplaintStatusUpdate,
    ComplaintSummaryRead,
    DepartmentComplaintCount,
)
from app.services.uploads import delete_saved_files, save_complaint_image

router = APIRouter(prefix="/complaints", tags=["Complaints"])

ALLOWED_STATUS_TRANSITIONS: dict[ComplaintStatus, set[ComplaintStatus]] = {
    ComplaintStatus.SUBMITTED: {ComplaintStatus.VERIFIED, ComplaintStatus.ASSIGNED},
    ComplaintStatus.VERIFIED: {ComplaintStatus.ASSIGNED, ComplaintStatus.IN_PROGRESS},
    ComplaintStatus.ASSIGNED: {ComplaintStatus.IN_PROGRESS, ComplaintStatus.COMPLETED},
    ComplaintStatus.IN_PROGRESS: {ComplaintStatus.COMPLETED},
    ComplaintStatus.COMPLETED: set(),
}


def _validate_org_department(
    db: Session,
    department_id: uuid.UUID,
    organization_id: uuid.UUID,
) -> Department:
    """Ensure a department exists, is active, and belongs to the organization."""
    department = db.scalar(
        select(Department).where(
            Department.id == department_id,
            Department.organization_id == organization_id,
            Department.is_active.is_(True),
        )
    )
    if department is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Department not found in your organization",
        )
    return department


def _load_complaint_detail(
    db: Session,
    complaint_id: uuid.UUID,
    organization_id: uuid.UUID,
) -> Complaint:
    """Load a complaint within an organization along with its relationships."""
    stmt = (
        select(Complaint)
        .where(
            Complaint.id == complaint_id,
            Complaint.organization_id == organization_id,
        )
        .options(
            selectinload(Complaint.submitter),
            selectinload(Complaint.department),
            selectinload(Complaint.assignments).selectinload(ComplaintAssignment.assignee),
            selectinload(Complaint.assignments).selectinload(ComplaintAssignment.assigner),
            selectinload(Complaint.status_history).selectinload(ComplaintStatusHistory.changer),
            selectinload(Complaint.status_history)
            .selectinload(ComplaintStatusHistory.attachments)
            .selectinload(ComplaintAttachment.uploader),
            selectinload(Complaint.attachments).selectinload(ComplaintAttachment.uploader),
        )
    )
    complaint = db.scalar(stmt)
    if complaint is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Complaint not found",
        )
    return complaint


def _serialize_complaint(complaint: Complaint) -> ComplaintRead:
    """Serialize a Complaint ORM object into ComplaintRead."""
    return ComplaintRead(
        id=complaint.id,
        title=complaint.title,
        description=complaint.description,
        status=complaint.status,
        location_details=complaint.location_details,
        user_id=complaint.user_id,
        submitter_name=complaint.submitter.name if complaint.submitter else None,
        department_id=complaint.department_id,
        department_name=complaint.department.name if complaint.department else None,
        organization_id=complaint.organization_id,
        created_at=complaint.created_at,
        updated_at=complaint.updated_at,
    )


def _serialize_attachment(item: ComplaintAttachment) -> ComplaintAttachmentRead:
    """Serialize a ComplaintAttachment ORM record into ComplaintAttachmentRead."""
    return ComplaintAttachmentRead(
        id=item.id,
        complaint_id=item.complaint_id,
        status_history_id=item.status_history_id,
        uploaded_by=item.uploaded_by,
        uploaded_by_name=item.uploader.name if item.uploader else None,
        stage=item.stage,
        url=f"/uploads/{item.file_path}",
        original_filename=item.original_filename,
        content_type=item.content_type,
        file_size=item.file_size,
        caption=item.caption,
        created_at=item.created_at,
    )


def _serialize_complaint_detail(complaint: Complaint) -> ComplaintDetailRead:
    """Serialize a Complaint ORM object with assignments, photos, and status history."""
    base = _serialize_complaint(complaint)
    assignments = [
        ComplaintAssignmentRead(
            id=item.id,
            assigned_to=item.assigned_to,
            assigned_to_name=item.assignee.name if item.assignee else None,
            assigned_by=item.assigned_by,
            assigned_by_name=item.assigner.name if item.assigner else None,
            notes=item.notes,
            is_active=item.is_active,
            created_at=item.created_at,
        )
        for item in complaint.assignments
    ]
    history = [
        ComplaintStatusHistoryRead(
            id=entry.id,
            status=entry.status,
            changed_by=entry.changed_by,
            changed_by_name=entry.changer.name if entry.changer else None,
            notes=entry.notes,
            created_at=entry.created_at,
            attachments=[_serialize_attachment(att) for att in entry.attachments],
        )
        for entry in complaint.status_history
    ]
    attachments = [_serialize_attachment(att) for att in complaint.attachments]
    return ComplaintDetailRead(
        **base.model_dump(),
        assignments=assignments,
        status_history=history,
        attachments=attachments,
    )


@router.post("", response_model=ComplaintDetailRead, status_code=status.HTTP_201_CREATED)
def create_complaint(
    payload: ComplaintCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ComplaintDetailRead:
    """Submit a new village complaint and record its initial status history."""
    if payload.department_id is not None:
        _validate_org_department(db, payload.department_id, current_user.organization_id)

    complaint = Complaint(
        title=payload.title,
        description=payload.description,
        status=ComplaintStatus.SUBMITTED,
        location_details=payload.location_details,
        user_id=current_user.id,
        department_id=payload.department_id,
        organization_id=current_user.organization_id,
    )
    db.add(complaint)
    db.flush()

    db.add(
        ComplaintStatusHistory(
            complaint_id=complaint.id,
            status=ComplaintStatus.SUBMITTED,
            changed_by=current_user.id,
            notes="Complaint submitted",
        )
    )
    db.commit()

    loaded = _load_complaint_detail(db, complaint.id, current_user.organization_id)
    return _serialize_complaint_detail(loaded)


@router.get("", response_model=list[ComplaintRead])
def list_complaints(
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    department_id: uuid.UUID | None = Query(default=None),
    assigned_to_me: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ComplaintRead]:
    """List complaints in the user's organization (residents see only their own)."""
    stmt = (
        select(Complaint)
        .where(Complaint.organization_id == current_user.organization_id)
        .options(
            selectinload(Complaint.submitter),
            selectinload(Complaint.department),
        )
    )

    if current_user.role == UserRole.RESIDENT:
        stmt = stmt.where(Complaint.user_id == current_user.id)
    elif assigned_to_me:
        stmt = stmt.join(ComplaintAssignment).where(
            ComplaintAssignment.assigned_to == current_user.id,
            ComplaintAssignment.is_active.is_(True),
        )

    if status_filter is not None:
        stmt = stmt.where(Complaint.status == status_filter)
    if department_id is not None:
        stmt = stmt.where(Complaint.department_id == department_id)

    stmt = stmt.order_by(Complaint.created_at.desc()).offset(offset).limit(limit)
    complaints = db.scalars(stmt).all()
    return [_serialize_complaint(item) for item in complaints]


@router.get("/summary", response_model=ComplaintSummaryRead)
def get_complaints_summary(
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ComplaintSummaryRead:
    """Return aggregated complaint counts by status and department for staff/admin."""
    status_rows = db.execute(
        select(Complaint.status, func.count(Complaint.id))
        .where(Complaint.organization_id == current_user.organization_id)
        .group_by(Complaint.status)
    ).all()
    by_status: dict[ComplaintStatus, int] = {s: 0 for s in ComplaintStatus}
    total = 0
    for complaint_status, count in status_rows:
        by_status[complaint_status] = count
        total += count

    active_assignment_exists = exists().where(
        ComplaintAssignment.complaint_id == Complaint.id,
        ComplaintAssignment.is_active.is_(True),
    )
    unassigned = (
        db.scalar(
            select(func.count(Complaint.id)).where(
                Complaint.organization_id == current_user.organization_id,
                Complaint.status != ComplaintStatus.COMPLETED,
                ~active_assignment_exists,
            )
        )
        or 0
    )

    dept_rows = db.execute(
        select(Department.id, Department.name, func.count(Complaint.id))
        .outerjoin(
            Complaint,
            (Complaint.department_id == Department.id)
            & (Complaint.organization_id == current_user.organization_id),
        )
        .where(
            Department.organization_id == current_user.organization_id,
            Department.is_active.is_(True),
        )
        .group_by(Department.id, Department.name)
        .order_by(func.count(Complaint.id).desc(), Department.name.asc())
    ).all()

    by_department = [
        DepartmentComplaintCount(
            department_id=dept_id,
            department_name=dept_name,
            count=count,
        )
        for dept_id, dept_name, count in dept_rows
    ]

    unassigned_dept_count = (
        db.scalar(
            select(func.count(Complaint.id)).where(
                Complaint.organization_id == current_user.organization_id,
                Complaint.department_id.is_(None),
            )
        )
        or 0
    )
    if unassigned_dept_count > 0:
        by_department.append(
            DepartmentComplaintCount(
                department_id=None,
                department_name="General / Uncategorized",
                count=unassigned_dept_count,
            )
        )

    return ComplaintSummaryRead(
        total=total,
        unassigned=unassigned,
        by_status=by_status,
        by_department=by_department,
    )


@router.get("/{complaint_id}", response_model=ComplaintDetailRead)
def get_complaint(
    complaint_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ComplaintDetailRead:
    """Get full complaint details including assignment and status history."""
    complaint = _load_complaint_detail(db, complaint_id, current_user.organization_id)
    if current_user.role == UserRole.RESIDENT and complaint.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view your own complaints",
        )
    return _serialize_complaint_detail(complaint)


@router.patch("/{complaint_id}/status", response_model=ComplaintDetailRead)
def update_complaint_status(
    complaint_id: uuid.UUID,
    payload: ComplaintStatusUpdate,
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ComplaintDetailRead:
    """Transition a complaint's workflow status and record an audit entry."""
    complaint = _load_complaint_detail(db, complaint_id, current_user.organization_id)

    allowed_next = ALLOWED_STATUS_TRANSITIONS.get(complaint.status, set())
    if payload.status not in allowed_next:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot transition complaint from '{complaint.status.value}' to '{payload.status.value}'",
        )

    if payload.department_id is not None:
        _validate_org_department(db, payload.department_id, current_user.organization_id)
        complaint.department_id = payload.department_id

    complaint.status = payload.status
    db.add(
        ComplaintStatusHistory(
            complaint_id=complaint.id,
            status=payload.status,
            changed_by=current_user.id,
            notes=payload.notes,
        )
    )
    db.commit()

    refreshed = _load_complaint_detail(db, complaint.id, current_user.organization_id)
    return _serialize_complaint_detail(refreshed)


@router.post(
    "/{complaint_id}/attachments",
    response_model=list[ComplaintAttachmentRead],
    status_code=status.HTTP_201_CREATED,
)
async def upload_complaint_attachments(
    complaint_id: uuid.UUID,
    files: list[UploadFile] = File(...),
    stage: AttachmentStage | None = Form(default=None),
    status_history_id: uuid.UUID | None = Form(default=None),
    caption: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ComplaintAttachmentRead]:
    """Upload evidence photos for a complaint (reported, ongoing work, or completion)."""
    complaint = _load_complaint_detail(db, complaint_id, current_user.organization_id)

    if current_user.role == UserRole.RESIDENT:
        if complaint.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only upload photos to your own complaints",
            )
        resolved_stage = AttachmentStage.REPORTED
        if stage is not None and stage != AttachmentStage.REPORTED:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Residents can only upload reported-stage photos",
            )
    else:
        if stage is not None:
            resolved_stage = stage
        elif complaint.status == ComplaintStatus.COMPLETED:
            resolved_stage = AttachmentStage.COMPLETED
        elif complaint.status in {ComplaintStatus.ASSIGNED, ComplaintStatus.IN_PROGRESS}:
            resolved_stage = AttachmentStage.IN_PROGRESS
        else:
            resolved_stage = AttachmentStage.REPORTED

    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one image file must be provided",
        )
    if len(files) > settings.MAX_UPLOAD_FILES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You can upload up to {settings.MAX_UPLOAD_FILES} images at once",
        )

    if status_history_id is not None:
        history_match = db.scalar(
            select(ComplaintStatusHistory).where(
                ComplaintStatusHistory.id == status_history_id,
                ComplaintStatusHistory.complaint_id == complaint.id,
            )
        )
        if history_match is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Status history entry not found for this complaint",
            )

    clean_caption = caption.strip() if caption else None
    if clean_caption and len(clean_caption) > 255:
        clean_caption = clean_caption[:255]

    saved_paths: list[str] = []
    created_rows: list[ComplaintAttachment] = []
    try:
        for upload in files:
            rel_path, mime, size = await save_complaint_image(upload, complaint.id)
            saved_paths.append(rel_path)
            attachment = ComplaintAttachment(
                complaint_id=complaint.id,
                status_history_id=status_history_id,
                uploaded_by=current_user.id,
                stage=resolved_stage,
                file_path=rel_path,
                original_filename=upload.filename[:255] if upload.filename else None,
                content_type=mime,
                file_size=size,
                caption=clean_caption,
            )
            db.add(attachment)
            created_rows.append(attachment)

        db.commit()
    except Exception:
        db.rollback()
        delete_saved_files(saved_paths)
        raise

    for row in created_rows:
        db.refresh(row)
    return [_serialize_attachment(row) for row in created_rows]


@router.post("/{complaint_id}/assign", response_model=ComplaintDetailRead)
def assign_complaint(
    complaint_id: uuid.UUID,
    payload: ComplaintAssignRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ComplaintDetailRead:
    """Assign a complaint to an active staff or admin member in the organization."""
    complaint = _load_complaint_detail(db, complaint_id, current_user.organization_id)
    if complaint.status == ComplaintStatus.COMPLETED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Completed complaints cannot be reassigned",
        )

    assignee = db.scalar(
        select(User).where(
            User.id == payload.assigned_to,
            User.organization_id == current_user.organization_id,
            User.is_active.is_(True),
            User.role.in_([UserRole.STAFF, UserRole.ADMIN]),
        )
    )
    if assignee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active staff/admin assignee not found in your organization",
        )

    if payload.department_id is not None:
        _validate_org_department(db, payload.department_id, current_user.organization_id)
        complaint.department_id = payload.department_id

    for existing in complaint.assignments:
        if existing.is_active:
            existing.is_active = False

    db.add(
        ComplaintAssignment(
            complaint_id=complaint.id,
            assigned_to=assignee.id,
            assigned_by=current_user.id,
            notes=payload.notes,
            is_active=True,
        )
    )

    if complaint.status in {ComplaintStatus.SUBMITTED, ComplaintStatus.VERIFIED}:
        complaint.status = ComplaintStatus.ASSIGNED

    db.add(
        ComplaintStatusHistory(
            complaint_id=complaint.id,
            status=complaint.status,
            changed_by=current_user.id,
            notes=payload.notes or f"Assigned to {assignee.name}",
        )
    )
    db.commit()

    refreshed = _load_complaint_detail(db, complaint.id, current_user.organization_id)
    return _serialize_complaint_detail(refreshed)


@router.post(
    "/{complaint_id}/attachments",
    response_model=list[ComplaintAttachmentRead],
    status_code=status.HTTP_201_CREATED,
)
async def upload_complaint_attachments(
    complaint_id: uuid.UUID,
    files: list[UploadFile] = File(...),
    stage: AttachmentStage | None = Form(default=None),
    status_history_id: uuid.UUID | None = Form(default=None),
    caption: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ComplaintAttachmentRead]:
    """Upload evidence photos for a complaint (reported, ongoing work, or completion)."""
    complaint = _load_complaint_detail(db, complaint_id, current_user.organization_id)

    if current_user.role == UserRole.RESIDENT:
        if complaint.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only upload photos to your own complaints",
            )
        resolved_stage = AttachmentStage.REPORTED
        if stage is not None and stage != AttachmentStage.REPORTED:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Residents can only upload reported-stage photos",
            )
    else:
        if stage is not None:
            resolved_stage = stage
        elif complaint.status == ComplaintStatus.COMPLETED:
            resolved_stage = AttachmentStage.COMPLETED
        elif complaint.status in {ComplaintStatus.ASSIGNED, ComplaintStatus.IN_PROGRESS}:
            resolved_stage = AttachmentStage.IN_PROGRESS
        else:
            resolved_stage = AttachmentStage.REPORTED

    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one image file must be provided",
        )
    if len(files) > settings.MAX_UPLOAD_FILES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You can upload up to {settings.MAX_UPLOAD_FILES} images at once",
        )

    if status_history_id is not None:
        history_match = db.scalar(
            select(ComplaintStatusHistory).where(
                ComplaintStatusHistory.id == status_history_id,
                ComplaintStatusHistory.complaint_id == complaint.id,
            )
        )
        if history_match is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Status history entry not found for this complaint",
            )

    clean_caption = caption.strip() if caption else None
    if clean_caption and len(clean_caption) > 255:
        clean_caption = clean_caption[:255]

    saved_paths: list[str] = []
    created_rows: list[ComplaintAttachment] = []
    try:
        for upload in files:
            rel_path, mime, size = await save_complaint_image(upload, complaint.id)
            saved_paths.append(rel_path)
            attachment = ComplaintAttachment(
                complaint_id=complaint.id,
                status_history_id=status_history_id,
                uploaded_by=current_user.id,
                stage=resolved_stage,
                file_path=rel_path,
                original_filename=upload.filename[:255] if upload.filename else None,
                content_type=mime,
                file_size=size,
                caption=clean_caption,
            )
            db.add(attachment)
            created_rows.append(attachment)

        db.commit()
    except Exception:
        db.rollback()
        delete_saved_files(saved_paths)
        raise

    for row in created_rows:
        db.refresh(row)
    return [_serialize_attachment(row) for row in created_rows]
