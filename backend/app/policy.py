"""Booking rules and ranking policies.

Rules decide what is *allowed*; policies only *order* rooms that are already
allowed and free. A policy can never make an ineligible room eligible, and
its scores are exposed only to the developer/demo inspector.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

# --- Booking rules -----------------------------------------------------------

OPEN_FROM = 8 * 60  # 08:00
OPEN_UNTIL = 22 * 60  # 22:00
SLOT_MINUTES = 15
MIN_DURATION = 30
MAX_DURATION = 4 * 60
MAX_DAYS_AHEAD = 14
MAX_ATTENDEES = 40


def fmt_time(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


# --- Ranking policies ----------------------------------------------------------


@dataclass(frozen=True)
class RankInput:
    capacity: int
    attendees: int
    extra_features: int  # features beyond those requested
    booked_minutes_today: int


@dataclass(frozen=True)
class Policy:
    id: str
    name: str
    description: str
    score: Callable[[RankInput], tuple[float, str]]


def _best_fit(r: RankInput) -> tuple[float, str]:
    spare = r.capacity - r.attendees
    return 100 - spare * 10 - r.extra_features * 2, f"{spare} spare seat(s), {r.extra_features} extra feature(s)"


def _spread_load(r: RankInput) -> tuple[float, str]:
    spare = r.capacity - r.attendees
    return 100 - r.booked_minutes_today / 10 - spare, f"{r.booked_minutes_today} min already booked today, {spare} spare seat(s)"


def _feature_rich(r: RankInput) -> tuple[float, str]:
    spare = r.capacity - r.attendees
    return 50 + r.extra_features * 10 - spare, f"{r.extra_features} extra feature(s), {spare} spare seat(s)"


POLICIES: dict[str, Policy] = {
    p.id: p
    for p in (
        Policy("best_fit", "Best fit", "Smallest suitable room first, keeping larger rooms free for larger groups.", _best_fit),
        Policy("spread_load", "Spread load", "Least-used room that day first, spreading wear and noise across rooms.", _spread_load),
        Policy("feature_rich", "Feature rich", "Rooms with the most extra amenities first.", _feature_rich),
    )
}
DEFAULT_POLICY = "best_fit"
