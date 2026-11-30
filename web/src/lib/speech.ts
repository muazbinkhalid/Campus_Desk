"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Text-to-speech via the browser's built-in Web Speech API (speechSynthesis).
 * Runs entirely on the device: no API key, no network call, no cost.
 * Components hide their speech controls when the browser lacks support.
 */

const noopSubscribe = () => () => {};

export function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance !== "undefined";
}

/** Prefer natural-sounding English voices when the platform offers them. */
export function pickVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const english = voices.filter((v) => v.lang?.toLowerCase().startsWith("en"));
  const preferred = /natural|neural|google|samantha|daniel|serena|aria|jenny/i;
  return english.find((v) => preferred.test(v.name)) ?? english.find((v) => v.default) ?? english[0];
}

const AUTO_KEY = "campusdesk.autoSpeak";
const autoListeners = new Set<() => void>();

function readAuto(): boolean {
  try {
    return window.localStorage.getItem(AUTO_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeAuto(cb: () => void) {
  autoListeners.add(cb);
  return () => autoListeners.delete(cb);
}

function writeAuto(on: boolean) {
  try {
    window.localStorage.setItem(AUTO_KEY, on ? "1" : "0");
  } catch {
    /* storage unavailable: preference lasts for this page only */
  }
  autoListeners.forEach((cb) => cb());
}

export function useSpeech() {
  const supported = useSyncExternalStore(noopSubscribe, speechSupported, () => false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const autoSpeak = useSyncExternalStore(subscribeAuto, readAuto, () => false) && supported;
  const current = useRef<SpeechSynthesisUtterance | null>(null);

  const stop = useCallback(() => {
    if (!speechSupported()) return;
    current.current = null;
    window.speechSynthesis.cancel();
    setSpeakingId(null);
  }, []);

  const speak = useCallback((id: string, text: string) => {
    if (!speechSupported() || !text.trim()) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    const voice = pickVoice(synth.getVoices());
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = "en-GB";
    }
    utterance.rate = 1;
    utterance.pitch = 1;
    const done = () => {
      if (current.current === utterance) {
        current.current = null;
        setSpeakingId(null);
      }
    };
    utterance.onend = done;
    utterance.onerror = done;
    current.current = utterance;
    setSpeakingId(id);
    synth.speak(utterance);
  }, []);

  const setAutoSpeak = useCallback(
    (on: boolean) => {
      writeAuto(on);
      if (!on) stop();
    },
    [stop],
  );

  // Never keep talking after the panel unmounts.
  useEffect(() => () => stop(), [stop]);

  return { supported, speakingId, speak, stop, autoSpeak, setAutoSpeak };
}
