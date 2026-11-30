"""Booking-engine tests: rules, workflow safety, stale/duplicate confirmations, concurrency."""

from __future__ import annotations

import sqlite3
import threading
import uuid

import pytest

from app import engine
from app.db import connect

REQ = {"date": "2026-12-01", "start_time": "14:00", "duration_minutes": 60, "attendees": 4, "building": None, "features": []}


def new_session(client) -> str:
    return client.post("/v1/sessions").json()["id"]


def put_request(client, sid: str, **overrides):
    return client.put(f"/v1/sessions/{sid}/request", json={"request": {**REQ, **overrides}})


def student_bookings(settings) -> int:
    conn = connect(settings.db_path)
    try:
        return conn.execute("SELECT COUNT(*) FROM bookings WHERE source='student'").fetchone()[0]
    finally:
        conn.close()


def reviewed(client, sid: str, **overrides) -> dict:
    ev = put_request(client, sid, **overrides).json()
    assert ev["status"] == "suggestions", ev
    room_id = ev["candidates"][0]["id"]
    res = client.post(f"/v1/sessions/{sid}/offers", json={"room_id": room_id})
    assert res.status_code == 201, res.text
    return res.json()


def confirm(client, sid: str, offer_id: str, key: str | None = None):
    return client.post(f"/v1/offers/{offer_id}/confirm", json={"session_id": sid, "idempotency_key": key or uuid.uuid4().hex})


# --- Access ------------------------------------------------------------------------


def test_requires_token_except_health(client):
    assert client.get("/health").status_code == 200
    res = client.get("/v1/rooms", headers={"x-campusdesk-token": "wrong"})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "unauthorized"


def test_rooms_have_current_status_and_no_policy_data(client):
    rooms = client.get("/v1/rooms").json()
    assert len(rooms) == 8
    assert {r["status"] for r in rooms} <= {"available", "in-use", "closed"}
    assert all("score" not in r for r in rooms)


# --- Clarification & validation ----------------------------------------------------------


def test_incomplete_request_asks_for_missing_details(client):
    sid = new_session(client)
    ev = put_request(client, sid, start_time=None, attendees=None).json()
    assert ev["status"] == "clarifying"
    assert ev["missing"] == ["start_time", "attendees"]
    assert ev["candidates"] == []


@pytest.mark.parametrize(
    ("overrides", "field", "fragment"),
    [
        ({"date": "2026-11-20"}, "date", "already passed"),
        ({"date": "2027-01-30"}, "date", "days ahead"),
        ({"start_time": "14:10"}, "start_time", "quarter hour"),
        ({"start_time": "06:00"}, "start_time", "open"),
        ({"date": "2026-11-30", "start_time": "08:30"}, "start_time", "already passed today"),
        ({"start_time": "21:30", "duration_minutes": 60}, "duration_minutes", "closing"),
        ({"duration_minutes": 300}, "duration_minutes", "between"),
        ({"attendees": 0}, "attendees", "Group size"),
        ({"building": "Nowhere Hall"}, "building", "recognise"),
    ],
)
def test_rule_violations_clear_the_field_and_explain(client, overrides, field, fragment):
    sid = new_session(client)
    ev = put_request(client, sid, **overrides).json()
    assert ev["request"][field] is None
    assert any(fragment in issue for issue in ev["issues"]), ev["issues"]


def test_candidates_meet_every_requirement_and_carry_no_scores(client):
    sid = new_session(client)
    ev = put_request(client, sid, attendees=5, features=["display"]).json()
    assert ev["status"] == "suggestions"
    for c in ev["candidates"]:
        assert c["capacity"] >= 5 and "display" in c["features"]
        assert set(c) == {"id", "name", "building", "floor", "capacity", "features"}


def test_impossible_request_returns_no_match_instead_of_relaxing(client):
    sid = new_session(client)
    ev = put_request(client, sid, attendees=4, features=["quiet", "whiteboard"]).json()
    assert ev["status"] == "no_match"
    assert ev["candidates"] == []
    assert ev["request"]["features"] == ["quiet", "whiteboard"]


