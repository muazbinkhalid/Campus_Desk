"use client";

import { createContext, useContext } from "react";

/** Actions and state that chat cards need, provided by ChatPanel (avoids prop drilling). */
export interface ChatActions {
  /** Latest request version; cards issued for older versions are stale. */
  currentVersion: number;
  reviewingRoomId: string | null;
  review: (roomId: string) => void;
  confirmingId: string | null;
  confirmErrors: Record<string, string>;
  confirm: (messageId: string, offerId: string, idempotencyKey: string) => void;
  speech: {
    supported: boolean;
    speakingId: string | null;
    toggle: (id: string, text: string) => void;
  };
}

export const ChatActionsContext = createContext<ChatActions | null>(null);

export function useChatActions(): ChatActions {
  const ctx = useContext(ChatActionsContext);
  if (!ctx) throw new Error("useChatActions must be used inside ChatPanel");
  return ctx;
}
