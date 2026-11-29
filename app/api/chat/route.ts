import { NextResponse } from "next/server";
import { geminiChat, hasGemini } from "@/lib/gemini";
import { clientKey, rateLimit } from "@/lib/ratelimit";
import { sanitizeAir, sanitizeMessages, sanitizeProfile } from "@/lib/validate";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!rateLimit(`chat:${clientKey(req)}`, 20)) {
    return NextResponse.json({ error: "Too many requests, please wait a minute." }, { status: 429 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const air = sanitizeAir(body?.air);
  const messages = sanitizeMessages(body?.messages);
  if (!air || messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Missing context or question." }, { status: 400 });
  }
  if (!hasGemini()) {
    return NextResponse.json({ reply: "The AI chat needs a Gemini API key configured on the server. Your plan above still uses live data." });
  }
  try {
    const reply = await geminiChat(air, sanitizeProfile(body?.profile), messages);
    return NextResponse.json({ reply });
  } catch {
    return NextResponse.json({ error: "The assistant is busy, please try again." }, { status: 502 });
  }
}
