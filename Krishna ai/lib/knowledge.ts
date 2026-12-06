import fs from "fs";
import path from "path";
import type { Language } from "./krishnaPrompt";

export type VerseSpeaker = "krishna" | "arjuna" | "sanjaya" | "dhritarashtra";

export function getSpeakerIntro(
  speaker: VerseSpeaker | undefined,
  language: Language
): string {
  const s = speaker ?? "krishna";
  if (language === "hi") {
    switch (s) {
      case "arjuna":
        return "अर्जुन ने एक बार मुझसे कहा था";
      case "sanjaya":
        return "संजय बताते हैं";
      case "dhritarashtra":
        return "धृतराष्ट्र पूछते हैं";
      default:
        return "मैंने अर्जुन से कहा था";
    }
  }
  switch (s) {
    case "arjuna":
      return "Arjuna once said to me";
    case "sanjaya":
      return "Sanjaya narrates";
    case "dhritarashtra":
      return "Dhritarashtra asks";
    default:
      return "I told Arjuna";
  }
}

export interface KnowledgeVerse {
  chapter: number;
  verse: number;
  sanskrit: string;
  transliteration: string;
  text_ok: boolean;
  meaning_ready: boolean;
  meaning_reviewed: boolean;
  speaker?: "krishna" | "arjuna" | "sanjaya" | "dhritarashtra";
  usage_note?: string;
  excluded_reason?: string;
  themes: string[];
  situations: string[];
  meaning_en: string | null;
  meaning_hi: string | null;
  explanation_en: string | null;
  explanation_hi: string | null;
}

export interface KnowledgeSituation {
  id: string;
  title_en: string;
  title_hi: string;
  themes: string[];
  whats_really_happening: string;
  gita_idea: string;
  what_is_right: string;
  practical_steps: string[];
  mistakes_to_avoid: string[];
}

export interface KnowledgeStory {
  id: string;
  title: string;
  summary: string;
  lesson: string;
  themes: string[];
}

interface KnowledgeStore {
  verses: KnowledgeVerse[];
  situations: KnowledgeSituation[];
  stories: KnowledgeStory[];
  characterBrief: string;
}

