import {
  buildClarifySystemPrompt,
  buildCrisisSystemPrompt,
  buildKrishnaSystemPrompt,
  type Language,
  type UserProfile,
} from "@/lib/krishnaPrompt";
import { retrieveKnowledge } from "@/lib/knowledge";
import { determinePhase } from "@/lib/phase";
import {
  createKrishnaStream,
  getGeminiModel,
  getGroqModel,
  type ChatMessage,
} from "@/lib/llm";

console.info("[api/chat] Startup config:", {
  groqKeyDefined: Boolean(process.env.GROQ_API_KEY?.trim()),
  geminiKeyDefined: Boolean(process.env.GEMINI_API_KEY?.trim()),
  groqModel: getGroqModel(),
  geminiModel: getGeminiModel(),
});

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_PROFILE_FIELD_LENGTH = 200;

const ipRequestTimestamps = new Map<string, number[]>();

function getClientIp(req: Request): string {
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "unknown";
}

function isRateLimited(ip: string, now = Date.now()): boolean {
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = ipRequestTimestamps.get(ip) ?? [];
  const recent = timestamps.filter((ts) => ts > windowStart);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRequestTimestamps.set(ip, recent);
    return true;
  }

  recent.push(now);
  ipRequestTimestamps.set(ip, recent);

  // Periodically prune stale IP entries to keep memory bounded.
  if (ipRequestTimestamps.size > 1000) {
    for (const [key, times] of ipRequestTimestamps) {
      const active = times.filter((ts) => ts > windowStart);
      if (active.length === 0) {
        ipRequestTimestamps.delete(key);
      } else {
        ipRequestTimestamps.set(key, active);
      }
    }
  }

  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface ValidatedPayload {
  messages: ChatMessage[];
  language: Language;
  profile?: UserProfile;
}

function validateChatPayload(
  body: unknown
): { ok: true; data: ValidatedPayload } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: "Request body must be a JSON object." };
  }

  const { messages, language, profile } = body;

  if (language !== "en" && language !== "hi") {
    return { ok: false, error: 'language must be "en" or "hi".' };
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    return { ok: false, error: "messages must be a non-empty array." };
  }

  if (messages.length > MAX_MESSAGES) {
    return {
      ok: false,
      error: `messages cannot exceed ${MAX_MESSAGES} items.`,
    };
  }

  const validatedMessages: ChatMessage[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    const item = messages[i];
    if (!isPlainObject(item)) {
      return { ok: false, error: `messages[${i}] must be an object.` };
    }

    const { role, content } = item;
    if (role !== "user" && role !== "assistant") {
      return {
        ok: false,
        error: `messages[${i}].role must be "user" or "assistant".`,
      };
    }

    if (typeof content !== "string" || content.trim().length === 0) {
      return {
        ok: false,
        error: `messages[${i}].content must be a non-empty string.`,
      };
    }

    if (content.length > MAX_MESSAGE_LENGTH) {
      return {
        ok: false,
        error: `messages[${i}].content cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
      };
    }

    validatedMessages.push({ role, content });
  }

  if (validatedMessages[validatedMessages.length - 1]?.role !== "user") {
    return {
      ok: false,
      error: 'The last message must have role "user".',
    };
  }

  let validatedProfile: UserProfile | undefined;
  if (profile !== undefined) {
    if (!isPlainObject(profile)) {
      return { ok: false, error: "profile must be an object." };
    }

    const fields = ["name", "goals", "struggles"] as const;
    const parsedProfile: UserProfile = {};

    for (const field of fields) {
      const value = profile[field];
      if (value === undefined) {
        continue;
      }
      if (typeof value !== "string") {
        return { ok: false, error: `profile.${field} must be a string.` };
      }
      if (value.length > MAX_PROFILE_FIELD_LENGTH) {
        return {
          ok: false,
          error: `profile.${field} cannot exceed ${MAX_PROFILE_FIELD_LENGTH} characters.`,
        };
      }
      parsedProfile[field] = value;
    }

    validatedProfile = parsedProfile;
  }

  return {
    ok: true,
    data: {
      messages: validatedMessages,
      language,
      profile: validatedProfile,
    },
  };
}

function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

export async function POST(req: Request): Promise<Response> {
  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return jsonError("Too many requests. Please try again in a minute.", 429);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const validation = validateChatPayload(rawBody);
  if (!validation.ok) {
    return jsonError(validation.error, 400);
  }

  const { messages, language, profile } = validation.data;
  const { phase, isCrisis, reason } = determinePhase(messages);

  let systemPrompt: string;
  let maxTokens = 600;
  let temperature = 0.6;
  let allowedVerseKeys: Set<string> = new Set();

  if (isCrisis) {
    systemPrompt = buildCrisisSystemPrompt(language);
    maxTokens = 160;
    temperature = 0.4;
  } else if (phase === "clarify") {
    systemPrompt = buildClarifySystemPrompt(language, profile);
    maxTokens = 160;
    temperature = 0.5;
  } else {
    const retrieved = retrieveKnowledge(messages, language);
    allowedVerseKeys = new Set(
      retrieved.verses.map((v) => `${v.chapter}:${v.verse}`)
    );
    systemPrompt = buildKrishnaSystemPrompt(language, profile, {
      characterBrief: retrieved.characterBrief,
      knowledgeBlock: retrieved.knowledgeBlock,
    });
    maxTokens = 600;
    temperature = 0.6;
  }

  console.info(`[api/chat] Phase=${phase} (${reason}) crisis=${isCrisis}`);
  const stream = createKrishnaStream({
    messages,
    language,
    systemPrompt,
    maxTokens,
    temperature,
    allowedVerseKeys,
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Krishna-Phase": phase,
      "X-Krishna-Crisis": isCrisis ? "true" : "false",
    },
  });
}
