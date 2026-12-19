"use client";
import { useEffect, useRef } from "react";

/* A procedural "film" of the trade, full-bleed: three chapters that cross-fade — a brilliant-cut stone (material),
   a gold band (fabrication) and stacked ingots (stock) — lit by slow light rays, with drifting gold dust and polishing sparks.
   Drawn on a canvas, so it needs no asset. */
type V3 = [number, number, number];
type Mesh = { v: V3[]; f: number[][] };

function gem(): Mesh {
  const v: V3[] = []; const f: number[][] = []; const N = 10;
  const ring = (r: number, y: number, rot = 0) => { for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2 + rot; v.push([Math.cos(a) * r, y, Math.sin(a) * r]); } };
  ring(0.5, -0.32, Math.PI / N); ring(1, 0.05); ring(1, -0.05); v.push([0, 1.3, 0]);
  const C = 3 * N;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; f.push([i, j, N + j, N + i], [N + i, N + j, 2 * N + j, 2 * N + i], [2 * N + i, 2 * N + j, C]); }
  f.push(Array.from({ length: N }, (_, i) => i));
  return { v, f };
}
function band(): Mesh {
  const v: V3[] = []; const f: number[][] = []; const U = 56, W = 14, R = 1, r = 0.3;
  for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) {
    const a = (i / U) * Math.PI * 2, b = (j / W) * Math.PI * 2;
    const rr = R + r * Math.cos(b) * (1 + 0.18 * Math.cos(b * 2));
    v.push([rr * Math.cos(a), r * 1.5 * Math.sin(b) * 0.7, rr * Math.sin(a)]);
  }
  for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) { const i2 = (i + 1) % U, j2 = (j + 1) % W; f.push([i * W + j, i2 * W + j, i2 * W + j2, i * W + j2]); }
  return { v, f };
}
function ingots(): Mesh {
  const v: V3[] = []; const f: number[][] = [];
  const bar = (cx: number, cy: number, cz: number, w: number, d: number, h: number) => {
    const o = v.length; const t = 0.78;
    const pts: V3[] = [[-w, -h, -d], [w, -h, -d], [w, -h, d], [-w, -h, d], [-w * t, h, -d * t], [w * t, h, -d * t], [w * t, h, d * t], [-w * t, h, d * t]];
    pts.forEach(([x, y, z]) => v.push([x + cx, y + cy, z + cz]));
    [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].forEach((q) => f.push(q.map((n) => o + n)));
  };
  bar(-0.62, 0.55, 0, 0.55, 0.32, 0.17); bar(0.62, 0.55, 0, 0.55, 0.32, 0.17); bar(0, 0.12, 0, 0.55, 0.32, 0.17);
  bar(-0.62, -0.31, 0, 0.55, 0.32, 0.17); bar(0.62, -0.31, 0, 0.55, 0.32, 0.17); bar(0, -0.74, 0, 0.55, 0.32, 0.17);
  return { v, f };
}

export const HERO_CHAPTERS = 3;
const SCENE_MS = 7500, FADE = 1500;

