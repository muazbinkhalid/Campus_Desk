"""Runtime configuration, read from environment variables (see backend/.env.example)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from zoneinfo import ZoneInfo

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    """Minimal .env loader (no dependency); real environment variables win."""
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


@dataclass(frozen=True)
class Settings:
    db_path: Path
    api_token: str
    timezone: ZoneInfo
    offer_ttl_seconds: int
    inspector_enabled: bool
    student_id: str


def load_settings() -> Settings:
    _load_dotenv(BACKEND_DIR / ".env")
    token = os.environ.get("CAMPUSDESK_API_TOKEN", "").strip()
    if not token:
        raise RuntimeError("CAMPUSDESK_API_TOKEN must be set (see backend/.env.example).")
    tz_name = os.environ.get("CAMPUS_TIMEZONE", "").strip() or "UTC"
    return Settings(
        db_path=Path(os.environ.get("CAMPUSDESK_DB", "") or BACKEND_DIR / "data" / "campusdesk.db"),
        api_token=token,
        timezone=ZoneInfo(tz_name),
        offer_ttl_seconds=int(os.environ.get("CAMPUSDESK_OFFER_TTL_SECONDS", "300")),
        inspector_enabled=os.environ.get("CAMPUSDESK_INSPECTOR", "0") == "1",
        student_id=os.environ.get("CAMPUSDESK_DEMO_STUDENT", "demo-student"),
    )