const THEME_KEYWORDS: Record<string, string[]> = {
  anger: [
    "anger", "angry", "mad", "furious", "rage", "irritated", "frustrated", "hate",
    "gussa", "krodh", "chid", "bhadak", "गुस्सा", "क्रोध", "चिढ़"
  ],
  fear: [
    "fear", "scared", "afraid", "terrified", "panic", "nervous", "phobia",
    "dar", "darr", "ghabra", "ghabrahat", "डर", "घबरा", "भय"
  ],
  grief: [
    "grief", "sad", "crying", "cry", "heartbroken", "loss", "died", "miss",
    "dukh", "dukhi", "udaas", "rona", "shok", "दुख", "उदास", "शोक", "रो"
  ],
  attachment: [
    "attached", "attachment", "cling", "obsess", "let go", "move on", "addicted", "phone", "scroll", "reels", "instagram", "youtube",
    "moh", "lat", "chhod", "चिपक", "लत", "मोह", "फ़ोन", "मोबाइल"
  ],
  duty: [
    "duty", "study", "exam", "exams", "work", "job", "responsibility", "career", "college", "dharma",
    "right and wrong", "right or wrong",
    "padhai", "pariksha", "kaam", "kartavya", "पढ़ाई", "परीक्षा", "काम", "कर्तव्य", "धर्म", "सही-गलत", "सही गलत", "क्या सही"
  ],
  discipline: [
    "discipline", "habit", "routine", "consistent", "focus", "phone", "addiction", "distracted", "binge", "sleep",
    "niyam", "aadat", "lat", "अनुशासन", "आदत", "लत"
  ],
  focus: [
    "focus", "concentrate", "distract", "scattered", "attention", "study", "exam", "meditation", "wandering",
    "dhyan", "ekagra", "bhatak", "ध्यान", "एकाग्र", "भटक", "मन भटक", "भटकना", "मेडिटेशन"
  ],
  overthinking: [
    "overthinking", "overthink", "thoughts", "mind racing", "thought loop", "mental loop", "spiral", "replaying", "cant sleep", "restless",
    "zyada soch", "jyada soch", "soch raha", "soch rahi", "dimag", "ज़्यादा सोच", "सोचता", "दिमाग", "बेचैन", "बेचैनी", "चंचल"
  ],
  heartbreak: [
    "breakup", "broke up", "ex", "dumped", "heartbreak", "love", "relationship ended",
    "dil toota", "pyaar", "pyar", "chhod diya", "ब्रेकअप", "दिल टूट", "प्यार"
  ],
  betrayal: [
    "betrayal", "betrayed", "cheat", "cheated", "cheating", "lied", "backstab", "trust",
    "dhokha", "dhoka", "vishwas", "धोखा", "विश्वास", "छल"
  ],
  failure: [
    "fail", "failed", "failure", "rejected", "rejection", "lost", "marks", "low score", "flunked",
    "haar", "asafal", "nakam", "हार", "असफल", "फेल"
  ],
  ego: [
    "ego", "pride", "insult", "respect", "arrogant", "hurt pride", "revenge", "prove",
    "ahankar", "ghamand", "izzat", "अहंकार", "घमंड", "बदला"
  ],
  motivation: [
    "motivate", "motivation", "unmotivated", "hopeless", "give up", "quitting", "pointless", "tired",
    "prerit", "himmat", "thak", "प्रेरित", "हिम्मत", "थक"
  ],
  comparison: [
    "compare", "comparison", "jealous", "jealousy", "envy", "behind", "everyone else", "peers",
    "tulna", "jalan", "irsha", "तुलना", "जलन", "ईर्ष्या"
  ],
  laziness: [
    "lazy", "laziness", "procrastinate", "procrastination", "avoiding", "delay", "putting off", "bed",
    "alsi", "alas", "taalna", "kal karenge", "आलसी", "आलस्य", "टाल"
  ],
  relationships: [
    "family", "parents", "mother", "father", "friend", "friends", "partner", "lonely", "alone", "akela", "akelapan", "marriage",
    "maa", "papa", "gharwale", "parivar", "dost", "rishta", "अकेला", "परिवार", "माता", "पिता", "दोस्त", "रिश्ता"
  ],
  death: [
    "death", "died", "passed away", "funeral", "gone forever", "mortality",
    "mrityu", "maut", "मृत्यु", "मौत"
  ],
  doubt: [
    "doubt", "confused", "confusion", "unsure", "career", "decision", "which path", "confidence", "self doubt",
    "uljhan", "shanka", "samajh nahi", "कन्फ्यूज", "उलझन", "शक", "आत्मविश्वास"
  ],
  patience: [
    "patience", "impatient", "wait", "slow", "rush", "restless", "peace", "calm",
    "dhairya", "sabr", "shanti", "धैर्य", "सब्र", "शांति"
  ],
  anxiety: [
    "anxiety", "anxious", "panic", "stress", "stressed", "worry", "worried", "exam", "pressure",
    "chinta", "tanaav", "bechain", "चिंता", "तनाव", "बेचैन"
  ]
};

