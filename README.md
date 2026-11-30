# CampusDesk

**Repository:** https://github.com/muazbinkhalid/Campus_Desk  ·  **Report:** [`report/CampusDesk_ACM_Report.pdf`](report/CampusDesk_ACM_Report.pdf) (ACM journal format)

Conversational study-room booking prototype for a university semester project.

| Team member | Enrollment No. |
| --- | --- |
| Muaz bin Khalid | 01-134241-023 |
| Rana Muhammad Ahmed | 01-134241-039 |
| Ihtisham Sheraz | 01-134241-016 |
| Mughees Zaeem | 01-134241-058 |

**Workflow (applies to every milestone):** Request → Clarification → Exact review → Explicit confirmation → Receipt.
All inventory is simulated. Suggestions, menu selections and review cards are never bookings.

## Status

| Milestone | Scope | State |
| --- | --- | --- |
| 1 | Visual foundation: shell, dashboard, 3D hero, room cards, chat panel layout, tokens, states | **Done** |
| 2 | Claude API integration: request interpretation + clarification, server-side only, validated structured outputs | **Done** |
| 3 | FastAPI + SQLite booking & policy engine: exact review, explicit confirmation, receipts, developer inspector; text-to-speech | **Done** |

## Layout

```
web/        Next.js 16 (App Router) · TypeScript · Tailwind v4 · shadcn/ui · Motion · React Three Fiber
docs/       Screenshots
backend/    Python FastAPI + SQLite booking & policy engine (authoritative for rules, availability and bookings)
```

Key frontend modules:

- `web/src/app/globals.css`: design tokens (raw palette → semantic roles → Tailwind utilities)
- `web/src/lib/rooms.ts`: student-safe room display model (no policy scores or future stock)
- `web/src/lib/data/`: simulated inventory behind an async `getRooms()` (later replaced by the API)
- `web/src/components/hero/`: procedural 3D study room (lazy-loaded) with SVG fallback
- `web/src/components/chat/`: chat panel and the `ChatTransport` contract for Milestone 2

## How the assistant works (Milestone 2)

```
Browser ChatPanel ──POST /api/assistant──▶ handler.ts ──▶ provider.ts ──▶ Claude (default) or Groq
                                               │                         structured output, zod-validated
                                               ▼
                                   request.ts (deterministic):
                                   validate date/time/limits · missing fields ·
                                   version bump on change · match simulated rooms ·
                                   booking-claim guard
```

- Claude only **interprets** the student's words into a structured request and writes a short reply that asks for anything missing. It never sees room inventory and has no tools.
- Room suggestions are computed by deterministic code from the simulated inventory and never relax a requirement. **Suggestions are not bookings.**
- Every change to the request bumps its version; suggestions issued for an older version are shown as superseded.
- Review, explicit confirmation, availability checks and receipts arrive with the booking engine (Milestone 3).
- **Providers:** Claude (`claude-opus-5-5`, default, per the brief) via `interpret.ts`, or Groq (`openai/gpt-oss-120b`, strict JSON-schema output) via `groq.ts`. Choose with `LLM_PROVIDER=anthropic|groq`. Both share one prompt (`prompt.ts`) and the same validation; only interpretation differs.
- After the reply, the **server** adds the sentence about results ("Here are the rooms…" / "No room meets all…"), because only it knows the match outcome.
- API keys live only in server env (`ANTHROPIC_API_KEY` or `GROQ_API_KEY` in `web/.env.local`); the browser talks only to `/api/assistant`.

## Booking engine (Milestone 3)

```
Browser ──▶ Next.js /api/* (session cookie, same-origin check) ──X-CampusDesk-Token──▶ FastAPI engine ──▶ SQLite
```

- **Rules** (`backend/app/policy.py`): open 08:00–22:00, 30 min–4 h in 15-minute steps, up to 14 days ahead. Invalid fields are cleared and explained, never adjusted silently.
- **Policies** order eligible, free rooms only (best fit / spread load / feature rich). Scores are visible only in the developer inspector.
- **Workflow:** request → candidates (suggestions) → `offer` = exact review (expires after 5 min; one live review per conversation) → explicit confirm → booking → receipt.
- **Confirm** (`engine.confirm_offer`) runs in one `BEGIN IMMEDIATE` transaction: offer active, not expired, request version unchanged, room still free. Any failure writes **no booking**. Same idempotency key ⇒ same receipt; a database trigger rejects overlapping bookings regardless of code.
- **Receipt** is built from a read-back of the committed row.
- **Simulated occupancy:** other students' bookings are generated deterministically per day.
- **Inspector** (`/inspector`, only when `INSPECTOR_ENABLED=1` / `CAMPUSDESK_INSPECTOR=1`): policy selection, ranking scores, offers, occupancy, audit log, "simulate conflict" and reset.
- **Text-to-speech:** replies, reviews and receipts can be read aloud on the device (Web Speech API, no key or cost); auto-read toggle in the chat header.

## Run

Requires Node ≥ 20.9 and Python ≥ 3.11.

**1. Booking engine**

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env         # set CAMPUSDESK_API_TOKEN to a long random value
.venv/bin/uvicorn --factory app.main:create_app --host 127.0.0.1 --port 8000
```

**2. Web app** (second terminal)

```bash
cd web
npm install
cp .env.example .env.local   # model key, plus the same CAMPUSDESK_API_TOKEN
npm run dev                  # http://localhost:3000
```

Quality checks:

```bash
cd web && npm run typecheck && npm run lint && npm test && npm run build
cd backend && .venv/bin/python -m pytest
```