export function HeroBackdrop({ onChapter }: { onChapter?: (i: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const cb = useRef(onChapter); cb.current = onChapter;
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const meshes = [gem(), band(), ingots()];
    const dust = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), s: 0.4 + Math.random() * 1.8 }));
    const sparks: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
    let w = 0, h = 0, raf = 0, run = true, last = performance.now(), clock = 0, chapter = -1;
    const size = () => { const r = c.getBoundingClientRect(); const d = Math.min(2, window.devicePixelRatio || 1); w = r.width; h = r.height; c.width = w * d; c.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
    size();
    const ro = new ResizeObserver(size); ro.observe(c);
    const io = new IntersectionObserver(([e]) => { const was = run; run = e.isIntersecting; if (run && !was && !still) { last = performance.now(); loop(); } }); io.observe(c);

    const drawMesh = (m: Mesh, cx: number, cy: number, R: number, ay: number, ax: number, alpha: number, flat: number) => {
      const P = m.v.map(([x, y, z]) => {
        const x1 = x * Math.cos(ay) + z * Math.sin(ay), z1 = -x * Math.sin(ay) + z * Math.cos(ay);
        const y2 = y * Math.cos(ax) - z1 * Math.sin(ax), z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
        return [cx + x1 * R, cy + y2 * R * flat, z2] as V3;
      });
      const faces = m.f.map((idx, n) => ({ idx, n, z: idx.reduce((s, i) => s + P[i][2], 0) / idx.length })).sort((a, b) => a.z - b.z);
      for (const fc of faces) {
        const sh = 0.5 + 0.5 * Math.sin(fc.n * 1.3 + clock * 1.1 + fc.z * 2.4);
        ctx.beginPath(); fc.idx.forEach((i, k) => (k ? ctx.lineTo(P[i][0], P[i][1]) : ctx.moveTo(P[i][0], P[i][1]))); ctx.closePath();
        ctx.fillStyle = `rgba(${190 + sh * 55 | 0},${140 + sh * 70 | 0},${50 + sh * 90 | 0},${(0.03 + sh * 0.2) * alpha})`; ctx.fill();
        ctx.strokeStyle = `rgba(236,205,128,${(0.12 + sh * 0.42) * alpha})`; ctx.lineWidth = 1; ctx.stroke();
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const wide = w > 900;
      // perspective floor of the workshop
      ctx.strokeStyle = "rgba(201,162,75,.07)"; ctx.lineWidth = 1;
      const hor = h * 0.74;
      for (let i = -14; i <= 14; i++) { ctx.beginPath(); ctx.moveTo(w / 2 + i * 24, hor); ctx.lineTo(w / 2 + i * 170, h); ctx.stroke(); }
      for (let k = 0; k < 9; k++) { const y = hor + Math.pow((k + (clock * 0.22) % 1) / 9, 2.2) * (h - hor); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      // light rays
      ctx.globalCompositeOperation = "lighter";
      const rx = wide ? w * 0.74 : w * 0.5, ry = -h * 0.1;
      for (let i = 0; i < 7; i++) {
        const a = 1.25 + i * 0.16 + Math.sin(clock * 0.2 + i) * 0.05;
        const g = ctx.createLinearGradient(rx, ry, rx + Math.cos(a) * h * 1.3, ry + Math.sin(a) * h * 1.3);
        g.addColorStop(0, "rgba(230,199,118,.10)"); g.addColorStop(1, "rgba(230,199,118,0)");
        ctx.strokeStyle = g; ctx.lineWidth = 18 + i * 9; ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + Math.cos(a) * h * 1.3, ry + Math.sin(a) * h * 1.3); ctx.stroke();
      }
      ctx.globalCompositeOperation = "source-over";
      // chapters
      const cycle = SCENE_MS * meshes.length; const tt = (clock * 1000) % cycle;
      const idx = Math.floor(tt / SCENE_MS); const local = tt - idx * SCENE_MS;
      if (idx !== chapter) { chapter = idx; cb.current?.(idx); }
      const cx = wide ? w * 0.7 : w * 0.5, cy = h * 0.46, R = Math.min(w, h) * (wide ? 0.3 : 0.26);
      meshes.forEach((m, i) => {
        const fadeIn = i === idx ? Math.min(1, local / FADE) : 0;
        const fadeOut = i === idx ? Math.min(1, (SCENE_MS - local) / FADE) : 0;
        let a = Math.min(fadeIn, fadeOut);
        if (i === (idx + meshes.length - 1) % meshes.length && local < FADE) a = Math.max(a, 1 - local / FADE); // outgoing
        if (i === idx && local >= FADE && local <= SCENE_MS - FADE) a = 1;
        if (a <= 0.01) return;
        const e = a * a * (3 - 2 * a);
        drawMesh(m, cx, cy, R * (0.88 + 0.12 * e) * (i === 1 ? 1.05 : 1), clock * 0.42 + i * 1.7, i === 1 ? -0.9 + Math.sin(clock * 0.4) * 0.15 : -0.4 + Math.sin(clock * 0.3) * 0.08, e, i === 2 ? 0.8 : 0.9);
      });
      const gl = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.9); gl.addColorStop(0, "rgba(230,199,118,.16)"); gl.addColorStop(1, "rgba(230,199,118,0)");
      ctx.fillStyle = gl; ctx.fillRect(cx - R * 2.2, cy - R * 2.2, R * 4.4, R * 4.4);
      // dust
      for (const p of dust) {
        const y = ((p.y - clock * 0.014 * (0.4 + p.z)) % 1 + 1) % 1; const x = p.x + Math.sin(clock * 0.5 + p.z * 9) * 0.012;
        ctx.globalAlpha = 0.12 + p.z * 0.6 * (0.6 + 0.4 * Math.sin(clock * 2 + p.s * 10));
        ctx.fillStyle = "#e6c776"; ctx.beginPath(); ctx.arc(x * w, y * h, p.s * (0.6 + p.z), 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // polishing sparks
      if (Math.random() < 0.18) { const a = Math.random() * 6.283; sparks.push({ x: cx + Math.cos(a) * R * 0.9, y: cy + Math.sin(a) * R * 0.7, vx: Math.cos(a) * (60 + Math.random() * 160), vy: Math.sin(a) * (60 + Math.random() * 160) - 40, life: 1 }); }
      ctx.lineCap = "round";
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]; ctx.strokeStyle = `rgba(255,236,170,${s.life})`; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.04, s.y - s.vy * 0.04); ctx.stroke();
        s.x += s.vx * 0.016; s.y += s.vy * 0.016; s.vy += 3; s.life -= 0.022; if (s.life <= 0) sparks.splice(i, 1);
      }
    };
    const loop = () => { if (!run) return; const n = performance.now(); clock += Math.min(0.05, (n - last) / 1000); last = n; draw(); raf = requestAnimationFrame(loop); };
    if (still) { clock = 1; draw(); } else loop();
    return () => { run = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, []);
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      <canvas ref={cv} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
