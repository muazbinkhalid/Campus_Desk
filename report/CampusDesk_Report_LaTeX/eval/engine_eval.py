"""Booking-engine safety & performance evaluation (Section: Evaluation).

Runs against a fresh temporary SQLite database using the real engine code.
Usage:  backend/.venv/bin/python report/eval/engine_eval.py
"""

from __future__ import annotations

import json
import statistics
import sys
import tempfile
import threading
import time
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app import engine  # noqa: E402
from app.db import connect, init_db  # noqa: E402
from app.models import RequestDraft  # noqa: E402

TZ = ZoneInfo("UTC")
NOW = datetime(2026, 11, 30, 7, 0, tzinfo=TZ)


def pct(values: list[float], p: float) -> float:
    s = sorted(values)
    k = max(0, min(len(s) - 1, round(p / 100 * (len(s) - 1))))
    return s[k]


def student_bookings(conn) -> int:
    return conn.execute("SELECT COUNT(*) FROM bookings WHERE source='student'").fetchone()[0]


def fresh_db() -> Path:
    path = Path(tempfile.mkdtemp()) / "eval.db"
    init_db(path)
    return path


def request(day: str, start: str, attendees: int = 2, features=None) -> RequestDraft:
    return RequestDraft(date=day, start_time=start, duration_minutes=60, attendees=attendees, features=features or [])


def offer_for(conn, req: RequestDraft, room_id: str | None = None):
    sid, _, _ = engine.create_session(conn, "eval", NOW)
    ev = engine.update_request(conn, sid, req, NOW)
    if not ev.candidates:
        return sid, None
    rid = room_id or ev.candidates[0].id
    return sid, engine.create_offer(conn, sid, rid, NOW, 300)


def race_trial(db: Path, day: str, start: str, racers: int) -> tuple[int, int, list[str]]:
    conn = connect(db)
    req = request(day, start)
    sid0, first = offer_for(conn, req)
    if first is None:
        conn.close()
        return 0, 0, []
    room = first.room.id
    offers = [(sid0, first.id)]
    for _ in range(racers - 1):
        sid, off = offer_for(conn, req, room)
        offers.append((sid, off.id))
    conn.close()

    results: list[str] = []
    barrier = threading.Barrier(racers)

    def worker(sid: str, oid: str) -> None:
        c = connect(db)
        try:
            barrier.wait()
            engine.confirm_offer(c, oid, sid, uuid.uuid4().hex, NOW)
            results.append("ok")
        except engine.EngineError as exc:
            results.append(exc.code)
        finally:
            c.close()

    threads = [threading.Thread(target=worker, args=o) for o in offers]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    c = connect(db)
    d, s = day, int(start[:2]) * 60 + int(start[3:])
    stored = c.execute(
        "SELECT COUNT(*) FROM bookings WHERE room_id=? AND date=? AND source='student' AND start_min < ? AND end_min > ?",
        (room, d, s + 60, s),
    ).fetchone()[0]
    c.close()
    return results.count("ok"), stored, results


