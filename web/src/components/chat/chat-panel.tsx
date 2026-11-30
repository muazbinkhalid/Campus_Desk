"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, RotateCcw, ShieldCheck, Trash2, Volume2, VolumeX } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { useSpeech } from "@/lib/speech";
import { useVoiceInput } from "@/lib/voice-input";
import { MicButton, VoiceStatus } from "./voice-controls";
import { receiptSpeech, reviewSpeech, turnSpeech } from "@/lib/assistant/speech-text";
import { ChatActionsContext, type ChatActions } from "./chat-actions";
import { ChatMessageView, TypingIndicator } from "./chat-message";
import {
  AssistantRequestError,
  AssistantUnavailableError,
  BookingRequestError,
  apiTransport,
  messageId,
  type ChatMessage,
  type ChatTransport,
} from "./types";

export const SUGGESTED_PROMPTS = [
  "A quiet room for two tomorrow at 10am",
  "Group room with a screen for six this afternoon",
  "Step-free room in Halden Library on Friday",
];

const WORKFLOW = ["Request", "Clarify", "Review", "Confirm", "Receipt"];

type Status = "idle" | "pending" | "error";
type Connection = "unknown" | "online" | "offline";

export interface ChatPanelProps {
  transport?: ChatTransport;
  initialDraft?: string;
  className?: string;
  /** Docked panels sit beside other content; page panels fill the view. */
  variant?: "docked" | "page";
  /** Show the Request → Receipt steps in the empty state. */
  showWorkflow?: boolean;
  /** Skip the configuration probe (tests, previews). */
  probe?: boolean;
}

const CONNECTION_LABEL: Record<Connection, { text: string; dot: string }> = {
  unknown: { text: "Ready", dot: "bg-paper-400" },
  online: { text: "Online", dot: "bg-success" },
  offline: { text: "Not configured", dot: "bg-warning" },
};

/** Text read aloud for a message (used by auto-read). */
function speechFor(m: ChatMessage): string | null {
  if (m.role === "assistant") return turnSpeech(m.text, m.turn);
  if (m.role === "review") return reviewSpeech(m.offer);
  if (m.role === "receipt") return receiptSpeech(m.receipt);
  return null;
}

