"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceLanguage = "en" | "hi";

export interface VoiceProvider {
  speak(text: string, language: VoiceLanguage): Promise<void>;
  stop(): void;
  unlock(): void;
  isSpeaking: boolean;
  amplitude: number;
  voiceUnavailable: boolean;
  clearUnavailable(): void;
}

const MAX_CACHE_ENTRIES = 60;

export function prepareTextForSpeech(raw: string): string[] {
  const cleaned = raw
    .replace(/\\n/g, "\n")
    .replace(/\*\*|__|`/g, "")
    .replace(/^[ \t]*#{1,6}[ \t]*/gm, "")
    .replace(/^[ \t]*\d+[.)][ \t]+/gm, "")
    .replace(/^[ \t]*[-*•][ \t]+/gm, "")
    .replace(/[“”"'()[\]{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return [];

  // Split on English (. ! ?) and Hindi (।) sentence endings
  const parts = cleaned
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);

  if (parts.length === 0) return [cleaned.slice(0, 750)];
  if (cleaned.length <= 450) return [cleaned];

  // Keep sentence 1 short for fast first-audio playback, and group the rest
  // into <= 750 char chunks so we don't burn free-tier TTS RPM on tiny sentences.
  const chunks: string[] = [parts[0].slice(0, 750)];
  let current = "";
  for (let i = 1; i < parts.length; i += 1) {
    const part = parts[i].slice(0, 750);
    if (!current) {
      current = part;
    } else if (current.length + 1 + part.length <= 750) {
      current = `${current} ${part}`;
    } else {
      chunks.push(current);
      current = part;
    }
  }
  if (current) {
    chunks.push(current);
  }
  return chunks;
}

/**
 * Gemini TTS + Web Audio API voice hook for Krishna AI.
 * Keeps the VoiceProvider interface so a custom voice provider can replace it later.
 * Intentionally never uses browser window.speechSynthesis.
 */
export function useVoice(): VoiceProvider {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [amplitude, setAmplitude] = useState(0);
  const [voiceUnavailable, setVoiceUnavailable] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionIdRef = useRef(0);
  const cacheRef = useRef<Map<string, ArrayBuffer>>(new Map());

  const ensureAudioGraph = useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioCtxRef.current) {
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
    }

    return audioCtxRef.current;
  }, []);

  const unlock = useCallback(() => {
    const ctx = ensureAudioGraph();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // Ignore resume errors before user gesture
      });
    }
  }, [ensureAudioGraph]);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setAmplitude(0);
  }, []);

  const startMeter = useCallback(() => {
    stopMeter();
    const analyser = analyserRef.current;
    if (!analyser) return;

    const data = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const centered = (data[i] - 128) / 128;
        sum += centered * centered;
      }
      const rms = Math.sqrt(sum / data.length);
      const normalized = Math.min(1, rms * 3.2);
      setAmplitude(normalized);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopMeter]);

  const stop = useCallback(() => {
    sessionIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.onended = null;
        sourceRef.current.stop();
        sourceRef.current.disconnect();
      } catch {
        // Already stopped
      }
      sourceRef.current = null;
    }
    stopMeter();
    setIsSpeaking(false);
  }, [stopMeter]);

  const clearUnavailable = useCallback(() => {
    setVoiceUnavailable(false);
  }, []);

  const fetchSentenceAudio = useCallback(
    async (
      sentence: string,
      language: VoiceLanguage,
      signal: AbortSignal
    ): Promise<ArrayBuffer | null> => {
      const cacheKey = `${language}:${sentence}`;
      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        return cached.slice(0);
      }

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: sentence, language }),
          signal,
        });

        if (!res.ok) {
          return null;
        }

        const buf = await res.arrayBuffer();
        if (cacheRef.current.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = cacheRef.current.keys().next().value;
          if (oldestKey !== undefined) {
            cacheRef.current.delete(oldestKey);
          }
        }
        cacheRef.current.set(cacheKey, buf.slice(0));
        return buf;
      } catch {
        return null;
      }
    },
    []
  );

  const playBuffer = useCallback(
    (audioBuf: AudioBuffer, sessionId: number): Promise<void> => {
      return new Promise((resolve) => {
        if (sessionIdRef.current !== sessionId) {
          resolve();
          return;
        }
        const ctx = audioCtxRef.current;
        const analyser = analyserRef.current;
        if (!ctx || !analyser) {
          resolve();
          return;
        }

        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(analyser);
        sourceRef.current = src;

        src.onended = () => {
          if (sourceRef.current === src) {
            sourceRef.current = null;
          }
          resolve();
        };

        src.start(0);
      });
    },
    []
  );

  const speak = useCallback(
    async (text: string, language: VoiceLanguage): Promise<void> => {
      stop();
      const sentences = prepareTextForSpeech(text);
      if (sentences.length === 0) return;

      const ctx = ensureAudioGraph();
      if (!ctx) {
        setVoiceUnavailable(true);
        return;
      }
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }

      const sessionId = sessionIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      setIsSpeaking(true);
      startMeter();

      try {
        // Request chunk 1 immediately
        let nextPromise: Promise<ArrayBuffer | null> | null = fetchSentenceAudio(
          sentences[0],
          language,
          controller.signal
        );

        for (let i = 0; i < sentences.length; i += 1) {
          if (sessionIdRef.current !== sessionId || !nextPromise) break;

          const currentRaw = await nextPromise;
          if (sessionIdRef.current !== sessionId) break;
          if (!currentRaw) {
            setVoiceUnavailable(true);
            break;
          }

          // Prefetch next chunk while current chunk plays
          nextPromise =
            i + 1 < sentences.length
              ? fetchSentenceAudio(
                  sentences[i + 1],
                  language,
                  controller.signal
                )
              : null;

          const decoded = await ctx.decodeAudioData(currentRaw);
          if (sessionIdRef.current !== sessionId) break;

          await playBuffer(decoded, sessionId);
        }
      } catch {
        if (sessionIdRef.current === sessionId) {
          setVoiceUnavailable(true);
        }
      } finally {
        if (sessionIdRef.current === sessionId) {
          stopMeter();
          setIsSpeaking(false);
          if (abortRef.current === controller) {
            abortRef.current = null;
          }
        }
      }
    },
    [ensureAudioGraph, fetchSentenceAudio, playBuffer, startMeter, stop, stopMeter]
  );

  useEffect(() => {
    return () => {
      stop();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [stop]);

  return {
    speak,
    stop,
    unlock,
    isSpeaking,
    amplitude,
    voiceUnavailable,
    clearUnavailable,
  };
}
