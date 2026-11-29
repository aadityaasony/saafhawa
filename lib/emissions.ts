/** Approximate per-passenger CO₂ emission factors (kg CO₂ / km) for Indian urban transport. */
export const COMMUTE_FACTORS: Record<string, number> = {
  Car: 0.17,
  "Two-wheeler": 0.05,
  "Bus / Metro": 0.03,
  "Auto / Cab": 0.1,
  "Walk / Cycle": 0,
  "Work from home": 0,
};

/** Weekly CO₂ saved (kg) by switching a round-trip commute `km` each way, 5 days a week. */
export function weeklyCommuteSaving(from: string, to: string, km: number): number {
  const f = COMMUTE_FACTORS[from] ?? 0;
  const t = COMMUTE_FACTORS[to] ?? 0;
  return Math.max(0, Math.round((f - t) * km * 2 * 5 * 10) / 10);
}

/** Suggest a lower-emission commute mode for the given current mode. */
export function greenerCommute(current: string, km: number): string {
  if (current === "Walk / Cycle" || current === "Work from home") return current;
  if (km <= 3) return "Walk / Cycle";
  return "Bus / Metro";
}
