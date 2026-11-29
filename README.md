# SaafHawa · साफ़ हवा — Your Clean-Air Coach

**PromptWars Virtual — Challenge 6: Urban Air Quality Assistant**

🔗 **Live demo:** https://saafhawa-one.vercel.app

A GenAI-powered assistant that helps families and communities get through severe winter smog. It reads **live air quality for your location**, learns a little about **your household and lifestyle**, and uses **Google Gemini** to build a personalised plan of low-emission routines, indoor air hacks and sustainable swaps. It **quantifies the direct impact of every choice**.

## Features

| Need from the brief | How SaafHawa does it |
|---|---|
| Tailored to **location** | City search or browser geolocation → live PM2.5, PM10, NO₂, O₃, CO + weather (Open-Meteo / Copernicus CAMS). Converted to **India's CPCB National AQI**. |
| Tailored to **lifestyle** | Household (children, elderly, asthma, pregnancy, pets), commute mode & distance, cooking fuel, winter heating, outdoor habits, purifier. |
| **Low-emission daily routines** | 24-hour forecast finds the cleanest and dirtiest 2-hour windows; Gemini builds a time-blocked day planner around them. |
| **Indoor air quality hacks** | Practical, mostly-free tips with an impact meter (% indoor PM2.5 reduction) and cost. |
| **Sustainable alternatives** | Commute / cooking / heating swaps with **kg CO₂ saved per week** and **% exposure cut**. |
| **Explain the impact clearly** | Cigarette-equivalent of today's air, total weekly CO₂ saved, health alerts per household. |
| Community | Neighbourhood-level actions (reporting burning, carpools, RWA dust control). |
| Follow-ups | Chat grounded in live data ("Is it safe to take my kid to the park at 5pm?"). |
| Inclusive | English / हिंदी plans, keyboard and screen-reader friendly. |

## How it works

```
Browser ──► /api/air   ──► Open-Meteo geocoding + air-quality + weather
        │                 └─► NAQI computation, best/worst windows (lib/aqi.ts)
        ├─► /api/plan  ──► Gemini 3.5 Flash (structured JSON schema)
        │                 └─► falls back to deterministic rules (lib/fallback.ts)
        └─► /api/chat  ──► Gemini with live context in system instruction
```

- **Prompting:** a system instruction forbids invented AQI numbers and requires a quantified impact for every tip. The plan uses Gemini's `responseSchema` for reliable, typed JSON.
- **Resilience:** if Gemini is missing or fails, a rule-based plan built from the same live data is returned, so the UI never breaks.
- **Security:** all inputs are allow-listed and clamped (`lib/validate.ts`). There is per-IP rate limiting and the API key stays server-side only. Security headers are set and no user data is stored.
- **Efficiency:** upstream data is cached for 15 minutes with parallel fetches, and there are no UI libraries (plain CSS).
- **Accessibility:** semantic landmarks, skip link, labelled controls, `aria-live` regions, a `role="meter"` for impact bars, focus rings and `prefers-reduced-motion`.

## Run locally

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY from https://aistudio.google.com
npm run dev
npm test                     # 28 unit tests (vitest)
```

## Deploy

Import the repo on Vercel and set `GEMINI_API_KEY` as an environment variable. No other setup is needed.

## Tech

Next.js 16 (App Router) · React 19 · TypeScript · Google Gemini API · Open-Meteo Air Quality API · three.js · Vitest

*Estimates are indicative and not medical advice.*
