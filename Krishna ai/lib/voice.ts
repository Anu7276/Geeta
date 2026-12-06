"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceLanguage = "en" | "hi";

export interface VoiceTimings {
  t_first_token: number | null;
  t_first_sentence: number | null;
  t_tts_server: number | null;
  t_tts_rtt: number | null;
  t_audio_start: number | null;
}

export interface VoiceProvider {
  speak(text: string, language: VoiceLanguage): Promise<void>;
  stop(): void;
  unlock(): void;
  isSpeaking: boolean;
  isPreparing: boolean;
  amplitude: number;
  voiceUnavailable: boolean;
  clearUnavailable(): void;
  timings: VoiceTimings | null;
  startStreamSession(language: VoiceLanguage, sendStartMs?: number): void;
  markFirstToken(): void;
  pushStreamText(fullText: string): void;
  finishStreamSession(fullText: string, cancelled?: boolean): void;
}

const MAX_CACHE_ENTRIES = 60;
const MAX_IN_FLIGHT = 2;
const FIRST_SENTENCE_SOFT_WARN_MS = 6000;

function cleanSpeechChunk(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\*\*|__|`/g, "")
    .replace(/^[ \t]*#{1,6}[ \t]*/gm, "")
    .replace(/^[ \t]*\d+[.)][ \t]+/gm, "")
    .replace(/^[ \t]*[-*•][ \t]+/gm, "")
    .replace(/[“”"'()[\]{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts ready-to-speak chunks from a growing stream buffer.
 * Makes sentence 1 short: if > 120 chars without terminal punctuation,
 * splits at the first comma or em-dash after ~60 chars.
 */
export function extractStreamingChunks(
  rawText: string,
  alreadyConsumedChars: number,
  isFirstChunk: boolean,
  isFinal: boolean
): { chunks: string[]; nextConsumedChars: number } {
  const remaining = rawText.slice(alreadyConsumedChars);
  if (!remaining) {
    return { chunks: [], nextConsumedChars: alreadyConsumedChars };
  }

  const chunks: string[] = [];
  let cursor = 0;
  let first = isFirstChunk;

  while (cursor < remaining.length) {
    const slice = remaining.slice(cursor);
    const termMatch = /[.!?।\n]/.exec(slice);

    if (termMatch && termMatch.index !== undefined) {
      const endIdx = termMatch.index + 1;
      // If first chunk is > 100 chars before terminator, split at comma or em-dash after ~45 chars
      if (first && endIdx > 100) {
        const commaMatch = /[,—]/.exec(slice.slice(45, endIdx));
        if (commaMatch && commaMatch.index !== undefined) {
          const splitEnd = 45 + commaMatch.index + 1;
          const cleaned = cleanSpeechChunk(slice.slice(0, splitEnd));
          if (cleaned.length > 1) chunks.push(cleaned);
          cursor += splitEnd;
          first = false;
          continue;
        }
      }

      const cleaned = cleanSpeechChunk(slice.slice(0, endIdx));
      if (cleaned.length > 1) chunks.push(cleaned);
      cursor += endIdx;
      first = false;
      continue;
    }

    // No terminator yet: if this is the very first chunk and > 100 chars, split early on comma/em-dash
    if (first && slice.length > 100) {
      const commaMatch = /[,—]/.exec(slice.slice(45));
      if (commaMatch && commaMatch.index !== undefined) {
        const splitEnd = 45 + commaMatch.index + 1;
        const cleaned = cleanSpeechChunk(slice.slice(0, splitEnd));
        if (cleaned.length > 1) chunks.push(cleaned);
        cursor += splitEnd;
        first = false;
        continue;
      }
    }

    if (isFinal) {
      const cleaned = cleanSpeechChunk(slice);
      if (cleaned.length > 1) chunks.push(cleaned.slice(0, 750));
      cursor = remaining.length;
    }
    break;
  }

  return {
    chunks,
    nextConsumedChars: alreadyConsumedChars + cursor,
  };
}

interface QueueItem {
  index: number;
  text: string;
  promise: Promise<{ buf: ArrayBuffer; serverMs: number | null; rttMs: number; delayed: boolean } | null> | null;
}

function assignItemPromise(
  item: QueueItem,
  promise: QueueItem["promise"]
): void {
  item.promise = promise;
}

/**
 * Gemini TTS + Web Audio API voice hook with early streaming sentence detection
 * and 2-in-flight parallel prefetching. Never uses browser speechSynthesis.
 */
export function useVoice(): VoiceProvider {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [amplitude, setAmplitude] = useState(0);
  const [voiceUnavailable, setVoiceUnavailable] = useState(false);
  const [timings, setTimings] = useState<VoiceTimings | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionIdRef = useRef(0);
  const cacheRef = useRef<Map<string, ArrayBuffer>>(new Map());

  // Streaming session refs
  const streamLangRef = useRef<VoiceLanguage>("en");
  const streamConsumedRef = useRef(0);
  const streamEndedRef = useRef(false);
  const queueRef = useRef<QueueItem[]>([]);
  const inFlightRef = useRef(0);
  const delayedCountRef = useRef(0);
  const cancelledVoiceRef = useRef(false);
  const playbackLoopRunningRef = useRef(false);
  const notifyNewItemRef = useRef<(() => void) | null>(null);
  const pumpRef = useRef<((sessionId: number, signal: AbortSignal) => void) | null>(null);

  // Timing refs
  const sendStartMsRef = useRef(0);
  const timingRef = useRef<VoiceTimings>({
    t_first_token: null,
    t_first_sentence: null,
    t_tts_server: null,
    t_tts_rtt: null,
    t_audio_start: null,
  });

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
      void ctx.resume().catch(() => {});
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
      setAmplitude(Math.min(1, rms * 3.2));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopMeter]);

  const stop = useCallback(() => {
    sessionIdRef.current += 1;
    cancelledVoiceRef.current = true;
    streamEndedRef.current = true;
    queueRef.current = [];
    inFlightRef.current = 0;
    delayedCountRef.current = 0;
    playbackLoopRunningRef.current = false;

    if (notifyNewItemRef.current) {
      notifyNewItemRef.current();
      notifyNewItemRef.current = null;
    }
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
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
    stopMeter();
    setIsPreparing(false);
    setIsSpeaking(false);
  }, [stopMeter]);

  const clearUnavailable = useCallback(() => {
    setVoiceUnavailable(false);
  }, []);

  const fetchChunkAudio = useCallback(
    async (
      text: string,
      language: VoiceLanguage,
      signal: AbortSignal,
      isFirstSentence: boolean
    ): Promise<{
      buf: ArrayBuffer;
      serverMs: number | null;
      rttMs: number;
      delayed: boolean;
    } | null> => {
      const cacheKey = `${language}:${text}`;
      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        return { buf: cached.slice(0), serverMs: 0, rttMs: 0, delayed: false };
      }

      const t0 = performance.now();
      let warnTimer: ReturnType<typeof setTimeout> | null = null;
      let delayed = false;

      if (isFirstSentence) {
        warnTimer = setTimeout(() => {
          delayed = true;
          if (process.env.NODE_ENV !== "production") {
            console.warn(
              "[voice] Sentence 1 TTS exceeded 6s; falling back to browser speechSynthesis."
            );
          }
        }, FIRST_SENTENCE_SOFT_WARN_MS);
      }

      const timeoutCtrl = new AbortController();
      const onParentAbort = () => timeoutCtrl.abort();
      signal.addEventListener("abort", onParentAbort, { once: true });
      const fetchTimeout = setTimeout(
        () => timeoutCtrl.abort(),
        FIRST_SENTENCE_SOFT_WARN_MS
      );

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, language }),
          signal: timeoutCtrl.signal,
        });

        const rttMs = Math.round(performance.now() - t0);
        if (rttMs > FIRST_SENTENCE_SOFT_WARN_MS) {
          delayed = true;
        }

        if (!res.ok) {
          return null;
        }

        const serverHeader = res.headers.get("x-tts-server-ms");
        const serverMs = serverHeader ? Number(serverHeader) : null;
        const buf = await res.arrayBuffer();

        if (cacheRef.current.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = cacheRef.current.keys().next().value;
          if (oldestKey !== undefined) cacheRef.current.delete(oldestKey);
        }
        cacheRef.current.set(cacheKey, buf.slice(0));

        return { buf, serverMs, rttMs, delayed };
      } catch {
        return null;
      } finally {
        clearTimeout(fetchTimeout);
        signal.removeEventListener("abort", onParentAbort);
        if (warnTimer) clearTimeout(warnTimer);
      }
    },
    []
  );

  const pumpPrefetch = useCallback(
    (sessionId: number, signal: AbortSignal) => {
      if (sessionIdRef.current !== sessionId || cancelledVoiceRef.current) {
        return;
      }
      for (const item of queueRef.current) {
        if (inFlightRef.current >= MAX_IN_FLIGHT) break;
        if (item.promise !== null) continue;

        inFlightRef.current += 1;
        const isFirst = item.index === 0;
        const p = fetchChunkAudio(
          item.text,
          streamLangRef.current,
          signal,
          isFirst
        ).finally(() => {
          inFlightRef.current = Math.max(0, inFlightRef.current - 1);
          pumpRef.current?.(sessionId, signal);
        });
        assignItemPromise(item, p);
      }
    },
    [fetchChunkAudio]
  );

  useEffect(() => {
    pumpRef.current = pumpPrefetch;
  }, [pumpPrefetch]);

  const speakWithSpeechSynthesis = useCallback(
    (
      text: string,
      language: VoiceLanguage,
      sessionId: number
    ): Promise<boolean> => {
      return new Promise((resolve) => {
        if (
          typeof window === "undefined" ||
          !("speechSynthesis" in window) ||
          sessionIdRef.current !== sessionId ||
          cancelledVoiceRef.current
        ) {
          resolve(false);
          return;
        }
        try {
          const synth = window.speechSynthesis;
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = language === "hi" ? "hi-IN" : "en-IN";
          utterance.rate = 0.95;
          const voices = synth.getVoices();
          const preferred = voices.find((v) =>
            language === "hi"
              ? v.lang.toLowerCase().startsWith("hi")
              : v.lang.toLowerCase().startsWith("en-in") ||
                v.lang.toLowerCase().startsWith("en")
          );
          if (preferred) utterance.voice = preferred;
          utterance.onend = () => resolve(true);
          utterance.onerror = () => resolve(false);
          synth.speak(utterance);
        } catch {
          resolve(false);
        }
      });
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
          if (sourceRef.current === src) sourceRef.current = null;
          resolve();
        };

        src.start(0);
      });
    },
    []
  );

  const runPlaybackLoop = useCallback(
    async (sessionId: number, signal: AbortSignal) => {
      if (playbackLoopRunningRef.current) return;
      playbackLoopRunningRef.current = true;

      const ctx = ensureAudioGraph();
      if (!ctx) {
        setVoiceUnavailable(true);
        setIsPreparing(false);
        playbackLoopRunningRef.current = false;
        return;
      }
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }

      let cursorIdx = 0;

      try {
        while (sessionIdRef.current === sessionId && !cancelledVoiceRef.current) {
          const item = queueRef.current[cursorIdx];
          if (!item) {
            if (streamEndedRef.current) break;
            await new Promise<void>((resolve) => {
              notifyNewItemRef.current = resolve;
            });
            notifyNewItemRef.current = null;
            continue;
          }

          pumpPrefetch(sessionId, signal);
          const result = await item.promise;
          if (sessionIdRef.current !== sessionId || cancelledVoiceRef.current) {
            break;
          }

          if (!result) {
            if (cursorIdx === 0) {
              setIsPreparing(false);
              setIsSpeaking(true);
            }
            const spokeFallback = await speakWithSpeechSynthesis(
              item.text,
              streamLangRef.current,
              sessionId
            );
            if (!spokeFallback && cursorIdx === 0) {
              setVoiceUnavailable(true);
            }
            cursorIdx += 1;
            continue;
          }

          if (result.delayed) {
            delayedCountRef.current += 1;
            if (delayedCountRef.current > 2) {
              if (process.env.NODE_ENV !== "production") {
                console.warn("[voice] >2 sentences delayed (>6s); stopping voice for this reply.");
              }
              break;
            }
          }

          if (cursorIdx === 0) {
            timingRef.current.t_tts_server = result.serverMs;
            timingRef.current.t_tts_rtt = result.rttMs;
          }

          const decoded = await ctx.decodeAudioData(result.buf);
          if (sessionIdRef.current !== sessionId || cancelledVoiceRef.current) {
            break;
          }

          if (cursorIdx > 0) {
            // Brief 80ms pause between sentences so speech does not sound clipped
            await new Promise((r) => setTimeout(r, 80));
            if (sessionIdRef.current !== sessionId || cancelledVoiceRef.current) {
              break;
            }
          }

          if (cursorIdx === 0) {
            setIsPreparing(false);
            setIsSpeaking(true);
            startMeter();
            const audioStartMs = Math.round(
              performance.now() - sendStartMsRef.current
            );
            timingRef.current.t_audio_start = audioStartMs;
            const snapshot = { ...timingRef.current };
            setTimings(snapshot);
            if (process.env.NODE_ENV !== "production") {
              console.info("[voice-timing]", snapshot);
            }
          }

          await playBuffer(decoded, sessionId);
          cursorIdx += 1;
        }
      } catch {
        if (sessionIdRef.current === sessionId) {
          setVoiceUnavailable(true);
        }
      } finally {
        if (sessionIdRef.current === sessionId) {
          stopMeter();
          setIsPreparing(false);
          setIsSpeaking(false);
          playbackLoopRunningRef.current = false;
        }
      }
    },
    [
      ensureAudioGraph,
      playBuffer,
      pumpPrefetch,
      speakWithSpeechSynthesis,
      startMeter,
      stopMeter,
    ]
  );

  const startStreamSession = useCallback(
    (language: VoiceLanguage, sendStartMs?: number) => {
      stop();
      const sessionId = sessionIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      streamLangRef.current = language;
      streamConsumedRef.current = 0;
      streamEndedRef.current = false;
      cancelledVoiceRef.current = false;
      queueRef.current = [];
      inFlightRef.current = 0;
      delayedCountRef.current = 0;

      sendStartMsRef.current = sendStartMs ?? performance.now();
      timingRef.current = {
        t_first_token: null,
        t_first_sentence: null,
        t_tts_server: null,
        t_tts_rtt: null,
        t_audio_start: null,
      };
      setTimings(null);
      setIsPreparing(true);

      void runPlaybackLoop(sessionId, controller.signal);
    },
    [runPlaybackLoop, stop]
  );

  const markFirstToken = useCallback(() => {
    if (timingRef.current.t_first_token === null) {
      timingRef.current.t_first_token = Math.round(
        performance.now() - sendStartMsRef.current
      );
    }
  }, []);

  const pushStreamText = useCallback(
    (fullText: string) => {
      if (cancelledVoiceRef.current || streamEndedRef.current) return;
      const isFirst = queueRef.current.length === 0;
      const { chunks, nextConsumedChars } = extractStreamingChunks(
        fullText,
        streamConsumedRef.current,
        isFirst,
        false
      );
      if (chunks.length === 0) return;

      streamConsumedRef.current = nextConsumedChars;
      if (timingRef.current.t_first_sentence === null) {
        timingRef.current.t_first_sentence = Math.round(
          performance.now() - sendStartMsRef.current
        );
      }

      for (const chunk of chunks) {
        queueRef.current.push({
          index: queueRef.current.length,
          text: chunk,
          promise: null,
        });
      }

      if (abortRef.current) {
        pumpPrefetch(sessionIdRef.current, abortRef.current.signal);
      }
      if (notifyNewItemRef.current) {
        notifyNewItemRef.current();
      }
    },
    [pumpPrefetch]
  );

  const finishStreamSession = useCallback(
    (fullText: string, cancelled = false) => {
      if (cancelled || cancelledVoiceRef.current) {
        stop();
        return;
      }

      const isFirst = queueRef.current.length === 0;
      const { chunks, nextConsumedChars } = extractStreamingChunks(
        fullText,
        streamConsumedRef.current,
        isFirst,
        true
      );
      streamConsumedRef.current = nextConsumedChars;

      if (chunks.length > 0) {
        if (timingRef.current.t_first_sentence === null) {
          timingRef.current.t_first_sentence = Math.round(
            performance.now() - sendStartMsRef.current
          );
        }
        for (const chunk of chunks) {
          queueRef.current.push({
            index: queueRef.current.length,
            text: chunk,
            promise: null,
          });
        }
      }

      streamEndedRef.current = true;
      if (abortRef.current) {
        pumpPrefetch(sessionIdRef.current, abortRef.current.signal);
      }
      if (notifyNewItemRef.current) {
        notifyNewItemRef.current();
      }
    },
    [pumpPrefetch, stop]
  );

  const speak = useCallback(
    async (text: string, language: VoiceLanguage): Promise<void> => {
      const startMs = performance.now();
      startStreamSession(language, startMs);
      timingRef.current.t_first_token = 0;
      finishStreamSession(text, false);
    },
    [finishStreamSession, startStreamSession]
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
    isPreparing,
    amplitude,
    voiceUnavailable,
    clearUnavailable,
    timings,
    startStreamSession,
    markFirstToken,
    pushStreamText,
    finishStreamSession,
  };
}
