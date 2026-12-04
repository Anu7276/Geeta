import https from "node:https";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

// NOTE: Edge TTS is an unofficial service, for development and demos only;
// before public launch set TTS_PROVIDER to an official provider.

export type TtsProviderName = "edge" | "gemini";

export const EDGE_TTS_VOICES = {
  en: "en-IN-PrabhatNeural",
  hi: "hi-IN-MadhurNeural",
} as const;

export interface PronunciationRule {
  pattern: RegExp;
  replacement: string;
  languages?: ReadonlyArray<"en" | "hi">;
}

/**
 * Easy-to-extend pronunciation replacement list for Edge TTS.
 * Add entries here as `{ pattern: /\bword\b/gi, replacement: "phonetic", languages: ["en"] }`.
 */
export const EDGE_PRONUNCIATION_MAP: PronunciationRule[] = [
  { pattern: /\bArjuna\b/gi, replacement: "Arjun", languages: ["en"] },
  { pattern: /\bKrishna\b/gi, replacement: "Krishnuh", languages: ["en"] },
  { pattern: /\bGita\b/gi, replacement: "Geeta", languages: ["en"] },
  { pattern: /\bdharma\b/gi, replacement: "dharm", languages: ["en"] },
  { pattern: /Tele[-‑\s]?MANAS/gi, replacement: "Tele Manas" },
  { pattern: /टेलि[-‑\s]?मानस/g, replacement: "टेली मानस", languages: ["hi"] },
];

export function applyPronunciationMap(text: string, language: "en" | "hi"): string {
  let out = text;
  for (const rule of EDGE_PRONUNCIATION_MAP) {
    if (rule.languages && !rule.languages.includes(language)) {
      continue;
    }
    out = out.replace(rule.pattern, rule.replacement);
  }
  // Read multi-digit helpline numbers (e.g. 14416, 1-800-891-4416) digit by digit
  out = out.replace(/\b\d(?:[\d-‑]{2,}\d)\b/g, (num) =>
    num.replace(/[-‑]/g, "").split("").join(" ")
  );
  // Ensure natural pause after Hindi danda "।"
  out = out.replace(/।(?!\s|$)/g, "। ");
  return out;
}

export const GEMINI_TTS_MODEL =
  process.env.GEMINI_TTS_MODEL?.trim() || "gemini-2.5-flash-preview-tts";
export const GEMINI_TTS_VOICE =
  process.env.GEMINI_TTS_VOICE?.trim() || "Charon";

const TTS_TIMEOUT_MS = 8000;
const MAX_TTS_CACHE = 60;
const CIRCUIT_BREAKER_THRESHOLD = 2;
const CIRCUIT_BREAKER_COOLDOWN_MS = 10 * 60 * 1000;

interface CircuitState {
  consecutiveFailures: number;
  openUntilMs: number;
  loggedOpen: boolean;
}

const circuitBreakers: Record<TtsProviderName, CircuitState> = {
  edge: { consecutiveFailures: 0, openUntilMs: 0, loggedOpen: false },
  gemini: { consecutiveFailures: 0, openUntilMs: 0, loggedOpen: false },
};

interface CachedAudio {
  buffer: Buffer;
  contentType: "audio/mpeg" | "audio/wav";
  voice: string;
}

const serverAudioCache = new Map<string, CachedAudio>();

// Persistent HTTPS keep-alive agent for Gemini TTS
const keepAliveAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 10,
  keepAliveMsecs: 30_000,
});

export function getConfiguredTtsProvider(): TtsProviderName {
  const raw = process.env.TTS_PROVIDER?.trim().toLowerCase();
  if (raw === "gemini") return "gemini";
  return "edge";
}

function isCircuitOpen(provider: TtsProviderName, now = Date.now()): boolean {
  const state = circuitBreakers[provider];
  if (state.openUntilMs > now) {
    return true;
  }
  if (state.openUntilMs > 0 && state.openUntilMs <= now) {
    state.openUntilMs = 0;
    state.consecutiveFailures = 0;
    state.loggedOpen = false;
  }
  return false;
}

