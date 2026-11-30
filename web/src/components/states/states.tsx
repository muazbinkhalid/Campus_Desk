import type { LucideIcon } from "lucide-react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <span className="grid size-11 place-items-center rounded-xl border border-border bg-paper-50 text-muted-foreground shadow-xs" aria-hidden>
        <Icon className="size-5" />
      </span>
      <h3 className="mt-4 text-[15px] font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-muted-foreground">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = "Something went wrong",
  description = "We couldn’t load this section. Your existing bookings are not affected.",
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <span className="grid size-11 place-items-center rounded-xl bg-danger-soft text-danger" aria-hidden>
        <AlertTriangle className="size-5" />
      </span>
      <h3 className="mt-4 text-[15px] font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-muted-foreground">{description}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-5" onClick={onRetry}>
          <RotateCcw /> Try again
        </Button>
      )}
    </div>
  );
}

export function RoomCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card" aria-hidden>
      <Skeleton className="aspect-[16/10] rounded-none bg-paper-200" />
      <div className="space-y-3 p-4">
        <Skeleton className="h-4 w-2/3 bg-paper-200" />
        <Skeleton className="h-3 w-1/2 bg-paper-200" />
        <div className="flex gap-2 pt-1">
          <Skeleton className="h-6 w-20 rounded-full bg-paper-200" />
          <Skeleton className="h-6 w-16 rounded-full bg-paper-200" />
        </div>
      </div>
    </div>
  );
}

export function RoomGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading rooms" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <RoomCardSkeleton key={i} />
      ))}
      <span className="sr-only">Loading rooms…</span>
    </div>
  );
}
