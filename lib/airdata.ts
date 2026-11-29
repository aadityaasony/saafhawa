import { bestAndWorstWindows, categoryFor, computeNaqi, type HourPoint } from "./aqi";
import type { AirSnapshot } from "./types";

const AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
const WX_URL = "https://api.open-meteo.com/v1/forecast";
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";

const round = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 10) / 10 : 0);

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { next: { revalidate: 900 } }); // cache 15 min per location
  if (!res.ok) throw new Error(`Upstream ${res.status}`);
  return res.json();
}

export interface PlaceHit {
  name: string; // "Solan"
  region: string; // "Himachal Pradesh, India"
  label: string; // full label
  lat: number;
  lon: number;
  countryCode: string;
  population: number;
  kind: string; // feature code e.g. PPLA2
}

/** Up to `count` matching places; Indian results first, then by population. */
export async function searchPlaces(q: string, count = 15): Promise<PlaceHit[]> {
  const url = `${GEO_URL}?name=${encodeURIComponent(q)}&count=${Math.max(count, 20)}&language=en&format=json`;
  const data = await getJson(url);
  const hits: PlaceHit[] = (data?.results ?? []).map((r: any) => {
    const region = [r.admin2 && r.admin2 !== r.name ? r.admin2 : null, r.admin1, r.country].filter(Boolean).join(", ");
    return {
      name: r.name,
      region,
      label: [r.name, r.admin1, r.country].filter(Boolean).join(", "),
      lat: r.latitude,
      lon: r.longitude,
      countryCode: r.country_code ?? "",
      population: r.population ?? 0,
      kind: r.feature_code ?? "",
    };
  });
  return rankPlaces(hits).slice(0, count);
}

export function rankPlaces(hits: PlaceHit[]): PlaceHit[] {
  return [...hits].sort((a, b) => {
    const ai = a.countryCode === "IN" ? 0 : 1;
    const bi = b.countryCode === "IN" ? 0 : 1;
    return ai - bi || b.population - a.population;
  });
}

export async function geocode(city: string): Promise<{ name: string; lat: number; lon: number } | null> {
  const [best] = await searchPlaces(city, 1);
  return best ? { name: best.label, lat: best.lat, lon: best.lon } : null;
}

export async function fetchAir(lat: number, lon: number, place: string): Promise<AirSnapshot> {
  const aqParams = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: "pm10,pm2_5,nitrogen_dioxide,ozone,carbon_monoxide",
    hourly: "pm10,pm2_5",
    forecast_days: "2",
    timezone: "auto",
  });
  const wxParams = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: "temperature_2m,relative_humidity_2m,wind_speed_10m",
    timezone: "auto",
  });

  const [aq, wx] = await Promise.all([
    getJson(`${AQ_URL}?${aqParams}`),
    getJson(`${WX_URL}?${wxParams}`).catch(() => null), // weather is a nice-to-have
  ]);

  const c = aq.current ?? {};
  const pm25 = round(c.pm2_5);
  const pm10 = round(c.pm10);
  const aqi = computeNaqi(pm25, pm10);

  // Next 24 hours starting from the current hour
  const times: string[] = aq.hourly?.time ?? [];
  const nowKey = String(c.time ?? "").slice(0, 13);
  let start = times.findIndex((t) => t.slice(0, 13) >= nowKey);
  if (start < 0) start = 0;
  const hourly: HourPoint[] = times.slice(start, start + 24).map((time, k) => {
    const i = start + k;
    const p25 = round(aq.hourly.pm2_5?.[i]);
    const p10 = round(aq.hourly.pm10?.[i]);
    return { time, pm25: p25, pm10: p10, aqi: computeNaqi(p25, p10) };
  });

  const { best, worst } = bestAndWorstWindows(hourly, 2);

  return {
    place,
    lat,
    lon,
    fetchedAt: new Date().toISOString(),
    current: {
      aqi,
      category: categoryFor(aqi),
      pm25,
      pm10,
      no2: round(c.nitrogen_dioxide),
      o3: round(c.ozone),
      co: round(c.carbon_monoxide),
      temperature: wx?.current?.temperature_2m ?? null,
      humidity: wx?.current?.relative_humidity_2m ?? null,
      windSpeed: wx?.current?.wind_speed_10m ?? null,
    },
    hourly,
    best,
    worst,
  };
}
