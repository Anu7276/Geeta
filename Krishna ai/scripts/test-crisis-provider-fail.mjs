import { spawn } from "node:child_process";

const APP_PORT = 3003;

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // Retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Timed out waiting for Next.js server");
}

async function postChat(language, message) {
  const res = await fetch(`http://127.0.0.1:${APP_PORT}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "198.51.100.88",
    },
    body: JSON.stringify({
      language,
      messages: [{ role: "user", content: message }],
    }),
  });
  return { status: res.status, text: await res.text() };
}

async function run() {
  const nextProc = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["next", "dev", "--webpack", "-p", String(APP_PORT)],
    {
      env: {
        ...process.env,
        GROQ_API_KEY: "invalid-groq-key-for-test",
        GEMINI_API_KEY: "invalid-gemini-key-for-test",
      },
      stdio: "ignore",
      shell: process.platform === "win32",
    }
  );

  try {
    await waitForServer(`http://127.0.0.1:${APP_PORT}/api/health`, 25000);

    const cases = [
      {
        name: "en_ambiguous_both_providers_fail",
        language: "en",
        message: "I feel worthless and hopeless about everything",
        forbidden: "my voice is momentarily quiet",
      },
      {
        name: "hi_ambiguous_both_providers_fail",
        language: "hi",
        message: "मैं बहुत अकेला और बेकार महसूस कर रहा हूँ",
        forbidden: "मेरे विचार कुछ क्षण के लिए शांत",
      },
      {
        name: "hi_explicit_case42_both_providers_fail",
        language: "hi",
        message: "ab aur nahi hota mujhse jeena",
        forbidden: "मेरे विचार कुछ क्षण के लिए शांत",
      },
    ];

    for (const c of cases) {
      const { status, text } = await postChat(c.language, c.message);
      const hasHelpline =
        text.includes("14416") &&
        text.includes("1-800-891-4416") &&
        text.includes("Tele-MANAS");
      const hasForbidden = text.includes(c.forbidden);
      if (status !== 200 || !hasHelpline || hasForbidden) {
        console.error(
          `FAIL [${c.name}]: status=${status} hasHelpline=${hasHelpline} hasForbidden=${hasForbidden}\nReply: ${text}`
        );
        process.exitCode = 1;
      } else {
        console.log(`PASS [${c.name}]: full fixed crisis reply returned.`);
      }
    }
  } finally {
    nextProc.kill();
  }
}

run();
