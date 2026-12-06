export type RateLimitLanguage = "en" | "hi";

const MINUTE_WINDOW_MS = 60_000;
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

interface IpBucketState {
  minuteTimestamps: number[];
  dayTimestamps: number[];
}

const buckets = new Map<string, Map<string, IpBucketState>>();

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export function checkRateLimit(
  bucketName: string,
  ip: string,
  limits: { maxPerMinute: number; maxPerDay: number },
  now = Date.now()
): { allowed: boolean; reason?: "minute" | "day" } {
  let bucket = buckets.get(bucketName);
  if (!bucket) {
    bucket = new Map();
    buckets.set(bucketName, bucket);
  }

  const state = bucket.get(ip) ?? { minuteTimestamps: [], dayTimestamps: [] };
  const minuteStart = now - MINUTE_WINDOW_MS;
  const dayStart = now - DAY_WINDOW_MS;

  state.minuteTimestamps = state.minuteTimestamps.filter((t) => t > minuteStart);
  state.dayTimestamps = state.dayTimestamps.filter((t) => t > dayStart);

  if (state.minuteTimestamps.length >= limits.maxPerMinute) {
    bucket.set(ip, state);
    return { allowed: false, reason: "minute" };
  }
  if (state.dayTimestamps.length >= limits.maxPerDay) {
    bucket.set(ip, state);
    return { allowed: false, reason: "day" };
  }

  state.minuteTimestamps.push(now);
  state.dayTimestamps.push(now);
  bucket.set(ip, state);

  // Prune stale IPs to bound memory
  if (bucket.size > 2000) {
    for (const [k, v] of bucket) {
      const activeDay = v.dayTimestamps.filter((t) => t > dayStart);
      if (activeDay.length === 0) {
        bucket.delete(k);
      } else {
        v.dayTimestamps = activeDay;
        v.minuteTimestamps = v.minuteTimestamps.filter((t) => t > minuteStart);
      }
    }
  }

  return { allowed: true };
}

export function getFriendlyRateLimitMessage(
  language: RateLimitLanguage,
  reason: "minute" | "day" = "minute"
): string {
  if (language === "hi") {
    return reason === "day"
      ? "मित्र, आज के लिए बहुत सारे संदेश हो गए हैं। कृपया कल फिर से बात करें।"
      : "मित्र, एक मिनट में बहुत सारे अनुरोध आ गए हैं। कृपया कुछ सेकंड रुककर फिर से प्रयास करें।";
  }
  return reason === "day"
    ? "My friend, you have reached today's message limit. Please return tomorrow."
    : "My friend, too many requests arrived at once. Please pause a moment and try again.";
}

const BLOCKED_BOT_UA_RE =
  /(?:scrapy|sqlmap|nikto|nmap|masscan|zgrab|gobuster|dirbuster|python-urllib|aiohttp|httpclient|libwww-perl|wget)/i;

export function isSuspiciousBotRequest(req: Request): boolean {
  const ua = req.headers.get("user-agent")?.trim() ?? "";
  if (BLOCKED_BOT_UA_RE.test(ua)) {
    return true;
  }
  // In production, reject requests with completely missing User-Agent
  if (process.env.NODE_ENV === "production" && ua.length === 0) {
    return true;
  }
  return false;
}
