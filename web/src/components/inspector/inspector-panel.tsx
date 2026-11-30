"use client";

import { useCallback, useEffect, useState } from "react";
import { FlaskConical, Loader2, RefreshCw, RotateCcw, Swords } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/states/states";
import { cn } from "@/lib/utils";

interface RankingRow {
  room_id: string;
  name: string;
  capacity: number;
  eligible: boolean;
  available: boolean;
  reason: string;
  score: number | null;
  explanation: string;
}
interface InspectorState {
  policy: string;
  policies: { id: string; name: string; description: string }[];
  rules: { open_from: string; open_until: string; min_duration: number; max_duration: number; max_days_ahead: number };
  sessions: { id: string; version: number; updated_at: string; request: Record<string, unknown>; ranking: RankingRow[] }[];
  offers: {
    id: string;
    session_id: string;
    request_version: number;
    room_name: string;
    date: string;
    start_time: string;
    end_time: string;
    status: string;
    status_reason: string | null;
    expires_at: string;
  }[];
  day: string;
  bookings: { id: string; room_name: string; source: string; start_time: string; end_time: string; receipt_code: string | null }[];
  audit: { at: string; event: string; detail: Record<string, unknown> }[];
}

const STATUS_TONE: Record<string, string> = {
  active: "bg-electric-soft text-electric",
  consumed: "bg-success-soft text-success",
  superseded: "bg-paper-200 text-muted-foreground",
  expired: "bg-paper-200 text-muted-foreground",
  rejected: "bg-danger-soft text-danger",
};

async function call(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json" } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
  return body;
}

