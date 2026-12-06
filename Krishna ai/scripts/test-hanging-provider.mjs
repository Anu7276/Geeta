import http from "node:http";
import { spawn } from "node:child_process";

const HANG_PORT = 59998;
const APP_PORT = 3002;

async function waitForServer(url, timeoutMs = 15000) {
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

async function run() {
  // 1. Start a mock HTTP server that accepts connections and hangs indefinitely
  const hangServer = http.createServer(() => {
    // Intentionally never respond to simulate hanging Groq provider
  });
  await new Promise((resolve) => hangServer.listen(HANG_PORT, "127.0.0.1", resolve));

  // 2. Start Next.js dev server pointed at the hanging Groq URL
  const nextProc = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["next", "dev", "--webpack", "-p", String(APP_PORT)],
    {
      env: {
        ...process.env,
        GROQ_BASE_URL: `http://127.0.0.1:${HANG_PORT}`,
      },
      stdio: "ignore",
      shell: process.platform === "win32",
    }
  );

  try {
    await waitForServer(`http://127.0.0.1:${APP_PORT}/api/health`, 25000);
    const t0 = Date.now();
    const res = await fetch(`http://127.0.0.1:${APP_PORT}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "198.51.100.77",
      },
      body: JSON.stringify({
        language: "en",
        messages: [{ role: "user", content: "I feel anxious about my exam" }],
      }),
    });
    const text = await res.text();
    const elapsedMs = Date.now() - t0;
    console.log(`Hanging-provider test: status=${res.status}, elapsedMs=${elapsedMs}, replyLen=${text.length}`);

    if (elapsedMs >= 25000) {
      console.error(`FAIL: Elapsed time ${elapsedMs}ms exceeded 25000ms bound!`);
      process.exitCode = 1;
    } else if (!res.ok || text.length === 0) {
      console.error(`FAIL: Expected 200 non-empty fallback/secondary reply, got ${res.status}`);
      process.exitCode = 1;
    } else {
      console.log("PASS: Hanging primary provider fell back within 25s bound.");
    }
  } finally {
    nextProc.kill();
    hangServer.close();
  }
}

run();
