"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { mesh } from "topojson-client";

type Target = { lat: number; lon: number } | null;

const DEG = Math.PI / 180;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** lat/lon → point on a unit sphere, matching three.js SphereGeometry's equirectangular UVs. */
function toVec(lat: number, lon: number, r = 1): THREE.Vector3 {
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

/** Yaw that brings a longitude to face the camera (+Z). */
const yawFor = (lon: number) => Math.PI / 2 - (lon + 180) * DEG;

/**
 * Photoreal Earth (NASA Blue Marble, bump + ocean specular, country borders, atmosphere).
 * Idles with a slow spin; when `target` changes it flies there and drops a pulsing pin.
 */
export default function Globe({ target, accent }: { target: Target; accent: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const api = useRef<{ flyTo: (t: Target) => void; setAccent: (c: string) => void } | null>(null);

  useEffect(() => {
    const host = hostRef.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(0, 0, 4.1);

    // lighting: soft fill + a key light from upper-left so the facing side is always lit
    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(-3, 2, 4);
    scene.add(sun);

    const tilt = new THREE.Group(); // rotation.x = latitude
    const spin = new THREE.Group(); // rotation.y = longitude
    tilt.add(spin);
    scene.add(tilt);

    const loader = new THREE.TextureLoader();
    const day = loader.load("/earth/day.jpg");
    day.colorSpace = THREE.SRGBColorSpace;
    day.anisotropy = 4;
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 96),
      new THREE.MeshPhongMaterial({
        map: day,
        bumpMap: loader.load("/earth/bump.jpg"),
        bumpScale: 4,
        specularMap: loader.load("/earth/water.jpg"),
        specular: new THREE.Color(0x3a4a5a),
        shininess: 18,
      }),
    );
    spin.add(earth);

    // atmosphere rim (fresnel glow)
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(1.12, 64, 64),
      new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        uniforms: { c: { value: new THREE.Color(0x7fb8ff) } },
        vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 c; varying vec3 vN; void main(){ float i = pow(0.72 - dot(vN, vec3(0.0,0.0,1.0)), 3.0); gl_FragColor = vec4(c, 1.0) * i; }`,
      }),
    );
    scene.add(atmo);

    // country borders
    import("world-atlas/countries-110m.json").then((mod: any) => {
      const topo = mod.default ?? mod;
      const m = mesh(topo, topo.objects.countries) as any;
      const pts: number[] = [];
      for (const line of m.coordinates as [number, number][][]) {
        for (let i = 0; i < line.length - 1; i++) {
          const a = toVec(line[i][1], line[i][0], 1.002);
          const b = toVec(line[i + 1][1], line[i + 1][0], 1.002);
          pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      spin.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 })));
    });

    // pin
    const pin = new THREE.Group();
    const pinColor = new THREE.Color(accent);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.016, 32), new THREE.MeshBasicMaterial({ color: pinColor, depthTest: false }));
    const halo = new THREE.Mesh(new THREE.CircleGeometry(0.024, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
    halo.renderOrder = 9;
    dot.renderOrder = 10;
    const ringMat = new THREE.MeshBasicMaterial({ color: pinColor, transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.036, 64), ringMat);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.036, 64), ringMat.clone());
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.003, 0.003, 0.18, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
    );
    beam.position.y = 0.09;
    const stalk = new THREE.Group();
    stalk.add(beam);
    ring.renderOrder = ring2.renderOrder = 8;
    pin.add(halo, dot, ring, ring2, stalk);
    pin.visible = false;
    spin.add(pin);

    // state
    let yaw = yawFor(78);
    let pitch = 22 * DEG;
    let zoom = 4.1;
    let flight: null | { y0: number; y1: number; p0: number; p1: number; z0: number; z1: number; t0: number; dur: number } = null;
    let hasTarget = false;

    api.current = {
      flyTo(t) {
        if (!t) return;
        hasTarget = true;
        let y1 = yawFor(t.lon);
        while (y1 - yaw > Math.PI) y1 -= 2 * Math.PI;
        while (y1 - yaw < -Math.PI) y1 += 2 * Math.PI;
        flight = { y0: yaw, y1, p0: pitch, p1: t.lat * DEG, z0: zoom, z1: 3.75, t0: performance.now(), dur: reduced ? 1 : 2600 };
        const p = toVec(t.lat, t.lon, 1.003);
        pin.position.copy(p);
        // orient the pin's +Z along the surface normal (local space, independent of current spin)
        pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.clone().normalize());
        stalk.rotation.set(Math.PI / 2, 0, 0); // stalk points outward along the normal
        pin.visible = true;
      },
      setAccent(c) {
        pinColor.set(c);
        (dot.material as THREE.MeshBasicMaterial).color.set(c);
        ringMat.color.set(c);
        (ring2.material as THREE.MeshBasicMaterial).color.set(c);
      },
    };

    const resize = () => {
      const s = host.clientWidth;
      renderer.setSize(s, s, false);
      renderer.domElement.style.width = renderer.domElement.style.height = "100%";
      camera.aspect = 1;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    // pause rendering when offscreen
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(host);

    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      if (flight) {
        const k = Math.min(1, (now - flight.t0) / flight.dur);
        const e = ease(k);
        yaw = flight.y0 + (flight.y1 - flight.y0) * e;
        pitch = flight.p0 + (flight.p1 - flight.p0) * e;
        // pull back mid-flight like a camera move, then settle closer
        zoom = flight.z0 + (flight.z1 - flight.z0) * e + Math.sin(Math.PI * e) * 0.45;
        if (k >= 1) flight = null;
      } else if (!hasTarget && !reduced) {
        yaw += 0.0012;
      } else if (hasTarget && !reduced) {
        yaw += 0.00012; // barely-there drift keeps it alive
      }
      spin.rotation.y = yaw;
      tilt.rotation.x = pitch;
      camera.position.z = zoom;

      if (pin.visible) {
        const q = (now % 1800) / 1800;
        const q2 = (q + 0.5) % 1;
        ring.scale.setScalar(1 + q * 3.2);
        ringMat.opacity = 1 - q;
        ring2.scale.setScalar(1 + q2 * 3.2);
        (ring2.material as THREE.MeshBasicMaterial).opacity = 1 - q2;
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      renderer.dispose();
      host.removeChild(renderer.domElement);
      api.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api.current?.flyTo(target);
  }, [target?.lat, target?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api.current?.setAccent(accent);
  }, [accent]);

  return (
    <div className="globe-clip" aria-hidden="true">
      <div ref={hostRef} className="globe" />
    </div>
  );
}
