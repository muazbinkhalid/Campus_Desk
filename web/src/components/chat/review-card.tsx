"use client";

import { useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, CircleAlert, Clock3, Loader2, MapPin, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FEATURE_LABELS } from "@/lib/rooms";
import { formatDate } from "@/lib/assistant/format";
import { reviewSpeech } from "@/lib/assistant/speech-text";
import type { Offer } from "@/lib/booking/types";
import { cn } from "@/lib/utils";
import { useChatActions } from "./chat-actions";
import { SpeakButton } from "./speak-button";
import { newIdempotencyKey, type ReviewOutcome } from "./types";

function useSecondsLeft(expiresAt: string, active: boolean) {
  const target = new Date(expiresAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return Math.max(0, Math.floor((target - now) / 1000));
}

/**
 * The exact review. This card is NOT a booking: only pressing Confirm sends
 * this specific offer id to the engine, which re-validates before writing.
 */
export function ReviewCard({ messageId, offer, outcome }: { messageId: string; offer: Offer; outcome?: ReviewOutcome }) {
  const { currentVersion, confirmingId, confirmErrors, confirm } = useChatActions();
  // One key per card: a retried click is recognised by the engine as the same confirmation.
  const [idempotencyKey] = useState(newIdempotencyKey);
  const superseded = offer.request_version < currentVersion;
  const live = !outcome && !superseded;
  const seconds = useSecondsLeft(offer.expires_at, live);
  const expired = live && seconds === 0;
  const confirming = confirmingId === messageId;
  const error = confirmErrors[messageId];

  let state: { tone: "live" | "done" | "dead"; label: string };
  if (outcome?.kind === "confirmed") state = { tone: "done", label: "Confirmed — see receipt below" };
  else if (outcome?.kind === "stale") state = { tone: "dead", label: outcome.message };
  else if (superseded) state = { tone: "dead", label: "Your request changed, so this review no longer applies. Nothing was booked." };
  else if (expired) state = { tone: "dead", label: "This review expired. Nothing was booked — choose the room again to review it." };
  else state = { tone: "live", label: "" };

  return (
    <section
      aria-label={`Review: ${offer.room.name}`}
      className={cn(
        "rounded-2xl border bg-card p-4 shadow-xs",
        state.tone === "live" ? "border-electric/30 ring-3 ring-electric/[0.06]" : "border-border",
        state.tone === "dead" && "opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.08em] text-electric uppercase">Review — not booked yet</p>
          <h3 className="mt-1 text-[15px] font-semibold tracking-tight">{offer.room.name}</h3>
        </div>
        <SpeakButton id={`${messageId}-speech`} text={reviewSpeech(offer)} />
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-2 text-[12.5px] sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <dt className="sr-only">Date and time</dt>
          <CalendarClock className="size-3.5 text-subtle-foreground" aria-hidden />
          <dd>
            {formatDate(offer.date)} · {offer.start_time}–{offer.end_time}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">Location</dt>
          <MapPin className="size-3.5 text-subtle-foreground" aria-hidden />
          <dd>
            {offer.room.building} · {offer.room.floor}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">Group</dt>
          <Users className="size-3.5 text-subtle-foreground" aria-hidden />
          <dd>
            {offer.attendees} {offer.attendees === 1 ? "person" : "people"} · room seats {offer.room.capacity}
          </dd>
        </div>
        {offer.room.features.length > 0 && (
          <div className="flex items-center gap-2 sm:col-span-2">
            <dt className="sr-only">Features</dt>
            <ShieldCheck className="size-3.5 text-subtle-foreground" aria-hidden />
            <dd className="text-muted-foreground">{offer.room.features.map((f) => FEATURE_LABELS[f]).join(" · ")}</dd>
          </div>
        )}
      </dl>

      {state.tone === "live" ? (
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            Check these details. Nothing is booked until you press <strong className="text-foreground">Confirm booking</strong>.
            Availability is checked again when you confirm.
          </p>
          {error && (
            <p role="alert" className="mt-2 flex gap-1.5 text-[12px] text-danger">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {error}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] text-subtle-foreground" aria-live="off">
              <Clock3 className="size-3.5" aria-hidden />
              Valid for {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
            </span>
            <Button
              size="sm"
              disabled={confirming || confirmingId !== null}
              onClick={() => confirm(messageId, offer.id, idempotencyKey)}
              className="bg-electric text-electric-foreground hover:bg-[var(--electric-600)]"
            >
              {confirming ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
              {confirming ? "Confirming…" : error ? "Try confirming again" : "Confirm booking"}
            </Button>
          </div>
        </div>
      ) : (
        <p
          role={state.tone === "dead" ? "status" : undefined}
          className={cn(
            "mt-3 flex gap-1.5 border-t border-border pt-3 text-[12px]",
            state.tone === "done" ? "text-success" : "text-muted-foreground",
          )}
        >
          {state.tone === "done" ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
          {state.label}
        </p>
      )}
    </section>
  );
}
