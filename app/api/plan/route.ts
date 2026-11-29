import { NextResponse } from "next/server";
import { rulePlan } from "@/lib/fallback";
import { geminiPlan, hasGemini } from "@/lib/gemini";
import { clientKey, rateLimit } from "@/lib/ratelimit";
import { sanitizeAir, sanitizeProfile } from "@/lib/validate";

export const maxDuration = 30;

export async function POST(req: Request) {
  if (!rateLimit(`plan:${clientKey(req)}`, 10)) {
    return NextResponse.json({ error: "Too many requests, please wait a minute." }, { status: 429 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const air = sanitizeAir(body?.air);
  if (!air) return NextResponse.json({ error: "Missing air-quality data." }, { status: 400 });
  const profile = sanitizeProfile(body?.profile);

  if (hasGemini()) {
    try {
      return NextResponse.json(await geminiPlan(air, profile));
    } catch (e) {
      console.error("Gemini plan failed, using rules:", (e as Error).message);
    }
  }
  return NextResponse.json(rulePlan(air, profile));
}
