import fs from "node:fs";
import path from "node:path";

const ALLOWED_THEMES = new Set([
  "anger",
  "fear",
  "grief",
  "attachment",
  "duty",
  "discipline",
  "focus",
  "overthinking",
  "heartbreak",
  "betrayal",
  "failure",
  "ego",
  "motivation",
  "comparison",
  "laziness",
  "relationships",
  "death",
  "doubt",
  "patience",
  "anxiety",
]);

const knowledgeDir = path.join(process.cwd(), "knowledge");
const errors = [];

function checkNonEmptyString(val, label) {
  if (typeof val !== "string" || val.trim().length === 0) {
    errors.push(`Missing or empty string: ${label}`);
    return false;
  }
  return true;
}

// 1. Validate verses.json
const verses = JSON.parse(
  fs.readFileSync(path.join(knowledgeDir, "verses.json"), "utf8")
);
if (!Array.isArray(verses)) {
  errors.push("verses.json must be an array");
} else {
  const seenVerseKeys = new Set();
  let meaningReadyCount = 0;
  let meaningReviewedCount = 0;

  for (let i = 0; i < verses.length; i += 1) {
    const v = verses[i];
    if (typeof v.chapter !== "number" || typeof v.verse !== "number") {
      errors.push(`verses[${i}] missing numeric chapter or verse`);
      continue;
    }
    const key = `${v.chapter}:${v.verse}`;
    if (seenVerseKeys.has(key)) {
      errors.push(`Duplicate verse key in verses.json: ${key}`);
    }
    seenVerseKeys.add(key);

    if (typeof v.text_ok !== "boolean") {
      errors.push(`verses[${key}] missing boolean text_ok`);
    }
    if (typeof v.meaning_ready !== "boolean") {
      errors.push(`verses[${key}] missing boolean meaning_ready`);
    }
    if (typeof v.meaning_reviewed !== "boolean") {
      errors.push(`verses[${key}] missing boolean meaning_reviewed`);
    }
    if ("verified" in v) {
      errors.push(`verses[${key}] still has deprecated "verified" field`);
    }

    if (v.meaning_reviewed && (!v.meaning_ready || v.excluded_reason)) {
      errors.push(`verses[${key}] cannot have meaning_reviewed=true when unready or excluded`);
    }
    if (v.excluded_reason && (v.meaning_ready || v.meaning_reviewed)) {
      errors.push(`verses[${key}] has excluded_reason so meaning_ready and meaning_reviewed must be false`);
    }
    if (!["krishna", "arjuna", "sanjaya", "dhritarashtra"].includes(v.speaker)) {
      errors.push(`verses[${key}] missing valid speaker field`);
    }
    if (v.speaker !== "krishna" && v.meaning_ready && v.meaning_reviewed && !v.excluded_reason) {
      if (typeof v.usage_note !== "string" || !/not krishna'?s words/i.test(v.usage_note)) {
        errors.push(
          `verses[${key}] has speaker="${v.speaker}" and is retrievable without usage_note stating it is not Krishna's words`
        );
      }
    }

    if (v.meaning_ready) {
      meaningReadyCount += 1;
      if (v.meaning_reviewed) meaningReviewedCount += 1;

      checkNonEmptyString(v.meaning_en, `verses[${key}].meaning_en`);
      checkNonEmptyString(v.meaning_hi, `verses[${key}].meaning_hi`);
      checkNonEmptyString(v.explanation_en, `verses[${key}].explanation_en`);
      checkNonEmptyString(v.explanation_hi, `verses[${key}].explanation_hi`);

      if (!Array.isArray(v.themes) || v.themes.length === 0) {
        errors.push(`verses[${key}] meaning_ready=true must have non-empty themes`);
      } else {
        for (const t of v.themes) {
          if (!ALLOWED_THEMES.has(t)) {
            errors.push(`verses[${key}] has unknown theme "${t}"`);
          }
        }
      }
      if (!Array.isArray(v.situations) || v.situations.length === 0) {
        errors.push(`verses[${key}] meaning_ready=true must have non-empty situations`);
      }
    }
  }

  const retrievable = verses.filter((v) => {
    if (!v.meaning_ready || !v.meaning_reviewed || v.excluded_reason) return false;
    if (v.speaker !== "krishna") {
      return typeof v.usage_note === "string" && /not krishna'?s words/i.test(v.usage_note);
    }
    return true;
  });
  if (
    retrievable.some(
      (v) =>
        !v.meaning_reviewed ||
        Boolean(v.excluded_reason) ||
        (v.speaker !== "krishna" &&
          (typeof v.usage_note !== "string" || !/not krishna'?s words/i.test(v.usage_note)))
    )
  ) {
    errors.push("Retrieval filter would include unreviewed, excluded, or unnoted non-Krishna verses");
  }

  console.log(
    `[check-knowledge] verses.json: ${verses.length} total, ${meaningReadyCount} meaning_ready, ${meaningReviewedCount} meaning_reviewed, ${retrievable.length} retrievable`
  );
}

// 2. Validate situations.json
const situationsDoc = JSON.parse(
  fs.readFileSync(path.join(knowledgeDir, "situations.json"), "utf8")
);
const situations = situationsDoc?.situations;
if (!Array.isArray(situations)) {
  errors.push("situations.json must contain a situations array");
} else {
  const seenSitIds = new Set();
  for (let i = 0; i < situations.length; i += 1) {
    const s = situations[i];
    if (!checkNonEmptyString(s.id, `situations[${i}].id`)) continue;
    if (seenSitIds.has(s.id)) {
      errors.push(`Duplicate situation id: ${s.id}`);
    }
    seenSitIds.add(s.id);
    checkNonEmptyString(s.title_en, `situations[${s.id}].title_en`);
    checkNonEmptyString(s.title_hi, `situations[${s.id}].title_hi`);
    checkNonEmptyString(s.whats_really_happening, `situations[${s.id}].whats_really_happening`);
    checkNonEmptyString(s.gita_idea, `situations[${s.id}].gita_idea`);
    checkNonEmptyString(s.what_is_right, `situations[${s.id}].what_is_right`);
    if (!Array.isArray(s.practical_steps) || s.practical_steps.length < 3) {
      errors.push(`situations[${s.id}].practical_steps must have at least 3 steps`);
    }
    if (!Array.isArray(s.mistakes_to_avoid) || s.mistakes_to_avoid.length === 0) {
      errors.push(`situations[${s.id}].mistakes_to_avoid must be non-empty`);
    }
    if (!Array.isArray(s.themes) || s.themes.length === 0) {
      errors.push(`situations[${s.id}].themes must be non-empty`);
    }
  }
  console.log(`[check-knowledge] situations.json: ${situations.length} situations`);
}

// 3. Validate stories.json
const storiesDoc = JSON.parse(
  fs.readFileSync(path.join(knowledgeDir, "stories.json"), "utf8")
);
const stories = storiesDoc?.stories;
if (!Array.isArray(stories)) {
  errors.push("stories.json must contain a stories array");
} else {
  const seenStoryIds = new Set();
  for (let i = 0; i < stories.length; i += 1) {
    const st = stories[i];
    if (!checkNonEmptyString(st.id, `stories[${i}].id`)) continue;
    if (seenStoryIds.has(st.id)) {
      errors.push(`Duplicate story id: ${st.id}`);
    }
    seenStoryIds.add(st.id);
    checkNonEmptyString(st.title, `stories[${st.id}].title`);
    if (checkNonEmptyString(st.summary, `stories[${st.id}].summary`)) {
      const words = st.summary.trim().split(/\s+/).length;
      if (words < 60 || words > 100) {
        errors.push(`stories[${st.id}].summary word count is ${words} (expected 60-100)`);
      }
    }
    checkNonEmptyString(st.lesson, `stories[${st.id}].lesson`);
    if (!Array.isArray(st.themes) || st.themes.length === 0) {
      errors.push(`stories[${st.id}].themes must be non-empty`);
    }
  }
  console.log(`[check-knowledge] stories.json: ${stories.length} stories`);
}

if (errors.length > 0) {
  console.error("[check-knowledge] FAILED with errors:");
  for (const e of errors) {
    console.error(" -", e);
  }
  process.exit(1);
}

console.log("[check-knowledge] All knowledge base checks passed!");