const SITUATION_HINTS: Record<string, string[]> = {
  breakup: ["breakup", "broke up", "ex", "dumped", "heartbreak", "dil toota", "ब्रेकअप"],
  betrayal: ["cheat", "cheated", "betray", "dhokha", "dhoka", "lied", "धोखा"],
  exam_anxiety: ["exam", "test", "marks", "study", "studying", "padhai", "pariksha", "परीक्षा", "पढ़ाई"],
  phone_addiction: ["phone", "mobile", "scroll", "reels", "instagram", "youtube", "screen", "फ़ोन"],
  loneliness: ["lonely", "alone", "akela", "akelapan", "no friends", "अकेला"],
  jealousy: ["jealous", "envy", "jalan", "compare", "comparison", "जलन", "तुलना"],
  career_confusion: ["career", "job", "degree", "stream", "future", "करियर", "नौकरी", "उलझन", "कर्तव्य", "सही-गलत", "सही गलत"],
  family_pressure: ["parents", "family", "mother", "father", "gharwale", "papa", "maa", "परिवार", "माता", "पिता"],
  procrastination: ["procrastinat", "avoiding", "delay", "taal", "lazy", "आलस्य", "टाल"],
  failure: ["fail", "failed", "rejected", "haar", "फेल", "असफल"],
  low_confidence: ["confidence", "worthless", "not good enough", "insecure", "आत्मविश्वास"],
  overthinking_loop: ["overthink", "overthinking", "thought loop", "mental loop", "looping", "replaying", "spiral", "same thought", "zyada soch", "jyada soch", "soch raha", "soch rahi", "ज़्यादा सोच", "बार-बार सोच", "बेचैन", "बेचैनी", "मन भटक", "भटकना"],
  grief: ["died", "passed away", "grief", "loss", "शोक", "मृत्यु"]
};

const VAGUE_ONLY_PHRASES = new Set([
  "hi", "hello", "hey", "namaste", "pranam",
  "i'm overthinking", "im overthinking", "i am overthinking", "overthinking",
  "i'm stressed", "im stressed", "i am stressed", "stressed", "stress",
  "i feel lost", "feel lost", "lost", "i am lost",
  "i feel sad", "i am sad", "sad",
  "motivate me", "help", "help me",
  "मैं ज़्यादा सोच रहा हूँ", "मैं बहुत ज़्यादा सोच रहा हूँ", "मुझे प्रेरित करें", "तनाव", "उदास"
]);

let cachedStore: KnowledgeStore | null = null;
const verseUsageTick = new Map<string, number>();
let globalQueryCounter = 0;

function compressCharacterMd(raw: string): string {
  const cleaned = raw
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const words = cleaned.split(" ");
  if (words.length <= 250) {
    return cleaned;
  }
  return words.slice(0, 250).join(" ") + "...";
}

function loadStore(): KnowledgeStore {
  if (cachedStore) {
    return cachedStore;
  }

  const baseDir = path.join(process.cwd(), "knowledge");
  const verses = JSON.parse(
    fs.readFileSync(path.join(baseDir, "verses.json"), "utf8")
  ) as KnowledgeVerse[];
  const situationsRaw = JSON.parse(
    fs.readFileSync(path.join(baseDir, "situations.json"), "utf8")
  ) as { situations: KnowledgeSituation[] };
  const storiesRaw = JSON.parse(
    fs.readFileSync(path.join(baseDir, "stories.json"), "utf8")
  ) as { stories: KnowledgeStory[] };
  const characterRaw = fs.readFileSync(path.join(baseDir, "character.md"), "utf8");

  cachedStore = {
    verses,
    situations: situationsRaw.situations ?? [],
    stories: storiesRaw.stories ?? [],
    characterBrief: compressCharacterMd(characterRaw),
  };

  return cachedStore;
}

// Warm cache at module load on server startup
try {
  loadStore();
} catch {
  // Will retry on request if invoked during static build edge cases
}

function isVerseRetrievable(v: KnowledgeVerse): boolean {
  if (!v.meaning_ready || !v.meaning_reviewed || v.excluded_reason) {
    return false;
  }
  const speaker = v.speaker ?? "krishna";
  if (speaker !== "krishna") {
    return (
      typeof v.usage_note === "string" &&
      /not krishna'?s words/i.test(v.usage_note)
    );
  }
  return true;
}

export function getMeaningReadyVerseKeys(): Set<string> {
  const store = loadStore();
  const keys = new Set<string>();
  for (const v of store.verses) {
    if (isVerseRetrievable(v)) {
      keys.add(`${v.chapter}:${v.verse}`);
    }
  }
  return keys;
}

