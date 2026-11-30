import type { RoomStatus } from "@/lib/rooms";
import { cn } from "@/lib/utils";

const STYLES: Record<RoomStatus, { label: string; dot: string; chip: string }> = {
  available: { label: "Available now", dot: "bg-success", chip: "text-success" },
  "in-use": { label: "In use", dot: "bg-subtle-foreground", chip: "text-muted-foreground" },
  closed: { label: "Closed now", dot: "bg-paper-400", chip: "text-muted-foreground" },
};

export function StatusBadge({ status, className }: { status: RoomStatus; className?: string }) {
  const s = STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full bg-white/90 px-2.5 text-[11.5px] font-medium shadow-xs ring-1 ring-black/[0.04] backdrop-blur",
        s.chip,
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", s.dot)} aria-hidden />
      {s.label}
    </span>
  );
}
