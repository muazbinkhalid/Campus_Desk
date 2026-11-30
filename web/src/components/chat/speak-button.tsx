"use client";

import { Square, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useChatActions } from "./chat-actions";

/** Reads a message aloud with on-device speech synthesis. Hidden when unsupported. */
export function SpeakButton({ id, text, className }: { id: string; text: string; className?: string }) {
  const { speech } = useChatActions();
  if (!speech.supported) return null;
  const speaking = speech.speakingId === id;
  return (
    <button
      type="button"
      onClick={() => speech.toggle(id, text)}
      aria-pressed={speaking}
      aria-label={speaking ? "Stop reading aloud" : "Read aloud"}
      title={speaking ? "Stop reading aloud" : "Read aloud"}
      className={cn(
        "inline-flex size-6 items-center justify-center rounded-md text-subtle-foreground transition-colors hover:bg-paper-200 hover:text-foreground",
        speaking && "bg-electric-soft text-electric",
        className,
      )}
    >
      {speaking ? <Square className="size-3 fill-current" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
    </button>
  );
}
