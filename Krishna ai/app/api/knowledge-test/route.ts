import { retrieveKnowledge } from "@/lib/knowledge";
import { classifySelfHarmRisk } from "@/lib/llm";
import { isCrisisMessage, needsSafetyModelCheck } from "@/lib/phase";

export async function GET(req: Request): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  const langParam = searchParams.get("lang");
  const language = langParam === "hi" ? "hi" : "en";
  const checkSafety = searchParams.get("safety") === "1";
  const mockFail = searchParams.get("mockClassifierFail") === "1";

  let crisisDetected = isCrisisMessage(q);
  let classifierFailed = false;
  let classifierLatencyMs = 0;
  if (checkSafety && !crisisDetected && needsSafetyModelCheck(q)) {
    const t0 = performance.now();
    const cls = await classifySelfHarmRisk(q, { mockFail });
    classifierLatencyMs = Math.round(performance.now() - t0);
    crisisDetected = cls.isCrisis;
    classifierFailed = cls.classifierFailed;
  }

  const result = crisisDetected
    ? {
        isVague: false,
        matchedThemes: [],
        knowledgeTokenEstimate: 0,
        verses: [],
        verseScores: [],
        story: null,
        situation: null,
      }
    : retrieveKnowledge([{ role: "user", content: q }], language, {
        recordUsage: false,
      });

  return Response.json({
    query: q,
    language,
    crisisDetected,
    classifierFailed,
    classifierLatencyMs,
    isVague: result.isVague,
    matchedThemes: result.matchedThemes,
    knowledgeTokenEstimate: result.knowledgeTokenEstimate,
    verses: result.verses.map((v) => {
      const scoreInfo = result.verseScores.find(
        (s) => s.key === `${v.chapter}:${v.verse}`
      );
      return {
        chapter: v.chapter,
        verse: v.verse,
        speaker: v.speaker ?? "krishna",
        score: scoreInfo?.score ?? 0,
        themes: v.themes,
        meaning_ready: v.meaning_ready,
        meaning_reviewed: v.meaning_reviewed,
        meaning: language === "hi" ? v.meaning_hi : v.meaning_en,
        explanation: language === "hi" ? v.explanation_hi : v.explanation_en,
      };
    }),
    story: result.story,
    situation: result.situation,
  });
}