function recordProviderSuccess(provider: TtsProviderName): void {
  const state = circuitBreakers[provider];
  state.consecutiveFailures = 0;
  state.openUntilMs = 0;
  state.loggedOpen = false;
}

function isRetryableStatusOrNetwork(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status;
  if (typeof status === "number") {
    return status === 429 || status >= 500;
  }
  return true;
}

function recordProviderFailure(provider: TtsProviderName, error: unknown): void {
  if (!isRetryableStatusOrNetwork(error)) return;
  const state = circuitBreakers[provider];
  state.consecutiveFailures += 1;
  if (state.consecutiveFailures >= CIRCUIT_BREAKER_THRESHOLD) {
    state.openUntilMs = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
    if (!state.loggedOpen) {
      state.loggedOpen = true;
      console.warn(
        `[tts] Circuit breaker opened for provider "${provider}" for 10 minutes after ${state.consecutiveFailures} consecutive 429/5xx failures.`
      );
    }
  }
}

async function synthesizeWithEdgeOnce(
  text: string,
  language: "en" | "hi"
): Promise<CachedAudio> {
  const voice = EDGE_TTS_VOICES[language];
  const preparedText = applyPronunciationMap(text, language);
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: TTS_TIMEOUT_MS,
    synthesisTimeoutMs: TTS_TIMEOUT_MS,
  });

  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(preparedText, { rate: "-5%" });

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const timer = setTimeout(() => {
        audioStream.destroy(new Error(`Edge TTS timeout (${TTS_TIMEOUT_MS}ms)`));
      }, TTS_TIMEOUT_MS);

      audioStream.on("data", (chunk: Buffer) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on("end", () => {
        clearTimeout(timer);
        resolve(Buffer.concat(chunks));
      });
      audioStream.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    if (buffer.length === 0) {
      throw new Error("Edge TTS returned empty audio stream");
    }

    return { buffer, contentType: "audio/mpeg", voice };
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore close errors
    }
  }
}

async function synthesizeWithEdge(
  text: string,
  language: "en" | "hi"
): Promise<CachedAudio> {
  try {
    return await synthesizeWithEdgeOnce(text, language);
  } catch {
    // Retry once if the WebSocket handshake or stream failed
    return await synthesizeWithEdgeOnce(text, language);
  }
}

let edgeWarmPromise: Promise<void> | null = null;

/**
 * Warms Edge TTS connections for both voices without ever throwing or triggering the circuit breaker.
 */
export function warmEdgeTts(): Promise<void> {
  if (getConfiguredTtsProvider() !== "edge") {
    return Promise.resolve();
  }
  if (edgeWarmPromise) {
    return edgeWarmPromise;
  }

  edgeWarmPromise = (async () => {
    try {
      await Promise.allSettled([
        synthesizeWithEdgeOnce("hi", "en"),
        synthesizeWithEdgeOnce("नमस्ते", "hi"),
      ]);
      console.info("[tts] Edge TTS warm-up completed for en & hi voices.");
    } catch {
      // Warm-up failure must never crash or open the circuit breaker
    }
  })();

  return edgeWarmPromise;
}

if (
  typeof process !== "undefined" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  getConfiguredTtsProvider() === "edge"
) {
  void warmEdgeTts();
}

function pcmToWav(
  pcmBuffer: Buffer,
  sampleRate = 24000,
  channels = 1,
  bitsPerSample = 16
): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function parseSampleRate(mimeType?: string): number {
  if (!mimeType) return 24000;
  const match = /rate=(\d+)/i.exec(mimeType);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000) {
      return parsed;
    }
  }
  return 24000;
}

class TtsHttpError extends Error {
  status: number;
  body: string;
  constructor(status: number, body: string) {
    super(`HTTP ${status}: ${body.slice(0, 300)}`);
    this.status = status;
    this.body = body;
  }
}

