import {
  checkRateLimit,
  getClientIp,
  getFriendlyRateLimitMessage,
  isSuspiciousBotRequest,
} from "@/lib/rateLimit";
import { warmEdgeTts } from "@/lib/tts";

const WARM_LIMITS = { maxPerMinute: 20, maxPerDay: 200 };

async function handleWarm(req: Request): Promise<Response> {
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
  const rate = await checkRateLimit("tts-warm", ip, WARM_LIMITS);
  if (!rate.allowed) {
    return Response.json(
      { error: getFriendlyRateLimitMessage(rateLang, rate.reason) },
      { status: rate.status ?? 429 }
    );
  }
  void warmEdgeTts();
  return Response.json({ ok: true });
}

export async function POST(req: Request): Promise<Response> {
  return handleWarm(req);
}

export async function GET(req: Request): Promise<Response> {
  return handleWarm(req);
}
