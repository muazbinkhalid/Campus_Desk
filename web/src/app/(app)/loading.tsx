import { Skeleton } from "@/components/ui/skeleton";
import { RoomGridSkeleton } from "@/components/states/states";

export default function Loading() {
  return (
    <div className="space-y-8" role="status" aria-label="Loading">
      <Skeleton className="h-[440px] rounded-3xl bg-paper-200" />
      <div className="space-y-3">
        <Skeleton className="h-5 w-40 bg-paper-200" />
        <RoomGridSkeleton count={3} />
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
