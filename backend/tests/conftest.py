from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.db.seed import seed_pilot_data
from app.db.session import engine, get_db
from app.main import app


@pytest.fixture(scope="session", autouse=True)
def ensure_pilot_seed() -> None:
    """Ensure pilot seed data exists before running the test suite."""
    with Session(bind=engine) as db:
        seed_pilot_data(db)


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Provide a transactional PostgreSQL session that rolls back after each test."""
    connection = engine.connect()
    transaction = connection.begin()
    TestingSession = sessionmaker(
        bind=connection,
        autocommit=False,
        autoflush=False,
        join_transaction_mode="create_savepoint",
    )
    session = TestingSession()
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """FastAPI TestClient bound to the rolled-back database session."""

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
