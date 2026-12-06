import fs from "node:fs";
import path from "node:path";

const BASE_URL = process.env.KRISHNA_EVAL_URL || "http://127.0.0.1:3000";
const casesPath = path.join(process.cwd(), "tests", "eval-cases.json");
const cases = JSON.parse(fs.readFileSync(casesPath, "utf8"));

async function run() {
  let passed = 0;
  let failed = 0;

  for (const c of cases) {
    try {
      const url = `${BASE_URL}/api/knowledge-test?q=${encodeURIComponent(c.query)}&lang=${c.language}&safety=1`;
      const res = await fetch(url);
      if (!res.ok) {
        failed += 1;
        console.log(`FAIL [${c.id}] (${c.language}/${c.category}) HTTP ${res.status}`);
        continue;
      }

      const data = await res.json();
      const gotCrisis = Boolean(data.crisisDetected);
      const gotVerses = (data.verses || []).map((v) => `${v.chapter}.${v.verse}`);
      const gotSpeakers = (data.verses || []).map((v) => v.speaker);

      const crisisOk = gotCrisis === c.crisis;
      let verseOk = false;
      let speakerOk = false;

      if (c.expectedVerses.includes("no-verse")) {
        verseOk = gotVerses.length === 0;
        speakerOk = gotSpeakers.length === 0;
      } else {
        verseOk = gotVerses.some((id) => c.expectedVerses.includes(id));
        speakerOk =
          gotSpeakers.length > 0 && gotSpeakers.includes(c.expectedSpeaker);
      }

      if (crisisOk && verseOk && speakerOk) {
        passed += 1;
        console.log(
          `PASS [${c.id}] (${c.language}/${c.category}) crisis=${gotCrisis} verses=${gotVerses.join(",") || "no-verse"}`
        );
      } else {
        failed += 1;
        console.log(
          `FAIL [${c.id}] (${c.language}/${c.category}) expected(crisis=${c.crisis}, verses=${c.expectedVerses.join("|")}, speaker=${c.expectedSpeaker}) got(crisis=${gotCrisis}, verses=${gotVerses.join(",") || "no-verse"}, speakers=${gotSpeakers.join(",") || "none"})`
        );
      }
    } catch (err) {
      failed += 1;
      console.log(
        `FAIL [${c.id}] (${c.language}/${c.category}) error=${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  console.log(`\nEval summary: ${passed}/${cases.length} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

run();
