"use client";

import { Info, Mic, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import { LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "./types";
import { TurnDetails } from "./turn-details";
import { ReviewCard } from "./review-card";
import { ReceiptCard } from "@/components/booking/receipt-card";
import { SpeakButton } from "./speak-button";
import { receiptSpeech, turnSpeech } from "@/lib/assistant/speech-text";
import Link from "next/link";

const enter = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.22, ease: [0.2, 0.7, 0.3, 1] as const },
};

export function ChatMessageView({ message, currentVersion = 0 }: { message: ChatMessage; currentVersion?: number }) {
  if (message.role === "user") {
    return (
      <motion.div {...enter} className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-ink-900 px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-white">
          <span className="sr-only">{message.voice ? "You (by voice): " : "You: "}</span>
          {message.text}
          {message.voice && (
            <span className="mt-1 flex items-center justify-end gap-1 text-[10.5px] text-white/55" aria-hidden>
              <Mic className="size-3" /> Voice
            </span>
          )}
        </p>
      </motion.div>
    );
  }

  if (message.role === "assistant") {
    return (
      <motion.div {...enter} className="flex gap-2.5">
        <LogoMark className="mt-0.5 size-6 shrink-0" />
        <div className="min-w-0 max-w-[88%] flex-1">
          <div className="flex items-start gap-1">
            <p className="w-fit rounded-2xl rounded-tl-md border border-border bg-card px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap">
              <span className="sr-only">Assistant: </span>
              {message.text}
            </p>
            <SpeakButton id={message.id} text={turnSpeech(message.text, message.turn)} className="mt-1.5 shrink-0" />
          </div>
          {message.turn && <TurnDetails turn={message.turn} stale={message.turn.version < currentVersion} />}
        </div>
      </motion.div>
    );
  }

  if (message.role === "review") {
    return (
      <motion.div {...enter} className="pl-8">
        <ReviewCard messageId={message.id} offer={message.offer} outcome={message.outcome} />
      </motion.div>
    );
  }

  if (message.role === "receipt") {
    return (
      <motion.div {...enter} className="pl-8" role="status">
        <ReceiptCard
          receipt={message.receipt}
          compact
          action={
            <span className="flex items-center gap-2">
              <SpeakButton id={message.id} text={receiptSpeech(message.receipt)} />
              <Link href="/bookings" className="font-medium text-electric hover:underline">
                My bookings
              </Link>
            </span>
          }
        />
      </motion.div>
    );
  }

  const Icon = message.tone === "warning" ? TriangleAlert : Info;
  return (
    <motion.div
      {...enter}
      role="note"
      className={cn(
        "flex gap-3 rounded-xl border p-3.5",
        message.tone === "warning" ? "border-warning/20 bg-warning-soft" : "border-electric/15 bg-electric-soft",
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", message.tone === "warning" ? "text-warning" : "text-electric")} aria-hidden />
      <div className="text-[13px] leading-relaxed">
        <p className="font-semibold text-foreground">{message.title}</p>
        <p className="mt-0.5 text-muted-foreground">{message.text}</p>
      </div>
    </motion.div>
  );
}

export function TypingIndicator() {
  return (
    <div className="flex items-center gap-2.5" role="status">
      <LogoMark className="size-6 shrink-0" />
      <span className="inline-flex h-9 items-center gap-1 rounded-2xl rounded-tl-md border border-border bg-card px-3.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 animate-pulse-dot rounded-full bg-ink-500"
            style={{ animationDelay: `${i * 0.15}s` }}
            aria-hidden
          />
        ))}
        <span className="sr-only">Assistant is responding…</span>
      </span>
    </div>
  );
}
