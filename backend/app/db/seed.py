import os

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.department import Department
from app.models.organization import Organization
from app.models.user import User, UserRole

PILOT_ORG = {
    "name": "Thiruchitrambalam Village Panchayat",
    "slug": "thiruchitrambalam",
    "district": "Villupuram",
    "state": "Tamil Nadu",
}

DEFAULT_DEPARTMENTS = [
    ("Water Supply", "Drinking water pipelines, borewells, overhead tanks, and supply schedules"),
    ("Streetlights", "Streetlight installation, bulb replacement, and electrical maintenance"),
    ("Sanitation & Waste", "Drain cleaning, garbage collection, and public cleanliness"),
    ("Roads & Drainage", "Village roads, potholes, culverts, and stormwater drainage"),
    ("Public Health", "Mosquito control, sanitation drives, and community hygiene"),
    ("General Administration", "Certificates, village office inquiries, and general grievances"),
]


def seed_pilot_data(db: Session) -> dict[str, int]:
    """Idempotently seed Thiruchitrambalam organization, departments, and sample pilot users."""
    org = db.scalar(select(Organization).where(Organization.slug == PILOT_ORG["slug"]))
    created_orgs = 0
    if org is None:
        org = Organization(**PILOT_ORG)
        db.add(org)
        db.flush()
        created_orgs = 1

    existing_departments = {
        dept.name
        for dept in db.scalars(
            select(Department).where(Department.organization_id == org.id)
        ).all()
    }
    created_departments = 0
    for name, description in DEFAULT_DEPARTMENTS:
        if name not in existing_departments:
            db.add(
                Department(
                    name=name,
                    description=description,
                    organization_id=org.id,
                )
            )
            created_departments += 1

    pilot_users = [
        (
            "Panchayat Admin",
            "9000000001",
            UserRole.ADMIN,
            os.getenv("SEED_ADMIN_PASSWORD", "admin123"),
        ),
        (
            "Field Staff",
            "9000000002",
            UserRole.STAFF,
            os.getenv("SEED_STAFF_PASSWORD", "staff123"),
        ),
        (
            "Sample Resident",
            "9000000003",
            UserRole.RESIDENT,
            os.getenv("SEED_RESIDENT_PASSWORD", "resident123"),
        ),
    ]
    created_users = 0
    for name, phone, role, raw_password in pilot_users:
        user = db.scalar(select(User).where(User.phone_number == phone))
        if user is None:
            db.add(
                User(
                    name=name,
                    phone_number=phone,
                    role=role,
                    organization_id=org.id,
                    hashed_password=hash_password(raw_password),
                )
            )
            created_users += 1

    db.commit()
    return {
        "organizations_created": created_orgs,
        "departments_created": created_departments,
        "users_created": created_users,
    }


def main() -> None:
    """CLI entrypoint for seeding local development data."""
    with SessionLocal() as db:
        summary = seed_pilot_data(db)
    print(f"Seed complete: {summary}")


if __name__ == "__main__":
    main()
