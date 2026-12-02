import {
  getConfiguredTtsProvider,
  synthesizeKrishnaSpeech,
} from "@/lib/tts";

const MAX_TTS_CHARS = 800;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 40;
const ipTimestamps = new Map<string, number[]>();

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(ip: string, now = Date.now()): boolean {
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (ipTimestamps.get(ip) ?? []).filter((t) => t > windowStart);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipTimestamps.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipTimestamps.set(ip, recent);
  if (ipTimestamps.size > 1000) {
    for (const [k, v] of ipTimestamps) {
      const active = v.filter((t) => t > windowStart);
      if (active.length === 0) ipTimestamps.delete(k);
      else ipTimestamps.set(k, active);
    }
  }
  return false;
}

export async function POST(req: Request): Promise<Response> {
  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    return Response.json(
      { error: "Too many voice requests. Please wait a moment." },
      { status: 429 }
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
    const rawMsg = error instanceof Error ? error.message : String(error);
    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
    const redacted =
      apiKey.length > 4 ? rawMsg.split(apiKey).join("[REDACTED]") : rawMsg;
    console.error("[api/tts] Synthesis failed:", {
      provider,
      apiKeyExists: provider === "gemini" ? Boolean(apiKey) : "not-needed",
      httpStatus,
      responseBody: redacted.slice(0, 300),
    });
    return Response.json(
      { error: "Voice service unavailable." },
      { status: 503 }
    );
  }
}
