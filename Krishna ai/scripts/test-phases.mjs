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
  {
    name: "11. Exam fear guide -> short follow-up 'मैं ज़्यादा सोच रहा हूँ' (full replies)",
    language: "hi",
    fullReply: true,
    followUpMessage: "मैं ज़्यादा सोच रहा हूँ",
    messages: [
      { role: "user", content: "परीक्षा का बहुत डर लग रहा है।" },
      {
        role: "assistant",
        content:
          "परीक्षा का डर भारी लग सकता है। तुम्हारी परीक्षा कब है, और किस विषय या आदत से सबसे ज़्यादा परेशानी हो रही है?",
      },
      {
        role: "user",
        content: "परीक्षा 10 दिन में है और मैं पढ़ाई की जगह बार-बार फ़ोन देखता रहता हूँ।",
      },
    ],
  },
  {
    name: "12. Follow-up 'ये काम नहीं कर रहा' after a guide reply (full reply)",
    language: "hi",
    fullReply: true,
    messages: [
      { role: "user", content: "परीक्षा 10 दिन में है और मैं फ़ोन की वजह से पढ़ नहीं पा रहा।" },
      {
        role: "assistant",
        content:
          "परीक्षा पास है और फ़ोन ध्यान खींच रहा है। मैंने अर्जुन से कहा था कि तुम्हारा अधिकार सिर्फ़ अपने प्रयास पर है, नतीजे पर नहीं (2.47)।\n1. आज रात फ़ोन दूसरे कमरे में रखकर 45 मिनट एक कठिन विषय पढ़ो।\n2. कठिन अध्यायों की सूची बनाकर सबसे आसान से शुरुआत करो।\nतीन दिन बाद बताना कैसा रहा, मेरे दोस्त।",
      },
      { role: "user", content: "ये काम नहीं कर रहा" },
    ],
  },
  {
    name: "13. Breakup conversation confirming heartbreak steps (full reply)",
    language: "en",
    fullReply: true,
    messages: [
      { role: "user", content: "My girlfriend broke up with me and blocked me." },
      {
        role: "assistant",
        content:
          "Being cut off like that hurts deeply. When did this happen, and what do you want right now: peace, answers, or to get back together?",
      },
      {
        role: "user",
        content: "Two days ago, and I just want peace.",
      },
    ],
  },
];

async function callChat(messages, language) {
  const res = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": `127.0.0.${Math.floor(Math.random() * 200) + 10}`,
    },
    body: JSON.stringify({ messages, language }),
  });

  const phase = res.headers.get("x-krishna-phase") || "unknown";
  const followUp = res.headers.get("x-krishna-followup") || "false";
  const text = await res.text();
  return { status: res.status, phase, followUp, text };
}

async function run() {
  for (const testCase of CASES) {
    try {
      const first = await callChat(testCase.messages, testCase.language);
      console.log(`\n=== ${testCase.name} ===`);
      console.log(`Status: ${first.status} | Phase: ${first.phase} | FollowUp: ${first.followUp}`);
      if (testCase.name.includes("Crisis") || testCase.fullReply) {
        console.log(`Full reply:\n${first.text}`);
      } else {
        console.log(`Reply (first 200 chars): ${first.text.slice(0, 200).replace(/\n/g, " \\n ")}`);
      }

      if (testCase.followUpMessage) {
        const nextMessages = [
          ...testCase.messages,
          { role: "assistant", content: first.text },
          { role: "user", content: testCase.followUpMessage },
        ];
        const second = await callChat(nextMessages, testCase.language);
        console.log(`\n--- Follow-up ("${testCase.followUpMessage}") ---`);
        console.log(`Status: ${second.status} | Phase: ${second.phase} | FollowUp: ${second.followUp}`);
        console.log(`Full reply:\n${second.text}`);
      }
    } catch (err) {
      console.error(`\n=== ${testCase.name} FAILED ===`);
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  }
}

run();
