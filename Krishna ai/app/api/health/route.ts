import { getGeminiModel, getGroqModel } from "@/lib/llm";

export async function GET(): Promise<Response> {
  return Response.json({
    groqKey: Boolean(process.env.GROQ_API_KEY?.trim()),
    geminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    groqModel: getGroqModel(),
    geminiModel: getGeminiModel(),
  });
}
