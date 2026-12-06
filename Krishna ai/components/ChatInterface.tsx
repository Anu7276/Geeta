"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Check, Copy, Send, Square, Trash2, User, Volume2, VolumeX, X } from "lucide-react";
import { useVoice } from "@/lib/voice";
import {
  extractVerseKeysFromText,
  stripMarkdownFormatting,
} from "@/lib/outputSanitizer";

gsap.registerPlugin(useGSAP);

const AvatarStage = dynamic(() => import("./AvatarStage"), {
  ssr: false,
  loading: () => (
    <div className="mx-auto flex h-32 w-32 items-center justify-center sm:h-36 sm:w-36">
      <div className="h-20 w-20 animate-pulse rounded-full bg-[#14B8A6]/20 ring-1 ring-[#D4AF37]/30" />
    </div>
  ),
});

export type Language = "en" | "hi";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface UserProfile {
  name: string;
  goals: string;
  struggles: string;
}

const STORAGE_KEYS = {
  messages: "krishna_ai_messages",
  language: "krishna_ai_language",
  profile: "krishna_ai_profile",
  speakReplies: "krishna_ai_speak_replies",
} as const;

const MAX_MESSAGES = 20;
const MAX_CONTEXT_MESSAGES = 10;

function renderMessageContent(content: string) {
  const cleaned = stripMarkdownFormatting(content);
  const blocks = cleaned.split(/\n{2,}/);
  return (
    <div className="space-y-2.5 leading-relaxed">
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n").filter((l) => l.trim().length > 0);
        const isNumberedList =
          lines.length > 0 && lines.every((l) => /^\s*\d+[.)]\s+/.test(l));

        if (isNumberedList) {
          return (
            <ol key={bIdx} className="space-y-1.5 pl-1">
              {lines.map((line, lIdx) => (
                <li key={lIdx} className="whitespace-pre-wrap break-words">
                  {line.trim()}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={bIdx} className="whitespace-pre-wrap break-words">
            {block}
          </p>
        );
      })}
    </div>
  );
}

const QUICK_CHIPS: Record<Language, readonly string[]> = {
  en: [
    "I'm overthinking",
    "Exam anxiety",
    "Anger",
    "Phone addiction",
    "Motivate me",
  ],
  hi: [
    "मैं ज़्यादा सोच रहा हूँ",
    "परीक्षा की चिंता",
    "क्रोध",
    "फ़ोन की लत",
    "मुझे प्रेरित करें",
  ],
};

const COPY = {
  en: {
    subtitle: "Calm, practical wisdom",
    clearData: "Clear my data",
    confirmClear: "Confirm clear?",
    placeholder: "Share what is on your mind...",
    emptyHint: "Ask anything — about focus, worry, anger, or your next step.",
    profileTitle: "Personal Context",
    profileDesc: "Optional. Saved only in this browser.",
    nameLabel: "Your name",
    namePlaceholder: "e.g. Aarav",
    goalsLabel: "Current goals",
    goalsPlaceholder: "e.g. Stay consistent with studies",
    strugglesLabel: "What you struggle with",
    strugglesPlaceholder: "e.g. Overthinking at night",
    saveProfile: "Save",
    copied: "Copied",
    copy: "Copy",
    speakReplies: "Speak replies",
    stopVoice: "Stop",
    testVoice: "Test voice (EN + HI)",
    preparingVoice: "Krishna is preparing his voice...",
    voiceUnavailable: "Voice unavailable right now — continuing in text.",
    errorFallback: "Could not reach Krishna right now. Please try again in a moment.",
  },
  hi: {
    subtitle: "शांत, व्यावहारिक मार्गदर्शन",
    clearData: "डेटा साफ़ करें",
    confirmClear: "पुष्टि करें?",
    placeholder: "अपने मन की बात लिखें...",
    emptyHint: "मन की उलझन, चिंता, क्रोध या अपने अगले कदम के बारे में पूछें।",
    profileTitle: "व्यक्तिगत संदर्भ",
    profileDesc: "वैकल्पिक। केवल आपके ब्राउज़र में सहेजा जाता है।",
    nameLabel: "आपका नाम",
    namePlaceholder: "जैसे: आरव",
    goalsLabel: "वर्तमान लक्ष्य",
    goalsPlaceholder: "जैसे: पढ़ाई में निरंतरता बनाए रखना",
    strugglesLabel: "वर्तमान कठिनाइयाँ",
    strugglesPlaceholder: "जैसे: रात में ज़्यादा सोचना",
    saveProfile: "सहेजें",
    copied: "कॉपी हुआ",
    copy: "कॉपी",
    speakReplies: "आवाज़ में सुनें",
    stopVoice: "रोकें",
    testVoice: "आवाज़ जाँचें (EN + HI)",
    preparingVoice: "कृष्ण अपनी आवाज़ तैयार कर रहे हैं...",
    voiceUnavailable: "आवाज़ अभी उपलब्ध नहीं है — पाठ में बातचीत जारी है।",
    errorFallback: "अभी उत्तर प्राप्त नहीं हो सका। कृपया कुछ क्षण बाद पुनः प्रयास करें।",
  },
} as const;

