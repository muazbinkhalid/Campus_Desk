"use client";

import { useMemo, useState } from "react";
import { SearchX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states/states";
import { filterRooms, listBuildings, ROOM_FEATURES, type Room, type RoomFeature } from "@/lib/rooms";
import { cn } from "@/lib/utils";
import { RoomCard } from "./room-card";
import { FEATURE_ICONS, FEATURE_SHORT } from "./feature-chip";

const CAPACITY_OPTIONS = [
  { value: 0, label: "Any size" },
  { value: 2, label: "2+" },
  { value: 4, label: "4+" },
  { value: 8, label: "8+" },
];

function Pill({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors",
        pressed
          ? "border-ink-900 bg-ink-900 text-white"
          : "border-border bg-card text-muted-foreground hover:border-ink-900/20 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function RoomBrowser({ rooms, initialQuery = "" }: { rooms: Room[]; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [building, setBuilding] = useState<string | undefined>();
  const [minCapacity, setMinCapacity] = useState(0);
  const [features, setFeatures] = useState<RoomFeature[]>([]);
  const [availableOnly, setAvailableOnly] = useState(false);

  const buildings = useMemo(() => listBuildings(rooms), [rooms]);
  const results = useMemo(
    () => filterRooms(rooms, { query, building, minCapacity, features, availableOnly }),
    [rooms, query, building, minCapacity, features, availableOnly],
  );
  const filtersActive = Boolean(query || building || minCapacity || features.length || availableOnly);

  function toggleFeature(f: RoomFeature) {
    setFeatures((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));
  }

  function reset() {
    setQuery("");
    setBuilding(undefined);
    setMinCapacity(0);
    setFeatures([]);
    setAvailableOnly(false);
  }

  return (
    <div className="space-y-6">
      <section aria-label="Filters" className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label htmlFor="room-filter-q" className="sr-only">
            Filter rooms
          </label>
          <div className="relative flex-1">
            <input
              id="room-filter-q"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by name, building or feature"
              className="h-10 w-full rounded-lg border border-border bg-paper-50 px-3 text-[13.5px] outline-none placeholder:text-subtle-foreground focus-visible:border-electric focus-visible:ring-3 focus-visible:ring-electric/15 focus-visible:outline-none"
            />
          </div>
          <Pill pressed={availableOnly} onClick={() => setAvailableOnly((v) => !v)}>
            <span className={cn("size-1.5 rounded-full", availableOnly ? "bg-[#4ade80]" : "bg-success")} aria-hidden />
            Available now
          </Pill>
        </div>

        <div className="grid gap-4 lg:grid-cols-[auto_auto_1fr] lg:items-start lg:gap-8">
          <fieldset>
            <legend className="mb-2 text-[11.5px] font-medium tracking-[0.06em] text-subtle-foreground uppercase">Building</legend>
            <div className="flex flex-wrap gap-1.5">
              <Pill pressed={!building} onClick={() => setBuilding(undefined)}>
                All
              </Pill>
              {buildings.map((b) => (
                <Pill key={b} pressed={building === b} onClick={() => setBuilding(building === b ? undefined : b)}>
                  {b}
                </Pill>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[11.5px] font-medium tracking-[0.06em] text-subtle-foreground uppercase">Seats</legend>
            <div className="flex flex-wrap gap-1.5">
              {CAPACITY_OPTIONS.map((o) => (
                <Pill key={o.value} pressed={minCapacity === o.value} onClick={() => setMinCapacity(o.value)}>
                  {o.label}
                </Pill>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[11.5px] font-medium tracking-[0.06em] text-subtle-foreground uppercase">Features</legend>
            <div className="flex flex-wrap gap-1.5">
              {ROOM_FEATURES.map((f) => {
                const Icon = FEATURE_ICONS[f];
                return (
                  <Pill key={f} pressed={features.includes(f)} onClick={() => toggleFeature(f)}>
                    <Icon className="size-3.5" aria-hidden />
                    {FEATURE_SHORT[f]}
                  </Pill>
                );
              })}
            </div>
          </fieldset>
        </div>
      </section>

      <div className="flex items-center justify-between">
        <p className="text-[13px] text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">{results.length}</span> of {rooms.length} rooms
        </p>
        {filtersActive && (
          <Button variant="ghost" size="sm" onClick={reset}>
            <X /> Clear filters
          </Button>
        )}
      </div>

      {results.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {results.map((room) => (
            <RoomCard key={room.id} room={room} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-paper-300 bg-paper-50">
          <EmptyState
            icon={SearchX}
            title="No rooms match these filters"
            description="Try removing a feature or choosing a smaller group size. CampusDesk never relaxes your requirements without asking."
            action={
              <Button variant="outline" size="sm" onClick={reset}>
                Clear filters
              </Button>
            }
          />
        </div>
      )}
    </div>
  );
}
