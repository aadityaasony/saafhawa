import { CATEGORY_META, cigarettesEquivalent, indoorExposureReduction } from "./aqi";
import { greenerCommute, weeklyCommuteSaving } from "./emissions";
import type { AirSnapshot, Plan, Profile, Status } from "./types";

const hhmm = (iso?: string) => (iso ? iso.slice(11, 16) : "");

function statusFor(aqi: number): Status {
  if (aqi <= 100) return "good";
  if (aqi <= 200) return "caution";
  return "avoid";
}

/**
 * Deterministic, rule-based plan. Used when Gemini is unavailable so the app
 * never shows an empty screen — and as grounding facts for the Gemini prompt.
 */
export function rulePlan(air: AirSnapshot, p: Profile): Plan {
  const { aqi, category, pm25 } = air.current;
  const sensitive = p.household.some((h) => ["Children", "Elderly", "Asthma / COPD", "Heart condition", "Pregnant"].includes(h));
  const best = air.best;
  const worst = air.worst;

  const dayPlan: Plan["dayPlan"] = [];
  if (best) {
    dayPlan.push({
      time: `${hhmm(best.start)}–${hhmm(best.end)}`,
      activity: p.outdoorTime === "Minimal" ? "Errands / airing the house" : p.outdoorTime,
      advice:
        best.avgAqi > 200
          ? `Least-bad window in the next 24h (AQI ~${best.avgAqi}). Keep outdoor time short, wear an N95, ventilate only 5 min.`
          : `Cleanest window in the next 24h (AQI ~${best.avgAqi}). Do outdoor tasks and ventilate for 10–15 min now.`,
      status: statusFor(best.avgAqi),
    });
  }
  if (worst) {
    dayPlan.push({
      time: `${hhmm(worst.start)}–${hhmm(worst.end)}`,
      activity: "Stay indoors, windows shut",
      advice: `Worst window (AQI ~${worst.avgAqi}). Postpone exercise; run purifier on high.`,
      status: statusFor(worst.avgAqi),
    });
  }
  dayPlan.push({
    time: "Commute",
    activity: p.commute,
    advice: aqi > 200 ? "Wear a well-fitted N95, keep car AC on recirculate, avoid peak-traffic roads." : "Normal commute is fine; prefer less-congested routes.",
    status: statusFor(aqi),
  });

  const reduction = indoorExposureReduction({ windowsClosed: true, purifier: p.purifier, diyFilter: !p.purifier });
  const indoorTips: Plan["indoorTips"] = [
    p.purifier
      ? { title: "Run your purifier smartly", how: "Keep doors closed, run on high for 30 min then auto; place it in the bedroom at night.", impact: `Cuts indoor PM2.5 by ~${reduction}%`, impactScore: reduction, cost: "Free" }
      : { title: "Build a DIY box-fan filter", how: "Tape a MERV-13 / HEPA filter to the back of a box or pedestal fan.", impact: `Cuts room PM2.5 by ~${reduction}%`, impactScore: reduction, cost: "₹1,500–2,500" },
    { title: "Seal gaps & time ventilation", how: "Close windows during bad hours; ventilate only in the cleanest window. Use wet towels on door gaps.", impact: "Reduces infiltration by ~30–40%", impactScore: 35, cost: "Free" },
    { title: "Wet-mop, don't sweep", how: "Dry sweeping re-suspends dust. Mop floors and wipe surfaces daily.", impact: "Lowers resuspended PM10", impactScore: 15, cost: "Free" },
    { title: "Avoid indoor smoke sources", how: "No incense, mosquito coils or candles on high-AQI days; use exhaust fan while cooking.", impact: "Removes spikes of 100+ µg/m³", impactScore: 25, cost: "Free" },
  ];

  const swaps: Plan["swaps"] = [];
  const greener = greenerCommute(p.commute, p.commuteKm);
  if (greener !== p.commute) {
    swaps.push({
      from: p.commute,
      to: greener,
      impact: "Fewer tailpipe emissions on your route",
      co2SavedKgPerWeek: weeklyCommuteSaving(p.commute, greener, p.commuteKm),
      exposureCutPercent: greener === "Bus / Metro" ? 30 : 10,
    });
  }
  if (p.heating === "Coal / Wood angithi" || p.heating === "Kerosene heater") {
    swaps.push({ from: p.heating, to: "Electric oil-filled heater", impact: "Eliminates indoor CO and PM from combustion", co2SavedKgPerWeek: 8, exposureCutPercent: 60 });
  }
  if (p.cooking === "Wood / Coal / Biomass") {
    swaps.push({ from: p.cooking, to: "LPG / Induction", impact: "Biggest single cut in household smoke", co2SavedKgPerWeek: 6, exposureCutPercent: 70 });
  }
  swaps.push({ from: "Burning dry leaves / waste", to: "Composting or municipal pickup", impact: "Removes a major winter smog source locally", co2SavedKgPerWeek: 2, exposureCutPercent: 5 });

  const healthAlerts = [
    `Current AQI ${aqi} (${category}): ${CATEGORY_META[category].health}`,
    `Breathing this air all day ≈ ${cigarettesEquivalent(pm25)} cigarettes.`,
  ];
  if (sensitive && aqi > 100) healthAlerts.push("Sensitive members in your home: keep them indoors during bad hours and keep inhalers/medicines handy.");

  return {
    summary: `${air.place}: AQI ${aqi} (${category}). ${best ? `Best time outside is ${hhmm(best.start)}–${hhmm(best.end)}.` : ""}`,
    dayPlan,
    indoorTips,
    swaps,
    healthAlerts,
    communityActions: [
      "Report open garbage burning on the CPCB Sameer app.",
      "Start a carpool group in your society / office.",
      "Push your RWA to sprinkle water on dusty roads and construction sites.",
    ],
    source: "rules",
  };
}
