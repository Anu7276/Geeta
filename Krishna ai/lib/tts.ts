import { GoogleGenAI } from "@google/genai";

export const GEMINI_TTS_MODEL =
  process.env.GEMINI_TTS_MODEL?.trim() || "gemini-2.5-flash-preview-tts";
export const GEMINI_TTS_VOICE =
  process.env.GEMINI_TTS_VOICE?.trim() || "Charon";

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

export async function synthesizeKrishnaSpeech(
  text: string,
  language: "en" | "hi"
): Promise<Buffer> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
  });

  const styleInstruction =
    language === "hi"
      ? "Speak slowly, calmly, warmly, and kindly in natural Hindi, like a wise friend:"
      : "Speak slowly, calmly, warmly, and kindly, like a wise friend:";

  const response = await ai.models.generateContent({
    model: GEMINI_TTS_MODEL,
    contents: [
      {
        role: "user",
        parts: [{ text: `${styleInstruction} ${text}` }],
      },
    ],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: GEMINI_TTS_VOICE,
          },
        },
        languageCode: language === "hi" ? "hi-IN" : "en-US",
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => p.inlineData?.data);
  const inlineData = audioPart?.inlineData;

  if (!inlineData?.data) {
    throw new Error("Gemini TTS returned no inline audio data");
  }

  const rawBuffer = Buffer.from(inlineData.data, "base64");
  if (rawBuffer.length === 0) {
    throw new Error("Gemini TTS returned empty audio buffer");
  }

  const mime = (inlineData.mimeType ?? "").toLowerCase();
  if (mime.includes("wav")) {
    return rawBuffer;
  }

  const sampleRate = parseSampleRate(inlineData.mimeType);
  return pcmToWav(rawBuffer, sampleRate, 1, 16);
}
