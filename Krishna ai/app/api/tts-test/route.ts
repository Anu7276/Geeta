import {
  getConfiguredTtsProvider,
  synthesizeKrishnaSpeech,
} from "@/lib/tts";

export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const provider = getConfiguredTtsProvider();
  try {
    const { buffer, contentType, voice, serverApiMs, cached } =
      await synthesizeKrishnaSpeech("Hello my friend", "en");
    return Response.json({
      provider,
      voice,
      contentType,
      status: "ok",
      httpStatus: 200,
      serverApiMs,
      cached,
      error: null,
      audioByteLength: buffer.length,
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
      provider,
      status: "error",
      httpStatus,
      error: redacted.slice(0, 300),
      audioByteLength: 0,
    });
  }
}
