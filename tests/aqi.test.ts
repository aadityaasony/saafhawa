import { describe, expect, it } from "vitest";
import { bestAndWorstWindows, categoryFor, cigarettesEquivalent, computeNaqi, indoorExposureReduction } from "@/lib/aqi";

describe("computeNaqi", () => {
  it("returns 0 for clean air", () => expect(computeNaqi(0, 0)).toBe(0));
  it("maps PM2.5 breakpoints per CPCB", () => {
    expect(computeNaqi(30, 0)).toBe(50);
    expect(computeNaqi(60, 0)).toBe(100);
    expect(computeNaqi(90, 0)).toBe(200);
    expect(computeNaqi(250, 0)).toBe(400);
  });
  it("uses the worse of PM2.5 and PM10", () => expect(computeNaqi(10, 300)).toBe(250));
  it("caps at 500 and ignores invalid input", () => {
    expect(computeNaqi(9999, 0)).toBe(500);
    expect(computeNaqi(NaN, -5)).toBe(0);
  });
});

describe("categoryFor", () => {
  it.each([
    [40, "Good"], [80, "Satisfactory"], [150, "Moderate"], [250, "Poor"], [350, "Very Poor"], [450, "Severe"],
  ])("AQI %i is %s", (aqi, cat) => expect(categoryFor(aqi)).toBe(cat));
});

describe("helpers", () => {
  it("cigarette equivalent uses 22 µg/m³ per cigarette", () => expect(cigarettesEquivalent(220)).toBe(10));
  it("finds best and worst windows", () => {
    const hours = [300, 280, 120, 100, 350, 360].map((aqi, i) => ({ time: `2026-11-29T0${i}:00`, pm25: 0, pm10: 0, aqi }));
    const { best, worst } = bestAndWorstWindows(hours, 2);
    expect(best?.start).toBe("2026-11-29T02:00");
    expect(best?.avgAqi).toBe(110);
    expect(worst?.start).toBe("2026-11-29T04:00");
  });
  it("returns nulls for short series", () => expect(bestAndWorstWindows([], 2)).toEqual({ best: null, worst: null }));
  it("purifier beats DIY beats nothing", () => {
    const p = indoorExposureReduction({ windowsClosed: true, purifier: true, diyFilter: false });
    const d = indoorExposureReduction({ windowsClosed: true, purifier: false, diyFilter: true });
    const n = indoorExposureReduction({ windowsClosed: false, purifier: false, diyFilter: false });
    expect(p).toBeGreaterThan(d);
    expect(d).toBeGreaterThan(n);
  });
});
