"""SQLite storage: schema, seeding and transaction helpers.

Writes use BEGIN IMMEDIATE, which takes SQLite's single write lock up front,
so "check availability, then insert" runs atomically with respect to every
other writer. A trigger additionally rejects overlapping bookings at the
database level, so a double booking is impossible even if code regresses.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

SEED_FILE = Path(__file__).resolve().parent / "seed" / "rooms.json"

SCHEMA = """
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  building TEXT NOT NULL,
  floor TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  features TEXT NOT NULL,            -- JSON array
  summary TEXT NOT NULL,
  layout TEXT NOT NULL,
  tone TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  request TEXT NOT NULL,             -- JSON RequestDraft
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  request_version INTEGER NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  date TEXT NOT NULL,
  start_min INTEGER NOT NULL,
  end_min INTEGER NOT NULL,
  attendees INTEGER NOT NULL,
  features TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','superseded','expired','rejected','consumed')),
  status_reason TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  booking_id TEXT
);
CREATE INDEX IF NOT EXISTS offers_session ON offers(session_id, status);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  date TEXT NOT NULL,
  start_min INTEGER NOT NULL,
  end_min INTEGER NOT NULL,
  attendees INTEGER NOT NULL,
  student_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('student','simulated')),
  offer_id TEXT UNIQUE,              -- one booking per reviewed offer
  idempotency_key TEXT UNIQUE,       -- one booking per confirmation attempt
  receipt_code TEXT UNIQUE,
  created_at TEXT NOT NULL,
  CHECK (end_min > start_min)
);
CREATE INDEX IF NOT EXISTS bookings_slot ON bookings(room_id, date, start_min, end_min);

-- Database-level guarantee: no overlapping bookings for the same room.
CREATE TRIGGER IF NOT EXISTS bookings_no_overlap
BEFORE INSERT ON bookings
WHEN EXISTS (
  SELECT 1 FROM bookings b
  WHERE b.room_id = NEW.room_id AND b.date = NEW.date
    AND b.start_min < NEW.end_min AND b.end_min > NEW.start_min
)
BEGIN
  SELECT RAISE(ABORT, 'slot_taken');
END;

CREATE TABLE IF NOT EXISTS simulated_days (date TEXT PRIMARY KEY);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  event TEXT NOT NULL,
  detail TEXT NOT NULL
);
"""


def connect(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, isolation_level=None, check_same_thread=False, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 10000")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def write_tx(conn: sqlite3.Connection) -> Iterator[sqlite3.Connection]:
    """Serialized write transaction (BEGIN IMMEDIATE). Rolls back on any error."""
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield conn
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    else:
        conn.execute("COMMIT")


def init_db(db_path: Path) -> None:
    conn = connect(db_path)
    try:
        conn.executescript(SCHEMA)
        with write_tx(conn):
            seed_rooms(conn)
            conn.execute("INSERT OR IGNORE INTO settings(key, value) VALUES ('policy', 'best_fit')")
    finally:
        conn.close()


def seed_rooms(conn: sqlite3.Connection) -> None:
    rooms = json.loads(SEED_FILE.read_text())
    for r in rooms:
        conn.execute(
            """INSERT INTO rooms(id, name, building, floor, capacity, features, summary, layout, tone)
               VALUES (:id, :name, :building, :floor, :capacity, :features, :summary, :layout, :tone)
               ON CONFLICT(id) DO UPDATE SET name=excluded.name, building=excluded.building,
                 floor=excluded.floor, capacity=excluded.capacity, features=excluded.features,
                 summary=excluded.summary, layout=excluded.layout, tone=excluded.tone""",
            {**r, "features": json.dumps(r["features"])},
        )


def reset_demo_data(conn: sqlite3.Connection) -> None:
    """Clear all bookings, offers, sessions and audit history; keep rooms."""
    with write_tx(conn):
        for table in ("bookings", "offers", "sessions", "simulated_days", "audit_log"):
            conn.execute(f"DELETE FROM {table}")  # noqa: S608 - fixed table names
        conn.execute("UPDATE settings SET value='best_fit' WHERE key='policy'")
