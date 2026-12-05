import { motion } from "framer-motion";

/** Animated circular gauge with neon gradient stroke. */
export function RingGauge({ value, label, sub, color = "purple" }: { value: number; label: string; sub: string; color?: "purple" | "cyan" }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  const id = `g-${color}`;
  return (
    <div className="relative grid place-items-center">
      <svg width="136" height="136" viewBox="0 0 136 136" className="-rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            {color === "purple" ? (
              <>
                <stop offset="0%" stopColor="#a855f7" />
                <stop offset="100%" stopColor="#e879f9" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#0ea5e9" />
                <stop offset="100%" stopColor="#38bdf8" />
              </>
            )}
          </linearGradient>
        </defs>
        <circle cx="68" cy="68" r={r} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="10" />
        <motion.circle
          cx="68"
          cy="68"
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c - (v / 100) * c }}
          transition={{ type: "spring", stiffness: 70, damping: 18 }}
          style={{ filter: `drop-shadow(0 0 8px ${color === "purple" ? "rgba(168,85,247,.8)" : "rgba(56,189,248,.8)"})` }}
        />
      </svg>
      <div className="absolute text-center">
        <div className="font-display text-2xl font-semibold text-white">{label}</div>
        <div className="text-[11px] text-slate-400">{sub}</div>
      </div>
    </div>
  );
}

/** Minimal animated area sparkline. */
export function AreaSpark({ data, max, color = "#a855f7" }: { data: number[]; max: number; color?: string }) {
  const w = 300;
  const h = 64;
  const pts = data.length > 1 ? data : [0, 0];
  const step = w / (pts.length - 1);
  const y = (v: number) => h - (Math.min(v, max) / Math.max(1, max)) * (h - 4) - 2;
  const line = pts.map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${w},${h} L0,${h} Z`;
  const gid = `area-${color.replace("#", "")}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-16 w-full">
      <defs>
        <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.45" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gid})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
    </svg>
  );
}
