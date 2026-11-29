import { describe, expect, it } from "vitest";
import { greenerCommute, weeklyCommuteSaving } from "@/lib/emissions";
import { rulePlan } from "@/lib/fallback";
import { sanitizeAir, sanitizeCity, sanitizeMessages, sanitizeProfile, validCoords } from "@/lib/validate";
import type { AirSnapshot } from "@/lib/types";

const air: AirSnapshot = {
  place: "Delhi, India", lat: 28.6, lon: 77.2, fetchedAt: "",
  current: { aqi: 320, category: "Very Poor", pm25: 180, pm10: 260, no2: 40, o3: 20, co: 900, temperature: 14, humidity: 70, windSpeed: 3 },
  hourly: [], best: { start: "2026-11-29T14:00", end: "2026-11-29T15:00", avgAqi: 210 }, worst: { start: "2026-11-29T22:00", end: "2026-11-29T23:00", avgAqi: 400 },
};

describe("emissions", () => {
  it("car → metro for 10 km saves ~14 kg/week", () => expect(weeklyCommuteSaving("Car", "Bus / Metro", 10)).toBe(14));
  it("never negative", () => expect(weeklyCommuteSaving("Walk / Cycle", "Car", 10)).toBe(0));
  it("short trips suggest walking", () => expect(greenerCommute("Car", 2)).toBe("Walk / Cycle"));
});

describe("validation", () => {
  it("rejects unknown enum values and clamps numbers", () => {
    const p = sanitizeProfile({ commute: "Rocket", commuteKm: 9999, household: ["Children", "<script>"], language: "Klingon" });
    expect(p.commute).toBe("Car");
    expect(p.commuteKm).toBe(200);
    expect(p.household).toEqual(["Children"]);
    expect(p.language).toBe("English");
  });
  it("strips markup from city", () => expect(sanitizeCity("<b>Delhi</b>")).toBe("b Delhi /b"));
  it("validates coordinates", () => {
    expect(validCoords("28.6", "77.2")).toBe(true);
    expect(validCoords("200", "0")).toBe(false);
    expect(validCoords("abc", "0")).toBe(false);
  });
  it("keeps last 10 non-empty messages", () => {
    const msgs = Array.from({ length: 15 }, (_, i) => ({ role: "user", text: `q${i}` }));
    expect(sanitizeMessages(msgs)).toHaveLength(10);
    expect(sanitizeMessages([{ role: "user", text: "" }])).toHaveLength(0);
  });
  it("rejects missing air payload", () => expect(sanitizeAir(null)).toBeNull());
});

describe("rule-based plan", () => {
  const plan = rulePlan(air, sanitizeProfile({ commute: "Car", commuteKm: 12, heating: "Coal / Wood angithi", household: ["Children"] }));
  it("is complete", () => {
    expect(plan.source).toBe("rules");
    expect(plan.dayPlan.length).toBeGreaterThanOrEqual(3);
    expect(plan.indoorTips.length).toBeGreaterThan(0);
  });
  it("suggests replacing the angithi and the car", () => {
    expect(plan.swaps.some((s) => s.from === "Coal / Wood angithi")).toBe(true);
    expect(plan.swaps.some((s) => s.from === "Car" && s.co2SavedKgPerWeek > 0)).toBe(true);
  });
  it("warns sensitive households", () => expect(plan.healthAlerts.some((a) => a.includes("Sensitive"))).toBe(true));
});

import { rankPlaces } from "@/lib/airdata";
describe("place ranking", () => {
  it("puts Indian places first, then by population", () => {
    const mk = (name: string, cc: string, pop: number) => ({ name, region: "", label: name, lat: 0, lon: 0, countryCode: cc, population: pop, kind: "" });
    const r = rankPlaces([mk("Solana", "PH", 12000), mk("Solan", "IN", 39000), mk("Solano", "PH", 59000), mk("Solan", "PK", 0)]);
    expect(r.map((x) => x.countryCode)).toEqual(["IN", "PH", "PH", "PK"]);
    expect(r[1].name).toBe("Solano");
  });
});

import { guardReply, OFF_TOPIC_REPLY } from "@/lib/gemini";
describe("chat scope guard", () => {
  it("blocks code in replies", () => {
    expect(guardReply("Sure!\n```python\nimport random\n```")).toBe(OFF_TOPIC_REPLY);
    expect(guardReply("def play():\n  pass")).toBe(OFF_TOPIC_REPLY);
  });
  it("lets normal air advice through", () => expect(guardReply("Keep windows shut after 5 PM.")).toBe("Keep windows shut after 5 PM."));
});
