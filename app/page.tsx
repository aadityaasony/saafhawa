"use client";

import { useRef, useState, type FormEvent } from "react";
import { CATEGORY_META, categoryFor, cigarettesEquivalent } from "@/lib/aqi";
import type { AirSnapshot, ChatMessage, Plan, Profile } from "@/lib/types";
import Globe from "./Globe";
import { COMMUTES, COOKING, HEATING, HOUSEHOLD, OUTDOOR } from "@/lib/validate";

const DEFAULT_PROFILE: Profile = {
  household: [],
  commute: "Car",
  commuteKm: 10,
  cooking: "LPG",
  heating: "None",
  outdoorTime: "Morning walk / run",
  purifier: false,
  language: "English",
};

const QUICK_CITIES = ["Delhi", "Lucknow", "Kolkata", "Mumbai", "Bengaluru"];
const hh = (iso: string) => iso.slice(11, 16);

/** Minimal, safe markdown: **bold** and "* " bullets → React nodes (no HTML injection). */
function renderBold(text: string) {
  return text
    .replace(/^\s*[*-]\s+/gm, "• ")
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
}

export default function Home() {
  const [city, setCity] = useState("");
  const [air, setAir] = useState<AirSnapshot | null>(null);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loadingAir, setLoadingAir] = useState(false);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const planRef = useRef<HTMLElement>(null);

  async function loadAir(query: string) {
    setLoadingAir(true);
    setError("");
    setPlan(null);
    setMessages([]);
    try {
      const res = await fetch(`/api/air?${query}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load air quality");
      setAir(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingAir(false);
    }
  }

  function onSearch(e: FormEvent) {
    e.preventDefault();
    if (city.trim()) loadAir(`city=${encodeURIComponent(city.trim())}`);
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setError("Geolocation isn't supported in this browser.");
    setLoadingAir(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => loadAir(`lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`),
      () => {
        setLoadingAir(false);
        setError("Location permission denied — type your city instead.");
      },
      { timeout: 10000 },
    );
  }

  async function generatePlan() {
    if (!air) return;
    setLoadingPlan(true);
    setError("");
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ air, profile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't create a plan");
      setPlan(data);
      setTimeout(() => planRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingPlan(false);
    }
  }

  async function ask(text: string) {
    const q = text.trim();
    if (!q || !air || chatBusy) return;
    const next: ChatMessage[] = [...messages, { role: "user", text: q }];
    setMessages(next);
    setQuestion("");
    setChatBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ air, profile, messages: next }),
      });
      const data = await res.json();
      setMessages([...next, { role: "model", text: res.ok ? data.reply : data.error }]);
    } catch {
      setMessages([...next, { role: "model", text: "Network error — please try again." }]);
    } finally {
      setChatBusy(false);
    }
  }

  const toggleHousehold = (h: string) =>
    setProfile((p) => ({
      ...p,
      household: p.household.includes(h) ? p.household.filter((x) => x !== h) : [...p.household, h],
    }));

  const meta = air ? CATEGORY_META[air.current.category] : null;
  const maxAqi = air ? Math.max(100, ...air.hourly.map((h) => h.aqi)) : 100;
  const totalCo2 = plan ? plan.swaps.reduce((s, x) => s + (x.co2SavedKgPerWeek || 0), 0) : 0;
  const bestIndoor = plan ? Math.max(0, ...plan.indoorTips.map((t) => t.impactScore || 0)) : 0;

  return (
    <>
      <header className="hero" style={{ ["--aqi" as string]: meta?.color ?? "#7f8ea3" }}>
        <Globe target={air ? { lat: air.lat, lon: air.lon } : null} accent={meta?.color ?? "#ffffff"} />
        <div className="wrap">
          <div className="topbar">
            <p className="brand">SaafHawa<em>साफ़ हवा</em></p>
            <span className="live"><i aria-hidden="true" />Live · CPCB AQI</span>
          </div>

          {!air && (
            <h1 className="headline">
              Breathe smarter through <em>smog season.</em>
            </h1>
          )}

          <form className="search" onSubmit={onSearch} role="search">
            <label htmlFor="city" className="skip">City</label>
            <input
              id="city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Search a city — Delhi, Ludhiana, Patna…"
              autoComplete="address-level2"
              maxLength={80}
            />
            <button className="btn" type="submit" disabled={loadingAir || !city.trim()}>
              {loadingAir ? "Locating…" : "Check air"}
            </button>
            <button className="btn ghost" type="button" onClick={useMyLocation} disabled={loadingAir} aria-label="Use my location">
              ⌖ Near me
            </button>
          </form>

          {!air && (
            <div className="quick" aria-label="Quick picks">
              {QUICK_CITIES.map((c) => (
                <button key={c} type="button" onClick={() => { setCity(c); loadAir(`city=${c}`); }}>
                  {c}
                </button>
              ))}
            </div>
          )}

          {air && meta && (
            <section className="reading" aria-live="polite">
              <span className="label" style={{ color: "#ffffff99" }}>Now in</span>
              <p className="place">{air.place}</p>
              <div className="big">
                <span className="n">{air.current.aqi}</span>
                <div>
                  <span className="cat">{air.current.category}</span>
                  <div className="scale">India AQI</div>
                </div>
              </div>
              <div className="stats">
                <div><span className="label">PM2.5</span><span className="n">{air.current.pm25}</span><small>µg/m³</small></div>
                <div><span className="label">PM10</span><span className="n">{air.current.pm10}</span><small>µg/m³</small></div>
                <div><span className="label">NO₂</span><span className="n">{air.current.no2}</span><small>µg/m³</small></div>
                {air.current.temperature !== null && <div><span className="label">Temp</span><span className="n">{air.current.temperature}°</span><small>C</small></div>}
                {air.current.windSpeed !== null && <div><span className="label">Wind</span><span className="n">{air.current.windSpeed}</span><small>km/h</small></div>}
              </div>
              <p className="cig">
                Breathing this all day ≈ <span className="n">{cigarettesEquivalent(air.current.pm25)}</span> cigarettes. {meta.health}
              </p>
            </section>
          )}
        </div>
      </header>

      <main id="main">
        {error && <div className="err" role="alert">{error}</div>}

        {!air && !loadingAir && (
          <section className="card empty" aria-label="What SaafHawa does">
            <div><span className="label">01 — Live</span><span className="n">24h</span><p>Hour-by-hour AQI forecast for your exact location.</p></div>
            <div><span className="label">02 — Personal</span><span className="n">6</span><p>Lifestyle signals shape a plan built by Gemini.</p></div>
            <div><span className="label">03 — Measurable</span><span className="n">kg CO₂</span><p>Every tip shows its impact on exposure and emissions.</p></div>
          </section>
        )}

        {air && (
          <section className="card" aria-labelledby="fc">
            <span className="label">Forecast</span>
            <h2 id="fc">The next 24 hours</h2>
            <p className="sub">
              {air.best && <>Cleanest: <b>{hh(air.best.start)}–{hh(air.best.end)}</b> (AQI ~{air.best.avgAqi}). </>}
              {air.worst && <>Worst: <b>{hh(air.worst.start)}–{hh(air.worst.end)}</b> (AQI ~{air.worst.avgAqi}).</>}
            </p>
            <div className="chart" role="img" aria-label={`Hourly AQI forecast from ${air.hourly[0]?.aqi} to ${air.hourly.at(-1)?.aqi}`}>
              {air.hourly.map((h, i) => {
                const isBest = air.best && h.time >= air.best.start && h.time <= air.best.end;
                const isWorst = air.worst && h.time >= air.worst.start && h.time <= air.worst.end;
                return (
                  <div
                    key={h.time}
                    className={`bar${isBest ? " best" : ""}${isWorst ? " worst" : ""}`}
                    style={{ height: `${(h.aqi / maxAqi) * 100}%`, background: CATEGORY_META[categoryFor(h.aqi)].color, animationDelay: `${i * 18}ms` }}
                    title={`${hh(h.time)} — AQI ${h.aqi}`}
                  />
                );
              })}
            </div>
            <div className="ticks" aria-hidden="true">
              {air.hourly.map((h, i) => <span key={h.time} className="n">{i % 3 === 0 ? hh(h.time) : ""}</span>)}
            </div>
            <div className="legend">
              <span><i style={{ background: "var(--good)" }} />Cleanest window</span>
              <span><i style={{ background: "var(--avoid)" }} />Worst window</span>
            </div>
          </section>
        )}

        {air && (
          <section className="card" aria-labelledby="pf">
            <span className="label">Your profile</span>
            <h2 id="pf">Tell us about your day</h2>
            <p className="sub">The plan adapts to who's at home and how you live. Nothing is stored.</p>

            <fieldset>
              <legend>Who's at home?</legend>
              <div className="chips">
                {HOUSEHOLD.map((h) => (
                  <label key={h} className="chip">
                    <input type="checkbox" checked={profile.household.includes(h)} onChange={() => toggleHousehold(h)} />
                    <span>{h}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid2" style={{ marginTop: 18 }}>
              <label className="field">
                Daily commute
                <select value={profile.commute} onChange={(e) => setProfile({ ...profile, commute: e.target.value })}>
                  {COMMUTES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">
                Distance one way (km)
                <input type="number" min={0} max={200} value={profile.commuteKm}
                  onChange={(e) => setProfile({ ...profile, commuteKm: Number(e.target.value) })} />
              </label>
              <label className="field">
                Cooking fuel
                <select value={profile.cooking} onChange={(e) => setProfile({ ...profile, cooking: e.target.value })}>
                  {COOKING.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">
                Winter heating
                <select value={profile.heating} onChange={(e) => setProfile({ ...profile, heating: e.target.value })}>
                  {HEATING.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">
                Time outdoors
                <select value={profile.outdoorTime} onChange={(e) => setProfile({ ...profile, outdoorTime: e.target.value })}>
                  {OUTDOOR.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">
                Plan language
                <select value={profile.language}
                  onChange={(e) => setProfile({ ...profile, language: e.target.value as Profile["language"] })}>
                  <option>English</option>
                  <option value="Hindi">हिंदी (Hindi)</option>
                </select>
              </label>
            </div>

            <div className="row">
              <label className="toggle">
                <input type="checkbox" checked={profile.purifier} onChange={(e) => setProfile({ ...profile, purifier: e.target.checked })} />
                I have an air purifier
              </label>
              <span style={{ flex: 1 }} />
              <button className="btn primary" onClick={generatePlan} disabled={loadingPlan}>
                {loadingPlan ? "Building your plan…" : "Build my clean-air plan →"}
              </button>
            </div>
          </section>
        )}

        {loadingPlan && (
          <section className="card" aria-busy="true" aria-label="Loading plan">
            <div className="skeleton" style={{ width: "70%" }} />
            <div className="skeleton" />
            <div className="skeleton" style={{ width: "85%" }} />
          </section>
        )}

        {plan && (
          <section ref={planRef} className="card plan" aria-labelledby="pl">
            <div>
              <div className="row" style={{ marginTop: 0, justifyContent: "space-between" }}>
                <div><span className="label">Today&apos;s plan</span><h2 id="pl">Your clean-air plan</h2></div>
                <span className="badge">{plan.source === "gemini" ? "Generated by Gemini" : "Rule-based fallback"}</span>
              </div>
              <p className="summary">{plan.summary}</p>
              <div className="totals" aria-label="Impact summary">
                <div><span className="n">{Math.round(totalCo2 * 10) / 10} kg</span>CO₂ saved per week with your swaps</div>
                <div><span className="n">−{bestIndoor}%</span>indoor PM2.5 with the top hack</div>
                <div><span className="n">{cigarettesEquivalent(air?.current.pm25 ?? 0)}</span>cigarettes a day you avoid by staying protected</div>
              </div>
            </div>

            <div>
              <h3 className="sec">Day planner</h3>
              <ol className="timeline">
                {plan.dayPlan.map((d, i) => (
                  <li key={i} className={d.status}>
                    <span className="t n">{d.time}</span>
                    <div>
                      <span className="a">{d.activity}</span>
                      <p>{d.advice}</p>
                    </div>
                    <span className={`pill ${d.status}`}>{d.status}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <h3 className="sec">Indoor air hacks</h3>
              <div className="tiles">
                {plan.indoorTips.map((t, i) => (
                  <article key={i} className="tile">
                    <h4>{t.title}</h4>
                    <p>{t.how}</p>
                    <div className="meter" role="meter" aria-valuenow={t.impactScore} aria-valuemin={0} aria-valuemax={100} aria-label="Impact">
                      <div style={{ width: `${t.impactScore}%` }} />
                    </div>
                    <span className="impact">{t.impact}</span>
                    <span className="cost">Cost: {t.cost}</span>
                  </article>
                ))}
              </div>
            </div>

            <div>
              <h3 className="sec">Low-emission swaps</h3>
              <div className="tiles">
                {plan.swaps.map((s, i) => (
                  <article key={i} className="tile">
                    <div className="swap">
                      <span className="from">{s.from}</span>
                      <span aria-hidden="true">→</span>
                      <span className="to">{s.to}</span>
                    </div>
                    <p>{s.impact}</p>
                    <div className="nums">
                      <div className="num"><span className="n">{s.co2SavedKgPerWeek}</span><span>kg CO₂ / week</span></div>
                      <div className="num"><span className="n">{s.exposureCutPercent}%</span><span>less exposure</span></div>
                    </div>
                  </article>
                ))}
              </div>
            </div>

            <div className="grid2">
              <div>
                <h3 className="sec">Health alerts</h3>
                <ul className="alerts">{plan.healthAlerts.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
              <div>
                <h3 className="sec">Community action</h3>
                <ul className="alerts">{plan.communityActions.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
            </div>
          </section>
        )}

        {plan && (
          <section className="card chat" aria-labelledby="ch">
            <span className="label">Assistant</span>
            <h2 id="ch">Ask SaafHawa</h2>
            <div className="suggest">
              {["Is it safe to take my kid to the park at 5pm?", "Which mask should I buy?", "Best indoor plants for this AQI?"].map((s) => (
                <button key={s} type="button" onClick={() => ask(s)} disabled={chatBusy}>{s}</button>
              ))}
            </div>
            <div className="msgs" aria-live="polite">
              {messages.map((m, i) => <div key={i} className={`msg ${m.role}`}>{renderBold(m.text)}</div>)}
              {chatBusy && <div className="msg model">Thinking…</div>}
            </div>
            <form className="chatform" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
              <label htmlFor="q" className="skip">Your question</label>
              <input id="q" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask anything about today's air…" maxLength={500} />
              <button className="btn primary" disabled={chatBusy || !question.trim()}>Send</button>
            </form>
          </section>
        )}
      </main>

      <footer>
        Live data: Open-Meteo (CAMS) · AI: Google Gemini · AQI per CPCB National AQI. Estimates are indicative, not medical advice.
      </footer>
    </>
  );
}
