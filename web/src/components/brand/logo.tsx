import { cn } from "@/lib/utils";

/** CampusDesk mark: an open doorway resting on a desk line. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="currentColor" className="text-electric" />
      <path d="M10.5 23V11.5a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5V23" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M15 10.4 21.5 12v11l-6.5-1.2Z" fill="#fff" fillOpacity=".92" />
      <path d="M7.5 23h17" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span
        className={cn(
          "text-[15px] font-semibold tracking-tight",
          tone === "light" ? "text-white" : "text-foreground",
        )}
      >
        CampusDesk
      </span>
    </span>
  );
}
