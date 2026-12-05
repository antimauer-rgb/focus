import {
  Axe, Box, Castle, Compass, Crown, Flame, Gamepad2, Gem, Ghost, Heart, Leaf, Moon, Mountain, Package, Rocket, Shield, Skull, Snowflake, Sparkles, Star, Sun, Swords, Trees, Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Loader } from "../lib/api";

export const INSTANCE_ICONS: Record<string, (c: string) => ReactNode> = {
  cube: (c) => <Box className={c} />,
  zap: (c) => <Zap className={c} />,
  swords: (c) => <Swords className={c} />,
  sword: (c) => <Swords className={c} />,
  axe: (c) => <Axe className={c} />,
  shield: (c) => <Shield className={c} />,
  crown: (c) => <Crown className={c} />,
  gem: (c) => <Gem className={c} />,
  flame: (c) => <Flame className={c} />,
  rocket: (c) => <Rocket className={c} />,
  castle: (c) => <Castle className={c} />,
  mountain: (c) => <Mountain className={c} />,
  trees: (c) => <Trees className={c} />,
  leaf: (c) => <Leaf className={c} />,
  snow: (c) => <Snowflake className={c} />,
  moon: (c) => <Moon className={c} />,
  sun: (c) => <Sun className={c} />,
  star: (c) => <Star className={c} />,
  sparkles: (c) => <Sparkles className={c} />,
  ghost: (c) => <Ghost className={c} />,
  skull: (c) => <Skull className={c} />,
  heart: (c) => <Heart className={c} />,
  compass: (c) => <Compass className={c} />,
  package: (c) => <Package className={c} />,
  gamepad: (c) => <Gamepad2 className={c} />,
};

export const INSTANCE_COLORS = ["#a855f7", "#38bdf8", "#e879f9", "#34d399", "#f59e0b", "#f43f5e", "#818cf8", "#22d3ee", "#a3e635", "#fb923c"];

export function InstanceIcon({ icon, color, size = "md" }: { icon: string; color: string; size?: "sm" | "md" | "lg" | "xl" }) {
  const box = { sm: "h-8 w-8 rounded-lg", md: "h-10 w-10 rounded-xl", lg: "h-14 w-14 rounded-2xl", xl: "h-20 w-20 rounded-[22px]" }[size];
  const ic = { sm: "h-4 w-4", md: "h-5 w-5", lg: "h-7 w-7", xl: "h-10 w-10" }[size];
  const render = INSTANCE_ICONS[icon] ?? INSTANCE_ICONS.cube;
  return (
    <div
      className={`relative grid shrink-0 place-items-center text-white ${box}`}
      style={{ background: `linear-gradient(140deg, ${color}, ${color}55)`, boxShadow: `0 8px 24px -10px ${color}, inset 0 1px 0 rgba(255,255,255,.25)` }}
    >
      {render(ic)}
    </div>
  );
}

export const LOADERS: { id: Loader; name: string; color: string; desc: [string, string] }[] = [
  { id: "fabric", name: "Fabric", color: "#dbb886", desc: ["Lekki, najwięcej modów wydajności. Focus Client działa tutaj.", "Lightweight, best performance mods. Focus Client runs here."] },
  { id: "quilt", name: "Quilt", color: "#c084fc", desc: ["Fork Fabrica, czyta też mody Fabric.", "Fabric fork, also loads Fabric mods."] },
  { id: "neoforge", name: "NeoForge", color: "#f97316", desc: ["Nowoczesny Forge — duże mody techniczne.", "Modern Forge — big tech mods."] },
  { id: "forge", name: "Forge", color: "#60a5fa", desc: ["Klasyczny loader, ogromna baza starszych modów.", "Classic loader, huge legacy mod library."] },
  { id: "vanilla", name: "Vanilla", color: "#4ade80", desc: ["Czysty Minecraft bez modów.", "Plain Minecraft, no mods."] },
];

export const loaderMeta = (l: string) => LOADERS.find((x) => x.id === l) ?? LOADERS[4];

export function LoaderBadge({ loader, version }: { loader: string; version?: string }) {
  const m = loaderMeta(loader);
  return (
    <span className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold" style={{ color: m.color, borderColor: `${m.color}55`, background: `${m.color}14` }}>
      {m.name}
      {version && <span className="font-mono font-normal text-slate-300">{version}</span>}
    </span>
  );
}

export const fmtPlaytime = (s: number) => {
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
};

export const fmtAgo = (ts: number | null, pl: boolean) => {
  if (!ts) return pl ? "nigdy" : "never";
  const d = Date.now() / 1000 - ts;
  if (d < 60) return pl ? "przed chwilą" : "just now";
  if (d < 3600) return pl ? `${Math.floor(d / 60)} min temu` : `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return pl ? `${Math.floor(d / 3600)} h temu` : `${Math.floor(d / 3600)} h ago`;
  return pl ? `${Math.floor(d / 86400)} dni temu` : `${Math.floor(d / 86400)} days ago`;
};

export const fmtNum = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