export function ChatPanel({
  transport = apiTransport,
  initialDraft = "",
  className,
  variant = "docked",
  showWorkflow = true,
  probe = true,
}: ChatPanelProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState(initialDraft);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);
  const [connection, setConnection] = useState<Connection>("unknown");
  // Latest request version from the engine; reviews/suggestions for older versions are stale.
  const [version, setVersion] = useState(0);
  const [reviewingRoomId, setReviewingRoomId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmErrors, setConfirmErrors] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef<AbortController | null>(null);
  const confirmInFlight = useRef(false);
  const speech = useSpeech();
  const { autoSpeak, speak } = speech;
  const lastSpoken = useRef<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const submitRef = useRef<(text: string, viaVoice?: boolean) => void>(() => {});
  // Voice transcripts are sent exactly like typed messages (voice can never book).
  const voice = useVoiceInput({
    probe,
    onTranscript: (text) => {
      setVoiceError(null);
      submitRef.current(text, true);
    },
    onInterim: setDraft,
    onError: setVoiceError,
  });

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => () => inFlight.current?.abort(), []);

  // Auto-read the newest assistant, review or receipt message when enabled.
  useEffect(() => {
    const last = messages.at(-1);
    if (!autoSpeak || !last || last.id === lastSpoken.current) return;
    const text = speechFor(last);
    if (!text) return;
    lastSpoken.current = last.id;
    speak(last.id, text);
  }, [messages, autoSpeak, speak]);

  // Cheap configuration probe (no model call) so the header is accurate on load.
  useEffect(() => {
    if (!probe) return;
    const controller = new AbortController();
    fetch("/api/assistant", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { configured?: boolean } | null) => {
        if (d && typeof d.configured === "boolean") setConnection(d.configured ? "online" : "offline");
      })
      .catch(() => {});
    return () => controller.abort();
  }, [probe]);

  const pushNotice = useCallback((tone: "info" | "warning", title: string, text: string) => {
    setMessages((prev) => [...prev, { id: messageId("n"), role: "notice", tone, title, text }]);
  }, []);

  async function dispatch(history: ChatMessage[]) {
    // One request at a time: prevents duplicate submissions.
    if (inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setStatus("pending");
    setError(null);
    try {
      const turn = await transport.send(history, controller.signal);
      if (controller.signal.aborted) return;
      setMessages((prev) => [...prev, { id: messageId("a"), role: "assistant", text: turn.reply, turn }]);
      setVersion(turn.version);
      setConnection("online");
      setStatus("idle");
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof AssistantUnavailableError) {
        setConnection("offline");
        pushNotice(
          "info",
          "Assistant not configured",
          "This server has no model API key, so your message wasn’t processed and nothing was booked. Set ANTHROPIC_API_KEY (or LLM_PROVIDER=groq with GROQ_API_KEY) in web/.env.local and restart.",
        );
        setStatus("idle");
      } else if (err instanceof AssistantRequestError) {
        setError({ message: err.message, retryable: err.retryable });
        setStatus("error");
      } else {
        console.error("[chat] transport failed", err);
        setError({ message: "Nothing was booked. You can retry the same message.", retryable: true });
        setStatus("error");
      }
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }

  function submit(text: string, viaVoice = false) {
    const trimmed = text.trim();
    if (!trimmed || status === "pending") return;
    speech.stop();
    const next: ChatMessage[] = [...messages, { id: messageId("u"), role: "user", text: trimmed, ...(viaVoice ? { voice: true } : {}) }];
    setMessages(next);
    setDraft("");
    void dispatch(next);
  }

  const review = useCallback(
    async (roomId: string) => {
      if (reviewingRoomId) return;
      setReviewingRoomId(roomId);
      try {
        const offer = await transport.review(roomId);
        setMessages((prev) => [...prev, { id: messageId("r"), role: "review", offer }]);
      } catch (err) {
        const message = err instanceof BookingRequestError ? err.message : "Couldn’t prepare that review. Nothing was booked.";
        pushNotice("warning", "Couldn’t review that room", message);
      } finally {
        setReviewingRoomId(null);
      }
    },
    [reviewingRoomId, transport, pushNotice],
  );

  const confirm = useCallback(
    async (cardId: string, offerId: string, idempotencyKey: string) => {
      // Guard against double clicks before React re-renders the disabled button.
      if (confirmInFlight.current) return;
      confirmInFlight.current = true;
      setConfirmingId(cardId);
      setConfirmErrors((prev) => ({ ...prev, [cardId]: "" }));
      try {
        const { receipt, replayed } = await transport.confirm(offerId, idempotencyKey);
        setMessages((prev) => [
          ...prev.map((m) => (m.id === cardId && m.role === "review" ? { ...m, outcome: { kind: "confirmed" as const } } : m)),
          { id: messageId("k"), role: "receipt", receipt, replayed },
        ]);
        router.refresh(); // update bookings shown elsewhere on the page
      } catch (err) {
        if (err instanceof BookingRequestError && err.stale) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === cardId && m.role === "review" ? { ...m, outcome: { kind: "stale" as const, message: err.message } } : m,
            ),
          );
        } else {
          // Transient failure: keep the card live; retrying reuses the same key, so it can't double-book.
          const message = err instanceof BookingRequestError ? err.message : "Couldn’t confirm. Nothing was booked — try again.";
          setConfirmErrors((prev) => ({ ...prev, [cardId]: message }));
        }
      } finally {
        confirmInFlight.current = false;
        setConfirmingId(null);
      }
    },
    [transport, router],
  );

  useEffect(() => {
    submitRef.current = submit;
  });

  function clear() {
    inFlight.current?.abort();
    inFlight.current = null;
    speech.stop();
    setMessages([]);
    setStatus("idle");
    setError(null);
    setConfirmErrors({});
    setDraft("");
    inputRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(draft);
    }
  }

  const actions: ChatActions = useMemo(
    () => ({
      currentVersion: version,
      reviewingRoomId,
      review: (roomId) => void review(roomId),
      confirmingId,
      confirmErrors,
      confirm: (cardId, offerId, key) => void confirm(cardId, offerId, key),
      speech: {
        supported: speech.supported,
        speakingId: speech.speakingId,
        toggle: (id, text) => (speech.speakingId === id ? speech.stop() : speech.speak(id, text)),
      },
    }),
    [version, reviewingRoomId, review, confirmingId, confirmErrors, confirm, speech],
  );

  const empty = messages.length === 0 && status === "idle";

  return (
    <ChatActionsContext.Provider value={actions}>
      <section
        aria-label="CampusDesk assistant"
        className={cn(
          "flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-paper-50 shadow-card",
          variant === "page" && "h-full",
          className,
        )}
      >
        {/* Header */}
        <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-3">
          <LogoMark className="size-8" />
          <div className="min-w-0 flex-1 leading-tight">
            <h2 className="text-[14px] font-semibold tracking-tight">Booking assistant</h2>
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <span className={cn("size-1.5 rounded-full", CONNECTION_LABEL[connection].dot)} aria-hidden />
              {CONNECTION_LABEL[connection].text}
            </p>
          </div>
          {speech.supported && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-pressed={speech.autoSpeak}
                  aria-label={speech.autoSpeak ? "Turn off reading replies aloud" : "Read replies aloud"}
                  onClick={() => speech.setAutoSpeak(!speech.autoSpeak)}
                  className={cn(speech.autoSpeak && "bg-electric-soft text-electric hover:bg-electric-soft")}
                >
                  {speech.autoSpeak ? <Volume2 /> : <VolumeX />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{speech.autoSpeak ? "Reading replies aloud" : "Read replies aloud"}</TooltipContent>
            </Tooltip>
          )}
          {messages.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" onClick={clear} aria-label="Clear conversation">
                  <Trash2 />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Clear conversation</TooltipContent>
            </Tooltip>
          )}
        </header>

        {/* Transcript */}
        <div
          ref={logRef}
          role="log"
          aria-live="polite"
          aria-label="Conversation"
          className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-5"
        >
          {empty ? (
            <div className="flex h-full flex-col">
              <div className="mt-2">
                <p className="font-display text-[26px] leading-[1.1] tracking-tight">What do you need a room for?</p>
                <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
                  Describe it in your own words — group size, time, building or equipment. The assistant will ask before assuming
                  anything.
                </p>
              </div>

              {showWorkflow && (
                <ol
                  className="mt-5 flex flex-wrap items-center gap-x-1.5 gap-y-2 text-[11.5px] font-medium text-muted-foreground"
                  aria-label="How booking works"
                >
                  {WORKFLOW.map((step, i) => (
                    <li key={step} className="inline-flex items-center gap-1.5">
                      <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-card px-2">
                        <span className="font-mono text-[10px] text-subtle-foreground">{i + 1}</span>
                        {step}
                      </span>
                      {i < WORKFLOW.length - 1 && (
                        <span className="text-paper-400" aria-hidden>
                          →
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              <div className="mt-auto pt-6">
                <p className="mb-2 text-[11.5px] font-medium tracking-[0.06em] text-subtle-foreground uppercase">Try asking</p>
                <ul className="space-y-1.5">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <li key={prompt}>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(prompt);
                          inputRef.current?.focus();
                        }}
                        className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-[13px] text-foreground/85 transition-colors hover:border-electric/30 hover:bg-electric-soft/50"
                      >
                        {prompt}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <AnimatePresence initial={false}>
                {messages.map((m) => (
                  <ChatMessageView key={m.id} message={m} currentVersion={version} />
                ))}
              </AnimatePresence>
              {status === "pending" && <TypingIndicator />}
              {status === "error" && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger-soft p-3.5 text-[13px]"
                >
                  <div className="flex-1">
                    <p className="font-semibold">The assistant couldn’t respond</p>
                    <p className="mt-0.5 text-muted-foreground">
                      {error?.message ?? "Nothing was booked. You can retry the same message."}
                    </p>
                  </div>
                  {(error?.retryable ?? true) && (
                    <Button variant="outline" size="sm" className="bg-card" onClick={() => void dispatch(messages)}>
                      <RotateCcw /> Retry
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          className="border-t border-border bg-card p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit(draft);
          }}
        >
          <VoiceStatus voice={voice} />
          <div className="flex items-end gap-2 rounded-xl border border-border bg-paper-50 p-1.5 pl-3 transition-colors focus-within:border-electric focus-within:ring-3 focus-within:ring-electric/15">
            <label htmlFor="chat-input" className="sr-only">
              Message the booking assistant
            </label>
            <textarea
              ref={inputRef}
              id="chat-input"
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Describe the room you need…"
              className="max-h-36 min-h-9 flex-1 resize-none bg-transparent py-2 text-[13.5px] leading-snug outline-none field-sizing-content placeholder:text-subtle-foreground focus-visible:outline-none"
            />
            <MicButton
              voice={voice}
              disabled={status === "pending"}
              onStart={() => {
                // Don't let the mic pick up the assistant reading aloud.
                speech.stop();
                setVoiceError(null);
              }}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Send message"
              disabled={!draft.trim() || status === "pending"}
              className="shrink-0 rounded-lg bg-electric text-electric-foreground hover:bg-[var(--electric-600)]"
            >
              <ArrowUp />
            </Button>
          </div>
          {voiceError && (
            <p role="alert" className="mt-2 px-1 text-[12px] text-danger">
              {voiceError}
            </p>
          )}
          <p className="mt-2 flex items-center gap-1.5 px-1 text-[11.5px] text-subtle-foreground">
            <ShieldCheck className="size-3.5" aria-hidden />
            Nothing is booked until you confirm an exact review.
          </p>
        </form>
      </section>
    </ChatActionsContext.Provider>
  );
}
