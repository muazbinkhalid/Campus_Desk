"""CampusDesk booking engine.

Workflow: Request → Clarification → Exact review → Explicit confirmation → Receipt.

* A request update never books; it may only produce candidates (suggestions).
* Choosing a room creates an *offer* (the exact review). An offer is not a booking.
* Only `confirm_offer` writes a booking. It re-validates everything inside one
  serialized transaction, writes nothing when the offer is stale, is idempotent
  per confirmation key, and the receipt is built from a read-back of the
  committed row.
"""

from __future__ import annotations

import hashlib
import json
import random
import re
import secrets
import sqlite3
from dataclasses import dataclass
from datetime import date as Date
from datetime import datetime, timedelta

from . import policy as P
from .db import write_tx
from .models import Candidate, OfferOut, Receipt, RequestDraft, RequestEvaluation

REQUIRED = ("date", "start_time", "duration_minutes", "attendees")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


class EngineError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def _iso(dt: datetime) -> str:
    return dt.isoformat(timespec="seconds")


def _audit(conn: sqlite3.Connection, now: datetime, event: str, **detail: object) -> None:
    conn.execute("INSERT INTO audit_log(at, event, detail) VALUES (?, ?, ?)", (_iso(now), event, json.dumps(detail)))


# --- Request validation --------------------------------------------------------


def validate_request(raw: RequestDraft, now: datetime, buildings: list[str]) -> tuple[RequestDraft, list[str]]:
    """Apply booking rules. Invalid fields are cleared (so they are asked for
    again) and explained. Nothing is ever adjusted silently."""
    req = raw.model_copy(deep=True)
    req.features = sorted(set(req.features))
    issues: list[str] = []
    today = now.date()

    if req.date is not None:
        try:
            d = Date.fromisoformat(req.date)
        except ValueError:
            issues.append("I couldn’t read that date — which day do you need the room?")
            req.date = None
        else:
            if d < today:
                issues.append(f"{req.date} has already passed. Which upcoming day would you like?")
                req.date = None
            elif d > today + timedelta(days=P.MAX_DAYS_AHEAD):
                issues.append(f"Rooms can be booked up to {P.MAX_DAYS_AHEAD} days ahead.")
                req.date = None

    start: int | None = None
    if req.start_time is not None:
        m = TIME_RE.match(req.start_time)
        if not m:
            issues.append("I couldn’t read that start time — what time should it begin?")
            req.start_time = None
        else:
            start = int(m.group(1)) * 60 + int(m.group(2))
            if start % P.SLOT_MINUTES:
                issues.append("Bookings start on the quarter hour (for example 14:00 or 14:15).")
                req.start_time, start = None, None
            elif not P.OPEN_FROM <= start < P.OPEN_UNTIL:
                issues.append(f"Rooms are open {P.fmt_time(P.OPEN_FROM)}–{P.fmt_time(P.OPEN_UNTIL)}.")
                req.start_time, start = None, None
            elif req.date == today.isoformat() and start <= now.hour * 60 + now.minute:
                issues.append("That time has already passed today. What later time would suit you?")
                req.start_time, start = None, None

    if req.duration_minutes is not None:
        d_min = req.duration_minutes
        if not P.MIN_DURATION <= d_min <= P.MAX_DURATION or d_min % P.SLOT_MINUTES:
            issues.append(
                f"Bookings last between {P.MIN_DURATION} minutes and {P.MAX_DURATION // 60} hours, in 15-minute steps."
            )
            req.duration_minutes = None
        elif start is not None and start + d_min > P.OPEN_UNTIL:
            issues.append(f"That would run past closing time ({P.fmt_time(P.OPEN_UNTIL)}). Could it be shorter or earlier?")
            req.duration_minutes = None

    if req.attendees is not None and not 1 <= req.attendees <= P.MAX_ATTENDEES:
        issues.append(f"Group size must be between 1 and {P.MAX_ATTENDEES}.")
        req.attendees = None

    if req.building is not None and req.building not in buildings:
        issues.append(f"I don’t recognise the building “{req.building}”.")
        req.building = None

    return req, issues


