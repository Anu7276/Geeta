import https from "node:https";

export const GEMINI_TTS_MODEL =
  process.env.GEMINI_TTS_MODEL?.trim() || "gemini-2.5-flash-preview-tts";
export const GEMINI_TTS_VOICE =
  process.env.GEMINI_TTS_VOICE?.trim() || "Charon";

const TTS_TIMEOUT_MS = 8000;
const MAX_TTS_CACHE = 60;

// Persistent HTTPS keep-alive agent to reuse TLS connections to Google APIs
const keepAliveAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 10,
  keepAliveMsecs: 30_000,
});

const serverWavCache = new Map<string, Buffer>();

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

export async function synthesizeKrishnaSpeech(
  text: string,
  language: "en" | "hi"
): Promise<{ wav: Buffer; serverApiMs: number; cached: boolean }> {
  const cacheKey = `${language}:${text}`;
  const cached = serverWavCache.get(cacheKey);
  if (cached) {
    return { wav: cached, serverApiMs: 0, cached: true };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  // Keep style instruction to one short line to minimize TTS latency
  const promptText =
    language === "hi"
      ? `Speak calmly and warmly: ${text}`
      : `Speak calmly and warmly: ${text}`;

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

  const t0 = performance.now();
  let resBody: string;
  try {
    const res = await postGeminiTtsOnce(apiKey, payload);
    resBody = res.body;
  } catch (firstErr) {
    // Do not retry 429 quota or 400 bad request; retry once on timeout / network / 5xx
    const status = (firstErr as { status?: number })?.status;
    if (status === 429 || status === 400 || status === 401 || status === 403) {
      throw firstErr;
    }
    const retryRes = await postGeminiTtsOnce(apiKey, payload);
    resBody = retryRes.body;
  }
  const serverApiMs = Math.round(performance.now() - t0);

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

  if (serverWavCache.size >= MAX_TTS_CACHE) {
    const oldest = serverWavCache.keys().next().value;
    if (oldest !== undefined) serverWavCache.delete(oldest);
  }
  serverWavCache.set(cacheKey, wav);

  return { wav, serverApiMs, cached: false };
}
