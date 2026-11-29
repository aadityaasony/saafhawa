"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export interface PlaceHit {
  name: string;
  region: string;
  label: string;
  lat: number;
  lon: number;
  countryCode: string;
  population: number;
  kind: string;
}

const flag = (cc: string) =>
  cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "🌐";

const kindLabel = (k: string) =>
  k === "PPLC" ? "Capital" : k.startsWith("PPLA") ? "City" : k.startsWith("PPL") ? "Town" : k.startsWith("ADM") ? "Region" : "Place";

/** Accessible combobox with live suggestions (debounced). */
export default function PlaceSearch({
  onPick,
  onNearMe,
  busy,
}: {
  onPick: (p: PlaceHit) => void;
  onNearMe: () => void;
  busy: boolean;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [state, setState] = useState<"idle" | "loading" | "empty" | "error">("idle");
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const reqRef = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      setState("idle");
      return;
    }
    const id = ++reqRef.current;
    setState("loading");
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geo?q=${encodeURIComponent(term)}`);
        const data = await res.json();
        if (id !== reqRef.current) return; // stale response
        const r: PlaceHit[] = data.results ?? [];
        setHits(r);
        setActive(r.length ? 0 : -1);
        setState(r.length ? "idle" : "empty");
      } catch {
        if (id === reqRef.current) setState("error");
      }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (p: PlaceHit) => {
    setQ(`${p.name}, ${p.region}`);
    setOpen(false);
    onPick(p);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(hits.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const h = hits[active] ?? hits[0];
      if (h) pick(h);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const showList = open && q.trim().length >= 2;

  return (
    <div className="search" ref={boxRef}>
      <div className="combo">
        <label htmlFor="city" className="skip">Search a place</label>
        <svg className="combo-ico" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <input
          id="city"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          placeholder="Search any city, town or village — Solan, Kullu, Patna…"
          autoComplete="off"
          maxLength={80}
        />
        {state === "loading" && <span className="combo-spin" aria-hidden="true" />}
        {showList && (
          <ul className="combo-list" id={listId} role="listbox">
            {hits.map((h, i) => (
              <li
                key={`${h.lat},${h.lon}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? "on" : ""}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(h);
                }}
              >
                <span className="flag" aria-hidden="true">{flag(h.countryCode)}</span>
                <span className="pl">
                  <b>{h.name}</b>
                  <small>{h.region}</small>
                </span>
                <span className="meta">
                  {kindLabel(h.kind)}
                  {h.population > 0 && <em className="n">{h.population >= 1e6 ? `${(h.population / 1e6).toFixed(1)}M` : h.population >= 1e3 ? `${Math.round(h.population / 1e3)}k` : h.population}</em>}
                </span>
              </li>
            ))}
            {state === "loading" && hits.length === 0 && <li className="note">Searching…</li>}
            {state === "empty" && <li className="note">No match for “{q.trim()}”. Try the nearest town or district.</li>}
            {state === "error" && <li className="note">Search is unavailable — try again.</li>}
          </ul>
        )}
      </div>
      <button className="btn ghost" type="button" onClick={onNearMe} disabled={busy} aria-label="Use my location">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }}>
          <circle cx="12" cy="12" r="3.5" fill="currentColor" />
          <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 1v3M12 20v3M1 12h3M20 12h3" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        Near me
      </button>
    </div>
  );
}
