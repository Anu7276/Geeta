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
import {
  checkDailyGlobalBudget,
  checkRateLimit,
  getClientIp,
  getFriendlyDailyBudgetMessage,
  getFriendlyRateLimitMessage,
  isSuspiciousBotRequest,
  recordDailyLlmCalls,
} from "@/lib/rateLimit";
import {
  buildChatCacheKey,
  getCachedChatReply,
  setCachedChatReply,
} from "@/lib/responseCache";
import { warmEdgeTts } from "@/lib/tts";
import {
  classifySelfHarmRisk,
  createKrishnaStream,
  getGeminiModel,
  getGroqModel,
  type ChatMessage,
} from "@/lib/llm";

export const maxDuration = 30;

console.info("[api/chat] Startup config:", {
  groqKeyDefined: Boolean(process.env.GROQ_API_KEY?.trim()),
  geminiKeyDefined: Boolean(process.env.GEMINI_API_KEY?.trim()),
  groqModel: getGroqModel(),
  geminiModel: getGeminiModel(),
});

const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 500;
const MAX_PROFILE_FIELD_LENGTH = 200;
const CHAT_LIMITS = { maxPerMinute: 20, maxPerDay: 200 };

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

function getFixedCrisisReply(language: Language): string {
  if (language === "hi") {
    return "मित्र, तुम्हारी ज़िन्दगी बहुत कीमती है और तुम अकेले नहीं हो। कृपया अभी किसी भरोसेमंद दोस्त, परिवार के सदस्य या पास के किसी व्यक्ति से बात करो। भारत में तुम अभी Tele-MANAS हेल्पलाइन 14416 या 1-800-891-4416 (24/7, निःशुल्क) पर कॉल कर सकते हो, या अगर किसी अन्य देश में हो तो अपने नज़दीकी इमरजेंसी नंबर पर तुरंत संपर्क करो।";
  }
  return "Your life truly matters, and you are not alone. Please reach out right now to a trusted friend, family member, or someone nearby who can be with you. In India, you can call Tele-MANAS at 14416 or 1-800-891-4416 (24/7, free and confidential), or contact your local emergency number if you are outside India.";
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
  const reqStartMs = performance.now();
  try {
    void warmEdgeTts();
    if (isSuspiciousBotRequest(req)) {
      return jsonError("Forbidden.", 403);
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

  let appendSafetyFooter = false;
  let classifierCalls = 0;
  const mockFail =
    process.env.NODE_ENV !== "production" &&
    req.headers.get("x-mock-classifier-fail") === "1";

  // 1. Cheap keyword crisis check runs FIRST (before rate limit, Redis, or LLM).
  // 2. Rate limit runs next for non-keyword-crisis requests.
  if (!isCrisis) {
    const clientIp = getClientIp(req);
    const rateLang = req.headers
      .get("accept-language")
      ?.toLowerCase()
      .includes("hi")
      ? "hi"
      : language;
    const rate = await checkRateLimit("chat", clientIp, CHAT_LIMITS);
    if (!rate.allowed) {
      return jsonError(
        getFriendlyRateLimitMessage(rateLang, rate.reason),
        rate.status ?? 429
      );
    }

    const budget = await checkDailyGlobalBudget();
    if (!budget.allowed) {
      return jsonError(getFriendlyDailyBudgetMessage(rateLang), 503);
    }

    // 3. LLM safety classifier runs AFTER rate limit for indirect/ambiguous hopelessness.
    if (needsSafetyModelCheck(lastUserMsg)) {
      const cls = await classifySelfHarmRisk(lastUserMsg, { mockFail });
      classifierCalls = cls.llmCalls;
      if (cls.isCrisis) {
        isCrisis = true;
        phase = "guide";
        isFollowUp = false;
        reason = "crisis_safety_classified";
      } else if (cls.classifierFailed) {
        appendSafetyFooter = true;
      }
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

  // Flagged crisis messages (keyword OR classifier): skip verse retrieval, cache, and LLM; return fixed crisis reply
  if (isCrisis) {
    const prepMs = Math.round(performance.now() - reqStartMs);
    console.info(
      `[api/chat] phase=guide reason=${reason} crisis=true verses=none llmCalls=${classifierCalls} prepMs=${prepMs}`
    );
    return new Response(getFixedCrisisReply(language), {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Krishna-Phase": "guide",
        "X-Krishna-Followup": "false",
        "X-Krishna-Crisis": "true",
        "X-Krishna-Safety-Footer": "false",
        "X-Krishna-Cache": "BYPASS",
        "X-Krishna-LLM-Calls": String(classifierCalls),
      },
    });
  }

  // Check response cache for identical non-crisis, non-follow-up queries
  const cacheEligible =
    !isCrisis && !isFollowUp && !mockFail && usedVerseKeys.size === 0;
  const cacheKey = cacheEligible
    ? buildChatCacheKey(language, phase, lastUserMsg)
    : null;
  if (cacheKey) {
    const cachedReply = await getCachedChatReply(cacheKey);
    if (cachedReply) {
      if (classifierCalls > 0) {
        void recordDailyLlmCalls(classifierCalls);
      }
      const prepMs = Math.round(performance.now() - reqStartMs);
      console.info(
        `[api/chat] phase=${phase} cache=HIT crisis=false llmCalls=${classifierCalls} prepMs=${prepMs}`
      );
      const finalCached =
        appendSafetyFooter && !cachedReply.includes("14416")
          ? cachedReply +
            (language === "hi"
              ? "\n\nअगर मन बहुत भारी लगे, तो तुम कभी भी Tele-MANAS हेल्पलाइन 14416 या 1-800-891-4416 (24/7, निःशुल्क) पर बात कर सकते हो।"
              : "\n\nIf things feel overwhelming, you can call Tele-MANAS anytime at 14416 or 1-800-891-4416 (24/7, free).")
          : cachedReply;
      return new Response(finalCached, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Krishna-Phase": phase,
          "X-Krishna-Followup": "false",
          "X-Krishna-Crisis": "false",
          "X-Krishna-Safety-Footer": appendSafetyFooter ? "true" : "false",
          "X-Krishna-Cache": "HIT",
          "X-Krishna-LLM-Calls": String(classifierCalls),
        },
      });
    }
  }

  let systemPrompt: string;
  let maxTokens = 600;
  let temperature = 0.6;
  let allowedVerseKeys: Set<string> = new Set();
  let rejectHeartbreakLeak = false;
  let retrievedVerseSpeakers: Array<{ key: string; speaker: string }> = [];
  let retrievedVerseScoreLogs: string[] = [];
  let noVerseRetrieved = false;
  let retrievedVerseMeanings: string[] = [];
  let retrievedVerseMaxScore = 0;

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
    retrievedVerseScoreLogs = retrieved.verseScores.map(
      (s) => `${s.key}:${s.score}`
    );
    retrievedVerseMaxScore = retrieved.verseScores.reduce(
      (max, s) => (s.score > max ? s.score : max),
      0
    );
    noVerseRetrieved = retrieved.verses.length === 0;
    retrievedVerseMeanings = retrieved.verses
      .map((v) => (language === "hi" ? v.meaning_hi : v.meaning_en))
      .filter((m): m is string => Boolean(m));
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

  const estimatedLlmCalls = classifierCalls + 1;
  void recordDailyLlmCalls(estimatedLlmCalls);
  const prepMs = Math.round(performance.now() - reqStartMs);
  console.info(
    `[api/chat] phase=${phase} reason=${reason} crisis=${isCrisis} followUp=${isFollowUp} verses=${retrievedVerseScoreLogs.join(",") || "none"} llmCalls=${estimatedLlmCalls} prepMs=${prepMs}`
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
    noVerseRetrieved,
    retrievedVerseMeanings,
    retrievedVerseMaxScore,
    isCrisis,
    appendSafetyFooter,
    onComplete: cacheKey
      ? async (finalText) => {
          if (
            !finalText.includes("momentarily quiet") &&
            !finalText.includes("विचार कुछ क्षण के लिए शांत")
          ) {
            await setCachedChatReply(cacheKey, finalText);
          }
        }
      : undefined,
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Krishna-Phase": phase,
      "X-Krishna-Followup": isFollowUp ? "true" : "false",
      "X-Krishna-Crisis": isCrisis ? "true" : "false",
      "X-Krishna-Safety-Footer": appendSafetyFooter ? "true" : "false",
      "X-Krishna-Cache": "MISS",
      "X-Krishna-LLM-Calls": String(estimatedLlmCalls),
    },
  });
  } catch (err) {
    const code = err instanceof Error ? err.name : "CHAT_ERROR";
    console.error(`[api/chat] Unexpected error code=${code}`);
    return jsonError(
      "Unable to process your request right now. Please try again in a moment.",
      500
    );
  }
}
