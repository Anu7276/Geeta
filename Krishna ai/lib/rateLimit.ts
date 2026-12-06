import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type RateLimitLanguage = "en" | "hi";

const HOUR_WINDOW_MS = 60 * 60 * 1000;
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface RateLimitsConfig {
  maxPerHour: number;
  maxPerDay: number;
}

export function getTrialRateLimits(): RateLimitsConfig {
  const rawHourly = Number(process.env.TRIAL_RATE_LIMIT_HOURLY);
  const rawDaily = Number(process.env.TRIAL_RATE_LIMIT_DAILY);
  return {
    maxPerHour:
      Number.isFinite(rawHourly) && rawHourly > 0 ? Math.floor(rawHourly) : 40,
    maxPerDay:
      Number.isFinite(rawDaily) && rawDaily > 0 ? Math.floor(rawDaily) : 160,
  };
}

interface IpBucketState {
  hourTimestamps: number[];
  dayTimestamps: number[];
}

const memoryBuckets = new Map<string, Map<string, IpBucketState>>();
const memoryDailyBudget = new Map<string, number>();

let cachedRedis: Redis | null | undefined;
const upstashLimiters = new Map<
  string,
  { hour: Ratelimit; day: Ratelimit }
>();

function getRedisClient(): Redis | null {
  if (cachedRedis !== undefined) {
    return cachedRedis;
  }
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    cachedRedis = null;
    return null;
  }
  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

function getUpstashPair(
  bucketName: string,
  limits: RateLimitsConfig
): { hour: Ratelimit; day: Ratelimit } | null {
  const redis = getRedisClient();
  if (!redis) return null;

  const key = `${bucketName}:${limits.maxPerHour}:${limits.maxPerDay}`;
  const existing = upstashLimiters.get(key);
  if (existing) return existing;

  const pair = {
    hour: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limits.maxPerHour, "1 h"),
      prefix: `rl:${bucketName}:h`,
    }),
    day: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limits.maxPerDay, "1 d"),
      prefix: `rl:${bucketName}:d`,
    }),
  };
  upstashLimiters.set(key, pair);
  return pair;
}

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

function checkMemoryRateLimit(
  bucketName: string,
  ip: string,
  limits: RateLimitsConfig,
  now = Date.now()
): { allowed: boolean; status?: 429; reason?: "hour" | "day" } {
  let bucket = memoryBuckets.get(bucketName);
  if (!bucket) {
    bucket = new Map();
    memoryBuckets.set(bucketName, bucket);
  }

  const state = bucket.get(ip) ?? { hourTimestamps: [], dayTimestamps: [] };
  const hourStart = now - HOUR_WINDOW_MS;
  const dayStart = now - DAY_WINDOW_MS;

  state.hourTimestamps = state.hourTimestamps.filter((t) => t > hourStart);
  state.dayTimestamps = state.dayTimestamps.filter((t) => t > dayStart);

  if (state.hourTimestamps.length >= limits.maxPerHour) {
    bucket.set(ip, state);
    return { allowed: false, status: 429, reason: "hour" };
  }
  if (state.dayTimestamps.length >= limits.maxPerDay) {
    bucket.set(ip, state);
    return { allowed: false, status: 429, reason: "day" };
  }

  state.hourTimestamps.push(now);
  state.dayTimestamps.push(now);
  bucket.set(ip, state);

  if (bucket.size > 2000) {
    for (const [k, v] of bucket) {
      const activeDay = v.dayTimestamps.filter((t) => t > dayStart);
      if (activeDay.length === 0) {
        bucket.delete(k);
      } else {
        v.dayTimestamps = activeDay;
        v.hourTimestamps = v.hourTimestamps.filter((t) => t > hourStart);
      }
    }
  }

  return { allowed: true };
}