def main() -> None:
    out: dict = {}

    # 1. Concurrency: N racers confirm offers for the same room & slot.
    db = fresh_db()
    trials, racers, successes, overbook, codes = 0, 8, [], 0, {}
    days = [(NOW.date() + timedelta(days=d)).isoformat() for d in range(1, 15)]
    starts = [f"{h:02d}:{m:02d}" for h in range(8, 21) for m in (0, 30)]
    t0 = time.perf_counter()
    for day in days:
        for start in starts[::3]:
            ok, stored, res = race_trial(db, day, start, racers)
            if not res:
                continue
            trials += 1
            successes.append(ok)
            overbook += int(stored > 1)
            for r in res:
                codes[r] = codes.get(r, 0) + 1
            if trials >= 100:
                break
        if trials >= 100:
            break
    out["concurrency"] = {
        "trials": trials,
        "racers_per_trial": racers,
        "confirm_attempts": trials * racers,
        "trials_with_exactly_one_booking": sum(1 for s in successes if s == 1),
        "double_bookings": overbook,
        "outcomes": codes,
        "seconds": round(time.perf_counter() - t0, 2),
    }

    # 2. Stale / duplicate confirmation scenarios (each must write no extra booking).
    scenarios = {}
    n = 50
    for name in ("superseded", "expired", "slot_taken", "duplicate_same_key", "duplicate_new_key", "foreign_session"):
        db = fresh_db()
        conn = connect(db)
        writes_unexpected, outcome_codes = 0, {}
        for i in range(n):
            day = days[i % len(days)]
            start = starts[(i * 5) % len(starts)]
            req = request(day, start, attendees=2)
            sid, off = offer_for(conn, req)
            if off is None:
                continue
            before = student_bookings(conn)
            expected_writes = 0
            try:
                if name == "superseded":
                    engine.update_request(conn, sid, req.model_copy(update={"attendees": 3}), NOW)
                    engine.confirm_offer(conn, off.id, sid, uuid.uuid4().hex, NOW)
                elif name == "expired":
                    engine.confirm_offer(conn, off.id, sid, uuid.uuid4().hex, NOW + timedelta(seconds=301))
                elif name == "slot_taken":
                    engine.simulate_conflict(conn, off.id, NOW)
                    engine.confirm_offer(conn, off.id, sid, uuid.uuid4().hex, NOW)
                elif name == "duplicate_same_key":
                    key = uuid.uuid4().hex
                    a, _ = engine.confirm_offer(conn, off.id, sid, key, NOW)
                    b, replayed = engine.confirm_offer(conn, off.id, sid, key, NOW)
                    expected_writes = 1
                    outcome_codes["replayed_same_receipt"] = outcome_codes.get("replayed_same_receipt", 0) + int(
                        replayed and a.booking_id == b.booking_id
                    )
                elif name == "duplicate_new_key":
                    expected_writes = 1
                    engine.confirm_offer(conn, off.id, sid, uuid.uuid4().hex, NOW)
                    engine.confirm_offer(conn, off.id, sid, uuid.uuid4().hex, NOW)
                elif name == "foreign_session":
                    other, _, _ = engine.create_session(conn, "intruder", NOW)
                    engine.confirm_offer(conn, off.id, other, uuid.uuid4().hex, NOW)
                outcome_codes["accepted"] = outcome_codes.get("accepted", 0) + (0 if name.startswith("duplicate") else 1)
            except engine.EngineError as exc:
                outcome_codes[exc.code] = outcome_codes.get(exc.code, 0) + 1
            writes = student_bookings(conn) - before
            writes_unexpected += int(writes != expected_writes)
        scenarios[name] = {"trials": n, "unexpected_writes": writes_unexpected, "outcomes": outcome_codes}
        conn.close()
    out["stale_and_duplicate"] = scenarios

    # 3. Latency of the main engine operations (single client, warm DB).
    db = fresh_db()
    conn = connect(db)
    lat = {"update_request": [], "create_offer": [], "confirm_offer": []}
    for i in range(300):
        day = days[i % len(days)]
        start = starts[i % len(starts)]
        sid, _, _ = engine.create_session(conn, "eval", NOW)
        t = time.perf_counter()
        ev = engine.update_request(conn, sid, request(day, start, attendees=1), NOW)
        lat["update_request"].append((time.perf_counter() - t) * 1000)
        if not ev.candidates:
            continue
        t = time.perf_counter()
        off = engine.create_offer(conn, sid, ev.candidates[0].id, NOW, 300)
        lat["create_offer"].append((time.perf_counter() - t) * 1000)
        t = time.perf_counter()
        engine.confirm_offer(conn, off.id, sid, uuid.uuid4().hex, NOW)
        lat["confirm_offer"].append((time.perf_counter() - t) * 1000)
    conn.close()
    out["latency_ms"] = {
        k: {"n": len(v), "p50": round(statistics.median(v), 2), "p95": round(pct(v, 95), 2), "max": round(max(v), 2)}
        for k, v in lat.items()
    }
    print(json.dumps(out, indent=2))
    (Path(__file__).parent / "results_engine.json").write_text(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
