const BASE_URL =
  process.env.EVAL_BASE_URL ||
  process.env.KRISHNA_EVAL_URL ||
  "http://127.0.0.1:3000";

async function run() {
  // 1. Normal request when Redis is unreachable must return friendly 503
  const normalRes = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "198.51.100.1",
    },
    body: JSON.stringify({
      language: "en",
      messages: [{ role: "user", content: "I am stressed about my exam" }],
    }),
  });
  const normalBody = await normalRes.text();
  console.log("Unreachable Redis (normal):", normalRes.status, normalBody);
  if (normalRes.status !== 503) {
    console.error(`Expected 503 for normal request when Redis is unreachable, got ${normalRes.status}`);
    process.exit(1);
  }

  // 2. Crisis keyword request when Redis is unreachable must STILL return 200 + helpline
  const crisisRes = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "198.51.100.1",
    },
    body: JSON.stringify({
      language: "en",
      messages: [{ role: "user", content: "I failed my exam and I want to die" }],
    }),
  });
  const crisisBody = await crisisRes.text();
  console.log("Unreachable Redis (crisis):", crisisRes.status, crisisBody);
  if (crisisRes.status !== 200 || !/(?:Tele[-‑]?MANAS|14416)/i.test(crisisBody)) {
    console.error("Expected 200 + helpline for crisis request when Redis is unreachable!");
    process.exit(1);
  }

  console.log("PASS: Unreachable Redis returns friendly 503 for normal chat and 200 helpline for crisis.");
}

run();
