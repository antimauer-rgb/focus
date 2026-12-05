import { motion } from "framer-motion";
import { L } from "../lib/i18n";
import { Box, Feather, Gem, Layers, Rocket } from "lucide-react";
import type { Engine } from "../lib/api";
import { play } from "../hooks/useSound";
import { cx, rise, spring, stagger } from "./ui";

export const ENGINES: { id: Engine; name: string; desc: () => string; icon: typeof Box; color: string; addons: () => string }[] = [
  { id: "paper", name: "Paper", desc: () => L("Wydajny fork Spigota. Najlepszy pod pluginy.", "High-performance Spigot fork. Best for plugins."), icon: Layers, color: "from-sky-400/30 to-blue-600/20", addons: () => L("Pluginy", "Plugins") },
  { id: "purpur", name: "Purpur", desc: () => L("Paper + masa dodatkowych opcji rozgrywki.", "Paper + tons of gameplay config options."), icon: Gem, color: "from-fuchsia-400/30 to-purple-700/20", addons: () => L("Pluginy", "Plugins") },
  { id: "fabric", name: "Fabric", desc: () => L("Lekki loader do modów.", "Lightweight modding loader for mods."), icon: Feather, color: "from-amber-300/30 to-orange-600/20", addons: () => L("Mody", "Mods") },
  { id: "vanilla", name: "Vanilla", desc: () => L("Oficjalny serwer Mojang, czysty jak łza.", "Official Mojang server, untouched."), icon: Box, color: "from-emerald-400/30 to-green-700/20", addons: () => L("Datapacki", "Datapacks") },
  { id: "folia", name: "Folia", desc: () => L("Wielowątkowość regionów dla ogromnych serwerów.", "Regionised multithreading for huge servers."), icon: Rocket, color: "from-cyan-300/30 to-teal-700/20", addons: () => L("Pluginy Folia", "Folia plugins") },
];

export function EngineCards({ value, onChange, compact }: { value: Engine; onChange: (e: Engine) => void; compact?: boolean }) {
  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className={cx("grid gap-3", compact ? "grid-cols-5" : "grid-cols-2 xl:grid-cols-5")}>
      {ENGINES.map((e) => {
        const Icon = e.icon;
        const sel = value === e.id;
        return (
          <motion.button
            key={e.id}
            variants={rise}
            whileHover={{ y: -3, scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={spring}
            onMouseEnter={() => play("hover")}
            onClick={() => {
              play("click");
              onChange(e.id);
            }}
            className={cx(
              "relative overflow-hidden rounded-2xl border p-4 text-left transition-colors",
              sel ? "border-neon-purple/60 bg-white/[0.06] shadow-glow" : "border-white/[0.08] bg-white/[0.025] hover:border-white/20",
            )}
          >
            <div className={cx("absolute inset-0 bg-gradient-to-br opacity-60", e.color)} />
            <div className="relative">
              <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-black/30">
                <Icon className="h-5 w-5 text-white" />
              </div>
              <div className="font-display text-[15px] font-semibold text-white">{e.name}</div>
              {!compact && <div className="mt-1 text-[11.5px] leading-snug text-slate-300/80">{e.desc()}</div>}
              <div className="mt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{e.addons()}</div>
            </div>
            {sel && <motion.div layoutId={compact ? "engineSelC" : "engineSel"} transition={spring} className="absolute right-3 top-3 h-2.5 w-2.5 rounded-full bg-neon-cyan shadow-[0_0_12px_rgba(56,189,248,1)]" />}
          </motion.button>
        );
      })}
    </motion.div>
  );
}
