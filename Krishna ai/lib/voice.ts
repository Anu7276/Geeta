"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceLanguage = "en" | "hi";

export interface VoiceProvider {
  speak(text: string, language: VoiceLanguage): Promise<void>;
  stop(): void;
  isSpeaking: boolean;
}

/**
 * Custom voice hook for Krishna AI.
 * Intentionally avoids browser `window.speechSynthesis` so Krishna's voice
 * remains calm and consistent once a dedicated neural TTS provider is wired in.
 */
export function useVoice(): VoiceProvider {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolverRef = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (resolverRef.current) {
      resolverRef.current();
      resolverRef.current = null;
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string, _language: VoiceLanguage): Promise<void> => {
      // TODO: Plug in custom Krishna voice provider (e.g. ElevenLabs / Sarvam / Azure)
      void _language;
      stop();

      const trimmed = text.trim();
      if (!trimmed) {
        return Promise.resolve();
      }

      setIsSpeaking(true);

      // Clean simulated speaking window for avatar pulse without browser TTS.
      const simulatedDurationMs = Math.min(Math.max(trimmed.length * 16, 700), 2400);

      return new Promise<void>((resolve) => {
        resolverRef.current = resolve;
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          resolverRef.current = null;
          setIsSpeaking(false);
          resolve();
        }, simulatedDurationMs);
      });
    },
    [stop]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      if (resolverRef.current) {
        resolverRef.current();
      }
    };
  }, []);

  return {
    speak,
    stop,
    isSpeaking,
  };
}
