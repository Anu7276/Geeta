import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import type { Language } from "./krishnaPrompt";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface StreamKrishnaOptions {
  messages: ChatMessage[];
  language: Language;
  systemPrompt: string;
}

type ProviderName = "groq" | "gemini";

const FIRST_TOKEN_TIMEOUT_MS = 8000;
const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

function getFallbackMessage(language: Language): string {
  if (language === "hi") {
    return "मित्र, इस समय मेरे विचार कुछ क्षण के लिए शांत हो गए हैं और मैं तुरंत उत्तर नहीं दे पा रहा हूँ। कृपया एक पल रुककर फिर से अपनी बात कहें — मैं यहीं हूँ और तुम्हारी बात सुनने के लिए तैयार हूँ।";
  }

  return "My friend, my voice is momentarily quiet and I could not reach the answers right now. Take a calm breath and ask me again in a moment — I am right here with you.";
}

function formatErrorReason(error: unknown): string {
  if (error instanceof Error) {
    const maybeStatus = (error as { status?: unknown }).status;
    if (typeof maybeStatus === "number") {
      return `HTTP ${maybeStatus}: ${error.message}`;
    }
    return error.message || error.name;
  }
  return "Unknown provider error";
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
  signal: AbortSignal,
  onToken: (text: string) => void
): Promise<boolean> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  const model = process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;
  const client = new Groq({
    apiKey,
    timeout: FIRST_TOKEN_TIMEOUT_MS,
  });

  const completion = await client.chat.completions.create(
    {
      model,
      messages: [
        { role: "system", content: systemPrompt },
        ...messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ],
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
    throw new Error("Empty response from Groq");
  }

  return yielded;
}

async function streamFromGemini(
  messages: ChatMessage[],
  systemPrompt: string,
  signal: AbortSignal,
  onToken: (text: string) => void
): Promise<boolean> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const ai = new GoogleGenAI({ apiKey });

  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const response = await ai.models.generateContentStream({
    model,
    contents,
    config: {
      systemInstruction: systemPrompt,
      abortSignal: signal,
    },
  });

  let yielded = false;
  for await (const chunk of response) {
    const text = chunk.text;
    if (typeof text === "string" && text.length > 0) {
      yielded = true;
      onToken(text);
    }
  }

  if (!yielded) {
    throw new Error("Empty response from Gemini");
  }

  return yielded;
}

async function attemptProvider(
  provider: ProviderName,
  messages: ChatMessage[],
  systemPrompt: string,
  emit: (text: string) => void
): Promise<{ ok: true } | { ok: false; hasYielded: boolean; reason: string }> {
  const controller = new AbortController();
  let hasYielded = false;

  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`First-token timeout (${FIRST_TOKEN_TIMEOUT_MS}ms)`));
  }, FIRST_TOKEN_TIMEOUT_MS);

  const onToken = (text: string) => {
    if (!hasYielded) {
      hasYielded = true;
      clearTimeout(timeoutId);
    }
    emit(text);
  };

  try {
    if (provider === "groq") {
      await streamFromGroq(messages, systemPrompt, controller.signal, onToken);
    } else {
      await streamFromGemini(messages, systemPrompt, controller.signal, onToken);
    }
    return { ok: true };
  } catch (error) {
    const reason = controller.signal.aborted
      ? formatErrorReason(controller.signal.reason ?? error)
      : formatErrorReason(error);
    return { ok: false, hasYielded, reason };
  } finally {
    clearTimeout(timeoutId);
  }
}

export function createKrishnaStream({
  messages,
  language,
  systemPrompt,
}: StreamKrishnaOptions): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const [primary, secondary] = getProviderOrder(language);

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (text: string) => {
        controller.enqueue(encoder.encode(text));
      };

      const primaryResult = await attemptProvider(
        primary,
        messages,
        systemPrompt,
        emit
      );

      if (primaryResult.ok) {
        console.info(`[llm] Stream completed using primary provider: ${primary}`);
        controller.close();
        return;
      }

      if (primaryResult.hasYielded) {
        console.warn(
          `[llm] Primary provider (${primary}) interrupted after streaming started (${primaryResult.reason}); not falling back.`
        );
        controller.close();
        return;
      }

      console.warn(
        `[llm] Primary provider (${primary}) failed before first token (${primaryResult.reason}); falling back to ${secondary}.`
      );

      const secondaryResult = await attemptProvider(
        secondary,
        messages,
        systemPrompt,
        emit
      );

      if (secondaryResult.ok) {
        console.info(`[llm] Stream completed using fallback provider: ${secondary}`);
        controller.close();
        return;
      }

      if (secondaryResult.hasYielded) {
        console.warn(
          `[llm] Fallback provider (${secondary}) interrupted after streaming started (${secondaryResult.reason}).`
        );
        controller.close();
        return;
      }

      console.warn(
        `[llm] Fallback provider (${secondary}) also failed before first token (${secondaryResult.reason}); sending in-character fallback.`
      );

      emit(getFallbackMessage(language));
      controller.close();
    },
  });
}