function Panel({ title, description, children, action }: { title: string; description?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card shadow-card">
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
        <div>
          <h2 className="text-[14.5px] font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function InspectorPanel() {
  const [state, setState] = useState<InspectorState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState((await call("/api/inspector/state")) as InspectorState);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  // Poll the engine; the first load is scheduled (not run inside the effect body).
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => void load(), 4000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function act(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key);
    setNotice(null);
    try {
      await fn();
      setNotice(done);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  if (error && !state) return <ErrorState title="Inspector unavailable" description={error} onRetry={() => void load()} />;
  if (!state)
    return (
      <p role="status" className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Loading inspector…
      </p>
    );

  const session = state.sessions[0];
  const activeOffers = state.offers.filter((o) => o.status === "active");

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-warning/25 bg-warning-soft px-5 py-4">
        <div className="flex gap-3">
          <FlaskConical className="mt-0.5 size-5 text-warning" aria-hidden />
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight">Developer / demo inspector</h2>
            <p className="mt-0.5 max-w-2xl text-[13px] text-muted-foreground">
              Internal view of the booking engine: policy selection, ranking scores, offers and simulated occupancy.
              Not part of the student interface and disabled unless <code className="font-mono text-[12px]">INSPECTOR_ENABLED=1</code>.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="bg-card" onClick={() => void load()}>
            <RefreshCw /> Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="bg-card text-danger"
            disabled={busy !== null}
            onClick={() => {
              if (window.confirm("Delete all bookings, reviews and sessions from the demo database?"))
                void act("reset", () => call("/api/inspector/reset", { method: "POST" }), "Demo data reset.");
            }}
          >
            <RotateCcw /> Reset demo data
          </Button>
        </div>
      </header>

      {notice && (
        <p role="status" className="rounded-lg border border-border bg-card px-4 py-2 text-[13px]">
          {notice}
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Panel
          title="Ranking policy"
          description={`Rules: open ${state.rules.open_from}–${state.rules.open_until}, ${state.rules.min_duration}–${state.rules.max_duration} min, up to ${state.rules.max_days_ahead} days ahead. Policies only order eligible, free rooms.`}
        >
          <fieldset className="space-y-2">
            <legend className="sr-only">Active policy</legend>
            {state.policies.map((p) => (
              <label
                key={p.id}
                className={cn(
                  "flex cursor-pointer gap-3 rounded-xl border p-3 transition-colors",
                  state.policy === p.id ? "border-electric/40 bg-electric-soft/60" : "border-border hover:bg-paper-50",
                )}
              >
                <input
                  type="radio"
                  name="policy"
                  value={p.id}
                  checked={state.policy === p.id}
                  disabled={busy !== null}
                  onChange={() =>
                    void act("policy", () => call("/api/inspector/policy", { method: "PUT", body: JSON.stringify({ policy: p.id }) }), `Policy set to ${p.name}.`)
                  }
                  className="mt-1 accent-[var(--electric-500)]"
                />
                <span>
                  <span className="block text-[13.5px] font-medium">{p.name}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{p.description}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </Panel>

        <Panel
          title="Latest request ranking"
          description={session ? `Session ${session.id.slice(0, 10)}… · version ${session.version}` : "No conversations yet."}
        >
          {session && session.ranking.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="text-[11px] tracking-wide text-subtle-foreground uppercase">
                  <tr>
                    <th className="py-1.5 pr-3 font-medium">Room</th>
                    <th className="py-1.5 pr-3 font-medium">Score</th>
                    <th className="py-1.5 font-medium">Why</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {session.ranking.map((r) => (
                    <tr key={r.room_id} className={cn(r.score === null && "text-muted-foreground")}>
                      <td className="py-2 pr-3 font-medium whitespace-nowrap">
                        {r.name} <span className="font-normal text-subtle-foreground">({r.capacity})</span>
                      </td>
                      <td className="py-2 pr-3 font-mono">{r.score === null ? "—" : r.score.toFixed(1)}</td>
                      <td className="py-2">{r.score === null ? `Excluded: ${r.reason}` : r.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-muted-foreground">
              {session ? "The latest request is incomplete, so nothing is ranked yet." : "Start a conversation as a student to see ranking here."}
            </p>
          )}
        </Panel>
      </div>

      <Panel
        title="Reviews (offers)"
        description="Exact reviews shown to students. Simulating a conflict books an active review’s slot as another student, to demonstrate that confirmation re-validates and writes nothing when stale."
      >
        {state.offers.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="text-[11px] tracking-wide text-subtle-foreground uppercase">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Room / slot</th>
                  <th className="py-1.5 pr-3 font-medium">Version</th>
                  <th className="py-1.5 pr-3 font-medium">Status</th>
                  <th className="py-1.5 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.offers.map((o) => (
                  <tr key={o.id}>
                    <td className="py-2 pr-3">
                      <span className="font-medium">{o.room_name}</span>
                      <span className="block text-subtle-foreground">
                        {o.date} {o.start_time}–{o.end_time}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono">v{o.request_version}</td>
                    <td className="py-2 pr-3">
                      <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-medium", STATUS_TONE[o.status])}>{o.status}</span>
                      {o.status_reason && <span className="ml-2 text-subtle-foreground">{o.status_reason}</span>}
                    </td>
                    <td className="py-2 text-right">
                      {o.status === "active" && (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy !== null}
                          onClick={() =>
                            void act(
                              `conflict-${o.id}`,
                              () => call("/api/inspector/simulate-conflict", { method: "POST", body: JSON.stringify({ offerId: o.id }) }),
                              `Another student booked ${o.room_name} ${o.start_time}–${o.end_time}. Confirming that review will now fail safely.`,
                            )
                          }
                        >
                          <Swords /> Simulate conflict
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[13px] text-muted-foreground">No reviews yet. {activeOffers.length === 0 && "Review a room in the assistant to create one."}</p>
        )}
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title={`Occupancy · ${state.day}`} description="Student bookings and simulated bookings by other students (hidden from students).">
          <ul className="max-h-80 space-y-1.5 overflow-y-auto text-[12.5px]">
            {state.bookings.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3">
                <span className="truncate">{b.room_name}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="font-mono">
                    {b.start_time}–{b.end_time}
                  </span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px]", b.source === "student" ? "bg-success-soft text-success" : "bg-paper-200 text-muted-foreground")}>
                    {b.source === "student" ? b.receipt_code : "simulated"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Audit log" description="Most recent engine events.">
          <ol className="max-h-80 space-y-1.5 overflow-y-auto font-mono text-[11.5px]">
            {state.audit.map((a, i) => (
              <li key={i} className="flex gap-3">
                <span className="shrink-0 text-subtle-foreground">{a.at.slice(11, 19)}</span>
                <span className="font-semibold">{a.event}</span>
                <span className="truncate text-muted-foreground">{JSON.stringify(a.detail)}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  );
}