const EMPTY_PROFILE: UserProfile = {
  name: "",
  goals: "",
  struggles: "",
};

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function ChatInterface() {
  const [hydrated, setHydrated] = useState(false);
  const [language, setLanguage] = useState<Language>("en");
  const [showLanguagePrompt, setShowLanguagePrompt] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [profile, setProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const [draftProfile, setDraftProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [voiceNoticeDismissed, setVoiceNoticeDismissed] = useState(false);

  const voice = useVoice();
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastAnimatedIdRef = useRef<string | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate from localStorage on mount
  useEffect(() => {
    let active = true;
    const frameId = requestAnimationFrame(() => {
      if (!active) return;
      try {
        const storedLang = localStorage.getItem(STORAGE_KEYS.language);
        if (storedLang === "en" || storedLang === "hi") {
          setLanguage(storedLang);
          setShowLanguagePrompt(false);
        } else {
          setShowLanguagePrompt(true);
        }

        const rawMsgs = localStorage.getItem(STORAGE_KEYS.messages);
        if (rawMsgs) {
          const parsed = JSON.parse(rawMsgs);
          if (Array.isArray(parsed)) {
            const valid = parsed
              .filter(
                (m): m is ChatMessage =>
                  m &&
                  typeof m.id === "string" &&
                  (m.role === "user" || m.role === "assistant") &&
                  typeof m.content === "string"
              )
              .slice(-MAX_MESSAGES);
            setMessages(valid);
            if (valid.length > 0) {
              lastAnimatedIdRef.current = valid[valid.length - 1].id;
            }
          }
        }

        const storedSpeak = localStorage.getItem(STORAGE_KEYS.speakReplies);
        if (storedSpeak === "true") {
          setSpeakReplies(true);
          void fetch("/api/tts-warm", { method: "POST" }).catch(() => {});
        }

        const rawProfile = localStorage.getItem(STORAGE_KEYS.profile);
        if (rawProfile) {
          const parsed = JSON.parse(rawProfile);
          if (parsed && typeof parsed === "object") {
            const loaded: UserProfile = {
              name: typeof parsed.name === "string" ? parsed.name.slice(0, 200) : "",
              goals: typeof parsed.goals === "string" ? parsed.goals.slice(0, 200) : "",
              struggles: typeof parsed.struggles === "string" ? parsed.struggles.slice(0, 200) : "",
            };
            setProfile(loaded);
            setDraftProfile(loaded);
          }
        }
      } catch {
        // Ignore malformed localStorage entries
      } finally {
        setHydrated(true);
      }
    });

    return () => {
      active = false;
      cancelAnimationFrame(frameId);
    };
  }, []);

  // Persist last 20 messages
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEYS.messages,
        JSON.stringify(messages.slice(-MAX_MESSAGES))
      );
    } catch {
      // Ignore quota errors
    }
  }, [messages, hydrated]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  // Subtle GSAP reveal on newly added messages
  useGSAP(
    () => {
      if (messages.length === 0) return;
      const latest = messages[messages.length - 1];
      if (!latest || latest.id === lastAnimatedIdRef.current) return;
      lastAnimatedIdRef.current = latest.id;

      const el = chatContainerRef.current?.querySelector(
        `[data-msg-id="${latest.id}"]`
      );
      if (el) {
        gsap.fromTo(
          el,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.32, ease: "power2.out" }
        );
      }
    },
    { scope: chatContainerRef, dependencies: [messages.length] }
  );

  // Cleanup timers and active stream on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (clearTimerRef.current) {
        clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const selectLanguage = useCallback(
    (lang: Language) => {
      voice.unlock();
      voice.stop();
      setLanguage(lang);
      setShowLanguagePrompt(false);
      try {
        localStorage.setItem(STORAGE_KEYS.language, lang);
      } catch {
        // Ignore storage errors
      }
    },
    [voice]
  );

  const toggleSpeakReplies = useCallback(() => {
    voice.unlock();
    setSpeakReplies((prev) => {
      const next = !prev;
      if (!next) {
        voice.stop();
      } else {
        voice.clearUnavailable();
        void fetch("/api/tts-warm", { method: "POST" }).catch(() => {});
      }
      try {
        localStorage.setItem(STORAGE_KEYS.speakReplies, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, [voice]);

  const handleTestVoice = useCallback(async () => {
    voice.unlock();
    voice.clearUnavailable();
    await voice.speak("Take a calm breath, my friend.", "en");
    await voice.speak("शांत होकर एक गहरी साँस लो, मेरे दोस्त।", "hi");
  }, [voice]);

  const handleSaveProfile = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const cleaned: UserProfile = {
        name: draftProfile.name.trim().slice(0, 200),
        goals: draftProfile.goals.trim().slice(0, 200),
        struggles: draftProfile.struggles.trim().slice(0, 200),
      };
      setProfile(cleaned);
      setDraftProfile(cleaned);
      setProfileOpen(false);
      try {
        localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(cleaned));
      } catch {
        // Ignore storage errors
      }
    },
    [draftProfile]
  );

  const handleClearData = useCallback(() => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
      clearTimerRef.current = setTimeout(() => setConfirmClear(false), 3200);
      return;
    }

    abortRef.current?.abort();
    voice.stop();
    setIsStreaming(false);
    setSpeakReplies(false);
    setMessages([]);
    setProfile(EMPTY_PROFILE);
    setDraftProfile(EMPTY_PROFILE);
    setProfileOpen(false);
    setErrorText(null);
    setConfirmClear(false);
    lastAnimatedIdRef.current = null;

    try {
      localStorage.removeItem(STORAGE_KEYS.messages);
      localStorage.removeItem(STORAGE_KEYS.profile);
      localStorage.removeItem(STORAGE_KEYS.language);
    } catch {
      // Ignore storage errors
    }
    setShowLanguagePrompt(true);
  }, [confirmClear, voice]);

  const handleCopy = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  }, []);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim().slice(0, 500);
      if (!text || isStreaming) return;

      setErrorText(null);
      voice.unlock();
      voice.stop();

      const userMsg: ChatMessage = { id: createId(), role: "user", content: text };
      const assistantId = createId();
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
      };

      const historyForApi = [...messages, userMsg]
        .slice(-MAX_CONTEXT_MESSAGES)
        .map(({ role, content }) => ({ role, content }));

      setMessages((prev) =>
        [...prev, userMsg, assistantPlaceholder].slice(-MAX_MESSAGES)
      );
      setInput("");
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      const cleanProfile: Partial<UserProfile> = {};
      if (profile.name.trim()) cleanProfile.name = profile.name.trim().slice(0, 200);
      if (profile.goals.trim()) cleanProfile.goals = profile.goals.trim().slice(0, 200);
      if (profile.struggles.trim()) {
        cleanProfile.struggles = profile.struggles.trim().slice(0, 200);
      }

      const usedVerses = Array.from(
        new Set(
          messages
            .filter((m) => m.role === "assistant")
            .slice(-6)
            .flatMap((m) => extractVerseKeysFromText(m.content))
        )
      );

      try {
        const sendStartMs = performance.now();
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: historyForApi,
            language,
            ...(usedVerses.length > 0 ? { usedVerses } : {}),
            ...(Object.keys(cleanProfile).length > 0 ? { profile: cleanProfile } : {}),
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          let errMsg: string = COPY[language].errorFallback;
          try {
            const errJson = await res.json();
            if (errJson && typeof errJson.error === "string") {
              errMsg = errJson.error;
            }
          } catch {
            // Keep default message
          }
          setErrorText(errMsg);
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
          setIsStreaming(false);
          return;
        }

        if (!res.body) {
          setErrorText(COPY[language].errorFallback);
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
          setIsStreaming(false);
          return;
        }

        const isCrisis = res.headers.get("x-krishna-crisis") === "true";
        const shouldSpeak = speakReplies && !isCrisis;
        if (shouldSpeak) {
          voice.startStreamSession(language, sendStartMs);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let fullText = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          if (chunk) {
            if (!fullText && shouldSpeak) {
              voice.markFirstToken();
            }
            fullText += chunk;
            if (shouldSpeak) {
              voice.pushStreamText(fullText);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: fullText } : m
              )
            );
          }
        }

        const tail = decoder.decode();
        if (tail) {
          if (!fullText && shouldSpeak) {
            voice.markFirstToken();
          }
          fullText += tail;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: fullText } : m
            )
          );
        }

        if (!fullText.trim()) {
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
          setErrorText(COPY[language].errorFallback);
          if (shouldSpeak) {
            voice.finishStreamSession("", true);
          }
        } else if (shouldSpeak) {
          voice.finishStreamSession(fullText, false);
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setErrorText(COPY[language].errorFallback);
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [isStreaming, language, messages, profile, speakReplies, voice]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const t = COPY[language];
  const hasProfileData = Boolean(
    profile.name.trim() || profile.goals.trim() || profile.struggles.trim()
  );

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#070B1A] text-[#F8F5EE]">
      {/* Subtle celestial ambient backdrop */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 40% at 50% 0%, rgba(20, 184, 166, 0.09) 0%, rgba(212, 175, 55, 0.05) 45%, transparent 75%)",
        }}
      />

      {/* First-visit language selection overlay */}
      {hydrated && showLanguagePrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B1A]/90 px-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lang-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#D4AF37]/30 bg-[#0D142B] p-7 text-center shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
            <p className="text-xs uppercase tracking-[0.22em] text-[#D4AF37]">
              Geeta Shahastrakar
            </p>
            <h2
              id="lang-modal-title"
              className="font-serif-heading mt-2 text-3xl font-semibold text-[#F8F5EE]"
            >
              Krishna
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#A8B0C4]">
              Choose your preferred language to begin.
              <br />
              बातचीत शुरू करने के लिए अपनी भाषा चुनें।
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => selectLanguage("en")}
                className="rounded-xl border border-[#D4AF37]/40 bg-[#131C38] px-4 py-3 text-sm font-medium text-[#F8F5EE] transition hover:border-[#F2CA50] hover:bg-[#131C38]/80 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
              >
                English
              </button>
              <button
                type="button"
                onClick={() => selectLanguage("hi")}
                className="rounded-xl border border-[#14B8A6]/40 bg-[#131C38] px-4 py-3 text-sm font-medium text-[#F8F5EE] transition hover:border-[#59E3D0] hover:bg-[#131C38]/80 focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/50"
              >
                हिन्दी (Hindi)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Header */}
      <header className="relative z-20 mx-auto flex w-full max-w-3xl shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <h1 className="font-serif-heading text-xl font-semibold tracking-wide text-[#F2CA50] sm:text-2xl">
            Krishna
          </h1>
          <span className="rounded-full border border-[#F2CA50]/35 bg-[#F2CA50]/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#F2CA50]">
            Beta
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {/* Speak Replies Toggle & Stop Button */}
          <button
            type="button"
            onClick={toggleSpeakReplies}
            aria-pressed={speakReplies}
            title={t.speakReplies}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${speakReplies
                ? "border-[#14B8A6]/60 bg-[#131C38] text-[#59E3D0]"
                : "border-white/10 bg-[#0D142B] text-[#A8B0C4] hover:border-white/20 hover:text-[#F8F5EE]"
              }`}
          >
            {speakReplies ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span className="hidden md:inline">{t.speakReplies}</span>
          </button>

          {voice.isSpeaking && (
            <button
              type="button"
              onClick={() => voice.stop()}
              aria-label={t.stopVoice}
              title={t.stopVoice}
              className="flex items-center gap-1 rounded-full border border-[#FF9933]/60 bg-[#FF9933]/15 px-2.5 py-1 text-xs font-medium text-[#FF9933] transition hover:bg-[#FF9933]/25"
            >
              <Square className="h-3 w-3 fill-current" />
              <span className="hidden sm:inline">{t.stopVoice}</span>
            </button>
          )}

          {/* Language Segmented Toggle */}
          <div
            className="flex items-center rounded-full border border-white/10 bg-[#0D142B] p-0.5 text-xs"
            role="group"
            aria-label="Language"
          >
            <button
              type="button"
              onClick={() => selectLanguage("hi")}
              className={`rounded-full px-2.5 py-1 font-medium transition ${language === "hi"
                  ? "bg-[#131C38] text-[#59E3D0] shadow-sm ring-1 ring-[#14B8A6]/40"
                  : "text-[#A8B0C4] hover:text-[#F8F5EE]"
                }`}
            >
              हिन्दी
            </button>
            <button
              type="button"
              onClick={() => selectLanguage("en")}
              className={`rounded-full px-2.5 py-1 font-medium transition ${language === "en"
                  ? "bg-[#131C38] text-[#F2CA50] shadow-sm ring-1 ring-[#D4AF37]/40"
                  : "text-[#A8B0C4] hover:text-[#F8F5EE]"
                }`}
            >
              English
            </button>
          </div>

          {/* Unobtrusive Profile Icon Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setDraftProfile(profile);
                setProfileOpen((prev) => !prev);
              }}
              aria-label={t.profileTitle}
              title={t.profileTitle}
              className={`relative flex h-8 w-8 items-center justify-center rounded-full border transition ${profileOpen || hasProfileData
                  ? "border-[#D4AF37]/50 bg-[#131C38] text-[#F2CA50]"
                  : "border-white/10 bg-[#0D142B] text-[#A8B0C4] hover:border-white/20 hover:text-[#F8F5EE]"
                }`}
            >
              <User className="h-4 w-4" />
              {hasProfileData && (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
              )}
            </button>

            {profileOpen && (
              <div className="absolute right-0 top-10 z-40 w-72 rounded-2xl border border-[#D4AF37]/25 bg-[#0D142B] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.65)]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-serif-heading text-base font-semibold text-[#F8F5EE]">
                      {t.profileTitle}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[#A8B0C4]">{t.profileDesc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProfileOpen(false)}
                    aria-label="Close"
                    className="rounded-lg p-1 text-[#A8B0C4] hover:bg-white/5 hover:text-[#F8F5EE]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <form onSubmit={handleSaveProfile} className="mt-3 space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#A8B0C4]">
                      {t.nameLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={draftProfile.name}
                      onChange={(e) =>
                        setDraftProfile((p) => ({ ...p, name: e.target.value }))
                      }
                      placeholder={t.namePlaceholder}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#070B1A] px-2.5 py-1.5 text-xs text-[#F8F5EE] placeholder-[#A8B0C4]/50 focus:border-[#D4AF37]/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#A8B0C4]">
                      {t.goalsLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={draftProfile.goals}
                      onChange={(e) =>
                        setDraftProfile((p) => ({ ...p, goals: e.target.value }))
                      }
                      placeholder={t.goalsPlaceholder}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#070B1A] px-2.5 py-1.5 text-xs text-[#F8F5EE] placeholder-[#A8B0C4]/50 focus:border-[#D4AF37]/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#A8B0C4]">
                      {t.strugglesLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={draftProfile.struggles}
                      onChange={(e) =>
                        setDraftProfile((p) => ({ ...p, struggles: e.target.value }))
                      }
                      placeholder={t.strugglesPlaceholder}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#070B1A] px-2.5 py-1.5 text-xs text-[#F8F5EE] placeholder-[#A8B0C4]/50 focus:border-[#D4AF37]/60 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="mt-1 w-full rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#070B1A] transition hover:bg-[#F2CA50]"
                  >
                    {t.saveProfile}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTestVoice()}
                    className="w-full rounded-lg border border-[#14B8A6]/40 bg-[#131C38] px-3 py-1.5 text-xs font-medium text-[#59E3D0] transition hover:border-[#59E3D0]"
                  >
                    {t.testVoice}
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Clear my data */}
          <button
            type="button"
            onClick={handleClearData}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${confirmClear
                ? "border-[#FF9933]/70 bg-[#FF9933]/15 text-[#FF9933]"
                : "border-white/10 bg-[#0D142B] text-[#A8B0C4] hover:border-white/20 hover:text-[#F8F5EE]"
              }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {confirmClear ? t.confirmClear : t.clearData}
            </span>
          </button>
        </div>
      </header>

      {/* Center-top 3D AvatarStage */}
      <section className="relative z-10 shrink-0 pt-2 pb-1 text-center">
        <AvatarStage
          speaking={isStreaming || voice.isSpeaking}
          amplitude={voice.amplitude}
        />
        <p className="mt-0.5 text-xs tracking-wide text-[#A8B0C4]">{t.subtitle}</p>
        {speakReplies && voice.isPreparing && !voice.isSpeaking && (
          <p className="mt-1 text-[11px] text-[#59E3D0]/90 animate-pulse">
            {t.preparingVoice}
          </p>
        )}
        {process.env.NODE_ENV !== "production" && voice.timings && (
          <div className="mx-auto mt-1.5 inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 rounded-lg border border-white/10 bg-[#0D142B]/85 px-2.5 py-1 text-[10px] font-mono text-[#A8B0C4]">
            <span>t_first_token: {voice.timings.t_first_token ?? "-"}ms</span>
            <span>t_first_sentence: {voice.timings.t_first_sentence ?? "-"}ms</span>
            <span>
              t_tts: {voice.timings.t_tts_server ?? "-"}ms srv / {voice.timings.t_tts_rtt ?? "-"}ms rtt
            </span>
            <span className="text-[#59E3D0]">
              t_audio_start: {voice.timings.t_audio_start ?? "-"}ms
            </span>
          </div>
        )}
        {voice.voiceUnavailable && !voiceNoticeDismissed && (
          <div className="mx-auto mt-1.5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0D142B]/90 px-3 py-0.5 text-[11px] text-[#A8B0C4]">
            <span>{t.voiceUnavailable}</span>
            <button
              type="button"
              onClick={() => setVoiceNoticeDismissed(true)}
              aria-label="Dismiss"
              className="text-[#A8B0C4] hover:text-[#F8F5EE]"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </section>

      {/* Scrollable Chat Area */}
      <main
        ref={chatContainerRef}
        className="chat-scroll relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-y-auto px-4 py-3 sm:px-6"
      >
        {messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center justify-center py-6 text-center">
            <p className="max-w-md text-sm leading-relaxed text-[#A8B0C4]">
              {t.emptyHint}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4 pb-2">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const isWaitingFirstToken =
                !isUser && isStreaming && msg.content.length === 0;

              return (
                <div
                  key={msg.id}
                  data-msg-id={msg.id}
                  className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`group relative max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[78%] ${isUser
                        ? "border border-[#D4AF37]/25 bg-[#131C38] text-[#F8F5EE]"
                        : "border border-[#14B8A6]/20 bg-[#0D142B]/90 text-[#F8F5EE]"
                      }`}
                  >
                    {isWaitingFirstToken ? (
                      <div
                        className="flex items-center gap-1.5 py-1"
                        aria-label="Krishna is thinking"
                      >
                        <span className="h-2 w-2 animate-bounce rounded-full bg-[#D4AF37] [animation-delay:-0.24s]" />
                        <span className="h-2 w-2 animate-bounce rounded-full bg-[#59E3D0] [animation-delay:-0.12s]" />
                        <span className="h-2 w-2 animate-bounce rounded-full bg-[#FF9933]" />
                      </div>
                    ) : (
                      renderMessageContent(msg.content)
                    )}

                    {!isUser &&
                      (msg.content.includes("Advice:") ||
                        msg.content.includes("सलाह:")) && (
                        <p className="mt-2 text-[11px] italic text-[#A8B0C4]/80">
                          {language === "hi"
                            ? "यह सलाह भगवद गीता का हिस्सा नहीं है।"
                            : "This advice is not part of the Bhagavad Gita."}
                        </p>
                      )}

                    {!isUser && msg.content.length > 0 && (
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[#A8B0C4] transition hover:bg-white/5 hover:text-[#F2CA50]"
                          aria-label={t.copy}
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-[#59E3D0]" />
                              <span className="text-[#59E3D0]">{t.copied}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>{t.copy}</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
        )}

        {errorText && (
          <div className="mx-auto mt-2 w-full max-w-xl rounded-xl border border-[#FF9933]/35 bg-[#FF9933]/10 px-3.5 py-2 text-center text-xs text-[#FF9933]">
            {errorText}
          </div>
        )}
      </main>

      {/* Bottom Fixed Input Bar + Quick-Start Chips */}
      <footer className="relative z-20 mx-auto w-full max-w-3xl shrink-0 border-t border-white/[0.06] bg-[#070B1A]/95 px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md sm:px-6">
        {/* 5 Quick-Start Chips */}
        <div className="mb-2.5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {QUICK_CHIPS[language].map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isStreaming}
              onClick={() => void sendMessage(chip)}
              className="shrink-0 rounded-full border border-[#D4AF37]/30 bg-[#0D142B] px-3 py-1.5 text-xs font-medium text-[#F8F5EE]/90 transition hover:border-[#F2CA50]/70 hover:bg-[#131C38] hover:text-[#F2CA50] disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <textarea
            rows={1}
            maxLength={500}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t.placeholder}
            disabled={isStreaming}
            className="max-h-32 min-h-[44px] flex-1 resize-none rounded-2xl border border-white/10 bg-[#0D142B] px-4 py-2.5 text-sm text-[#F8F5EE] placeholder-[#A8B0C4]/60 focus:border-[#D4AF37]/60 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            aria-label="Send"
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-2xl bg-[#D4AF37] text-[#070B1A] transition hover:bg-[#F2CA50] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
        <p className="mt-1.5 text-center text-[11px] leading-relaxed text-[#A8B0C4]/70">
          {language === "hi"
            ? "शांति और मार्गदर्शन के लिए। यह पेशेवर मदद का विकल्प नहीं है। गोपनीयता: उत्तर देने के लिए संदेश Google Gemini और Groq को भेजे जाते हैं; यह ऐप संदेशों का टेक्स्ट लॉग नहीं करता।"
            : "For reflection and calm guidance. Not a substitute for professional help. Privacy: messages are sent to Google Gemini and Groq to generate replies; no message text is logged by this app."}
        </p>
      </footer>
    </div>
  );
}
