"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Voice input for the chat composer.
 *
 * - "server": records with MediaRecorder and uploads to /api/transcribe
 *   (Groq Whisper). Works in all modern browsers; the API key stays server-side.
 * - "browser": the browser's own SpeechRecognition (Chrome, Edge, Safari),
 *   used when the server has no transcription key. Shows words live.
 * - "none": no microphone support → the mic button is hidden.
 *
 * Transcripts are handled exactly like typed messages; voice can never book.
 */

export type VoiceMode = "server" | "browser" | "none";
export type VoiceState = "idle" | "starting" | "recording" | "transcribing";

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function speechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function canRecord(): boolean {
  return typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/** Meter level (0–1) below which a whole recording counts as silence. */
export const SILENCE_LEVEL = 0.05;

const MIME_PREFERENCE = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];

export function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return undefined;
  return MIME_PREFERENCE.find((t) => MediaRecorder.isTypeSupported(t));
}

export function micErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError" || name === "not-allowed" || name === "service-not-allowed") {
    return "Microphone access is blocked. Allow it in your browser’s site settings, then try again.";
  }
  if (name === "NotFoundError" || name === "audio-capture") return "No microphone was found.";
  if (name === "no-speech") return "I didn’t catch that — please try again.";
  if (name === "network") return "Voice recognition needs a network connection.";
  return "Voice input isn’t working right now. You can type your request instead.";
}

interface Options {
  onTranscript: (text: string) => void;
  onInterim?: (text: string) => void;
  onError: (message: string) => void;
  maxSeconds?: number;
  /** Skip the server probe (tests). */
  probe?: boolean;
}

