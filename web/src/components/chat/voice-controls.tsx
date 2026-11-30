"use client";

import { useEffect } from "react";
import { Loader2, Mic, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { useVoiceInput } from "@/lib/voice-input";

type Voice = ReturnType<typeof useVoiceInput>;

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The mic button that sits inside the composer, next to Send. */
export function MicButton({ voice, disabled, onStart }: { voice: Voice; disabled?: boolean; onStart?: () => void }) {
  if (voice.mode === "none") return null;
  const recording = voice.state === "recording";
  const busy = voice.state === "starting" || voice.state === "transcribing";
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      disabled={disabled || busy}
      onClick={() => {
        if (recording) return voice.stop();
        onStart?.();
        void voice.start();
      }}
      aria-pressed={recording}
      aria-label={recording ? "Stop recording and send" : "Speak your request"}
      title={recording ? "Stop recording and send" : "Speak your request"}
      className={cn(
        "shrink-0 rounded-lg",
        recording ? "bg-danger text-white hover:bg-danger/90 hover:text-white" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : recording ? <Square className="size-3.5 fill-current" aria-hidden /> : <Mic aria-hidden />}
    </Button>
  );
}

/** Status strip shown above the composer while listening or transcribing. */
export function VoiceStatus({ voice }: { voice: Voice }) {
  const recording = voice.state === "recording";
  const { cancel } = voice;

  // Escape cancels a recording without sending anything.
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recording, cancel]);

  if (voice.state !== "recording" && voice.state !== "transcribing") return null;

  return (
    <div role="status" className="mb-2 flex items-center gap-3 rounded-xl border border-danger/15 bg-danger-soft/60 px-3 py-2 text-[12.5px]">
      {recording ? (
        <>
          <span className="relative flex size-2.5" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-danger opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-danger" />
          </span>
          <span className="font-medium">Listening</span>
          <span className="font-mono text-muted-foreground tabular-nums">
            {clock(voice.seconds)} / {clock(voice.maxSeconds)}
          </span>
          {voice.mode === "server" && (
            <span className="flex h-4 items-end gap-0.5" aria-hidden>
              {[0.55, 0.85, 1, 0.75, 0.5].map((w, i) => (
                <span
                  key={i}
                  className="w-1 rounded-full bg-danger/70 transition-[height] duration-75"
                  style={{ height: `${Math.max(15, Math.min(100, voice.level * w * 100))}%` }}
                />
              ))}
            </span>
          )}
          <span className="ml-auto flex items-center gap-1">
            <Button type="button" size="xs" variant="ghost" onClick={cancel} aria-label="Cancel recording">
              <X aria-hidden /> Cancel
            </Button>
            <Button type="button" size="xs" onClick={voice.stop} className="bg-danger text-white hover:bg-danger/90">
              Done
            </Button>
          </span>
        </>
      ) : (
        <>
          <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden />
          <span>Transcribing your voice message…</span>
        </>
      )}
    </div>
  );
}