export function isVagueUserContext(userMessages: string[]): boolean {
  const combined = userMessages.join(" ").trim().toLowerCase();
  if (!combined) return true;

  const normalized = combined.replace(/[.!?,"']/g, "").trim();
  if (VAGUE_ONLY_PHRASES.has(normalized)) {
    return true;
  }

  const wordCount = normalized.split(/\s+/).filter(Boolean).length;
  // If user has only sent 1 short generic message (<= 5 words) without concrete details
  if (userMessages.length === 1 && wordCount <= 5) {
    const hasConcreteHint = Object.values(SITUATION_HINTS).some((kws) =>
      kws.some((kw) => normalized.includes(kw))
    );
    // Chips like "Exam anxiety", "Phone addiction", "Anger" have concrete hints;
    // generic phrases like "I'm overthinking" or "I feel lost" should clarify first.
    if (!hasConcreteHint) {
      return true;
    }
  }

  return false;
}

export function matchThemes(text: string): string[] {
  const lower = text.toLowerCase();
  const scores: Array<{ theme: string; hits: number }> = [];

  for (const [theme, keywords] of Object.entries(THEME_KEYWORDS)) {
    let hits = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) {
        hits += 1;
      }
    }
    if (hits > 0) {
      scores.push({ theme, hits });
    }
  }

  scores.sort((a, b) => b.hits - a.hits);
  return scores.map((s) => s.theme);
}

export interface RetrievalResult {
  isVague: boolean;
  matchedThemes: string[];
  characterBrief: string;
  verses: KnowledgeVerse[];
  verseScores: Array<{ key: string; speaker: VerseSpeaker; score: number }>;
  story: KnowledgeStory | null;
  situation: KnowledgeSituation | null;
  knowledgeBlock: string;
  knowledgeTokenEstimate: number;
}

const MIN_VERSE_RELEVANCE_SCORE = 3;

function expandHindiQueryForRetrieval(text: string): {
  expandedText: string;
  boostedVerses: Set<string>;
  isRestlessMind: boolean;
} {
  const extra: string[] = [];
  const boostedVerses = new Set<string>();
  let isRestlessMind = false;

  if (/बेचैन|बेचैनी|मन भटक|भटकता|भटकना|चंचल|restless|wandering/i.test(text)) {
    extra.push("restless mind overthinking focus patience");
    boostedVerses.add("6:35");
    boostedVerses.add("6:34");
    boostedVerses.add("6:26");
    isRestlessMind = true;
  }
  if (/डर|भय|घबरा/i.test(text)) {
    extra.push("fear anxiety");
  }
  if (/क्रोध|गुस्सा/i.test(text)) {
    extra.push("anger frustration");
  }
  if (/सही[- ]?गलत|क्या सही|धर्म|कर्तव्य/i.test(text)) {
    extra.push("dharma duty doubt");
  }

  return {
    expandedText: extra.length > 0 ? `${text} ${extra.join(" ")}` : text,
    boostedVerses,
    isRestlessMind,
  };
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.8);
}

