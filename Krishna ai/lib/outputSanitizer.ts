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