export function useVoiceInput({ onTranscript, onInterim, onError, maxSeconds = 60, probe = true }: Options) {
  const [mode, setMode] = useState<VoiceMode>("none");
  const [state, setState] = useState<VoiceState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);

  const cbs = useRef({ onTranscript, onInterim, onError });
  useEffect(() => {
    cbs.current = { onTranscript, onInterim, onError };
  });

  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const cancelled = useRef(false);
  const timers = useRef<{ tick?: ReturnType<typeof setInterval>; raf?: number; audio?: AudioContext }>({});
  const startedAt = useRef(0);
  // Loudest level seen while recording; -1 means no meter was available.
  const peak = useRef(-1);
  const upload = useRef<AbortController | null>(null);

  // Decide the mode: server transcription if configured, else the browser's recognizer.
  useEffect(() => {
    const fallback: VoiceMode = speechRecognitionCtor() ? "browser" : "none";
    if (!probe) {
      const t = setTimeout(() => setMode(canRecord() ? "server" : fallback), 0);
      return () => clearTimeout(t);
    }
    const controller = new AbortController();
    fetch("/api/transcribe", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : { available: false }))
      .then((d: { available?: boolean }) => setMode(d.available && canRecord() ? "server" : fallback))
      .catch(() => {
        if (!controller.signal.aborted) setMode(fallback);
      });
    return () => controller.abort();
  }, [probe]);

  const cleanup = useCallback(() => {
    const t = timers.current;
    if (t.tick) clearInterval(t.tick);
    if (t.raf) cancelAnimationFrame(t.raf);
    t.audio?.close().catch(() => {});
    timers.current = {};
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    recorder.current = null;
    recognition.current = null;
    setLevel(0);
  }, []);

  const transcribe = useCallback(async (blob: Blob) => {
    setState("transcribing");
    const controller = new AbortController();
    upload.current = controller;
    try {
      const form = new FormData();
      form.append("audio", blob, "voice");
      const res = await fetch("/api/transcribe", { method: "POST", body: form, signal: controller.signal });
      const body = (await res.json().catch(() => ({}))) as { text?: string; error?: { message?: string } };
      if (!res.ok || !body.text) throw new Error(body.error?.message ?? "I didn’t catch that — please try again.");
      cbs.current.onTranscript(body.text);
    } catch (err) {
      if (!controller.signal.aborted) cbs.current.onError(err instanceof Error ? err.message : "Transcription failed.");
    } finally {
      upload.current = null;
      setState("idle");
    }
  }, []);

  const stop = useCallback(() => {
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
    else if (recognition.current) recognition.current.stop();
  }, []);

  const cancel = useCallback(() => {
    cancelled.current = true;
    upload.current?.abort();
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
    else if (recognition.current) recognition.current.abort();
    cleanup();
    setState("idle");
  }, [cleanup]);

  const startTimer = useCallback(() => {
    startedAt.current = Date.now();
    setSeconds(0);
    timers.current.tick = setInterval(() => {
      const s = (Date.now() - startedAt.current) / 1000;
      setSeconds(Math.floor(s));
      if (s >= maxSeconds) stop();
    }, 250);
  }, [maxSeconds, stop]);

  const meter = useCallback((media: MediaStream) => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    try {
      const audio = new Ctx();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      audio.createMediaStreamSource(media).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let last = 0;
      peak.current = 0;
      const loop = (now: number) => {
        analyser.getByteTimeDomainData(data);
        if (now - last > 80) {
          let sum = 0;
          for (const v of data) sum += ((v - 128) / 128) ** 2;
          const lvl = Math.min(1, Math.sqrt(sum / data.length) * 4);
          peak.current = Math.max(peak.current, lvl);
          setLevel(lvl);
          last = now;
        }
        timers.current.raf = requestAnimationFrame(loop);
      };
      timers.current.audio = audio;
      timers.current.raf = requestAnimationFrame(loop);
    } catch {
      /* the level meter is decorative feedback; recording works without it */
    }
  }, []);

  const start = useCallback(async () => {
    if (state !== "idle" || mode === "none") return;
    cancelled.current = false;
    peak.current = -1;
    setState("starting");

    if (mode === "browser") {
      const Ctor = speechRecognitionCtor();
      if (!Ctor) {
        setState("idle");
        return;
      }
      const rec = new Ctor();
      rec.lang = navigator.language || "en-GB";
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      let finalText = "";
      let failed = false;
      rec.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalText += r[0].transcript;
          else interim += r[0].transcript;
        }
        cbs.current.onInterim?.((finalText + interim).trim());
      };
      rec.onerror = (e) => {
        failed = true;
        if (e.error !== "aborted") cbs.current.onError(micErrorMessage({ name: e.error }));
      };
      rec.onend = () => {
        cleanup();
        setState("idle");
        if (cancelled.current || failed) return;
        const text = finalText.trim();
        if (text) cbs.current.onTranscript(text);
        else cbs.current.onError("I didn’t catch that — please try again.");
      };
      recognition.current = rec;
      try {
        rec.start();
        setState("recording");
        startTimer();
      } catch (err) {
        cleanup();
        setState("idle");
        cbs.current.onError(micErrorMessage(err));
      }
      return;
    }

    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = media;
      const mimeType = pickMimeType();
      const rec = new MediaRecorder(media, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        const duration = (Date.now() - startedAt.current) / 1000;
        const type = rec.mimeType || mimeType || "audio/webm";
        cleanup();
        if (cancelled.current) {
          setState("idle");
          return;
        }
        if (duration < 0.6 || chunks.length === 0) {
          setState("idle");
          cbs.current.onError("That was too short — hold the mic a little longer.");
          return;
        }
        // Silent recordings are not uploaded (Whisper would invent text for them).
        if (peak.current >= 0 && peak.current < SILENCE_LEVEL) {
          setState("idle");
          cbs.current.onError("I didn’t hear anything — check that the right microphone is selected and try again.");
          return;
        }
        void transcribe(new Blob(chunks, { type }));
      };
      recorder.current = rec;
      rec.start(250);
      setState("recording");
      startTimer();
      meter(media);
    } catch (err) {
      cleanup();
      setState("idle");
      cbs.current.onError(micErrorMessage(err));
    }
  }, [state, mode, cleanup, startTimer, meter, transcribe]);

  // Never leave the microphone on after the panel unmounts.
  useEffect(
    () => () => {
      cancelled.current = true;
      upload.current?.abort();
      if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
      recognition.current?.abort();
      cleanup();
    },
    [cleanup],
  );

  return { mode, state, seconds, level, maxSeconds, start, stop, cancel };
}
