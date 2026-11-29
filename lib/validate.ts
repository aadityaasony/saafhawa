import type { AirSnapshot, ChatMessage, Profile } from "./types";

/** Input sanitisation for API routes. Everything from the client is untrusted. */

const clip = (s: unknown, max: number) =>
  typeof s === "string" ? s.replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, max) : "";

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

export const COMMUTES = ["Car", "Two-wheeler", "Bus / Metro", "Auto / Cab", "Walk / Cycle", "Work from home"] as const;
export const COOKING = ["LPG", "PNG", "Induction / Electric", "Wood / Coal / Biomass"] as const;
export const HEATING = ["None", "Electric heater / Blower", "Coal / Wood angithi", "Kerosene heater"] as const;
export const OUTDOOR = ["Morning walk / run", "Evening sports", "School run", "Outdoor work", "Minimal"] as const;
export const HOUSEHOLD = ["Children", "Elderly", "Asthma / COPD", "Heart condition", "Pregnant", "Pets"] as const;

export function sanitizeProfile(raw: any): Profile {
  const household = Array.isArray(raw?.household)
    ? raw.household.filter((h: unknown) => (HOUSEHOLD as readonly string[]).includes(h as string)).slice(0, 6)
    : [];
  const km = Number(raw?.commuteKm);
  return {
    household,
    commute: oneOf(raw?.commute, COMMUTES, "Car"),
    commuteKm: Number.isFinite(km) ? Math.min(200, Math.max(0, Math.round(km))) : 10,
    cooking: oneOf(raw?.cooking, COOKING, "LPG"),
    heating: oneOf(raw?.heating, HEATING, "None"),
    outdoorTime: oneOf(raw?.outdoorTime, OUTDOOR, "Minimal"),
    purifier: raw?.purifier === true,
    language: raw?.language === "Hindi" ? "Hindi" : "English",
  };
}

export function sanitizeAir(raw: any): AirSnapshot | null {
  if (!raw || typeof raw !== "object" || !raw.current) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    place: clip(raw.place, 120),
    lat: num(raw.lat),
    lon: num(raw.lon),
    fetchedAt: clip(raw.fetchedAt, 40),
    current: {
      aqi: num(raw.current.aqi),
      category: raw.current.category,
      pm25: num(raw.current.pm25),
      pm10: num(raw.current.pm10),
      no2: num(raw.current.no2),
      o3: num(raw.current.o3),
      co: num(raw.current.co),
      temperature: raw.current.temperature ?? null,
      humidity: raw.current.humidity ?? null,
      windSpeed: raw.current.windSpeed ?? null,
    },
    hourly: Array.isArray(raw.hourly)
      ? raw.hourly.slice(0, 24).map((h: any) => ({ time: clip(h.time, 20), pm25: num(h.pm25), pm10: num(h.pm10), aqi: num(h.aqi) }))
      : [],
    best: raw.best ?? null,
    worst: raw.worst ?? null,
  };
}

export function sanitizeMessages(raw: any): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-10)
    .map((m: any) => ({ role: m?.role === "model" ? "model" : "user", text: clip(m?.text, 1000) }) as ChatMessage)
    .filter((m) => m.text.length > 0);
}

export function sanitizeCity(raw: unknown): string {
  return clip(raw, 120);
}

export function validCoords(lat: unknown, lon: unknown): boolean {
  const a = Number(lat);
  const b = Number(lon);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
}
