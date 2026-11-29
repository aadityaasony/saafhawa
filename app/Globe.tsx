"use client";

import { useEffect, useRef } from "react";
import { geoContains, geoDistance, geoGraticule10, geoOrthographic, geoPath } from "d3-geo";
import { interpolate } from "d3-interpolate";
import { feature, mesh } from "topojson-client";

type Target = { lat: number; lon: number } | null;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Dot-matrix orthographic globe drawn on canvas.
 * Idles with a slow spin; when `target` changes it flies to that place and drops a pulsing pin.
 */
export default function Globe({ target, accent }: { target: Target; accent: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef({
    rotation: [-78, -22, 0] as [number, number, number], // start over India
    flight: null as null | { from: [number, number, number]; to: [number, number, number]; t0: number; dur: number },
    target: null as Target,
    accent,
    dots: [] as [number, number][],
    borders: null as any,
    ready: false,
  });

  state.current.accent = accent;

  // Load world data once and precompute land dots off the main render path.
  useEffect(() => {
    let cancelled = false;
    import("world-atlas/countries-110m.json").then((mod: any) => {
      if (cancelled) return;
      const topo = mod.default ?? mod;
      const land = feature(topo, topo.objects.land) as any;
      const borders = mesh(topo, topo.objects.countries, (a: any, b: any) => a !== b);
      const dots: [number, number][] = [];
      const step = 1.8;
      for (let lat = -84; lat <= 84; lat += step) {
        // keep spacing roughly even on the sphere
        const lonStep = step / Math.max(0.25, Math.cos((lat * Math.PI) / 180));
        for (let lon = -180; lon < 180; lon += lonStep) {
          if (geoContains(land, [lon, lat])) dots.push([lon, lat]);
        }
      }
      Object.assign(state.current, { dots, borders, ready: true });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fly to a new target.
  useEffect(() => {
    const s = state.current;
    s.target = target;
    if (!target) return;
    const from = [...s.rotation] as [number, number, number];
    let toLon = -target.lon;
    // take the short way round
    while (toLon - from[0] > 180) toLon -= 360;
    while (toLon - from[0] < -180) toLon += 360;
    s.flight = { from, to: [toLon, -target.lat, 0], t0: performance.now(), dur: 2400 };
  }, [target?.lat, target?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  // Render loop.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let size = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      size = canvas.clientWidth;
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const projection = geoOrthographic().clipAngle(90);
    const graticule = geoGraticule10();

    const frame = (now: number) => {
      const s = state.current;
      const r = (size / 2) * 0.94;
      projection.translate([size / 2, size / 2]).scale(r);

      // update rotation
      let zoom = 1;
      if (s.flight) {
        const k = Math.min(1, (now - s.flight.t0) / s.flight.dur);
        const e = reduced ? 1 : ease(k);
        s.rotation = interpolate(s.flight.from, s.flight.to)(e) as [number, number, number];
        zoom = 1 - 0.08 * Math.sin(Math.PI * e); // pull back mid-flight, like a camera
        if (k >= 1) s.flight = null;
      } else if (!s.target && !reduced) {
        s.rotation = [s.rotation[0] + 0.06, s.rotation[1], 0];
      }
      projection.rotate(s.rotation).scale(r * zoom);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const path = geoPath(projection, ctx);
      const cx = size / 2;
      const rr = r * zoom;

      // atmosphere
      const glow = ctx.createRadialGradient(cx, cx, rr * 0.92, cx, cx, rr * 1.08);
      glow.addColorStop(0, "rgba(255,255,255,0.10)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cx, rr * 1.08, 0, Math.PI * 2);
      ctx.fill();

      // sphere body
      const body = ctx.createRadialGradient(cx - rr * 0.35, cx - rr * 0.4, rr * 0.1, cx, cx, rr);
      body.addColorStop(0, "rgba(255,255,255,0.10)");
      body.addColorStop(1, "rgba(255,255,255,0.02)");
      ctx.beginPath();
      path({ type: "Sphere" });
      ctx.fillStyle = body;
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // graticule
      ctx.beginPath();
      path(graticule);
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 0.6;
      ctx.stroke();

      if (s.ready) {
        // land dots on the visible hemisphere
        const center: [number, number] = [-s.rotation[0], -s.rotation[1]];
        const dotR = Math.max(0.8, size / 520);
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        for (const d of s.dots) {
          const dist = geoDistance(d, center);
          if (dist > Math.PI / 2) continue;
          const p = projection(d);
          if (!p) continue;
          ctx.globalAlpha = 0.25 + 0.75 * Math.cos(dist); // fade toward the limb
          ctx.fillRect(p[0] - dotR / 2, p[1] - dotR / 2, dotR, dotR);
        }
        ctx.globalAlpha = 1;
        ctx.beginPath();
        path(s.borders);
        ctx.strokeStyle = "rgba(255,255,255,0.14)";
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }

      // target pin
      if (s.target) {
        const pt: [number, number] = [s.target.lon, s.target.lat];
        const visible = geoDistance(pt, [-s.rotation[0], -s.rotation[1]]) < Math.PI / 2;
        const p = projection(pt);
        if (visible && p) {
          const pulse = (now % 2000) / 2000;
          ctx.strokeStyle = s.accent;
          for (const off of [0, 0.5]) {
            const q = (pulse + off) % 1;
            ctx.globalAlpha = 1 - q;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(p[0], p[1], 4 + q * 34, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = s.accent;
          ctx.beginPath();
          ctx.arc(p[0], p[1], 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          // leader line
          ctx.strokeStyle = "rgba(255,255,255,0.5)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p[0], p[1] - 8);
          ctx.lineTo(p[0], p[1] - 46);
          ctx.stroke();
        }
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="globe" aria-hidden="true" />;
}