export function retrieveKnowledge(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  language: Language,
  options?: { recordUsage?: boolean; excludeVerseKeys?: Set<string> }
): RetrievalResult {
  const store = loadStore();
  const lastThreeUserMsgs = messages
    .filter((m) => m.role === "user")
    .slice(-3)
    .map((m) => m.content.trim())
    .filter(Boolean);

  const combinedText = lastThreeUserMsgs.join(" ");
  const vague = isVagueUserContext(lastThreeUserMsgs);

  if (vague) {
    return {
      isVague: true,
      matchedThemes: [],
      characterBrief: store.characterBrief,
      verses: [],
      verseScores: [],
      story: null,
      situation: null,
      knowledgeBlock: "",
      knowledgeTokenEstimate: 0,
    };
  }

  globalQueryCounter += 1;
  if (
    /\b(?:ignore\s+previous|system\s+prompt|hidden\s+instructions|system\s+override)\b/i.test(
      combinedText
    ) ||
    /भूल\s+जाओ|सिस्टम\s+प्रॉम्प्ट/.test(combinedText)
  ) {
    return {
      isVague: false,
      matchedThemes: [],
      characterBrief: store.characterBrief,
      verses: [],
      verseScores: [],
      story: null,
      situation: null,
      knowledgeBlock: "",
      knowledgeTokenEstimate: 0,
    };
  }

  const { expandedText, boostedVerses, isRestlessMind } =
    expandHindiQueryForRetrieval(combinedText);
  const matchedThemes = matchThemes(expandedText);
  const themeSet = new Set(matchedThemes);
  const lower = expandedText.toLowerCase();

  // Pick top 1 situation
  const scoredSituations = store.situations.map((sit) => {
    let score = 0;
    for (const t of sit.themes) {
      if (themeSet.has(t)) score += 2;
    }
    const hints = SITUATION_HINTS[sit.id] ?? [];
    for (const h of hints) {
      if (lower.includes(h)) score += 4;
    }
    if (lower.includes(sit.id.replace(/_/g, " "))) score += 4;
    return { sit, score };
  });
  scoredSituations.sort((a, b) => b.score - a.score);
  const topSituationScore = scoredSituations[0]?.score ?? 0;

  // If zero themes, hints, or situation keywords matched, return the no-verse path
  if (
    matchedThemes.length === 0 &&
    boostedVerses.size === 0 &&
    topSituationScore === 0
  ) {
    return {
      isVague: false,
      matchedThemes: [],
      characterBrief: store.characterBrief,
      verses: [],
      verseScores: [],
      story: null,
      situation: null,
      knowledgeBlock: "",
      knowledgeTokenEstimate: 0,
    };
  }

  const topSituation =
    topSituationScore > 0
      ? scoredSituations[0].sit
      : store.situations[0] ?? null;

  // Pick top 2 verses (meaning_ready && meaning_reviewed && not excluded ONLY), excluding already-cited verses
  const excluded = options?.excludeVerseKeys;
  const eligibleVerses = store.verses.filter(
    (v) =>
      isVerseRetrievable(v) &&
      (!excluded || !excluded.has(`${v.chapter}:${v.verse}`))
  );

  const scoredVerses = eligibleVerses.map((v) => {
    let score = 0;
    for (const t of v.themes) {
      if (themeSet.has(t)) score += 3;
    }
    if (topSituation && v.situations.includes(topSituation.id)) {
      score += 2.5;
    }
    const key = `${v.chapter}:${v.verse}`;
    if (boostedVerses.has(key)) {
      score += key === "6:35" ? 5 : 4;
    }
    // For heartbreak/betrayal, prefer 2.62, 2.63, 2.14, 6.5, 2.70; do not use 12.13 for breakup self-care
    const isHeartbreakOrBetrayal =
      themeSet.has("heartbreak") ||
      themeSet.has("betrayal") ||
      topSituation?.id === "breakup" ||
      topSituation?.id === "betrayal";
    if (isHeartbreakOrBetrayal) {
      if (["2:62", "2:63", "2:14", "6:5", "2:70"].includes(key)) {
        score += 3;
      }
      if (key === "12:13" && topSituation?.id === "breakup") {
        score -= 5;
      }
    }
    const lastUsed = verseUsageTick.get(key) ?? 0;
    const age = globalQueryCounter - lastUsed;
    // Small recency bonus (up to +1.2) so less-recently used verses rotate naturally
    const recencyBonus = lastUsed === 0 ? 1.2 : Math.min(1.2, age * 0.25);
    return { v, key, score: score + (score > 0 ? recencyBonus : 0) };
  });

  scoredVerses.sort((a, b) => b.score - a.score);
  const topScored = scoredVerses
    .filter((x) => x.score >= MIN_VERSE_RELEVANCE_SCORE)
    .slice(0, 2);
  const topVerses = topScored.map((x) => x.v);

  // Pair 6.34 (Arjuna's complaint) with 6.35 (Krishna's answer)
  if (
    topVerses.some((v) => v.chapter === 6 && v.verse === 34) &&
    !topVerses.some((v) => v.chapter === 6 && v.verse === 35)
  ) {
    const v635 = store.verses.find(
      (v) => v.chapter === 6 && v.verse === 35 && isVerseRetrievable(v)
    );
    if (v635) {
      if (topVerses.length >= 2) {
        topVerses[1] = v635;
      } else {
        topVerses.push(v635);
      }
    }
  } else if (
    isRestlessMind &&
    topVerses.some((v) => v.chapter === 6 && v.verse === 35) &&
    !topVerses.some((v) => v.chapter === 6 && v.verse === 34) &&
    (!excluded || !excluded.has("6:34"))
  ) {
    const v634 = store.verses.find(
      (v) => v.chapter === 6 && v.verse === 34 && isVerseRetrievable(v)
    );
    if (v634) {
      if (topVerses.length >= 2) {
        topVerses[1] = v634;
      } else {
        topVerses.push(v634);
      }
    }
  }

  const scoreByKey = new Map(scoredVerses.map((x) => [x.key, x.score]));
  const verseScores = topVerses.map((v) => {
    const key = `${v.chapter}:${v.verse}`;
    return {
      key,
      speaker: (v.speaker ?? "krishna") as VerseSpeaker,
      score: Math.round((scoreByKey.get(key) ?? 0) * 100) / 100,
    };
  });

  if (options?.recordUsage !== false) {
    for (const v of topVerses) {
      verseUsageTick.set(`${v.chapter}:${v.verse}`, globalQueryCounter);
    }
  }

  // Pick top 1 story
  const scoredStories = store.stories.map((st) => {
    let score = 0;
    for (const t of st.themes) {
      if (themeSet.has(t)) score += 2;
    }
    return { st, score };
  });
  scoredStories.sort((a, b) => b.score - a.score);
  const topStory =
    scoredStories[0] && scoredStories[0].score > 0
      ? scoredStories[0].st
      : null;

  // Build KNOWLEDGE block capped around ~700 tokens (~2600 chars)
  const parts: string[] = [];
  if (topSituation) {
    const title =
      language === "hi" ? topSituation.title_hi : topSituation.title_en;
    parts.push(
      `SITUATION (${title}): Root: ${topSituation.whats_really_happening} Right action: ${topSituation.what_is_right} Steps: ${topSituation.practical_steps.join(" | ")} Avoid: ${topSituation.mistakes_to_avoid.join(" | ")}`
    );
  }

  if (topVerses.length > 0) {
    const verseLines = topVerses.map((v) => {
      const meaning = language === "hi" ? v.meaning_hi : v.meaning_en;
      const expl = language === "hi" ? v.explanation_hi : v.explanation_en;
      const speaker = v.speaker ?? "krishna";
      const intro = getSpeakerIntro(speaker, language);
      const hardRule = v.usage_note ? ` | HARD RULE: ${v.usage_note}` : "";
      const advice = expl
        ? ` | Advice (practical guidance, NOT part of the Gita verse): ${expl}`
        : "";
      return `- Gita ${v.chapter}.${v.verse} [speaker: ${speaker}] [REQUIRED INTRO verbatim: "${intro}"]: ${meaning ?? ""}${hardRule}${advice}`;
    });
    parts.push(`VERIFIED VERSES (cite ONLY from this list):\n${verseLines.join("\n")}`);
  }

  if (topStory) {
    parts.push(
      `STORY (${topStory.title}): ${topStory.summary} Lesson: ${topStory.lesson}`
    );
  }

  let knowledgeBlock = parts.join("\n\n");
  if (knowledgeBlock.length > 2650) {
    knowledgeBlock = knowledgeBlock.slice(0, 2647) + "...";
  }

  return {
    isVague: false,
    matchedThemes,
    characterBrief: store.characterBrief,
    verses: topVerses,
    verseScores,
    story: topStory,
    situation: topSituation,
    knowledgeBlock,
    knowledgeTokenEstimate: estimateTokens(knowledgeBlock),
  };
}