function postGeminiTtsOnce(
  apiKey: string,
  payloadJson: string
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: "generativelanguage.googleapis.com",
        path: `/v1beta/models/${encodeURIComponent(GEMINI_TTS_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        method: "POST",
        agent: keepAliveAgent,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payloadJson),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          const status = res.statusCode ?? 500;
          if (status >= 200 && status < 300) {
            resolve({ status, body });
          } else {
            reject(new TtsHttpError(status, body));
          }
        });
      }
    );

    req.setTimeout(TTS_TIMEOUT_MS, () => {
      req.destroy(new Error(`Gemini TTS timeout (${TTS_TIMEOUT_MS}ms)`));
    });

    req.on("error", (err) => reject(err));
    req.write(payloadJson);
    req.end();
  });
}

async function synthesizeWithGemini(
  text: string,
  language: "en" | "hi"
): Promise<CachedAudio> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const promptText = `Speak calmly and warmly: ${text}`;
  const payload = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: promptText }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: GEMINI_TTS_VOICE },
        },
        languageCode: language === "hi" ? "hi-IN" : "en-US",
      },
    },
  });

  let resBody: string;
  try {
    const res = await postGeminiTtsOnce(apiKey, payload);
    resBody = res.body;
  } catch (firstErr) {
    const status = (firstErr as { status?: number })?.status;
    if (status === 429 || status === 400 || status === 401 || status === 403) {
      throw firstErr;
    }
    const retryRes = await postGeminiTtsOnce(apiKey, payload);
    resBody = retryRes.body;
  }

  const parsed = JSON.parse(resBody) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
      };
    }>;
  };

  const parts = parsed.candidates?.[0]?.content?.parts ?? [];
  const inlineData = parts.find((p) => p.inlineData?.data)?.inlineData;
  if (!inlineData?.data) {
    throw new Error("Gemini TTS returned no inline audio data");
  }

  const rawBuffer = Buffer.from(inlineData.data, "base64");
  if (rawBuffer.length === 0) {
    throw new Error("Gemini TTS returned empty audio buffer");
  }

  const mime = (inlineData.mimeType ?? "").toLowerCase();
  const wav = mime.includes("wav")
    ? rawBuffer
    : pcmToWav(rawBuffer, parseSampleRate(inlineData.mimeType), 1, 16);

  return { buffer: wav, contentType: "audio/wav", voice: GEMINI_TTS_VOICE };
}

export async function synthesizeKrishnaSpeech(
  text: string,
  language: "en" | "hi"
): Promise<{
  buffer: Buffer;
  contentType: "audio/mpeg" | "audio/wav";
  provider: TtsProviderName;
  voice: string;
  serverApiMs: number;
  cached: boolean;
}> {
  const provider = getConfiguredTtsProvider();
  const cacheKey = `${provider}:${language}:${text}`;
  const cached = serverAudioCache.get(cacheKey);
  if (cached) {
    return {
      buffer: cached.buffer,
      contentType: cached.contentType,
      provider,
      voice: cached.voice,
      serverApiMs: 0,
      cached: true,
    };
  }

  if (isCircuitOpen(provider)) {
    throw new Error(`Circuit breaker open for TTS provider "${provider}"`);
  }

  const t0 = performance.now();
  try {
    const result =
      provider === "gemini"
        ? await synthesizeWithGemini(text, language)
        : await synthesizeWithEdge(text, language);
    const serverApiMs = Math.round(performance.now() - t0);
    recordProviderSuccess(provider);

    if (serverAudioCache.size >= MAX_TTS_CACHE) {
      const oldest = serverAudioCache.keys().next().value;
      if (oldest !== undefined) serverAudioCache.delete(oldest);
    }
    serverAudioCache.set(cacheKey, result);

    return {
      buffer: result.buffer,
      contentType: result.contentType,
      provider,
      voice: result.voice,
      serverApiMs,
      cached: false,
    };
  } catch (err) {
    recordProviderFailure(provider, err);
    throw err;
  }
}
