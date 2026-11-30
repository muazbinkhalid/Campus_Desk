"""API models. Student-facing models intentionally carry no policy scores."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Feature = Literal["whiteboard", "display", "power", "quiet", "natural-light", "accessible", "video-conf"]
RequiredField = Literal["date", "start_time", "duration_minutes", "attendees"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RequestDraft(Strict):
    date: str | None = None
    start_time: str | None = None
    duration_minutes: int | None = None
    attendees: int | None = None
    building: str | None = None
    features: list[Feature] = Field(default_factory=list)


class RoomOut(BaseModel):
    id: str
    name: str
    building: str
    floor: str
    capacity: int
    features: list[Feature]
    summary: str
    layout: str
    tone: str
    status: Literal["available", "in-use", "closed"]


class Candidate(BaseModel):
    """A room that meets every requirement and is free for the slot. Not a booking."""

    id: str
    name: str
    building: str
    floor: str
    capacity: int
    features: list[Feature]


class SessionOut(BaseModel):
    id: str
    request: RequestDraft
    version: int


class UpdateRequestIn(Strict):
    request: RequestDraft


class RequestEvaluation(BaseModel):
    request: RequestDraft
    version: int
    superseded: bool
    missing: list[RequiredField]
    issues: list[str]
    status: Literal["clarifying", "suggestions", "no_match"]
    candidates: list[Candidate]


class CreateOfferIn(Strict):
    room_id: str


class OfferOut(BaseModel):
    """The exact reviewed offer. Only explicit confirmation of this offer books."""

    id: str
    request_version: int
    room: Candidate
    date: str
    start_time: str
    end_time: str
    attendees: int
    expires_at: str


class ConfirmIn(Strict):
    session_id: str
    idempotency_key: str = Field(min_length=8, max_length=100)


class Receipt(BaseModel):
    booking_id: str
    code: str
    room: Candidate
    date: str
    start_time: str
    end_time: str
    attendees: int
    booked_at: str


class ConfirmOut(BaseModel):
    receipt: Receipt
    replayed: bool


class ErrorOut(BaseModel):
    code: str
    message: str


class PolicyIn(Strict):
    policy: str


class SimulateConflictIn(Strict):
    offer_id: str
