import { warmEdgeTts } from "@/lib/tts";

export async function POST(): Promise<Response> {
  void warmEdgeTts();
  return Response.json({ ok: true });
}

export async function GET(): Promise<Response> {
  void warmEdgeTts();
  return Response.json({ ok: true });
}
