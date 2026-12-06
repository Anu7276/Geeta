export function extractVerseKeysFromText(text: string): string[] {
  const keys = new Set<string>();
  const patterns = [
    /\b(?:Chapter|Ch\.?)\s+(\d{1,2})[\s,]+(?:verse|shloka|v\.?)\s+(\d{1,2})\b/gi,
    /अध्याय\s+(\d{1,2})[\s,]+श्लोक\s+(\d{1,2})/g,
    /\((?:(?:Ch\.?|Chapter|Gita|BG)\s*)?(\d{1,2})\.(\d{1,2})\)/gi,
    /\b(?:Gita|BG|Bhagavad\s+Gita)\s+(\d{1,2})\.(\d{1,2})\b/gi,
  ];
  for (const re of patterns) {
    for (const match of text.matchAll(re)) {
      keys.add(`${Number(match[1])}:${Number(match[2])}`);
    }
  }
  return Array.from(keys);
}

export function extractNumberedSteps(text: string): string[] {
  const steps: string[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (m && m[1]) {
      steps.push(m[1].trim());
    }
  }
  return steps;
}

const HEARTBREAK_LEAK_PATTERNS = [
  /\b(?:mute|block|archive)\b.{0,30}\b(?:profile|account|her|him|them|their)\b/i,
  /\bno\s+big\s+decisions\b.{0,30}\b7\s+days\b/i,
  /\b(?:for\s+the\s+next\s+)?7\s+days\b.{0,35}\b(?:confront|take\s+(?:her|him|them)\s+back|reply)\b/i,
  /\bpeace,\s*answers,?\s*or\s*(?:to\s*)?get\s*(?:her|him|them)?\s*back\b/i,
  /\bget\s+(?:her|him|them)\s+back\s+together\b/i,
  /प्रोफ़ाइल.{0,25}(?:म्यूट|ब्लॉक|आर्काइव)/,
  /7\s*दिन.{0,35}(?:बड़े\s*फैसले|सामना|वापस)/,
  /शांति,\s*सवालों\s*के\s*जवाब/,
];

export function hasHeartbreakTemplateLeak(text: string): boolean {
  return HEARTBREAK_LEAK_PATTERNS.some((re) => re.test(text));
}

export function sanitizeBannedWording(text: string): string {
  return text
    .replace(/(?:यही\s+)?तुमने\s+बताया\s*(?:कि\s*|,|:|—|-)?\s*/g, "")
    .replace(/\byou\s+told\s+me\s*(?:that\s*|,|:|—|-)?\s*/gi, "")
    .replace(/\b(?:This\s+)?[Aa]dvice\s+is\s+not\s+part\s+of\s+the\s+Gita\.?\s*/g, "")
    .replace(/यह\s+सलाह\s+गीता\s+का\s+हिस्सा\s+नहीं\s+है[।.]?\s*/g, "")
    .replace(/घुमता/g, "घूमता")
    .replace(/पाँच[-‑\s]+पाँच\s+मिनट/g, "पाँच मिनट")
    .replace(/[ \t]{2,}/g, " ");
}

export function stripMarkdownFormatting(text: string): string {
  return text
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/^[ \t]*#{1,6}[ \t]*/gm, "")
    .replace(/^[ \t]*[-*][ \t]+/gm, "")
    .replace(/^[ \t]*(?:\([a-zA-Z]\)|[a-zA-Z]\))[ \t]+/gm, "")
    .replace(/\n{3,}/g, "\n\n");
}

export function stripGitaQuotationMarks(text: string): string {
  // Remove quotation marks in sentences that reference Gita / verse / chapter
  return text
    .split(/(?<=[.!?।\n])/)
    .map((sentence) => {
      const mentionsGita =
        /\b(?:Gita|Bhagavad\s+Gita|verse|shloka|Chapter|Ch\.?)\b/i.test(sentence) ||
        /\(\d{1,2}\.\d{1,2}\)/.test(sentence) ||
        /गीता|श्लोक|अध्याय/.test(sentence);
      if (!mentionsGita) return sentence;
      return sentence.replace(/["“”]/g, "");
    })
    .join("");
}

export function verifyAndCleanVerseCitations(
  text: string,
  meaningReadyKeys: Set<string>,
  allowedKnowledgeKeys?: Set<string>
): { cleaned: string; removed: string[]; cited: string[] } {
  const removed: string[] = [];
  const cited: string[] = [];

  const checkKey = (chapter: string, verse: string): boolean => {
    const key = `${Number(chapter)}:${Number(verse)}`;
    if (!meaningReadyKeys.has(key)) {
      return false;
    }
    if (allowedKnowledgeKeys && !allowedKnowledgeKeys.has(key)) {
      return false;
    }
    cited.push(key);
    return true;
  };

  // Match "Chapter X verse Y" / "Chapter X, shloka Y" / "अध्याय X श्लोक Y"
  let cleaned = text.replace(
    /\b(?:Chapter|Ch\.?)\s+(\d{1,2})[\s,]+(?:verse|shloka|v\.?)\s+(\d{1,2})\b/gi,
    (match, ch: string, vs: string) => {
      if (checkKey(ch, vs)) return match;
      removed.push(`${ch}:${vs}`);
      return "";
    }
  );

  cleaned = cleaned.replace(
    /अध्याय\s+(\d{1,2})[\s,]+श्लोक\s+(\d{1,2})/g,
    (match, ch: string, vs: string) => {
      if (checkKey(ch, vs)) return match;
      removed.push(`${ch}:${vs}`);
      return "";
    }
  );

  // Match "(2.62)", "(Ch. 2.47)", "(Gita 2.14)", or standalone "Gita 2.14"
  cleaned = cleaned.replace(
    /\((?:(?:Ch\.?|Chapter|Gita|BG)\s*)?(\d{1,2})\.(\d{1,2})\)/gi,
    (match, ch: string, vs: string) => {
      if (checkKey(ch, vs)) return match;
      removed.push(`${ch}:${vs}`);
      return "";
    }
  );

  cleaned = cleaned.replace(
    /\b(?:Gita|BG|Bhagavad\s+Gita)\s+(\d{1,2})\.(\d{1,2})\b/gi,
    (match, ch: string, vs: string) => {
      if (checkKey(ch, vs)) return match;
      removed.push(`${ch}:${vs}`);
      return "";
    }
  );

  cleaned = stripGitaQuotationMarks(cleaned);

  // Clean up extra spaces left by removed citations without disturbing newlines
  cleaned = cleaned
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([.,!?।])/g, "$1");

  return { cleaned, removed, cited };
}