# --- Review, confirmation, receipt ---------------------------------------------------------


def test_full_flow_issues_receipt_from_committed_row(client, settings):
    sid = new_session(client)
    offer = reviewed(client, sid)
    assert student_bookings(settings) == 0  # a review card is not a booking

    res = confirm(client, sid, offer["id"])
    assert res.status_code == 200, res.text
    body = res.json()
    receipt = body["receipt"]
    assert body["replayed"] is False
    assert receipt["code"].startswith("CD-261201-")
    assert receipt["room"]["id"] == offer["room"]["id"]
    assert (receipt["date"], receipt["start_time"], receipt["end_time"]) == ("2026-12-01", "14:00", "15:00")
    assert student_bookings(settings) == 1
    assert client.get("/v1/students/demo-student/bookings").json()[0]["code"] == receipt["code"]


def test_duplicate_confirmation_is_idempotent_and_never_double_books(client, settings):
    sid = new_session(client)
    offer = reviewed(client, sid)
    first = confirm(client, sid, offer["id"], key="key-aaaaaaaa").json()
    again = confirm(client, sid, offer["id"], key="key-aaaaaaaa").json()
    assert again["replayed"] is True
    assert again["receipt"]["booking_id"] == first["receipt"]["booking_id"]

    other = confirm(client, sid, offer["id"], key="key-bbbbbbbb")
    assert other.status_code == 409 and other.json()["error"]["code"] == "already_confirmed"
    assert student_bookings(settings) == 1


def test_correction_invalidates_review_and_stale_confirm_writes_nothing(client, settings):
    sid = new_session(client)
    offer = reviewed(client, sid)
    ev = put_request(client, sid, attendees=5).json()  # student corrects the request
    assert ev["superseded"] is True and ev["version"] == offer["request_version"] + 1

    res = confirm(client, sid, offer["id"])
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "offer_superseded"
    assert student_bookings(settings) == 0


def test_expired_review_cannot_be_confirmed(client, clock, settings):
    sid = new_session(client)
    offer = reviewed(client, sid)
    clock.advance(seconds=301)
    res = confirm(client, sid, offer["id"])
    assert res.json()["error"]["code"] == "offer_expired"
    assert student_bookings(settings) == 0


def test_availability_is_revalidated_at_commit(client, settings):
    sid = new_session(client)
    offer = reviewed(client, sid)
    # Another student takes the slot between review and confirmation.
    assert client.post("/v1/inspector/simulate-conflict", json={"offer_id": offer["id"]}).status_code == 200
    res = confirm(client, sid, offer["id"])
    assert res.status_code == 409 and res.json()["error"]["code"] == "slot_taken"
    assert student_bookings(settings) == 0
    # The failed review stays dead; retrying cannot sneak a booking through.
    assert confirm(client, sid, offer["id"]).json()["error"]["code"] == "slot_taken"


def test_reviewing_another_room_replaces_the_old_review(client, settings):
    sid = new_session(client)
    ev = put_request(client, sid).json()
    a, b = ev["candidates"][0]["id"], ev["candidates"][1]["id"]
    first = client.post(f"/v1/sessions/{sid}/offers", json={"room_id": a}).json()
    client.post(f"/v1/sessions/{sid}/offers", json={"room_id": b})
    assert confirm(client, sid, first["id"]).json()["error"]["code"] == "offer_superseded"
    assert student_bookings(settings) == 0


def test_cannot_review_a_room_that_is_not_a_valid_candidate(client):
    sid = new_session(client)
    put_request(client, sid, attendees=12)
    res = client.post(f"/v1/sessions/{sid}/offers", json={"room_id": "hl-204"})  # seats 2
    assert res.status_code == 409 and res.json()["error"]["code"] == "room_unavailable"


def test_offer_belongs_to_its_session(client):
    sid, other = new_session(client), new_session(client)
    offer = reviewed(client, sid)
    assert confirm(client, other, offer["id"]).status_code == 404


