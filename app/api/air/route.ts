import { NextResponse } from "next/server";
import { fetchAir, geocode } from "@/lib/airdata";
import { clientKey, rateLimit } from "@/lib/ratelimit";
import { sanitizeCity, validCoords } from "@/lib/validate";

export async function GET(req: Request) {
  if (!rateLimit(`air:${clientKey(req)}`, 30)) {
    return NextResponse.json({ error: "Too many requests, please wait a minute." }, { status: 429 });
  }
  const url = new URL(req.url);
  const city = sanitizeCity(url.searchParams.get("city"));
  const lat = url.searchParams.get("lat");
  const lon = url.searchParams.get("lon");

  try {
    if (city) {
      const g = await geocode(city);
      if (!g) return NextResponse.json({ error: `Couldn't find "${city}". Try a nearby bigger city.` }, { status: 404 });
      return NextResponse.json(await fetchAir(g.lat, g.lon, g.name));
    }
    if (validCoords(lat, lon)) {
      const la = Number(lat);
      const lo = Number(lon);
      const name = sanitizeCity(url.searchParams.get("name"));
      return NextResponse.json(await fetchAir(la, lo, name || `Your location (${la.toFixed(2)}, ${lo.toFixed(2)})`));
    }
    return NextResponse.json({ error: "Provide a city or valid coordinates." }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Air-quality service is unavailable right now. Please retry." }, { status: 502 });
  }
}
