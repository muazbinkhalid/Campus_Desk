from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings

TZ = ZoneInfo("UTC")
TOKEN = "test-token-123"


class Clock:
    """Controllable clock so expiry and "already passed" rules are deterministic."""

    def __init__(self) -> None:
        self.now = datetime(2026, 11, 30, 9, 0, tzinfo=TZ)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **kw: float) -> None:
        self.now += timedelta(**kw)


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        db_path=tmp_path / "test.db",
        api_token=TOKEN,
        timezone=TZ,
        offer_ttl_seconds=300,
        inspector_enabled=True,
        student_id="demo-student",
    )


@pytest.fixture
def client(settings: Settings, clock: Clock) -> TestClient:
    c = TestClient(create_app(settings, clock), raise_server_exceptions=True)
    c.headers.update({"x-campusdesk-token": TOKEN})
    return c
