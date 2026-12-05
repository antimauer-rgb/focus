import { motion } from "framer-motion";
import { Clock, Compass, Cpu, FolderOpen, Globe2, Keyboard, Layers, Puzzle, Server, Sparkles, Timer, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type ContentItem, type Instance } from "../../lib/api";
import { getLang, L } from "../../lib/i18n";
import { useApp } from "../../store";
import { Button, GlassCard, Input, stagger } from "../../components/ui";
import { useLauncher } from "../launcherStore";
import { fmtAgo, fmtPlaytime } from "../meta";

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <GlassCard className="flex items-center gap-3 p-4">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.06] text-neon-cyan">{icon}</div>
      <div>
        <div className="text-[11px] uppercase tracking-wider text-slate-500">{label}</div>
        <div className="font-display text-lg font-semibold text-white">{value}</div>
      </div>
    </GlassCard>
  );
}

const FC_FEATURES: [string, string][] = [
  ["Motion blur", "Motion blur"],
  ["Animacje 1.7", "1.7 animations"],
  ["Celowniki + presety", "Crosshairs + presets"],
  ["FPS / CPS / Ping", "FPS / CPS / Ping"],
  ["Koordynaty", "Coordinates"],
  ["Freelook (perspektywa)", "Freelook (perspective)"],
  ["Zoom", "Zoom"],
  ["Zmiana czasu", "Time changer"],
  ["Keystrokes", "Keystrokes"],
  ["HUD editor", "HUD editor"],
  ["Przelogowanie kont", "Account switcher"],
  ["Zmiana skina i nicku", "Skin & nick changer"],
];

export function OverviewPage({ inst }: { inst: Instance }) {
  const { setPage, launch, client } = useLauncher();
  const { servers } = useApp();
  const [mods, setMods] = useState<ContentItem[]>([]);
  const [join, setJoin] = useState(inst.server ?? "");
  const pl = getLang() === "pl";
  useEffect(() => {
    api.content(inst.id, "mods").then(setMods).catch(() => {});
  }, [inst.id]);
  const enabled = mods.filter((m) => m.enabled).length;
  const idle = client.state === "idle";
  const fcOn = inst.focusClient && (inst.loader === "fabric" || inst.loader === "quilt") && inst.mcVersion === "1.21.11";

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-5">
      <div className="grid grid-cols-4 gap-3">
        <Stat icon={<Timer className="h-5 w-5" />} label={L("Czas gry", "Playtime")} value={fmtPlaytime(inst.playSeconds)} />
        <Stat icon={<Clock className="h-5 w-5" />} label={L("Ostatnio", "Last played")} value={fmtAgo(inst.lastPlayed, pl)} />
        <Stat icon={<Puzzle className="h-5 w-5" />} label={L("Mody", "Mods")} value={`${enabled}/${mods.length}`} />
        <Stat icon={<Cpu className="h-5 w-5" />} label="RAM" value={`${((inst.ramMb ?? 0) / 1024 || 0).toFixed(1) === "0.0" ? L("domyślnie", "default") : `${(inst.ramMb! / 1024).toFixed(1)} GB`}`} />
      </div>

      {fcOn && (
        <GlassCard glow="purple" className="overflow-hidden p-5">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_100%_0%,rgba(232,121,249,.18),transparent_55%)]" />
          <div className="relative flex items-start gap-4">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-fuchsia-500 to-neon-purple text-white shadow-glow">
              <Sparkles className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg font-semibold text-white">Focus Client</div>
              <p className="text-sm text-slate-400">
                {L("W grze naciśnij ", "In game press ")}
                <kbd className="rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-white">Right Shift</kbd>
                {L(" — otworzy się menu modów w stylu premium. HUD przesuwasz w edytorze, celowniki mają gotowe presety.", " to open the premium mod menu. Move HUD elements in the editor; crosshairs come with presets.")}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {FC_FEATURES.map((f) => (
                  <span key={f[0]} className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300">{pl ? f[0] : f[1]}</span>
                ))}
              </div>
            </div>
            <div className="hidden items-center gap-1.5 text-xs text-slate-400 xl:flex">
              <Keyboard className="h-4 w-4" /> R-Shift
            </div>
          </div>
        </GlassCard>
      )}

      <div className="grid grid-cols-2 gap-4">
        <GlassCard className="p-5">
          <div className="mb-3 flex items-center gap-2 font-display font-semibold text-white">
            <Server className="h-4 w-4 text-neon-cyan" /> {L("Szybkie dołączenie", "Quick join")}
          </div>
          <div className="flex gap-2">
            <Input placeholder="play.serwer.pl lub localhost:25565" value={join} onChange={(e) => setJoin(e.target.value)} className="font-mono text-xs" />
            <Button variant="cyan" disabled={!join.trim() || !idle} icon={<Zap className="h-4 w-4" />} onClick={() => launch(inst, join.trim())}>
              {L("Wejdź", "Join")}
            </Button>
          </div>
          {servers.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {servers.slice(0, 6).map((s) => (
                <button key={s.name} onClick={() => setJoin(`localhost:${s.port}`)} className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300 hover:border-neon-cyan/40 hover:text-white">
                  {s.name} <span className="font-mono text-slate-500">:{s.port}</span>
                </button>
              ))}
            </div>
          )}
        </GlassCard>
        <GlassCard className="p-5">
          <div className="mb-3 flex items-center gap-2 font-display font-semibold text-white">
            <Layers className="h-4 w-4 text-neon-purple" /> {L("Skróty", "Shortcuts")}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button icon={<Compass className="h-4 w-4" />} onClick={() => setPage("browse")}>{L("Szukaj modów", "Find mods")}</Button>
            <Button icon={<Puzzle className="h-4 w-4" />} onClick={() => setPage("content")}>{L("Zainstalowane", "Installed")}</Button>
            <Button icon={<Globe2 className="h-4 w-4" />} onClick={() => setPage("worlds")}>{L("Światy", "Worlds")}</Button>
            <Button icon={<FolderOpen className="h-4 w-4" />} onClick={() => api.instOpen(inst.id, "")}>{L("Otwórz folder", "Open folder")}</Button>
          </div>
        </GlassCard>
      </div>

      {mods.length > 0 && (
        <GlassCard className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="font-display font-semibold text-white">{L("Mody w tej instancji", "Mods in this instance")}</div>
            <button onClick={() => setPage("content")} className="text-xs text-neon-cyan hover:underline">{L("Zarządzaj →", "Manage →")}</button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {mods.slice(0, 12).map((m) => (
              <div key={m.file} className="flex items-center gap-2.5 rounded-xl bg-black/20 p-2">
                {m.iconUrl ? <img src={m.iconUrl} className="h-8 w-8 rounded-lg" /> : <div className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06]"><Puzzle className="h-4 w-4 text-slate-500" /></div>}
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-medium text-slate-200">{m.title ?? m.file}</div>
                  <div className="truncate text-[10.5px] text-slate-500">{m.version ?? (m.enabled ? "" : L("wyłączony", "disabled"))}</div>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </motion.div>
  );
}
