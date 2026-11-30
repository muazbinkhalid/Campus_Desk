"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/states/states";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[app] route error", error);
  }, [error]);

  return (
    <div className="rounded-2xl border border-border bg-card shadow-card">
      <ErrorState
        className="py-20"
        title="This page couldn’t load"
        description="Something went wrong on our side. No booking was created or changed."
        onRetry={reset}
      />
    </div>
  );
}
