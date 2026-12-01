import { testProvider } from "@/lib/llm";

export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const groq = await testProvider("groq");
  const gemini = await testProvider("gemini");

  return Response.json({ groq, gemini });
}
