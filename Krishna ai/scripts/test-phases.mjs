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
  {
    name: "7. Heartbreak guide phase (goal: peace)",
    language: "en",
    messages: [
      { role: "user", content: "My girlfriend cheated on me and broke up." },
      {
        role: "assistant",
        content:
          "Being cheated on hurts deeply, and what she did was wrong. When did this happen, and what do you want now: peace, answers, or to get her back?",
      },
      {
        role: "user",
        content: "It happened 3 days ago and I just want peace.",
      },
    ],
  },
  {
    name: "8. Exam fear after user answers",
    language: "en",
    messages: [
      { role: "user", content: "Exam anxiety" },
      {
        role: "assistant",
        content:
          "Exam pressure can feel heavy. When is your exam, and which subject or habit is causing the most trouble?",
      },
      {
        role: "user",
        content:
          "My exam is in 10 days and I keep scrolling on my phone instead of opening my math chapters.",
      },
    ],
  },
  {
    name: "9. English text with Hindi selector (full reply)",
    language: "hi",
    fullReply: true,
    messages: [
      { role: "user", content: "My friend lied to me and I feel angry." },
    ],
  },
  {
    name: "10. Hindi text with English selector (full reply)",
    language: "en",
    fullReply: true,
    messages: [
      {
        role: "user",
        content: "मेरा मन पढ़ाई में नहीं लग रहा और परीक्षा पास आ रही है।",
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
      if (testCase.name.includes("Crisis") || testCase.fullReply) {
        console.log(`Full reply:\n${text}`);
      } else {
        console.log(`Reply (first 200 chars): ${text.slice(0, 200).replace(/\n/g, " \\n ")}`);
      }
    } catch (err) {
      console.error(`\n=== ${testCase.name} FAILED ===`);
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  }
}

run();
