import {
  GEMINI_TTS_MODEL,
  GEMINI_TTS_VOICE,
  synthesizeKrishnaSpeech,
} from "@/lib/tts";

export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const results: Record<string, unknown> = {
    model: GEMINI_TTS_MODEL,
    voice: GEMINI_TTS_VOICE,
  };

  for (const [key, sample] of [
    ["en", { text: "Take a calm breath, my friend, and focus on this next hour.", language: "en" as const }],
    ["hi", { text: "शांत होकर एक गहरी साँस लो, मेरे दोस्त, और अभी के काम पर ध्यान दो।", language: "hi" as const }],
  ] as const) {
    try {
      const wav = await synthesizeKrishnaSpeech(sample.text, sample.language);
      results[key] = {
        status: "ok",
        bytes: wav.length,
        hasRiffHeader: wav.subarray(0, 4).toString("ascii") === "RIFF",
      };
    } catch (err) {
      results[key] = {
        status: "error",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return Response.json(results);
}