def test_concurrent_confirmations_for_the_same_slot_book_once(client, settings, clock):
    sessions = [new_session(client) for _ in range(6)]
    room_id = put_request(client, sessions[0]).json()["candidates"][0]["id"]
    offers = []
    for sid in sessions:
        put_request(client, sid)
        offers.append(client.post(f"/v1/sessions/{sid}/offers", json={"room_id": room_id}).json())

    results: list[str] = []
    barrier = threading.Barrier(len(sessions))

    def worker(sid: str, offer_id: str) -> None:
        conn = connect(settings.db_path)
        try:
            barrier.wait()
            engine.confirm_offer(conn, offer_id, sid, uuid.uuid4().hex, clock())
            results.append("ok")
        except engine.EngineError as exc:
            results.append(exc.code)
        finally:
            conn.close()

    threads = [threading.Thread(target=worker, args=(s, o["id"])) for s, o in zip(sessions, offers)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results.count("ok") == 1
    assert set(results) - {"ok"} == {"slot_taken"}
    assert student_bookings(settings) == 1


def test_database_trigger_rejects_overlapping_bookings(client, settings):
    client.get("/v1/rooms")  # ensure DB initialised
    conn = connect(settings.db_path)
    try:
        conn.execute("DELETE FROM bookings WHERE room_id='hl-204' AND date='2026-12-05'")
        insert = (
            "INSERT INTO bookings(id, room_id, date, start_min, end_min, attendees, student_id, source, created_at) "
            "VALUES (?, 'hl-204', '2026-12-05', ?, ?, 1, 't', 'student', 'x')"
        )
        conn.execute(insert, ("a", 600, 660))
        with pytest.raises(sqlite3.IntegrityError, match="slot_taken"):
            conn.execute(insert, ("b", 630, 690))
    finally:
        conn.close()


# --- Policies & inspector --------------------------------------------------------------------


def test_policy_changes_order_but_never_eligibility(client):
    sid = new_session(client)
    by_policy = {}
    for policy in ("best_fit", "feature_rich"):
        assert client.put("/v1/inspector/policy", json={"policy": policy}).status_code == 200
        ev = put_request(client, sid, attendees=2, start_time="15:00" if policy == "best_fit" else "15:15").json()
        by_policy[policy] = [c["id"] for c in ev["candidates"]]
    for ids in by_policy.values():
        assert all(i != "hl-402" for i in ids)  # 1-seat carrel is never eligible for 2 people
    assert client.put("/v1/inspector/policy", json={"policy": "nonsense"}).status_code == 422


def test_inspector_exposes_scores_but_student_api_does_not(client):
    sid = new_session(client)
    put_request(client, sid)
    state = client.get("/v1/inspector/state").json()
    ranking = next(s for s in state["sessions"] if s["id"] == sid)["ranking"]
    assert any(r["score"] is not None for r in ranking)
    assert any(r["reason"] for r in ranking)


def test_inspector_is_hidden_when_disabled(settings, clock):
    from dataclasses import replace

    from fastapi.testclient import TestClient

    from app.main import create_app

    c = TestClient(create_app(replace(settings, inspector_enabled=False), clock))
    c.headers.update({"x-campusdesk-token": settings.api_token})
    assert c.get("/v1/inspector/state").status_code == 404


def test_simulated_occupancy_is_deterministic(client, settings):
    conn = connect(settings.db_path)
    try:
        conn.execute("BEGIN IMMEDIATE")
        engine.ensure_simulated_day(conn, "2026-12-03")
        conn.execute("COMMIT")
        first = conn.execute("SELECT room_id, start_min, end_min FROM bookings WHERE date='2026-12-03' ORDER BY 1, 2").fetchall()
        conn.execute("DELETE FROM bookings WHERE date='2026-12-03'")
        conn.execute("DELETE FROM simulated_days WHERE date='2026-12-03'")
        conn.execute("BEGIN IMMEDIATE")
        engine.ensure_simulated_day(conn, "2026-12-03")
        conn.execute("COMMIT")
        second = conn.execute("SELECT room_id, start_min, end_min FROM bookings WHERE date='2026-12-03' ORDER BY 1, 2").fetchall()
        assert [tuple(r) for r in first] == [tuple(r) for r in second]
    finally:
        conn.close()
