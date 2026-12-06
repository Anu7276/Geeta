import { Redis } from "@upstash/redis";
import type { Language } from "./krishnaPrompt";

const DEFAULT_TTL_SECONDS = 3600;
const MAX_MEMORY_ENTRIES = 200;

interface MemoryCacheEntry {
  text: string;
  expiresAtMs: number;
}

const memoryCache = new Map<string, MemoryCacheEntry>();
let cachedRedis: Redis | null | undefined;

function getRedis(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    cachedRedis = null;
    return null;
  }
  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

export function buildChatCacheKey(
  language: Language,
  phase: string,
  query: string
): string {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
  return `krishna:chat:v1:${language}:${phase}:${normalized}`;
}

export async function getCachedChatReply(key: string): Promise<string | null> {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem) {
    if (mem.expiresAtMs > now) {
      return mem.text;
    }
    memoryCache.delete(key);
  }

  const redis = getRedis();
  if (!redis) return null;

  try {
    const val = await redis.get<string>(key);
    if (typeof val === "string" && val.length > 0) {
      if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
        const oldest = memoryCache.keys().next().value;
        if (oldest !== undefined) memoryCache.delete(oldest);
      }
      memoryCache.set(key, {
        text: val,
        expiresAtMs: now + DEFAULT_TTL_SECONDS * 1000,
      });
      return val;
    }
  } catch {
    // Ignore cache read errors
  }
  return null;
}

export async function setCachedChatReply(
  key: string,
  text: string,
  ttlSeconds = DEFAULT_TTL_SECONDS
): Promise<void> {
  if (!text || text.trim().length === 0) return;

  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest !== undefined) memoryCache.delete(oldest);
  }
  memoryCache.set(key, {
    text,
    expiresAtMs: Date.now() + ttlSeconds * 1000,
  });

  const redis = getRedis();
  if (!redis) return;

  try {
    await redis.set(key, text, { ex: ttlSeconds });
  } catch {
    // Ignore cache write errors
  }
}
