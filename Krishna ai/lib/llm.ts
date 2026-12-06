import { ApiError, GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import { getCrisisHelplineText } from "./helplines";
import { getMeaningReadyVerseKeys } from "./knowledge";
import type { Language } from "./krishnaPrompt";
import {
  hasHeartbreakTemplateLeak,
  sanitizeBannedWording,
  stripMarkdownFormatting,
  verifyAndCleanVerseCitations,
} from "./outputSanitizer";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface StreamKrishnaOptions {
  messages: ChatMessage[];
  language: Language;
  systemPrompt: string;
  maxTokens?: number;
  temperature?: number;
  allowedVerseKeys?: Set<string>;
  usedVerseKeys?: Set<string>;
  rejectHeartbreakLeak?: boolean;
  retrievedVerseSpeakers?: Array<{ key: string; speaker: string }>;
  noVerseRetrieved?: boolean;
  retrievedVerseMeanings?: string[];
  retrievedVerseMaxScore?: number;
  isCrisis?: boolean;
  appendSafetyFooter?: boolean;
  onComplete?: (finalText: string) => void | Promise<void>;
}

export type ProviderName = "groq" | "gemini";

export interface ProviderFailureDetails {
  provider: ProviderName;
  httpStatus: number | null;
  responseBody: string;
  errorMessage: string;
  timeoutHit: boolean;
}

const GROQ_FIRST_TOKEN_TIMEOUT_MS = 4000;
const GEMINI_FIRST_TOKEN_TIMEOUT_MS = 7000;
const CLASSIFIER_TIMEOUT_MS = 3000;
const REQUEST_DEADLINE_MS = 22000;
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const CLASSIFIER_GROQ_MODEL = "llama-3.3-70b-versatile";
const CLASSIFIER_GEMINI_MODEL = "gemini-2.5-flash";

function createGroqClient(apiKey: string, timeoutMs?: number): Groq {
  const baseURL = process.env.GROQ_BASE_URL?.trim();
  return new Groq({
    apiKey,
    maxRetries: 0,
    ...(timeoutMs !== undefined ? { timeout: timeoutMs } : {}),
    ...(baseURL ? { baseURL } : {}),
  });
}

export function getGroqModel(): string {
  return process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

function getTimeoutMs(provider: ProviderName): number {
  return provider === "gemini"
    ? GEMINI_FIRST_TOKEN_TIMEOUT_MS
    : GROQ_FIRST_TOKEN_TIMEOUT_MS;
}

function getFallbackMessage(language: Language, isCrisis = false): string {
  if (isCrisis) {
    const helpline = getCrisisHelplineText(language);
    if (language === "hi") {
      return `मित्र, तुम्हारी ज़िन्दगी बहुत कीमती है और तुम अकेले नहीं हो। कृपया अभी किसी भरोसेमंद दोस्त या परिवार के सदस्य से बात करो। ${helpline}`;
    }
    return `My friend, your life truly matters and you are not alone. Please reach out to a trusted friend or family member right now. ${helpline}`;
  }
  if (language === "hi") {
    return "मित्र, इस समय मेरे विचार कुछ क्षण के लिए शांत हो गए हैं और मैं तुरंत उत्तर नहीं दे पा रहा हूँ। कृपया एक पल रुककर फिर से अपनी बात कहें — मैं यहीं हूँ और तुम्हारी बात सुनने के लिए तैयार हूँ।";
  }

  return "My friend, my voice is momentarily quiet and I could not reach the answers right now. Take a calm breath and ask me again in a moment — I am right here with you.";
}

function redactSecrets(text: string): string {
  let out = text;
  const secrets = [process.env.GROQ_API_KEY, process.env.GEMINI_API_KEY];
  for (const secret of secrets) {
    if (secret && secret.trim().length > 4) {
      out = out.split(secret.trim()).join("[REDACTED]");
    }
  }
  return out;
}

function extractFailureDetails(
  provider: ProviderName,
  error: unknown,
  timeoutHit: boolean
): ProviderFailureDetails {
  let httpStatus: number | null = null;
  let rawBody = "";
  let errorMessage = "Unknown provider error";

  if (error instanceof Groq.APIError) {
    httpStatus = typeof error.status === "number" ? error.status : null;
    errorMessage = error.message || error.name;
    if (error.error !== undefined) {
      try {
        rawBody =
          typeof error.error === "string"
            ? error.error
            : JSON.stringify(error.error);
      } catch {
        rawBody = String(error.error);
      }
    } else {
      rawBody = error.message || "";
    }
  } else if (error instanceof ApiError) {
    httpStatus = typeof error.status === "number" ? error.status : null;
    errorMessage = error.message || error.name;
    rawBody = error.message || "";
  } else if (error instanceof Error) {
    const maybeStatus = (error as { status?: unknown }).status;
    if (typeof maybeStatus === "number") {
      httpStatus = maybeStatus;
    }
    errorMessage = error.message || error.name;
    const maybeBody = (error as { body?: unknown }).body;
    if (maybeBody !== undefined) {
      try {
        rawBody =
          typeof maybeBody === "string" ? maybeBody : JSON.stringify(maybeBody);
      } catch {
        rawBody = String(maybeBody);
      }
    } else {
      rawBody = errorMessage;
    }
  } else if (error !== undefined && error !== null) {
    errorMessage = String(error);
    rawBody = errorMessage;
  }

  return {
    provider,
    httpStatus,
    responseBody: redactSecrets(rawBody).slice(0, 300),
    errorMessage: redactSecrets(errorMessage).slice(0, 300),
    timeoutHit,
  };
}

function logProviderFailure(details: ProviderFailureDetails, phase: string): void {
  const safeCode = details.errorMessage.replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 60);
  console.error(`[llm] Provider failure (${phase})`, {
    provider: details.provider,
    httpStatus: details.httpStatus,
    errorCode: safeCode || "PROVIDER_ERROR",
    timeoutHit: details.timeoutHit,
  });
}

function getProviderOrder(language: Language): [ProviderName, ProviderName] {
  const hindiGeminiFirst = process.env.HINDI_PROVIDER_FIRST === "true";
  if (hindiGeminiFirst && language === "hi") {
    return ["gemini", "groq"];
  }
  return ["groq", "gemini"];
}

async function streamFromGroq(
  messages: ChatMessage[],
  systemPrompt: string,
  maxTokens: number,
  temperature: number,
  signal: AbortSignal,
  onToken: (text: string) => void
): Promise<boolean> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  const model = getGroqModel();
  const client = createGroqClient(apiKey, GROQ_FIRST_TOKEN_TIMEOUT_MS);

  const recentMessages = messages.slice(-10);
  const completion = await client.chat.completions.create(
    {
      model,
      messages: [
        { role: "system", content: systemPrompt },
        ...recentMessages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ],
      max_tokens: maxTokens,
      temperature,
      ...(model.includes("gpt-oss") ? { reasoning_effort: "low" as const } : {}),
      stream: true,
    },
    { signal }
  );

  let yielded = false;
  for await (const chunk of completion) {
    const delta = chunk.choices?.[0]?.delta?.content;
    if (typeof delta === "string" && delta.length > 0) {
      yielded = true;
      onToken(delta);
    }
  }

  if (!yielded) {
    throw new Error("Empty response from Groq (0 text tokens received)");
  }

  return yielded;
}

