import { Redis } from "@upstash/redis";
import { getGeminiModel, getGroqModel } from "@/lib/llm";

async function checkEndpointReachable(
  url: string,
  headers?: Record<string, string>
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers,
      signal: controller.signal,
    });
    return res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(): Promise<Response> {
  const groqKey = process.env.GROQ_API_KEY?.trim() ?? "";
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim() ?? "";
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? "";

  const [groqReachable, geminiReachable, upstashReachable] = await Promise.all([
    groqKey
      ? checkEndpointReachable("https://api.groq.com/openai/v1/models", {
          Authorization: `Bearer ${groqKey}`,
        })
      : Promise.resolve(false),
    geminiKey
      ? checkEndpointReachable(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKey)}`
        )
      : Promise.resolve(false),
    upstashUrl && upstashToken
      ? (async () => {
          try {
            const redis = new Redis({ url: upstashUrl, token: upstashToken });
            await redis.ping();
            return true;
          } catch {
            return false;
          }
        })()
      : Promise.resolve(false),
  ]);

  const anyLlmOk = groqReachable || geminiReachable;
  const status = anyLlmOk ? "ok" : "degraded";

  return Response.json(
    {
      status,
      groqKey: Boolean(groqKey),
      geminiKey: Boolean(geminiKey),
      upstashConfigured: Boolean(upstashUrl && upstashToken),
      groqModel: getGroqModel(),
      geminiModel: getGeminiModel(),
      checks: {
        groq: { configured: Boolean(groqKey), reachable: groqReachable },
        gemini: { configured: Boolean(geminiKey), reachable: geminiReachable },
        upstash: {
          configured: Boolean(upstashUrl && upstashToken),
          reachable: upstashReachable,
        },
      },
    },
    { status: anyLlmOk ? 200 : 503 }
  );
}
