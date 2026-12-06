import {
  buildClarifySystemPrompt,
  buildCrisisSystemPrompt,
  buildFollowUpSystemPrompt,
  buildKrishnaSystemPrompt,
  type Language,
  type UserProfile,
} from "@/lib/krishnaPrompt";
import { matchThemes, retrieveKnowledge } from "@/lib/knowledge";
import {
  extractNumberedSteps,
  extractVerseKeysFromText,
} from "@/lib/outputSanitizer";
import { determinePhase, needsSafetyModelCheck } from "@/lib/phase";
import { warmEdgeTts } from "@/lib/tts";
import {
  classifySelfHarmRisk,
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
  usedVerses?: string[];
}

function validateChatPayload(
  body: unknown
): { ok: true; data: ValidatedPayload } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: "Request body must be a JSON object." };
  }

  const { messages, language, profile, usedVerses } = body;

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

  let validatedUsedVerses: string[] | undefined;
  if (usedVerses !== undefined) {
    if (!Array.isArray(usedVerses) || usedVerses.length > 30) {
      return { ok: false, error: "usedVerses must be an array of at most 30 strings." };
    }
    validatedUsedVerses = [];
    for (const item of usedVerses) {
      if (typeof item !== "string" || item.length > 20) {
        return { ok: false, error: "usedVerses items must be short strings." };
      }
      const normalized = item.trim().replace(".", ":");
      if (/^\d{1,2}:\d{1,2}$/.test(normalized)) {
        validatedUsedVerses.push(normalized);
      }
    }
  }

  return {
    ok: true,
    data: {
      messages: validatedMessages,
      language,
      profile: validatedProfile,
      usedVerses: validatedUsedVerses,
    },
  };
}

function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

const PRACTICAL_ANGLES = [
  "reflection",
  "conversation",
  "small action",
  "rest",
  "service",
  "study",
] as const;

export async function POST(req: Request): Promise<Response> {
  void warmEdgeTts();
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

  const { messages, language, profile, usedVerses } = validation.data;
  const phaseDecision = determinePhase(messages);
  let { phase, isCrisis, isFollowUp, reason } = phaseDecision;

  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  if (!isCrisis && needsSafetyModelCheck(lastUserMsg)) {
    const risky = await classifySelfHarmRisk(lastUserMsg);
    if (risky) {
      isCrisis = true;
      phase = "guide";
      isFollowUp = false;
      reason = "crisis_safety_classified";
    }
  }

  // Collect verse IDs already cited in the last 6 Krishna messages + client-passed usedVerses
  const usedVerseKeys = new Set<string>(usedVerses ?? []);
  const lastSixAssistantMsgs = messages
    .filter((m) => m.role === "assistant")
    .slice(-6);
  for (const msg of lastSixAssistantMsgs) {
    for (const key of extractVerseKeysFromText(msg.content)) {
      usedVerseKeys.add(key);
    }
  }

  // Collect previously given numbered steps so later replies build on them instead of repeating
  const previousSteps = lastSixAssistantMsgs.flatMap((m) =>
    extractNumberedSteps(m.content)
  );

  // Detect whether the conversation topic is heartbreak/betrayal
  const userTextCombined = messages
    .filter((m) => m.role === "user")
    .slice(-3)
    .map((m) => m.content)
    .join(" ");
  const userThemes = matchThemes(userTextCombined);
  const isHeartbreakFromUser =
    userThemes.includes("heartbreak") || userThemes.includes("betrayal");

  let systemPrompt: string;
  let maxTokens = 600;
  let temperature = 0.6;
  let allowedVerseKeys: Set<string> = new Set();
  let rejectHeartbreakLeak = false;
  let retrievedVerseSpeakers: Array<{ key: string; speaker: string }> = [];

  if (isCrisis) {
    systemPrompt = buildCrisisSystemPrompt(language);
    maxTokens = 160;
    temperature = 0.4;
  } else if (phase === "clarify") {
    systemPrompt = buildClarifySystemPrompt(language, profile, {
      isHeartbreak: isHeartbreakFromUser,
    });
    maxTokens = 160;
    temperature = 0.5;
    rejectHeartbreakLeak = !isHeartbreakFromUser;
  } else if (isFollowUp) {
    systemPrompt = buildFollowUpSystemPrompt(language, profile, {
      previousSteps,
    });
    maxTokens = 220;
    temperature = 0.6;
    rejectHeartbreakLeak = !isHeartbreakFromUser;
  } else {
    const retrieved = retrieveKnowledge(messages, language, {
      excludeVerseKeys: usedVerseKeys,
    });
    const isHeartbreakTopic =
      isHeartbreakFromUser ||
      retrieved.situation?.id === "breakup" ||
      retrieved.situation?.id === "betrayal" ||
      retrieved.matchedThemes.includes("heartbreak") ||
      retrieved.matchedThemes.includes("betrayal");
    allowedVerseKeys = new Set(
      retrieved.verses.map((v) => `${v.chapter}:${v.verse}`)
    );
    retrievedVerseSpeakers = retrieved.verses.map((v) => ({
      key: `${v.chapter}:${v.verse}`,
      speaker: v.speaker ?? "krishna",
    }));
    const hasArjunaPair =
      retrievedVerseSpeakers.some((v) => v.key === "6:34") &&
      retrievedVerseSpeakers.some((v) => v.key === "6:35");
    const practicalAngle =
      PRACTICAL_ANGLES[Math.floor(Math.random() * PRACTICAL_ANGLES.length)];
    const allowScreenTimerSteps =
      /phone|mobile|screen|scroll|reels|instagram|youtube|focus|concentrat|distract|फ़ोन|मोबाइल|स्क्रीन|ध्यान|भटक/i.test(
        userTextCombined
      );

    systemPrompt = buildKrishnaSystemPrompt(language, profile, {
      characterBrief: retrieved.characterBrief,
      knowledgeBlock: retrieved.knowledgeBlock,
      isHeartbreak: isHeartbreakTopic,
      excludeVerses: Array.from(usedVerseKeys).map((k) => k.replace(":", ".")),
      noVerseFits: retrieved.verses.length === 0,
      previousSteps,
      practicalAngle,
      allowScreenTimerSteps,
      hasArjunaPair,
    });
    maxTokens = 600;
    temperature = 0.6;
    rejectHeartbreakLeak = !isHeartbreakTopic;
  }

  console.info(
    `[api/chat] Phase=${phase} (${reason}) crisis=${isCrisis} followUp=${isFollowUp} excludedVerses=${usedVerseKeys.size}`
  );
  const stream = createKrishnaStream({
    messages,
    language,
    systemPrompt,
    maxTokens,
    temperature,
    allowedVerseKeys,
    usedVerseKeys,
    rejectHeartbreakLeak,
    retrievedVerseSpeakers,
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Krishna-Phase": phase,
      "X-Krishna-Followup": isFollowUp ? "true" : "false",
      "X-Krishna-Crisis": isCrisis ? "true" : "false",
    },
  });
}
