"use client";

import { useState } from "react";
import { CATEGORY_META, categoryFor, cigarettesEquivalent, type HourPoint, type Window } from "@/lib/aqi";

const hh = (iso: string) => iso.slice(11, 16);
const inWin = (t: string, w: Window | null) => !!w && t >= w.start && t <= w.end;
const BANDS = [100, 200, 300, 400];

/** Interactive 24h AQI chart: hover / focus / arrow-keys reveal a detail card for each hour. */
export default function ForecastChart({
  hours,
  best,
  worst,
  nowAqi,
}: {
  hours: HourPoint[];
  best: Window | null;
  worst: Window | null;
  nowAqi: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  if (hours.length === 0) return null;
  const max = Math.max(150, ...hours.map((h) => h.aqi)) * 1.08;
  const a = active !== null ? hours[active] : null;
  const bestIdx = hours.findIndex((h) => inWin(h.time, best));
  const worstIdx = hours.findIndex((h) => inWin(h.time, worst));
  const pct = (i: number) => ((i + 0.5) / hours.length) * 100;

  return (
    <div className="fc">
      <div
        className="fc-plot"
        role="listbox"
        aria-label="Hourly AQI forecast. Use arrow keys to inspect each hour."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setActive((x) => Math.min(hours.length - 1, (x ?? -1) + 1));
          if (e.key === "ArrowLeft") setActive((x) => Math.max(0, (x ?? 1) - 1));
          if (e.key === "Escape") setActive(null);
        }}
        onMouseLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
      >
        {BANDS.filter((b) => b < max).map((b) => (
          <div key={b} className="fc-band" style={{ bottom: `${(b / max) * 100}%` }}>
            <span className="n">{b}</span>
          </div>
        ))}

        {bestIdx >= 0 && (
          <span className="fc-tag good" style={{ left: `${pct(bestIdx)}%` }}>Cleanest</span>
        )}
        {worstIdx >= 0 && (
          <span className="fc-tag bad" style={{ left: `${pct(worstIdx)}%` }}>Worst</span>
        )}

        <div className={`fc-bars${active !== null ? " dim" : ""}`}>
          {hours.map((h, i) => {
            const color = CATEGORY_META[categoryFor(h.aqi)].color;
            return (
              <div
                key={h.time}
                role="option"
                aria-selected={active === i}
                aria-label={`${hh(h.time)}, AQI ${h.aqi}, ${categoryFor(h.aqi)}`}
                className={`fc-col${active === i ? " on" : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => setActive(i)}
              >
                <div
                  className="fc-bar"
                  style={{
                    height: `${(h.aqi / max) * 100}%`,
                    ["--c" as string]: color,
                    animationDelay: `${i * 22}ms`,
                  }}
                />
              </div>
            );
          })}
        </div>

        {a && active !== null && (
          <div
            className={`fc-tip ${active < hours.length / 2 ? "right" : "left"}`}
            style={{ left: `${pct(active)}%` }}
            role="status"
          >
            <div className="fc-tip-top">
              <span className="n fc-time">{hh(a.time)}</span>
              <span className="fc-chip" style={{ background: CATEGORY_META[categoryFor(a.aqi)].color }}>{categoryFor(a.aqi)}</span>
            </div>
            <div className="fc-aqi">
              <span className="n">{a.aqi}</span>
              <span className={`fc-delta ${a.aqi > nowAqi ? "up" : "down"}`}>
                {a.aqi === nowAqi ? "same as now" : `${a.aqi > nowAqi ? "▲" : "▼"} ${Math.abs(a.aqi - nowAqi)} vs now`}
              </span>
            </div>
            <dl>
              <div><dt>PM2.5</dt><dd className="n">{a.pm25}</dd></div>
              <div><dt>PM10</dt><dd className="n">{a.pm10}</dd></div>
              <div><dt>≈ Cigs/day</dt><dd className="n">{cigarettesEquivalent(a.pm25)}</dd></div>
            </dl>
            <p>{a.aqi <= 100 ? "Good time to ventilate or step out." : a.aqi <= 200 ? "Short outings OK; sensitive people take care." : "Stay in, windows shut, mask if outside."}</p>
          </div>
        )}
      </div>

      <div className="fc-axis" aria-hidden="true">
        {hours.map((h, i) => (
          <span key={h.time} className={`n${active === i ? " on" : ""}`}>{i % 3 === 0 || active === i ? hh(h.time) : ""}</span>
        ))}
      </div>
    </div>
  );
}
