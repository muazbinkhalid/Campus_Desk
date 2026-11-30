"""FastAPI application for the CampusDesk booking & policy engine.

Run with: uvicorn --factory app.main:create_app

Only the Next.js server calls this API (with a shared token). Browsers never
reach it directly, and no LLM ever calls a write endpoint.
"""

from __future__ import annotations

import hmac
import logging
import sqlite3
from datetime import datetime
from typing import Callable, Iterator

from fastapi import Depends, FastAPI, Header, Request
from fastapi.responses import JSONResponse

from . import engine
from .db import connect, init_db, reset_demo_data
from .models import (
    ConfirmIn,
    ConfirmOut,
    CreateOfferIn,
    OfferOut,
    PolicyIn,
    Receipt,
    RequestEvaluation,
    RoomOut,
    SessionOut,
    SimulateConflictIn,
    UpdateRequestIn,
)
from .settings import Settings, load_settings

log = logging.getLogger("campusdesk")


def create_app(settings: Settings | None = None, clock: Callable[[], datetime] | None = None) -> FastAPI:
    settings = settings or load_settings()
    init_db(settings.db_path)
    now_fn = clock or (lambda: datetime.now(settings.timezone))

    app = FastAPI(title="CampusDesk booking engine", version="0.3.0", docs_url="/docs" if settings.inspector_enabled else None)

    @app.exception_handler(engine.EngineError)
    async def engine_error(_: Request, exc: engine.EngineError) -> JSONResponse:
        log.info("engine_error code=%s status=%s", exc.code, exc.status)
        return JSONResponse({"error": {"code": exc.code, "message": exc.message}}, status_code=exc.status)

    def db() -> Iterator[sqlite3.Connection]:
        conn = connect(settings.db_path)
        try:
            yield conn
        finally:
            conn.close()

    def authorized(x_campusdesk_token: str = Header(default="")) -> None:
        if not hmac.compare_digest(x_campusdesk_token, settings.api_token):
            raise engine.EngineError(401, "unauthorized", "Missing or invalid API token.")

    def inspector_enabled() -> None:
        if not settings.inspector_enabled:
            raise engine.EngineError(404, "not_found", "Not found.")

    auth = [Depends(authorized)]

    @app.get("/health")
    def health() -> dict:
        return {"ok": True}

    @app.get("/v1/rooms", response_model=list[RoomOut], dependencies=auth)
    def rooms(conn: sqlite3.Connection = Depends(db)) -> list[dict]:
        return engine.rooms_now(conn, now_fn())

    @app.post("/v1/sessions", response_model=SessionOut, status_code=201, dependencies=auth)
    def create_session(conn: sqlite3.Connection = Depends(db)) -> SessionOut:
        sid, req, version = engine.create_session(conn, settings.student_id, now_fn())
        return SessionOut(id=sid, request=req, version=version)

    @app.get("/v1/sessions/{session_id}", response_model=SessionOut, dependencies=auth)
    def get_session(session_id: str, conn: sqlite3.Connection = Depends(db)) -> SessionOut:
        req, version, _ = engine.get_session(conn, session_id)
        return SessionOut(id=session_id, request=req, version=version)

    @app.put("/v1/sessions/{session_id}/request", response_model=RequestEvaluation, dependencies=auth)
    def update_request(session_id: str, body: UpdateRequestIn, conn: sqlite3.Connection = Depends(db)) -> RequestEvaluation:
        return engine.update_request(conn, session_id, body.request, now_fn())

    @app.post("/v1/sessions/{session_id}/reset", dependencies=auth)
    def reset_session(session_id: str, conn: sqlite3.Connection = Depends(db)) -> dict:
        return {"version": engine.reset_session(conn, session_id, now_fn())}

    @app.post("/v1/sessions/{session_id}/offers", response_model=OfferOut, status_code=201, dependencies=auth)
    def create_offer(session_id: str, body: CreateOfferIn, conn: sqlite3.Connection = Depends(db)) -> OfferOut:
        return engine.create_offer(conn, session_id, body.room_id, now_fn(), settings.offer_ttl_seconds)

    @app.post("/v1/offers/{offer_id}/confirm", response_model=ConfirmOut, dependencies=auth)
    def confirm(offer_id: str, body: ConfirmIn, conn: sqlite3.Connection = Depends(db)) -> ConfirmOut:
        receipt, replayed = engine.confirm_offer(conn, offer_id, body.session_id, body.idempotency_key, now_fn())
        log.info("booking_confirmed offer=%s booking=%s replayed=%s", offer_id, receipt.booking_id, replayed)
        return ConfirmOut(receipt=receipt, replayed=replayed)

    @app.get("/v1/students/{student_id}/bookings", response_model=list[Receipt], dependencies=auth)
    def bookings(student_id: str, conn: sqlite3.Connection = Depends(db)) -> list[Receipt]:
        return engine.list_bookings(conn, student_id)

    # --- Developer / demo inspector (disabled unless CAMPUSDESK_INSPECTOR=1) ---
    inspect = [Depends(inspector_enabled), Depends(authorized)]

    @app.get("/v1/inspector/state", dependencies=inspect)
    def inspector_state(day: str | None = None, conn: sqlite3.Connection = Depends(db)) -> dict:
        return engine.inspector_state(conn, now_fn(), day)

    @app.put("/v1/inspector/policy", dependencies=inspect)
    def set_policy(body: PolicyIn, conn: sqlite3.Connection = Depends(db)) -> dict:
        engine.set_policy(conn, body.policy, now_fn())
        return {"policy": body.policy}

    @app.post("/v1/inspector/simulate-conflict", dependencies=inspect)
    def simulate_conflict(body: SimulateConflictIn, conn: sqlite3.Connection = Depends(db)) -> dict:
        engine.simulate_conflict(conn, body.offer_id, now_fn())
        return {"ok": True}

    @app.post("/v1/inspector/reset", dependencies=inspect)
    def reset(conn: sqlite3.Connection = Depends(db)) -> dict:
        reset_demo_data(conn)
        return {"ok": True}

    return app