export async function checkRateLimit(
  bucketName: string,
  ip: string,
  limits: RateLimitsConfig
): Promise<{
  allowed: boolean;
  status?: 429 | 503;
  reason?: "hour" | "day" | "unavailable";
}> {
  const pair = getUpstashPair(bucketName, limits);
  if (!pair) {
    if (process.env.NODE_ENV === "production") {
      return { allowed: false, status: 503, reason: "unavailable" };
    }
    return checkMemoryRateLimit(bucketName, ip, limits);
  }

  try {
    const [hourRes, dayRes] = await Promise.all([
      pair.hour.limit(ip),
      pair.day.limit(ip),
    ]);
    if (!hourRes.success) {
      return { allowed: false, status: 429, reason: "hour" };
    }
    if (!dayRes.success) {
      return { allowed: false, status: 429, reason: "day" };
    }
    return { allowed: true };
  } catch {
    // If Redis is configured but unreachable at runtime, fail closed with 503
    return { allowed: false, status: 503, reason: "unavailable" };
  }
}

export function getFriendlyRateLimitMessage(
  language: RateLimitLanguage,
  reason: "hour" | "day" | "unavailable" = "hour"
): string {
  if (reason === "unavailable") {
    return language === "hi"
      ? "मित्र, सेवा अस्थायी रूप से अनुपलब्ध है। कृपया थोड़ी देर बाद प्रयास करें।"
      : "My friend, the service is temporarily unavailable. Please try again shortly.";
  }
  if (language === "hi") {
    return reason === "day"
      ? "मित्र, आज के लिए बहुत सारे संदेश हो गए हैं। कृपया कल फिर से बात करें।"
      : "मित्र, एक घंटे में बहुत सारे संदेश हो गए हैं। कृपया थोड़ी देर रुककर फिर से प्रयास करें।";
  }
  return reason === "day"
    ? "My friend, you have reached today's message limit. Please return tomorrow."
    : "My friend, you have reached the hourly message limit. Please pause a little and try again.";
}

const BLOCKED_BOT_UA_RE =
  /(?:scrapy|sqlmap|nikto|nmap|masscan|zgrab|gobuster|dirbuster|python-urllib|aiohttp|httpclient|libwww-perl|wget)/i;

export function isSuspiciousBotRequest(req: Request): boolean {
  const ua = req.headers.get("user-agent")?.trim() ?? "";
  if (BLOCKED_BOT_UA_RE.test(ua)) {
    return true;
  }
  if (process.env.NODE_ENV === "production" && ua.length === 0) {
    return true;
  }
  return false;
}

export function getDailyLlmCallLimit(): number {
  const raw = Number(process.env.DAILY_LLM_CALL_LIMIT);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.floor(raw);
  }
  return 800;
}

function getDailyBudgetKey(): string {
  return `budget:llm:${new Date().toISOString().slice(0, 10)}`;
}

export async function checkDailyGlobalBudget(): Promise<{
  allowed: boolean;
  count: number;
  limit: number;
}> {
  const limit = getDailyLlmCallLimit();
  const threshold = limit * 0.9;
  const key = getDailyBudgetKey();
  const redis = getRedisClient();

  if (!redis) {
    if (process.env.NODE_ENV === "production") {
      return { allowed: false, count: limit, limit };
    }
    const count = memoryDailyBudget.get(key) ?? 0;
    return { allowed: count <= threshold, count, limit };
  }

  try {
    const raw = await redis.get<number>(key);
    const count = typeof raw === "number" ? raw : Number(raw ?? 0) || 0;
    return { allowed: count <= threshold, count, limit };
  } catch {
    return { allowed: false, count: limit, limit };
  }
}

export async function recordDailyLlmCalls(calls: number): Promise<void> {
  if (calls <= 0) return;
  const key = getDailyBudgetKey();
  const redis = getRedisClient();

  if (!redis) {
    const current = memoryDailyBudget.get(key) ?? 0;
    memoryDailyBudget.set(key, current + calls);
    return;
  }

  try {
    const next = await redis.incrby(key, calls);
    if (next <= calls) {
      await redis.expire(key, 86_400);
    }
  } catch {
    // Best-effort counter update; never fail the user response here.
  }
}

export function getFriendlyDailyBudgetMessage(
  language: RateLimitLanguage
): string {
  return language === "hi"
    ? "मित्र, आज के लिए सेवा की सीमा पूरी हो गई है। कृपया थोड़ी देर बाद फिर से आएं।"
    : "My friend, today's capacity has been reached. Please come back later.";
}
