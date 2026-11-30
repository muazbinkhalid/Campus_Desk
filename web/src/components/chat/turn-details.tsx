"use client";

import { CircleAlert, History, Info, Loader2, SearchX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FEATURE_LABELS } from "@/lib/rooms";
import { FIELD_LABELS, type AssistantTurn } from "@/lib/assistant/schema";
import { requestSummary } from "@/lib/assistant/format";
import { cn } from "@/lib/utils";
import { useChatActions } from "./chat-actions";

/**
 * Structured, server-computed parts of an assistant turn. These come from
 * deterministic code — not from the model's text — so the room list can never
 * contain invented inventory.
 */
export function TurnDetails({ turn, stale }: { turn: AssistantTurn; stale: boolean }) {
  const { review, reviewingRoomId } = useChatActions();
  return (
    <div className="mt-2 space-y-2">
      {turn.superseded && (
        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <History className="size-3.5" aria-hidden />
          Request updated — earlier suggestions no longer apply.
        </p>
      )}

      {turn.issues.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-warning/20 bg-warning-soft px-3 py-2 text-[12.5px]" aria-label="Problems with the request">
          {turn.issues.map((issue) => (
            <li key={issue} className="flex gap-2">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
              {issue}
            </li>
          ))}
        </ul>
      )}

      {turn.missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
          <span className="text-subtle-foreground">Still needed:</span>
          {turn.missing.map((f) => (
            <span key={f} className="rounded-full border border-dashed border-paper-400 bg-card px-2 py-0.5 font-medium text-muted-foreground">
              {FIELD_LABELS[f]}
            </span>
          ))}
        </div>
      )}

      {(turn.status === "suggestions" || turn.status === "no_match") && turn.request && (
        <section
          aria-label={stale ? "Earlier suggestions (superseded)" : "Rooms that meet your requirements"}
          className={cn("rounded-xl border border-border bg-card p-3", stale && "opacity-55")}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[12.5px] font-semibold">
                {turn.status === "suggestions"
                  ? `${turn.suggestions.length} room${turn.suggestions.length === 1 ? "" : "s"} meet${turn.suggestions.length === 1 ? "s" : ""} your requirements`
                  : "No room meets all of these requirements"}
              </p>
              <p className="mt-0.5 text-[11.5px] text-muted-foreground">{requestSummary(turn.request).join(" · ")}</p>
            </div>
            {stale && (
              <span className="shrink-0 rounded-full bg-paper-200 px-2 py-0.5 text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
                Superseded
              </span>
            )}
          </div>

          {turn.status === "suggestions" ? (
            <ul className="mt-2.5 divide-y divide-border">
              {turn.suggestions.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{s.name}</span>
                    <span className="block truncate text-[11.5px] text-muted-foreground">
                      {s.building} · {s.floor}
                      {s.features.length > 0 && ` · ${s.features.map((f) => FEATURE_LABELS[f]).slice(0, 2).join(", ")}`}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-paper-100 px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground">
                    <Users className="size-3" aria-hidden />
                    <span className="sr-only">Capacity</span>
                    {s.capacity}
                  </span>
                  {!stale && (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={reviewingRoomId !== null}
                      onClick={() => review(s.id)}
                      aria-label={`Review ${s.name}`}
                      className="shrink-0"
                    >
                      {reviewingRoomId === s.id && <Loader2 className="animate-spin" aria-hidden />}
                      Review
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 flex gap-2 text-[12.5px] text-muted-foreground">
              <SearchX className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Nothing has been relaxed or substituted. Tell me which requirement you’d like to change.
            </p>
          )}

          {turn.status === "suggestions" && (
            <p className="mt-2.5 border-t border-border pt-2 text-[11.5px] leading-relaxed text-subtle-foreground">
              These rooms are free for your slot right now. Suggestions aren’t bookings: choose Review to see the
              exact offer, then confirm it explicitly.
            </p>
          )}
        </section>
      )}

      {turn.confirmUnavailable && (
        <p role="note" className="flex gap-2 rounded-lg border border-electric/15 bg-electric-soft px-3 py-2 text-[12.5px]">
          <Info className="mt-0.5 size-3.5 shrink-0 text-electric" aria-hidden />
          I can’t book from chat. Choose Review on a room, check the exact details, then press Confirm booking.
        </p>
      )}
    </div>
  );
}
