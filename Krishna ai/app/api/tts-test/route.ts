import {
  GEMINI_TTS_MODEL,
  GEMINI_TTS_VOICE,
  synthesizeKrishnaSpeech,
} from "@/lib/tts";

export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const { wav, serverApiMs, cached } = await synthesizeKrishnaSpeech(
      "Hello my friend",
      "en"
    );
    return Response.json({
      model: GEMINI_TTS_MODEL,
      voice: GEMINI_TTS_VOICE,
      apiKeyExists: Boolean(process.env.GEMINI_API_KEY?.trim()),
      status: "ok",
      httpStatus: 200,
      serverApiMs,
      cached,
      error: null,
      audioByteLength: wav.length,
      hasRiffHeader: wav.subarray(0, 4).toString("ascii") === "RIFF",
    });
  } catch (err) {
    const httpStatus =
      typeof (err as { status?: unknown })?.status === "number"
        ? (err as { status: number }).status
        : null;
    const raw = err instanceof Error ? err.message : String(err);
    const key = process.env.GEMINI_API_KEY?.trim() ?? "";
    const redacted = key.length > 4 ? raw.split(key).join("[REDACTED]") : raw;
    return Response.json({
      model: GEMINI_TTS_MODEL,
      voice: GEMINI_TTS_VOICE,
      apiKeyExists: Boolean(key),
      status: "error",
      httpStatus,
      error: redacted.slice(0, 300),
      audioByteLength: 0,
      hasRiffHeader: false,
    });
  }
}
