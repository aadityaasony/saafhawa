import type { AqiCategory, HourPoint, Window } from "./aqi";

export interface AirSnapshot {
  place: string;
  lat: number;
  lon: number;
  fetchedAt: string;
  current: {
    aqi: number;
    category: AqiCategory;
    pm25: number;
    pm10: number;
    no2: number;
    o3: number;
    co: number;
    temperature: number | null;
    humidity: number | null;
    windSpeed: number | null;
  };
  hourly: HourPoint[]; // next 24h
  best: Window | null;
  worst: Window | null;
}

export interface Profile {
  household: string[]; // e.g. children, elderly, asthma, pregnant, pets
  commute: string; // car, two-wheeler, bus/metro, walk/cycle, work-from-home
  commuteKm: number;
  cooking: string; // LPG, PNG, induction, biomass
  heating: string; // none, electric heater, coal/wood, blower
  outdoorTime: string; // morning walk, evening sports, none ...
  purifier: boolean;
  language: "English" | "Hindi";
}

export type Status = "good" | "caution" | "avoid";

export interface Plan {
  summary: string;
  dayPlan: { time: string; activity: string; advice: string; status: Status }[];
  indoorTips: { title: string; how: string; impact: string; impactScore: number; cost: string }[];
  swaps: { from: string; to: string; impact: string; co2SavedKgPerWeek: number; exposureCutPercent: number }[];
  healthAlerts: string[];
  communityActions: string[];
  source: "gemini" | "rules";
}

export interface ChatMessage {
  role: "user" | "model";
  text: string;
}
