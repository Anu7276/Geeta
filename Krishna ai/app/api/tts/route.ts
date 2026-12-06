import {
  checkRateLimit,
  getClientIp,
  getFriendlyRateLimitMessage,
  isSuspiciousBotRequest,
} from "@/lib/rateLimit";
import {
  getConfiguredTtsProvider,
  synthesizeKrishnaSpeech,
} from "@/lib/tts";

const MAX_TTS_CHARS = 800;
const TTS_LIMITS = { maxPerMinute: 20, maxPerDay: 200 };

export async function POST(req: Request): Promise<Response> {
  if (isSuspiciousBotRequest(req)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }
  const ip = getClientIp(req);
  const rateLang = req.headers
    .get("accept-language")
    ?.toLowerCase()
    .includes("hi")
    ? "hi"
    : "en";
  const rate = await checkRateLimit("tts", ip, TTS_LIMITS);
  if (!rate.allowed) {
    return Response.json(
      { error: getFriendlyRateLimitMessage(rateLang, rate.reason) },
      { status: rate.status ?? 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Body must be a JSON object." }, { status: 400 });
  }

  const { text, language } = body as { text?: unknown; language?: unknown };
  if (language !== "en" && language !== "hi") {
    return Response.json(
      { error: 'language must be "en" or "hi".' },
      { status: 400 }
    );
  }

  if (typeof text !== "string" || text.trim().length === 0) {
    return Response.json(
      { error: "text must be a non-empty string." },
      { status: 400 }
    );
  }

  const trimmed = text.trim();
  if (trimmed.length > MAX_TTS_CHARS) {
    return Response.json(
      { error: `text cannot exceed ${MAX_TTS_CHARS} characters.` },
      { status: 400 }
    );
  }

  const provider = getConfiguredTtsProvider();
  try {
    const { buffer, contentType, voice, serverApiMs, cached } =
      await synthesizeKrishnaSpeech(trimmed, language);

    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[api/tts] provider=${provider} voice=${voice} lang=${language} chars=${trimmed.length} bytes=${buffer.length} serverApiMs=${serverApiMs} cached=${cached}`
      );
    }

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
        "X-TTS-Server-Ms": String(serverApiMs),
        "X-TTS-Provider": provider,
        "X-TTS-Voice": voice,
        "X-TTS-Cached": cached ? "1" : "0",
      },
    });
  } catch (error) {
    const httpStatus =
      typeof (error as { status?: unknown })?.status === "number"
        ? (error as { status: number }).status
        : null;
    const errorCode = error instanceof Error ? error.name : "TTS_ERROR";
    console.error("[api/tts] Synthesis failed:", {
      provider,
      httpStatus,
      errorCode,
    });
    return Response.json(
      { error: "Voice service unavailable." },
      { status: 503 }
    );
  }
}