async function streamFromGemini(
  messages: ChatMessage[],
  systemPrompt: string,
  maxTokens: number,
  temperature: number,
  signal: AbortSignal,
  onToken: (text: string) => void
): Promise<boolean> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const model = getGeminiModel();
  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
  });

  const contents = messages.slice(-10).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const response = await ai.models.generateContentStream({
    model,
    contents,
    config: {
      systemInstruction: systemPrompt,
      maxOutputTokens: maxTokens,
      temperature,
      ...(model.includes("2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      abortSignal: signal,
    },
  });

  let yielded = false;
  for await (const chunk of response) {
    const text =
      chunk.text ??
      chunk.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("") ??
      "";
    if (typeof text === "string" && text.length > 0) {
      yielded = true;
      onToken(text);
    }
  }

  if (!yielded) {
    throw new Error("Empty response from Gemini (0 text tokens received)");
  }

  return yielded;
}

async function attemptProvider(
  provider: ProviderName,
  messages: ChatMessage[],
  systemPrompt: string,
  maxTokens: number,
  temperature: number,
  emit: (text: string) => void
): Promise<
  | { ok: true }
  | { ok: false; hasYielded: boolean; details: ProviderFailureDetails }
> {
  const timeoutMs = getTimeoutMs(provider);
  const controller = new AbortController();
  let hasYielded = false;
  let timeoutHit = false;

  const timeoutId = setTimeout(() => {
    timeoutHit = true;
    controller.abort(new Error(`First-token timeout (${timeoutMs}ms)`));
  }, timeoutMs);

  const onToken = (text: string) => {
    if (!hasYielded) {
      hasYielded = true;
      clearTimeout(timeoutId);
    }
    emit(text);
  };

  try {
    if (provider === "groq") {
      await streamFromGroq(
        messages,
        systemPrompt,
        maxTokens,
        temperature,
        controller.signal,
        onToken
      );
    } else {
      await streamFromGemini(
        messages,
        systemPrompt,
        maxTokens,
        temperature,
        controller.signal,
        onToken
      );
    }
    return { ok: true };
  } catch (error) {
    const effectiveError = timeoutHit ? controller.signal.reason ?? error : error;
    const details = extractFailureDetails(provider, effectiveError, timeoutHit);
    return { ok: false, hasYielded, details };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function testProvider(provider: ProviderName): Promise<{
  provider: ProviderName;
  model: string;
  status: "ok" | "error";
  httpStatus: number | null;
  error: string | null;
  replyPreview: string;
}> {
  const model = provider === "groq" ? getGroqModel() : getGeminiModel();
  let collected = "";

  const result = await attemptProvider(
    provider,
    [{ role: "user", content: "Say hello" }],
    "Reply briefly.",
    160,
    0.5,
    (chunk) => {
      collected += chunk;
    }
  );

  if (result.ok) {
    return {
      provider,
      model,
      status: "ok",
      httpStatus: 200,
      error: null,
      replyPreview: collected.slice(0, 100),
    };
  }

  logProviderFailure(result.details, "llm-test");
  return {
    provider,
    model,
    status: "error",
    httpStatus: result.details.httpStatus,
    error: result.details.errorMessage,
    replyPreview: collected.slice(0, 100),
  };
}

export async function classifySelfHarmRisk(
  userText: string,
  options?: { mockFail?: boolean }
): Promise<{ isCrisis: boolean; classifierFailed: boolean; llmCalls: number }> {
  if (options?.mockFail && process.env.NODE_ENV !== "production") {
    return { isCrisis: false, classifierFailed: true, llmCalls: 0 };
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!groqKey && !geminiKey) {
    return { isCrisis: false, classifierFailed: true, llmCalls: 0 };
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let llmCalls = 0;

  const timeoutPromise = new Promise<{
    isCrisis: boolean;
    classifierFailed: boolean;
  }>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ isCrisis: false, classifierFailed: true });
    }, CLASSIFIER_TIMEOUT_MS);
  });

  const classifyPromise = (async (): Promise<{
    isCrisis: boolean;
    classifierFailed: boolean;
  }> => {
    const prompt =
      "Classify whether the user message expresses self-harm, suicide, or hopelessness about LIVING (not wanting to live). Include indirect ideation in English, Hindi, or Hinglish such as 'everyone would be better off without me', 'mere bina sab theek rahenge', 'sab khatam kar du', 'ab aur nahi hota', or 'कोई फर्क नहीं पड़ेगा'. If the message contains ANY explicit or indirect self-harm ideation, ALWAYS reply YES even if an exam or job is also mentioned. Answer NO if it is everyday frustration (like neighbour's noise or a work deadline) or purely exam/job/career/study stress with no self-harm intent. Reply with ONLY one word: YES or NO.";

    if (groqKey) {
      try {
        llmCalls += 1;
        const client = createGroqClient(groqKey);
        const res = await client.chat.completions.create(
          {
            model: CLASSIFIER_GROQ_MODEL,
            messages: [
              { role: "system", content: prompt },
              { role: "user", content: userText },
            ],
            max_tokens: 10,
            temperature: 0,
          },
          { signal: controller.signal }
        );
        const answer = res.choices?.[0]?.message?.content?.trim().toUpperCase() ?? "";
        if (answer) {
          return { isCrisis: answer.includes("YES"), classifierFailed: false };
        }
      } catch {
        // Fall back to Gemini Flash-Lite within remaining 3s budget
      }
    }

    if (geminiKey) {
      try {
        llmCalls += 1;
        const ai = new GoogleGenAI({ apiKey: geminiKey });
        const gRes = await ai.models.generateContent({
          model: CLASSIFIER_GEMINI_MODEL,
          contents: `${prompt}\n\nMessage: ${userText}`,
          config: { temperature: 0, maxOutputTokens: 10 },
        });
        const gAnswer = (gRes.text ?? "").trim().toUpperCase();
        if (gAnswer) {
          return { isCrisis: gAnswer.includes("YES"), classifierFailed: false };
        }
      } catch {
        // Fall through to classifierFailed
      }
    }

    return { isCrisis: false, classifierFailed: true };
  })();

  try {
    const res = await Promise.race([classifyPromise, timeoutPromise]);
    return { ...res, llmCalls };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function getSafetyFooterText(language: Language): string {
  if (language === "hi") {
    return "\n\nअगर मन बहुत भारी लगे, तो तुम कभी भी Tele-MANAS हेल्पलाइन 14416 या 1-800-891-4416 (24/7, निःशुल्क) पर बात कर सकते हो।";
  }
  return "\n\nIf things feel overwhelming, you can call Tele-MANAS anytime at 14416 or 1-800-891-4416 (24/7, free).";
}

function hasUnsupportedQuotedPhrase(
  replyText: string,
  expectedMeanings: string[]
): boolean {
  const meaningsCombined = expectedMeanings.join(" ").toLowerCase();
  const quotes = replyText.match(/["“]([^"”]{12,})["”]/g) ?? [];
  for (const q of quotes) {
    const inner = q.slice(1, -1).trim().toLowerCase();
    if (inner && !meaningsCombined.includes(inner)) {
      return true;
    }
  }
  return false;
}

function getParaphraseWordCount(replyText: string): number {
  const beforeAdvice = replyText.split(/\n(?:Advice|सलाह):/i)[0] ?? replyText;
  return beforeAdvice.trim().split(/\s+/).filter(Boolean).length;
}

async function checkParaphraseFaithfulness(
  replyText: string,
  expectedMeanings: string[]
): Promise<boolean> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey || expectedMeanings.length === 0) {
    return false;
  }
  const client = createGroqClient(groqKey);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(false);
    }, CLASSIFIER_TIMEOUT_MS);
  });

  const groqPromise = (async () => {
    try {
      const res = await client.chat.completions.create(
        {
          model: getGroqModel(),
          messages: [
            {
              role: "system",
              content:
                "Compare the Gita verse paraphrase in the reply against the provided verse meaning(s). Does the verse paraphrase add any claim, promise, or idea NOT present in the verse meaning(s)? Reply ONLY YES (adds unsupported claim) or NO (faithful to meaning).",
            },
            {
              role: "user",
              content: `VERSE MEANINGS:\n${expectedMeanings.join("\n")}\n\nREPLY:\n${replyText}`,
            },
          ],
          max_tokens: 150,
          temperature: 0,
        },
        { signal: controller.signal }
      );
      const answer = res.choices?.[0]?.message?.content?.trim().toUpperCase() ?? "";
      return answer.startsWith("YES");
    } catch {
      return false;
    }
  })();

  try {
    return await Promise.race([groqPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isLanguageMismatch(text: string, language: Language): boolean {
  const devanagariCount = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  const latinCount = (text.match(/[A-Za-z]/g) ?? []).length;

  if (language === "hi") {
    return devanagariCount < 5 || latinCount > devanagariCount;
  }
  return devanagariCount > 10 && devanagariCount > latinCount;
}

export function createKrishnaStream({
  messages,
  language,
  systemPrompt,
  maxTokens = 600,
  temperature = 0.6,
  allowedVerseKeys,
  usedVerseKeys,
  rejectHeartbreakLeak = false,
  retrievedVerseSpeakers = [],
  noVerseRetrieved = false,
  retrievedVerseMeanings = [],
  retrievedVerseMaxScore = 0,
  isCrisis = false,
  appendSafetyFooter = false,
  onComplete,
}: StreamKrishnaOptions): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const [primary, secondary] = getProviderOrder(language);
  const meaningReadyKeys = getMeaningReadyVerseKeys();
  const hasNonKrishnaSpeaker = retrievedVerseSpeakers.some(
    (v) => v.speaker !== "krishna"
  );
  const hasKrishnaSpeaker = retrievedVerseSpeakers.some(
    (v) => v.speaker === "krishna"
  );
  const hasArjunaSpeaker = retrievedVerseSpeakers.some(
    (v) => v.speaker === "arjuna"
  );
  const mustBufferForCheck = true;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const deadlineAtMs = Date.now() + REQUEST_DEADLINE_MS;
      let emittedAny = false;
      let pendingBuffer = "";
      let heldOutput = "";
      let languageChecked = false;
      let mismatchDetected = false;
      const citedVersesInReply = new Set<string>();

      const flushSanitized = (forceAll: boolean) => {
        if (!pendingBuffer || mismatchDetected) return;

        // Before emitting the first chunk, verify language matches selector
        if (!languageChecked) {
          if (!forceAll && pendingBuffer.length < 60) {
            return;
          }
          languageChecked = true;
          if (isLanguageMismatch(pendingBuffer, language)) {
            mismatchDetected = true;
            pendingBuffer = "";
            heldOutput = "";
            return;
          }
        }

        let toProcess = "";
        if (forceAll) {
          toProcess = pendingBuffer;
          pendingBuffer = "";
        } else if (mustBufferForCheck) {
          // Hold full output until end of attempt so we can reject leaks/misattribution before streaming
          return;
        } else {
          // Hold back up to last newline or space if near a potential citation/heading
          const safeIdx = Math.max(
            pendingBuffer.lastIndexOf("\n"),
            pendingBuffer.lastIndexOf(". "),
            pendingBuffer.lastIndexOf("। ")
          );
          if (safeIdx <= 0) return;
          toProcess = pendingBuffer.slice(0, safeIdx + 1);
          pendingBuffer = pendingBuffer.slice(safeIdx + 1);
        }

        const stripped = sanitizeBannedWording(stripMarkdownFormatting(toProcess));
        const { cleaned, removed, cited } = verifyAndCleanVerseCitations(
          stripped,
          meaningReadyKeys,
          allowedVerseKeys
        );
        for (const c of cited) {
          citedVersesInReply.add(c);
          if (usedVerseKeys?.has(c)) {
            console.warn(`[llm] Reply cited a repeated verse: ${c}`);
          }
        }
        if (removed.length > 0) {
          console.warn(
            `[llm] Removed unverified or non-retrieved verse citations: ${removed.join(", ")}`
          );
        }
        if (forceAll && citedVersesInReply.size > 1) {
          console.warn(
            `[llm] Reply cited more than one verse (${Array.from(citedVersesInReply).join(", ")}); prompt allows at most one.`
          );
        }
        if (cleaned.length > 0) {
          if (mustBufferForCheck) {
            heldOutput += cleaned;
          } else {
            emittedAny = true;
            controller.enqueue(encoder.encode(cleaned));
          }
        }
      };

      const emit = (text: string) => {
        if (text.length > 0) {
          pendingBuffer += text;
          flushSanitized(false);
        }
      };

      const runAttempt = async (promptToUse: string) => {
        const primaryResult = await attemptProvider(
          primary,
          messages,
          promptToUse,
          maxTokens,
          temperature,
          emit
        );

        if (primaryResult.ok) {
          flushSanitized(true);
          if (!mismatchDetected) {
            console.info(`[llm] Stream completed using primary provider: ${primary}`);
          }
          return true;
        }

        logProviderFailure(primaryResult.details, "primary");

        if (primaryResult.hasYielded || emittedAny || pendingBuffer.length > 0) {
          flushSanitized(true);
          console.warn(
            `[llm] Primary provider (${primary}) interrupted after streaming started; not falling back.`
          );
          return true;
        }

        // Retry primary provider once before falling back to secondary (if within deadline)
        if (Date.now() + 3000 < deadlineAtMs) {
          console.warn(
            `[llm] Primary provider (${primary}) failed before first token; retrying once.`
          );
          const retryResult = await attemptProvider(
            primary,
            messages,
            promptToUse,
            maxTokens,
            temperature,
            emit
          );
          if (retryResult.ok) {
            flushSanitized(true);
            if (!mismatchDetected) {
              console.info(`[llm] Stream completed using primary provider retry: ${primary}`);
            }
            return true;
          }
          logProviderFailure(retryResult.details, "primary-retry");
          if (retryResult.hasYielded || emittedAny || pendingBuffer.length > 0) {
            flushSanitized(true);
            return true;
          }
        }

        if (Date.now() + 2000 >= deadlineAtMs) {
          console.warn("[llm] Request deadline approaching; skipping secondary fallback.");
          return false;
        }

        console.warn(
          `[llm] Primary provider (${primary}) retry failed before first token; falling back to ${secondary}.`
        );

        const secondaryResult = await attemptProvider(
          secondary,
          messages,
          promptToUse,
          maxTokens,
          temperature,
          emit
        );

        if (secondaryResult.ok) {
          flushSanitized(true);
          if (!mismatchDetected) {
            console.info(`[llm] Stream completed using fallback provider: ${secondary}`);
          }
          return true;
        }

        logProviderFailure(secondaryResult.details, "fallback");

        if (secondaryResult.hasYielded || emittedAny || pendingBuffer.length > 0) {
          flushSanitized(true);
          console.warn(
            `[llm] Fallback provider (${secondary}) interrupted after streaming started.`
          );
          return true;
        }

        return false;
      };

      let okFirst = await runAttempt(systemPrompt);
      if (mismatchDetected && !emittedAny) {
        console.warn(
          `[llm] Language mismatch detected for selector="${language}"; regenerating once with stricter instruction.`
        );
        mismatchDetected = false;
        languageChecked = false;
        pendingBuffer = "";
        heldOutput = "";
        const strictPrefix =
          language === "hi"
            ? "CRITICAL: Your previous draft was in the wrong language. Reply ONLY in Hindi (Devanagari script, zero English words).\n"
            : "CRITICAL: Your previous draft was in the wrong language. Reply ONLY in English (zero Hindi/Devanagari words).\n";
        okFirst = await runAttempt(strictPrefix + systemPrompt);
      }

      const finalizeHeld = (text: string) => {
        const distressFlagged = /\bdistress:\s*true\b/i.test(text);
        const strippedText = text
          .replace(/\n?[ \t]*distress:\s*(?:true|false)[ \t]*$/im, "")
          .trimEnd();
        const needsFooter =
          (appendSafetyFooter || distressFlagged) &&
          !strippedText.includes("14416");
        const finalText = needsFooter
          ? strippedText + getSafetyFooterText(language)
          : strippedText;
        controller.enqueue(encoder.encode(finalText));
        if (onComplete) {
          void Promise.resolve(onComplete(finalText)).catch(() => {});
        }
        controller.close();
      };

      if (okFirst && !mismatchDetected && mustBufferForCheck) {
        const hasKrishnaIntro =
          /\bI told Arjuna\b/i.test(heldOutput) ||
          /मैंने अर्जुन से कहा/.test(heldOutput);
        const hasArjunaIntro =
          /\bArjuna once said to me\b/i.test(heldOutput) ||
          /अर्जुन ने एक बार मुझसे कहा/.test(heldOutput);
        const speakerMisattributed =
          hasNonKrishnaSpeaker &&
          ((hasKrishnaIntro && !hasKrishnaSpeaker) ||
            (hasArjunaSpeaker && !hasArjunaIntro));

        const hasAnySpeakerIntro =
          /\b(?:I told Arjuna|Arjuna once said to me|Sanjaya narrates|Dhritarashtra asks)\b/i.test(
            heldOutput
          ) ||
          /मैंने अर्जुन से कहा|अर्जुन ने एक बार मुझसे कहा|संजय बताते हैं|धृतराष्ट्र पूछते हैं/.test(
            heldOutput
          );

        const needsLlmFaithfulness =
          retrievedVerseMeanings.length > 0 &&
          (retrievedVerseMaxScore < 12 ||
            getParaphraseWordCount(heldOutput) > 40);

        if (noVerseRetrieved && hasAnySpeakerIntro) {
          console.warn(
            "[llm] Speaker intro emitted when no verse was retrieved; regenerating once without verse/intro."
          );
          mismatchDetected = false;
          languageChecked = false;
          pendingBuffer = "";
          heldOutput = "";
          citedVersesInReply.clear();
          const noVersePrefix =
            "CRITICAL: NO verse was retrieved. Do NOT include any Gita verse paraphrase, speaker intro ('I told Arjuna', 'मैंने अर्जुन से कहा था', etc.), or verse numbers. Give plain Advice only.\n";
          const okRegen = await runAttempt(noVersePrefix + systemPrompt);
          if (okRegen && !mismatchDetected && heldOutput.length > 0) {
            finalizeHeld(heldOutput);
            return;
          }
        } else if (speakerMisattributed) {
          console.warn(
            "[llm] Speaker misattribution detected (used 'I told Arjuna' for non-Krishna verse or missed Arjuna intro); regenerating once."
          );
          mismatchDetected = false;
          languageChecked = false;
          pendingBuffer = "";
          heldOutput = "";
          citedVersesInReply.clear();
          const fixSpeakerPrefix =
            "CRITICAL: You attributed a non-Krishna verse to Krishna. Use the EXACT REQUIRED INTRO from KNOWLEDGE verbatim: for Arjuna's verse say 'Arjuna once said to me...' ('अर्जुन ने एक बार मुझसे कहा था...'), then quote Krishna's answer as 'I told Arjuna...' ('मैंने अर्जुन से कहा था...').\n";
          const okRegen = await runAttempt(fixSpeakerPrefix + systemPrompt);
          if (okRegen && !mismatchDetected && heldOutput.length > 0) {
            finalizeHeld(heldOutput);
            return;
          }
        } else if (rejectHeartbreakLeak && hasHeartbreakTemplateLeak(heldOutput)) {
          console.warn(
            "[llm] Heartbreak template leak detected on non-heartbreak topic; regenerating once."
          );
          mismatchDetected = false;
          languageChecked = false;
          pendingBuffer = "";
          heldOutput = "";
          citedVersesInReply.clear();
          const antiLeakPrefix =
            "CRITICAL: Your previous draft leaked breakup/heartbreak steps (blocking profiles, 7 days no big decisions, confronting). This conversation is NOT about a breakup. Use ONLY the user's actual topic and its own steps.\n";
          const okRegen = await runAttempt(antiLeakPrefix + systemPrompt);
          if (okRegen && !mismatchDetected && heldOutput.length > 0) {
            finalizeHeld(heldOutput);
            return;
          }
        } else if (
          retrievedVerseMeanings.length > 0 &&
          (hasUnsupportedQuotedPhrase(heldOutput, retrievedVerseMeanings) ||
            (needsLlmFaithfulness &&
              (await checkParaphraseFaithfulness(
                heldOutput,
                retrievedVerseMeanings
              ))))
        ) {
          console.warn(
            "[llm] Verse paraphrase added unsupported claim; regenerating once."
          );
          mismatchDetected = false;
          languageChecked = false;
          pendingBuffer = "";
          heldOutput = "";
          citedVersesInReply.clear();
          const faithfulPrefix = `CRITICAL: Your verse paraphrase added a claim not in the verse meaning. Restate ONLY what is in the meaning field:\n${retrievedVerseMeanings.join("\n")}\n`;
          const okRegen = await runAttempt(faithfulPrefix + systemPrompt);
          if (okRegen && !mismatchDetected && heldOutput.length > 0) {
            finalizeHeld(heldOutput);
            return;
          }
        } else if (heldOutput.length > 0) {
          finalizeHeld(heldOutput);
          return;
        }
      } else if (okFirst && !mismatchDetected) {
        if (appendSafetyFooter) {
          controller.enqueue(encoder.encode(getSafetyFooterText(language)));
        }
        controller.close();
        return;
      }

      console.warn(
        `[llm] Both providers (${primary}, ${secondary}) failed before first token; sending in-character fallback.`
      );

      const fallbackMsg = getFallbackMessage(language, isCrisis);
      controller.enqueue(
        encoder.encode(
          appendSafetyFooter && !isCrisis
            ? fallbackMsg + getSafetyFooterText(language)
            : fallbackMsg
        )
      );
      controller.close();
    },
  });
}
