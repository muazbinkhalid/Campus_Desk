import Link from "next/link";
import { ArrowRight, Sparkles, Users } from "lucide-react";
import type { Room } from "@/lib/rooms";
import { FadeIn } from "@/components/motion/fade-in";
import { HeroVisual } from "./hero-visual";

export function HeroSection({ rooms }: { rooms: Room[] }) {
  const available = rooms.filter((r) => r.status === "available");
  const buildings = new Set(rooms.map((r) => r.building)).size;
  const maxSeats = Math.max(...rooms.map((r) => r.capacity));
  const featured = available.find((r) => r.layout === "group") ?? available[0];

  const stats = [
    { value: available.length, label: "rooms free now" },
    { value: buildings, label: "buildings" },
    { value: maxSeats, label: "max seats" },
  ];

  return (
    <section
      aria-labelledby="hero-title"
      className="bg-blueprint relative isolate overflow-hidden rounded-3xl bg-ink-900 text-white shadow-float ring-1 ring-white/5"
    >
      <div className="grid lg:min-h-[440px] lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)]">
        {/* Copy */}
        <div className="relative z-10 flex flex-col justify-center px-6 py-9 sm:px-9 lg:py-12 lg:pr-4">
          <FadeIn>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11.5px] font-medium text-white/75">
              <Sparkles className="size-3 text-[var(--electric-400)]" aria-hidden />
              Conversational room booking
            </span>
          </FadeIn>
          <FadeIn delay={0.05}>
            <h2 id="hero-title" className="mt-5 font-display text-[40px] leading-[1.02] tracking-[-0.01em] text-balance sm:text-[52px]">
              Find the right room.{" "}
              <em className="text-[var(--electric-400)] not-italic sm:italic">Just ask.</em>
            </h2>
          </FadeIn>
          <FadeIn delay={0.1}>
            <p className="mt-4 max-w-[30rem] text-[14.5px] leading-relaxed text-white/65">
              Tell CampusDesk what you need. It asks about anything unclear, shows you an exact review, and books only
              when you confirm it.
            </p>
          </FadeIn>
          <FadeIn delay={0.15}>
            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <Link
                href="/assistant"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-electric px-4 text-[13.5px] font-medium text-white shadow-[0_8px_24px_-10px_rgba(61,92,255,0.8)] transition-colors hover:bg-[var(--electric-600)] focus-visible:outline-white"
              >
                Start a request
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                href="/rooms"
                className="inline-flex h-10 items-center rounded-lg border border-white/12 bg-white/[0.04] px-4 text-[13.5px] font-medium text-white/90 transition-colors hover:bg-white/[0.09] focus-visible:outline-white"
              >
                Browse rooms
              </Link>
            </div>
          </FadeIn>
          <FadeIn delay={0.2}>
            <dl className="mt-9 grid max-w-md grid-cols-3 border-t border-white/10 pt-5">
              {stats.map((s) => (
                <div key={s.label}>
                  <dt className="sr-only">{s.label}</dt>
                  <dd>
                    <span className="block font-display text-[28px] leading-none">{s.value}</span>
                    <span className="mt-1.5 block text-[12px] text-white/50" aria-hidden>
                      {s.label}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </FadeIn>
        </div>

        {/* Visual */}
        <div className="relative h-[280px] sm:h-[340px] lg:h-auto">
          <HeroVisual className="absolute inset-0" />
          {/* Soft blend into the copy column on large screens */}
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 hidden w-24 bg-gradient-to-r from-ink-900 to-transparent lg:block" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-ink-900 to-transparent lg:hidden" />

          {featured && (
            <Link
              href={`/assistant?room=${encodeURIComponent(featured.id)}`}
              className="absolute right-4 bottom-4 left-4 flex items-center gap-3 rounded-xl border border-white/10 bg-ink-950/55 p-3 backdrop-blur-md transition-colors hover:bg-ink-950/70 focus-visible:outline-white sm:right-auto sm:max-w-xs"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[0.08]">
                <Users className="size-4 text-white/80" aria-hidden />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[11px] font-medium tracking-[0.06em] text-white/50 uppercase">Featured room</span>
                <span className="mt-0.5 block truncate text-[13px] font-medium">{featured.name}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-white/60">
                  <span className="size-1.5 rounded-full bg-[#4ade80]" aria-hidden />
                  Available now · {featured.capacity} seats
                </span>
              </span>
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
