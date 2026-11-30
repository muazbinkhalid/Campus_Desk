import Link from "next/link";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/states/states";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-card">
        <EmptyState
          icon={Compass}
          title="Page not found"
          description="The page you’re looking for doesn’t exist or has moved."
          action={
            <Link href="/" className="inline-flex h-9 items-center rounded-lg bg-ink-900 px-3.5 text-[13px] font-medium text-white hover:bg-ink-800">
              Back to dashboard
            </Link>
          }
        />
      </div>
    </main>
  );
}
