import { useEffect, useRef } from "react";
import { sampleBands, type Palette } from "./musicStore";

export type VizMode = "bars" | "ring" | "wave" | "galaxy";

interface Props {
  mode: VizMode;
  palette: Palette;
  playing: boolean;
  className?: string;
  /** radius of the hole in the middle for "ring" (fraction of min(w,h)) */
  hole?: number;
  quality?: "low" | "high";
}

const hexToRgb = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};
const rgba = (h: string, a: number) => {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${a})`;
};

interface Particle {
  a: number;
  r: number;
  v: number;
  s: number;
  c: number;
}

/** Full-bleed canvas visualiser. Reads the shared spectrum every animation frame — no React re-renders. */
export function Visualizer({ mode, palette, playing, className, hole = 0.22, quality = "high" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef({ palette, playing, mode, hole, quality });
  state.current = { palette, playing, mode, hole, quality };

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    const bands = new Float32Array(64);
    const peaks = new Float32Array(64);
    const history: Float32Array[] = [];
    const particles: Particle[] = [];
    let rot = 0;
    let bass = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, state.current.quality === "low" ? 1 : 2);
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const { palette: pal, playing: pl, mode: m, hole: holeF } = state.current;
      const W = canvas.width, H = canvas.height;
      const energy = sampleBands(bands, pl, t);
      let low = 0;
      for (let i = 0; i < 8; i++) low += bands[i];
      low /= 8;
      bass = bass * 0.75 + low * 0.25;
      ctx.clearRect(0, 0, W, H);

      if (m === "bars") {
        const n = 48;
        const gap = W / n;
        const bw = gap * 0.62;
        const base = H * 0.72;
        const grad = ctx.createLinearGradient(0, base - H * 0.6, 0, base);
        grad.addColorStop(0, pal.c);
        grad.addColorStop(0.5, pal.a);
        grad.addColorStop(1, pal.b);
        for (let i = 0; i < n; i++) {
          // mirror: bass in the middle
          const k = Math.floor(Math.abs(i - n / 2 + 0.5) / (n / 2) * 56);
          const v = bands[k];
          peaks[i] = Math.max(v, peaks[i] - 0.008);
          const h = Math.max(3, v * H * 0.6);
          const x = i * gap + (gap - bw) / 2;
          ctx.shadowColor = pal.a;
          ctx.shadowBlur = 18 * (0.4 + v);
          ctx.fillStyle = grad;
          roundRect(ctx, x, base - h, bw, h, bw / 2);
          ctx.fill();
          // peak cap
          ctx.shadowBlur = 0;
          ctx.fillStyle = rgba("#ffffff", 0.85);
          ctx.fillRect(x, base - peaks[i] * H * 0.6 - 6, bw, 2.5);
          // reflection
          ctx.fillStyle = rgba(pal.b, 0.13);
          roundRect(ctx, x, base + 6, bw, h * 0.35, bw / 2);
          ctx.fill();
        }
        ctx.shadowBlur = 0;
      } else if (m === "ring") {
        const cx = W / 2, cy = H / 2;
        const R = Math.min(W, H) * holeF * (1 + bass * 0.12);
        rot += 0.002 + energy * 0.01;
        const n = 120;
        for (let layer = 0; layer < 2; layer++) {
          ctx.beginPath();
          for (let i = 0; i <= n; i++) {
            const f = i / n;
            const k = Math.floor((f < 0.5 ? f * 2 : (1 - f) * 2) * 60);
            const v = bands[k] * (layer ? 0.6 : 1);
            const a = f * Math.PI * 2 + rot * (layer ? -1 : 1);
            const rr = R + 6 + v * Math.min(W, H) * 0.2;
            const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.closePath();
          ctx.lineWidth = layer ? 2 : 3;
          ctx.strokeStyle = layer ? rgba(pal.b, 0.8) : pal.a;
          ctx.shadowColor = layer ? pal.b : pal.a;
          ctx.shadowBlur = 24;
          ctx.stroke();
          ctx.fillStyle = rgba(layer ? pal.b : pal.a, layer ? 0.05 : 0.08);
          ctx.fill();
        }
        // radial spikes
        ctx.shadowBlur = 10;
        for (let i = 0; i < 90; i++) {
          const a = (i / 90) * Math.PI * 2 - rot * 2;
          const v = bands[Math.floor((i / 90) * 48)];
          const r1 = R + Math.min(W, H) * 0.24 + 6, r2 = r1 + v * Math.min(W, H) * 0.1 + 2;
          ctx.strokeStyle = rgba(pal.c, 0.35 + v * 0.6);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
      } else if (m === "wave") {
        const snap = new Float32Array(bands);
        history.unshift(snap);
        if (history.length > 14) history.pop();
        for (let h = history.length - 1; h >= 0; h--) {
          const b = history[h];
          const yBase = H * 0.58 + h * H * 0.022;
          const amp = H * 0.3 * (1 - h / 16);
          ctx.beginPath();
          ctx.moveTo(0, H);
          for (let x = 0; x <= W; x += W / 96) {
            const f = x / W;
            const k = Math.floor((f < 0.5 ? f * 2 : (1 - f) * 2) * 48);
            const wob = Math.sin(f * 9 + t * 0.002 + h * 0.6) * 0.12;
            ctx.lineTo(x, yBase - (b[k] + wob) * amp);
          }
          ctx.lineTo(W, H);
          ctx.closePath();
          const col = h % 2 ? pal.b : pal.a;
          ctx.fillStyle = rgba(col, h === 0 ? 0.35 : 0.05 + (1 - h / 14) * 0.06);
          ctx.strokeStyle = rgba(h === 0 ? "#ffffff" : col, h === 0 ? 0.9 : 0.35);
          ctx.lineWidth = h === 0 ? 2.5 : 1;
          ctx.shadowColor = col;
          ctx.shadowBlur = h === 0 ? 22 : 0;
          ctx.fill();
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
      } else {
        // galaxy: particles fly outward from the centre, speed & size driven by bass
        const cx = W / 2, cy = H / 2;
        const spawn = 2 + Math.floor(bass * 14 + energy * 10);
        for (let i = 0; i < spawn && particles.length < (state.current.quality === "low" ? 260 : 700); i++) {
          particles.push({ a: Math.random() * Math.PI * 2, r: Math.random() * 20, v: 0.6 + Math.random() * 2, s: 0.6 + Math.random() * 1.8, c: Math.floor(Math.random() * 3) });
        }
        rot += 0.0015 + bass * 0.01;
        const cols = [pal.a, pal.b, pal.c];
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.r += p.v * (1 + bass * 5) * (1 + p.r / 300);
          const a = p.a + rot;
          const x = cx + Math.cos(a) * p.r, y = cy + Math.sin(a) * p.r * 0.62;
          if (x < -20 || x > W + 20 || y < -20 || y > H + 20) {
            particles.splice(i, 1);
            continue;
          }
          const size = p.s * (1 + p.r / 220) * (1 + bass);
          ctx.fillStyle = rgba(cols[p.c], Math.min(1, 0.25 + p.r / 400));
          ctx.beginPath();
          ctx.arc(x, y, size, 0, Math.PI * 2);
          ctx.fill();
        }
        // pulsing core
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(W, H) * (0.12 + bass * 0.12));
        g.addColorStop(0, rgba("#ffffff", 0.55 * (0.3 + bass)));
        g.addColorStop(0.4, rgba(pal.a, 0.35 * (0.4 + bass)));
        g.addColorStop(1, rgba(pal.b, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className={className} />;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Tiny equaliser bars for the island / lists (CSS-free, canvas, 4 bars). */
export function MiniBars({ color = "#fff", playing, className }: { color?: string; playing: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const st = useRef({ color, playing });
  st.current = { color, playing };
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    const bands = new Float32Array(64);
    const vals = [0, 0, 0, 0];
    let raf = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const dpr = 2;
      const W = (c.width = c.clientWidth * dpr), H = (c.height = c.clientHeight * dpr);
      sampleBands(bands, st.current.playing, t);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = st.current.color;
      const idx = [2, 10, 22, 36];
      for (let i = 0; i < 4; i++) {
        const target = st.current.playing ? 0.18 + bands[idx[i]] * 0.82 : 0.15;
        vals[i] += (target - vals[i]) * 0.35;
        const bw = W / 6.5;
        const h = Math.max(bw, vals[i] * H);
        roundRect(ctx, i * (bw * 1.7), (H - h) / 2, bw, h, bw / 2);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className={className} />;
}
