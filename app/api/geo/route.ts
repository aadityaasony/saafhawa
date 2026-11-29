import { NextResponse } from "next/server";
import { searchPlaces } from "@/lib/airdata";
import { clientKey, rateLimit } from "@/lib/ratelimit";
import { sanitizeCity } from "@/lib/validate";

/** Place autocomplete: GET /api/geo?q=solan → up to 15 matches, Indian places first. */
export async function GET(req: Request) {
  if (!rateLimit(`geo:${clientKey(req)}`, 60)) {
    return NextResponse.json({ error: "Too many requests, please wait a minute." }, { status: 429 });
  }
  const q = sanitizeCity(new URL(req.url).searchParams.get("q"));
  if (q.length < 2) return NextResponse.json({ results: [] });
  try {
    return NextResponse.json({ results: await searchPlaces(q, 15) });
  } catch {
    return NextResponse.json({ error: "Place search is unavailable right now." }, { status: 502 });
  }
}