def missing_fields(req: RequestDraft) -> list[str]:
    return [f for f in REQUIRED if getattr(req, f) is None]


def _slot(req: RequestDraft) -> tuple[str, int, int]:
    assert req.date and req.start_time and req.duration_minutes
    h, m = req.start_time.split(":")
    start = int(h) * 60 + int(m)
    return req.date, start, start + req.duration_minutes


# --- Inventory & simulated occupancy -----------------------------------------------


def _rooms(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT * FROM rooms ORDER BY id").fetchall()
    return [{**dict(r), "features": json.loads(r["features"])} for r in rows]


def buildings(conn: sqlite3.Connection) -> list[str]:
    return [r[0] for r in conn.execute("SELECT DISTINCT building FROM rooms ORDER BY building")]


def _candidate(room: dict) -> Candidate:
    return Candidate(**{k: room[k] for k in ("id", "name", "building", "floor", "capacity", "features")})


def ensure_simulated_day(conn: sqlite3.Connection, day: str) -> None:
    """Deterministically simulate other students' bookings for a day, once.
    Must run inside a write transaction."""
    if conn.execute("SELECT 1 FROM simulated_days WHERE date = ?", (day,)).fetchone():
        return
    for room in _rooms(conn):
        seed = int(hashlib.sha256(f"{room['id']}|{day}".encode()).hexdigest()[:12], 16)
        rng = random.Random(seed)
        for i in range(rng.choice([0, 1, 1, 2, 2, 3])):
            duration = rng.choice([60, 90, 120])
            start = rng.randrange(P.OPEN_FROM, P.OPEN_UNTIL - duration + 1, P.SLOT_MINUTES)
            if _is_free(conn, room["id"], day, start, start + duration):
                conn.execute(
                    """INSERT INTO bookings(id, room_id, date, start_min, end_min, attendees, student_id, source, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, 'sim', 'simulated', ?)""",
                    (f"sim-{day}-{room['id']}-{i}", room["id"], day, start, start + duration, 1, day),
                )
    conn.execute("INSERT INTO simulated_days(date) VALUES (?)", (day,))


def _is_free(conn: sqlite3.Connection, room_id: str, day: str, start: int, end: int) -> bool:
    return not conn.execute(
        "SELECT 1 FROM bookings WHERE room_id=? AND date=? AND start_min < ? AND end_min > ? LIMIT 1",
        (room_id, day, end, start),
    ).fetchone()


def _booked_minutes(conn: sqlite3.Connection, room_id: str, day: str) -> int:
    row = conn.execute(
        "SELECT COALESCE(SUM(end_min - start_min), 0) FROM bookings WHERE room_id=? AND date=?", (room_id, day)
    ).fetchone()
    return int(row[0])


def active_policy(conn: sqlite3.Connection) -> str:
    row = conn.execute("SELECT value FROM settings WHERE key='policy'").fetchone()
    return row[0] if row and row[0] in P.POLICIES else P.DEFAULT_POLICY


@dataclass
class RankedRoom:
    room: dict
    eligible: bool
    available: bool
    reason: str
    score: float | None
    explanation: str


def rank_rooms(conn: sqlite3.Connection, req: RequestDraft, policy_id: str) -> list[RankedRoom]:
    """Every room with its eligibility, availability and (if both) policy score.
    Students only ever receive the eligible & available rooms, without scores."""
    day, start, end = _slot(req)
    pol = P.POLICIES[policy_id]
    out: list[RankedRoom] = []
    for room in _rooms(conn):
        reason = ""
        if room["capacity"] < (req.attendees or 0):
            reason = f"seats {room['capacity']}"
        elif req.building and room["building"] != req.building:
            reason = "different building"
        elif not set(req.features) <= set(room["features"]):
            reason = "missing " + ", ".join(sorted(set(req.features) - set(room["features"])))
        eligible = not reason
        available = _is_free(conn, room["id"], day, start, end)
        if eligible and not available:
            reason = "already booked for this slot"
        score, explanation = None, ""
        if eligible and available:
            score, explanation = pol.score(
                P.RankInput(
                    capacity=room["capacity"],
                    attendees=req.attendees or 0,
                    extra_features=len(set(room["features"]) - set(req.features)),
                    booked_minutes_today=_booked_minutes(conn, room["id"], day),
                )
            )
        out.append(RankedRoom(room, eligible, available, reason, score, explanation))
    out.sort(key=lambda r: (r.score is None, -(r.score or 0), r.room["name"]))
    return out


# --- Sessions & request updates ----------------------------------------------------


def create_session(conn: sqlite3.Connection, student_id: str, now: datetime) -> tuple[str, RequestDraft, int]:
    sid = "ss_" + secrets.token_urlsafe(12)
    empty = RequestDraft()
    with write_tx(conn):
        conn.execute(
            "INSERT INTO sessions(id, student_id, request, version, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)",
            (sid, student_id, empty.model_dump_json(), _iso(now), _iso(now)),
        )
    return sid, empty, 0


def get_session(conn: sqlite3.Connection, session_id: str) -> tuple[RequestDraft, int, str]:
    row = conn.execute("SELECT request, version, student_id FROM sessions WHERE id=?", (session_id,)).fetchone()
    if not row:
        raise EngineError(404, "session_not_found", "Conversation not found.")
    return RequestDraft.model_validate_json(row["request"]), row["version"], row["student_id"]


def update_request(conn: sqlite3.Connection, session_id: str, raw: RequestDraft, now: datetime) -> RequestEvaluation:
    with write_tx(conn):
        prev, prev_version, _ = get_session(conn, session_id)
        req, issues = validate_request(raw, now, buildings(conn))
        changed = req.model_dump() != prev.model_dump()
        version = prev_version + 1 if changed else prev_version
        superseded = changed and prev_version > 0 and not missing_fields(prev)
        if changed:
            # A corrected request invalidates every outstanding review.
            conn.execute(
                "UPDATE offers SET status='superseded', status_reason='request_changed' WHERE session_id=? AND status='active'",
                (session_id,),
            )
            conn.execute(
                "UPDATE sessions SET request=?, version=?, updated_at=? WHERE id=?",
                (req.model_dump_json(), version, _iso(now), session_id),
            )
            _audit(conn, now, "request_updated", session=session_id, version=version, request=req.model_dump())

        missing = missing_fields(req)
        candidates: list[Candidate] = []
        if not missing:
            ensure_simulated_day(conn, req.date)  # type: ignore[arg-type]
            ranked = rank_rooms(conn, req, active_policy(conn))
            candidates = [_candidate(r.room) for r in ranked if r.score is not None][:6]
        status = "clarifying" if missing else ("suggestions" if candidates else "no_match")
    return RequestEvaluation(
        request=req,
        version=version,
        superseded=superseded,
        missing=missing,  # type: ignore[arg-type]
        issues=issues,
        status=status,  # type: ignore[arg-type]
        candidates=candidates,
    )


def reset_session(conn: sqlite3.Connection, session_id: str, now: datetime) -> int:
    with write_tx(conn):
        _, version, _ = get_session(conn, session_id)
        conn.execute(
            "UPDATE offers SET status='superseded', status_reason='conversation_cleared' WHERE session_id=? AND status='active'",
            (session_id,),
        )
        conn.execute(
            "UPDATE sessions SET request=?, version=?, updated_at=? WHERE id=?",
            (RequestDraft().model_dump_json(), version + 1, _iso(now), session_id),
        )
    return version + 1


# --- Exact review (offers) ------------------------------------------------------------


def _offer_out(conn: sqlite3.Connection, row: sqlite3.Row) -> OfferOut:
    room = next(r for r in _rooms(conn) if r["id"] == row["room_id"])
    return OfferOut(
        id=row["id"],
        request_version=row["request_version"],
        room=_candidate(room),
        date=row["date"],
        start_time=P.fmt_time(row["start_min"]),
        end_time=P.fmt_time(row["end_min"]),
        attendees=row["attendees"],
        expires_at=row["expires_at"],
    )


def create_offer(conn: sqlite3.Connection, session_id: str, room_id: str, now: datetime, ttl_seconds: int) -> OfferOut:
    with write_tx(conn):
        req, version, _ = get_session(conn, session_id)
        if missing_fields(req):
            raise EngineError(409, "request_incomplete", "Some details are still missing, so there is nothing to review yet.")
        checked, issues = validate_request(req, now, buildings(conn))
        if issues:
            raise EngineError(409, "request_invalid", issues[0])
        ensure_simulated_day(conn, req.date)  # type: ignore[arg-type]
        ranked = rank_rooms(conn, checked, active_policy(conn))
        if not any(r.room["id"] == room_id and r.score is not None for r in ranked):
            raise EngineError(409, "room_unavailable", "That room isn’t available for this request any more.")
        # One live review per conversation: reviewing another room replaces the old one.
        conn.execute(
            "UPDATE offers SET status='superseded', status_reason='replaced_by_new_review' WHERE session_id=? AND status='active'",
            (session_id,),
        )
        day, start, end = _slot(checked)
        oid = "of_" + secrets.token_urlsafe(12)
        conn.execute(
            """INSERT INTO offers(id, session_id, request_version, room_id, date, start_min, end_min, attendees,
                                  features, status, created_at, expires_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)""",
            (oid, session_id, version, room_id, day, start, end, checked.attendees, json.dumps(checked.features),
             _iso(now), _iso(now + timedelta(seconds=ttl_seconds))),
        )
        _audit(conn, now, "offer_created", session=session_id, offer=oid, room=room_id, version=version)
        row = conn.execute("SELECT * FROM offers WHERE id=?", (oid,)).fetchone()
        return _offer_out(conn, row)


# --- Confirmation & receipts -----------------------------------------------------------

STALE_MESSAGES = {
    "offer_superseded": "This review no longer matches your request, so nothing was booked. Please review the updated options.",
    "offer_expired": "This review expired, so nothing was booked. Please review the room again.",
    "slot_taken": "That room was just booked by someone else, so nothing was booked. Please choose another room.",
    "room_changed": "That room can no longer fit your group, so nothing was booked.",
}


def _receipt_code(day: str) -> str:
    return f"CD-{day.replace('-', '')[2:]}-{secrets.token_hex(3).upper()}"


def read_receipt(conn: sqlite3.Connection, booking_id: str) -> Receipt | None:
    row = conn.execute(
        """SELECT b.*, r.name, r.building, r.floor, r.capacity, r.features AS room_features
           FROM bookings b JOIN rooms r ON r.id = b.room_id WHERE b.id = ? AND b.source = 'student'""",
        (booking_id,),
    ).fetchone()
    if not row:
        return None
    return Receipt(
        booking_id=row["id"],
        code=row["receipt_code"],
        room=Candidate(
            id=row["room_id"], name=row["name"], building=row["building"], floor=row["floor"],
            capacity=row["capacity"], features=json.loads(row["room_features"]),
        ),
        date=row["date"],
        start_time=P.fmt_time(row["start_min"]),
        end_time=P.fmt_time(row["end_min"]),
        attendees=row["attendees"],
        booked_at=row["created_at"],
    )


def confirm_offer(
    conn: sqlite3.Connection, offer_id: str, session_id: str, idempotency_key: str, now: datetime
) -> tuple[Receipt, bool]:
    """The only function that creates a student booking."""
    failure: str | None = None
    booking_id: str | None = None
    replayed = False

    with write_tx(conn):
        offer = conn.execute("SELECT * FROM offers WHERE id=?", (offer_id,)).fetchone()
        if not offer or offer["session_id"] != session_id:
            raise EngineError(404, "offer_not_found", "That review doesn’t exist.")

        if offer["status"] == "consumed":
            existing = conn.execute("SELECT id, idempotency_key FROM bookings WHERE offer_id=?", (offer_id,)).fetchone()
            if existing and existing["idempotency_key"] == idempotency_key:
                booking_id, replayed = existing["id"], True  # duplicate submit of the same confirmation
            else:
                raise EngineError(409, "already_confirmed", "This review was already confirmed. Check My bookings for the receipt.")
        elif offer["status"] != "active":
            failure = {"superseded": "offer_superseded", "expired": "offer_expired", "rejected": "slot_taken"}[offer["status"]]
        else:
            _, session_version, student_id = get_session(conn, session_id)
            room = conn.execute("SELECT capacity FROM rooms WHERE id=?", (offer["room_id"],)).fetchone()
            start_dt = datetime.fromisoformat(offer["date"]).replace(tzinfo=now.tzinfo) + timedelta(minutes=offer["start_min"])

            if now >= datetime.fromisoformat(offer["expires_at"]) or now >= start_dt:
                failure, new_status = "offer_expired", "expired"
            elif offer["request_version"] != session_version:
                failure, new_status = "offer_superseded", "superseded"
            elif room is None or room["capacity"] < offer["attendees"]:
                failure, new_status = "room_changed", "rejected"
            else:
                ensure_simulated_day(conn, offer["date"])
                if not _is_free(conn, offer["room_id"], offer["date"], offer["start_min"], offer["end_min"]):
                    failure, new_status = "slot_taken", "rejected"

            if failure:
                # Record why the offer died. No booking row is written.
                conn.execute("UPDATE offers SET status=?, status_reason=? WHERE id=?", (new_status, failure, offer_id))
                _audit(conn, now, "confirm_rejected", offer=offer_id, reason=failure)
            else:
                booking_id = "bk_" + secrets.token_urlsafe(12)
                try:
                    conn.execute(
                        """INSERT INTO bookings(id, room_id, date, start_min, end_min, attendees, student_id, source,
                                                offer_id, idempotency_key, receipt_code, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, 'student', ?, ?, ?, ?)""",
                        (booking_id, offer["room_id"], offer["date"], offer["start_min"], offer["end_min"],
                         offer["attendees"], student_id, offer_id, idempotency_key, _receipt_code(offer["date"]), _iso(now)),
                    )
                except sqlite3.IntegrityError as exc:
                    if "slot_taken" in str(exc):
                        raise EngineError(409, "slot_taken", STALE_MESSAGES["slot_taken"]) from exc
                    raise EngineError(409, "idempotency_conflict", "This confirmation key was already used.") from exc
                conn.execute(
                    "UPDATE offers SET status='consumed', status_reason='confirmed', booking_id=? WHERE id=?",
                    (booking_id, offer_id),
                )
                _audit(conn, now, "booking_confirmed", offer=offer_id, booking=booking_id, room=offer["room_id"])

    if failure:
        raise EngineError(409, failure, STALE_MESSAGES[failure])

    # The receipt is built only from a read-back of the committed row.
    assert booking_id is not None
    receipt = read_receipt(conn, booking_id)
    if receipt is None:
        raise EngineError(500, "readback_failed", "The booking could not be verified. Please check My bookings.")
    return receipt, replayed


def list_bookings(conn: sqlite3.Connection, student_id: str) -> list[Receipt]:
    rows = conn.execute(
        "SELECT id FROM bookings WHERE student_id=? AND source='student' ORDER BY date, start_min", (student_id,)
    ).fetchall()
    return [r for r in (read_receipt(conn, row["id"]) for row in rows) if r]


# --- Rooms with current status -----------------------------------------------------------


def rooms_now(conn: sqlite3.Connection, now: datetime) -> list[dict]:
    today = now.date().isoformat()
    minute = now.hour * 60 + now.minute
    with write_tx(conn):
        ensure_simulated_day(conn, today)
    out = []
    for room in _rooms(conn):
        if not P.OPEN_FROM <= minute < P.OPEN_UNTIL:
            status = "closed"
        else:
            status = "available" if _is_free(conn, room["id"], today, minute, minute + 1) else "in-use"
        out.append({**room, "status": status})
    return out


# --- Developer / demo inspector ------------------------------------------------------------


def set_policy(conn: sqlite3.Connection, policy_id: str, now: datetime) -> None:
    if policy_id not in P.POLICIES:
        raise EngineError(422, "unknown_policy", f"Unknown policy “{policy_id}”.")
    with write_tx(conn):
        conn.execute("UPDATE settings SET value=? WHERE key='policy'", (policy_id,))
        _audit(conn, now, "policy_changed", policy=policy_id)


def simulate_conflict(conn: sqlite3.Connection, offer_id: str, now: datetime) -> None:
    """Demo aid: another student books the slot of an outstanding review."""
    with write_tx(conn):
        offer = conn.execute("SELECT * FROM offers WHERE id=? AND status='active'", (offer_id,)).fetchone()
        if not offer:
            raise EngineError(404, "offer_not_found", "No active review with that id.")
        if not _is_free(conn, offer["room_id"], offer["date"], offer["start_min"], offer["end_min"]):
            raise EngineError(409, "slot_taken", "That slot is already taken.")
        conn.execute(
            """INSERT INTO bookings(id, room_id, date, start_min, end_min, attendees, student_id, source, created_at)
               VALUES (?, ?, ?, ?, ?, 1, 'sim', 'simulated', ?)""",
            ("sim-x-" + secrets.token_hex(4), offer["room_id"], offer["date"], offer["start_min"], offer["end_min"], _iso(now)),
        )
        _audit(conn, now, "conflict_simulated", offer=offer_id, room=offer["room_id"])


def inspector_state(conn: sqlite3.Connection, now: datetime, day: str | None = None) -> dict:
    policy_id = active_policy(conn)
    sessions = conn.execute("SELECT * FROM sessions ORDER BY updated_at DESC LIMIT 5").fetchall()
    session_views = []
    for s in sessions:
        req = RequestDraft.model_validate_json(s["request"])
        ranking = []
        if not missing_fields(req):
            checked, issues = validate_request(req, now, buildings(conn))
            if not issues:
                with write_tx(conn):
                    ensure_simulated_day(conn, checked.date)  # type: ignore[arg-type]
                ranking = [
                    {"room_id": r.room["id"], "name": r.room["name"], "capacity": r.room["capacity"], "eligible": r.eligible,
                     "available": r.available, "reason": r.reason, "score": r.score, "explanation": r.explanation}
                    for r in rank_rooms(conn, checked, policy_id)
                ]
        session_views.append({"id": s["id"], "version": s["version"], "updated_at": s["updated_at"],
                              "request": req.model_dump(), "ranking": ranking})

    offers = [
        {**{k: o[k] for k in ("id", "session_id", "request_version", "room_id", "date", "status", "status_reason",
                              "created_at", "expires_at", "booking_id")},
         "start_time": P.fmt_time(o["start_min"]), "end_time": P.fmt_time(o["end_min"]), "room_name": o["room_name"]}
        for o in conn.execute(
            "SELECT o.*, r.name AS room_name FROM offers o JOIN rooms r ON r.id=o.room_id ORDER BY o.created_at DESC LIMIT 20"
        )
    ]
    day = day or now.date().isoformat()
    with write_tx(conn):
        ensure_simulated_day(conn, day)
    bookings = [
        {"id": b["id"], "room_id": b["room_id"], "room_name": b["room_name"], "source": b["source"],
         "start_time": P.fmt_time(b["start_min"]), "end_time": P.fmt_time(b["end_min"]), "receipt_code": b["receipt_code"]}
        for b in conn.execute(
            "SELECT b.*, r.name AS room_name FROM bookings b JOIN rooms r ON r.id=b.room_id WHERE b.date=? ORDER BY r.name, b.start_min",
            (day,),
        )
    ]
    audit = [{"at": a["at"], "event": a["event"], "detail": json.loads(a["detail"])}
             for a in conn.execute("SELECT * FROM audit_log ORDER BY id DESC LIMIT 40")]
    return {
        "policy": policy_id,
        "policies": [{"id": p.id, "name": p.name, "description": p.description} for p in P.POLICIES.values()],
        "rules": {"open_from": P.fmt_time(P.OPEN_FROM), "open_until": P.fmt_time(P.OPEN_UNTIL),
                  "min_duration": P.MIN_DURATION, "max_duration": P.MAX_DURATION, "max_days_ahead": P.MAX_DAYS_AHEAD},
        "sessions": session_views,
        "offers": offers,
        "day": day,
        "bookings": bookings,
        "audit": audit,
    }
