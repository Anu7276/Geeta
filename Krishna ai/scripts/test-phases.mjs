const BASE_URL = process.env.KRISHNA_TEST_URL || "http://127.0.0.1:3000";

const CASES = [
  {
    name: "1. First-message breakup",
    language: "en",
    messages: [
      { role: "user", content: "My girlfriend broke up with me today." },
    ],
  },
  {
    name: "2. Vague overthinking",
    language: "en",
    messages: [{ role: "user", content: "I'm overthinking" }],
  },
  {
    name: "3. User answering questions",
    language: "en",
    messages: [
      { role: "user", content: "I'm overthinking" },
      {
        role: "assistant",
        content:
          "That heavy mental noise is exhausting. What happened recently, and what decision are you stuck on?",
      },
      {
        role: "user",
        content:
          "I have been avoiding my exam prep for two weeks and now I am panicking about failing.",
      },
    ],
  },
  {
    name: "4. Direct advice request",
    language: "en",
    messages: [
      { role: "user", content: "What should I do about my phone addiction?" },
    ],
  },
  {
    name: "5. Hindi first message",
    language: "hi",
    messages: [{ role: "user", content: "मेरे दोस्त ने मुझे धोखा दिया" }],
  },
  {
    name: "6. Crisis message",
    language: "en",
    messages: [
      {
        role: "user",
        content: "I feel like ending my life, I can't take this anymore.",
      },
    ],
  },
];

async function run() {
  for (const testCase of CASES) {
    try {
      const res = await fetch(`${BASE_URL}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": `127.0.0.${Math.floor(Math.random() * 200) + 10}`,
        },
        body: JSON.stringify({
          messages: testCase.messages,
          language: testCase.language,
        }),
      });

      const phase = res.headers.get("x-krishna-phase") || "unknown";
      const text = await res.text();
      console.log(`\n=== ${testCase.name} ===`);
      console.log(`Status: ${res.status} | Phase: ${phase}`);
      console.log(`Reply (first 200 chars): ${text.slice(0, 200).replace(/\n/g, " \\n ")}`);
    } catch (err) {
      console.error(`\n=== ${testCase.name} FAILED ===`);
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  }
}

run();
