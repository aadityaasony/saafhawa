/**
 * Air-quality helpers: India NAQI (CPCB) computation, category mapping,
 * and hourly-forecast analysis. Pure functions — no I/O — so they are easy to test.
 */

export type AqiCategory =
  | "Good"
  | "Satisfactory"
  | "Moderate"
  | "Poor"
  | "Very Poor"
  | "Severe";

/** [concLow, concHigh, indexLow, indexHigh] — CPCB National AQI breakpoints. */
type Breakpoint = readonly [number, number, number, number];

const PM25_BREAKPOINTS: readonly Breakpoint[] = [
  [0, 30, 0, 50],
  [30, 60, 50, 100],
  [60, 90, 100, 200],
  [90, 120, 200, 300],
  [120, 250, 300, 400],
  [250, 500, 400, 500],
];

const PM10_BREAKPOINTS: readonly Breakpoint[] = [
  [0, 50, 0, 50],
  [50, 100, 50, 100],
  [100, 250, 100, 200],
  [250, 350, 200, 300],
  [350, 430, 300, 400],
  [430, 600, 400, 500],
];

function subIndex(conc: number, table: readonly Breakpoint[]): number {
  if (!Number.isFinite(conc) || conc < 0) return 0;
  for (const [cLo, cHi, iLo, iHi] of table) {
    if (conc <= cHi) {
      return Math.round(iLo + ((conc - cLo) * (iHi - iLo)) / (cHi - cLo));
    }
  }
  return 500;
}

/** India NAQI from PM2.5 and PM10 (µg/m³). The overall index is the worst sub-index. */
export function computeNaqi(pm25: number, pm10: number): number {
  return Math.min(500, Math.max(subIndex(pm25, PM25_BREAKPOINTS), subIndex(pm10, PM10_BREAKPOINTS)));
}

export function categoryFor(aqi: number): AqiCategory {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Satisfactory";
  if (aqi <= 200) return "Moderate";
  if (aqi <= 300) return "Poor";
  if (aqi <= 400) return "Very Poor";
  return "Severe";
}

export const CATEGORY_META: Record<AqiCategory, { color: string; health: string }> = {
  Good: { color: "#2e9e5b", health: "Minimal impact." },
  Satisfactory: { color: "#8bbf3f", health: "Minor breathing discomfort for sensitive people." },
  Moderate: { color: "#e0b400", health: "Discomfort for people with asthma, heart disease, children and elderly." },
  Poor: { color: "#f08a24", health: "Breathing discomfort for most people on prolonged exposure." },
  "Very Poor": { color: "#d63a3a", health: "Respiratory illness on prolonged exposure." },
  Severe: { color: "#7e1f4f", health: "Affects healthy people; serious impact on those with existing disease." },
};

/** How many cigarettes-equivalent per day a PM2.5 level represents (Berkeley Earth rule of thumb: 22 µg/m³ ≈ 1 cigarette). */
export function cigarettesEquivalent(pm25: number): number {
  return Math.round((Math.max(0, pm25) / 22) * 10) / 10;
}

export interface HourPoint {
  time: string; // ISO local time
  pm25: number;
  pm10: number;
  aqi: number;
}

export interface Window {
  start: string;
  end: string;
  avgAqi: number;
}

/**
 * Finds the cleanest and dirtiest contiguous `size`-hour windows in a forecast.
 * Used to recommend when to exercise outdoors / ventilate and when to stay in.
 */
export function bestAndWorstWindows(hours: HourPoint[], size = 2): { best: Window | null; worst: Window | null } {
  if (hours.length < size) return { best: null, worst: null };
  let best: Window | null = null;
  let worst: Window | null = null;
  for (let i = 0; i + size <= hours.length; i++) {
    const slice = hours.slice(i, i + size);
    const avgAqi = Math.round(slice.reduce((s, h) => s + h.aqi, 0) / size);
    const w: Window = { start: slice[0].time, end: slice[size - 1].time, avgAqi };
    if (!best || avgAqi < best.avgAqi) best = w;
    if (!worst || avgAqi > worst.avgAqi) worst = w;
  }
  return { best, worst };
}

/** Rough estimate of exposure reduction from staying indoors with a given setup. */
export function indoorExposureReduction(opts: { windowsClosed: boolean; purifier: boolean; diyFilter: boolean }): number {
  let infiltration = opts.windowsClosed ? 0.6 : 0.95; // indoor/outdoor PM2.5 ratio
  if (opts.purifier) infiltration *= 0.35;
  else if (opts.diyFilter) infiltration *= 0.5;
  return Math.round((1 - infiltration) * 100);
}
