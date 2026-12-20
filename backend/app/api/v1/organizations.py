from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.department import Department
from app.models.organization import Organization
from app.schemas.organization import DepartmentRead, OrganizationRead

router = APIRouter(prefix="/organizations", tags=["Organizations"])


@router.get("", response_model=list[OrganizationRead])
def list_organizations(db: Session = Depends(get_db)) -> list[Organization]:
    """List all active village organizations."""
    return list(
        db.scalars(
            select(Organization)
            .where(Organization.is_active.is_(True))
            .order_by(Organization.name.asc())
        ).all()
    )


@router.get("/{slug}/departments", response_model=list[DepartmentRead])
def list_organization_departments(
    slug: str,
    db: Session = Depends(get_db),
) -> list[Department]:
    """List active service departments for a specific village organization."""
    organization = db.scalar(
        select(Organization).where(
            Organization.slug == slug.strip().lower(),
            Organization.is_active.is_(True),
        )
    )
    if organization is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization not found",
        )

    return list(
        db.scalars(
            select(Department)
            .where(
                Department.organization_id == organization.id,
                Department.is_active.is_(True),
            )
            .order_by(Department.name.asc())
        ).all()
    )
