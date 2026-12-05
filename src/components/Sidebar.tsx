import { AnimatePresence, motion } from "framer-motion";
import { L } from "../lib/i18n";
import { Archive, CalendarClock, ChevronDown, Cpu, FolderTree, LayoutDashboard, Plus, Puzzle, Settings2, Share2, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import logo from "../assets/logo-256.png";
import { api, type HostStats } from "../lib/api";
import { engineLabel } from "../lib/format";
import { play } from "../hooks/useSound";
import { useApp, type View } from "../store";
import { StatusDot } from "./StatusDot";
import { cx, spring } from "./ui";

const nav: { id: View; label: () => string; icon: typeof LayoutDashboard }[] = [
  { id: "server", label: () => L("Serwer", "Server"), icon: LayoutDashboard },
  { id: "engines", label: () => L("Silniki i pluginy", "Engines & Plugins"), icon: Puzzle },
  { id: "files", label: () => L("Pliki i konfiguracja", "Files & Config"), icon: FolderTree },
  { id: "backups", label: () => L("Kopie zapasowe", "Backups"), icon: Archive },
  { id: "sftp", label: () => L("Udostępnianie SFTP", "SFTP Share"), icon: Share2 },
  { id: "schedules", label: () => L("Harmonogram", "Schedules"), icon: CalendarClock },
];

function ServerSelector() {
  const { servers, active, setActive, statusOf, setWizardOpen } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);

  return (
    <div className="flex items-center gap-2 px-3" ref={ref}>
      <div className="relative flex-1">
        <motion.button
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            play("click");
            setOpen(!open);
          }}
          className="flex h-12 w-full items-center gap-2.5 rounded-xl border border-white/10 bg-black/25 px-3 text-left transition hover:border-neon-purple/40"
        >
          <StatusDot status={statusOf(active?.name)} size={8} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-white">{active?.name ?? L("Brak serwera", "No server")}</div>
            <div className="truncate text-[11px] text-slate-500">{active ? `${engineLabel[active.engine]} ${active.mcVersion}` : L("Stwórz go, by zacząć", "Create one to begin")}</div>
          </div>
          <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring}>
            <ChevronDown className="h-4 w-4 text-slate-400" />
          </motion.span>
        </motion.button>
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={spring}
              className="absolute left-0 right-0 top-[52px] z-30 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-obsidian-850/95 p-1.5 shadow-2xl backdrop-blur-xl"
            >
              {servers.length === 0 && <div className="p-3 text-xs text-slate-500">{L("Brak serwerów", "No servers yet")}</div>}
              {servers.map((s) => (
                <button
                  key={s.name}
                  onMouseEnter={() => play("hover")}
                  onClick={() => {
                    play("click");
                    setActive(s.name);
                    setOpen(false);
                  }}
                  className={cx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-white/[0.06]", s.name === active?.name && "bg-neon-purple/15")}
                >
                  <StatusDot status={statusOf(s.name)} size={7} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] text-white">{s.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {engineLabel[s.engine]} {s.mcVersion} · :{s.port}
                    </div>
                  </div>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <motion.button
        whileHover={{ scale: 1.06, rotate: 90 }}
        whileTap={{ scale: 0.9 }}
        transition={spring}
        onMouseEnter={() => play("hover")}
        onClick={() => {
          play("click");
          setWizardOpen(true);
        }}
        title={L("Nowy serwer", "Create server")}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-neon-purple/40 bg-gradient-to-br from-neon-purple/30 to-neon-cyan/15 text-white shadow-glow"
      >
        <Plus className="h-5 w-5" />
      </motion.button>
    </div>
  );
}

function HostMonitor() {
  const [s, setS] = useState<HostStats | null>(null);
  useEffect(() => {
    const tick = () => api.hostStats().then(setS).catch(() => {});
    tick();
    const t = setInterval(tick, 3000);
    return () => clearInterval(t);
  }, []);
  const ramPct = s ? (s.usedMb / Math.max(1, s.totalMb)) * 100 : 0;
  return (
    <div className="space-y-2 rounded-xl border border-white/[0.06] bg-black/20 p-3">
      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
        <Cpu className="h-3 w-3" /> {L("Twój komputer", "Host System")}
      </div>
      <div>
        <div className="mb-1 flex justify-between text-[11px]">
          <span className="text-slate-400">CPU</span>
          <span className="font-mono text-slate-200">{s ? s.cpu.toFixed(0) : "–"}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
          <motion.div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-neon-cyan" animate={{ width: `${s?.cpu ?? 0}%` }} transition={{ type: "spring", stiffness: 90, damping: 20 }} />
        </div>
      </div>
      <div>
        <div className="mb-1 flex justify-between text-[11px]">
          <span className="text-slate-400">RAM</span>
          <span className="font-mono text-slate-200">
            {s ? (s.usedMb / 1024).toFixed(1) : "–"} / {s ? (s.totalMb / 1024).toFixed(0) : "–"} GB
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
          <motion.div className="h-full rounded-full bg-gradient-to-r from-neon-purple to-fuchsia-400" animate={{ width: `${ramPct}%` }} transition={{ type: "spring", stiffness: 90, damping: 20 }} />
        </div>
      </div>
    </div>
  );
}

export function Sidebar() {
  const { view, setView, profile, settings, updateSettings, setDrawerOpen } = useApp();
  return (
    <aside className="relative flex w-[268px] shrink-0 flex-col gap-4 border-r border-white/[0.06] bg-black/20 pb-3 backdrop-blur-xl">
      <div className="flex items-center gap-3 px-5 pt-3">
        <motion.img whileHover={{ rotate: -6, scale: 1.05 }} transition={spring} src={logo} className="h-11 w-11 rounded-2xl shadow-[0_0_24px_-4px_rgba(168,85,247,.8)]" draggable={false} />
        <div>
          <div className="font-display text-xl font-bold tracking-[0.28em] text-gradient">FOCUS</div>
          <div className="text-[10px] tracking-[0.2em] text-slate-500">{L("CENTRUM SERWERÓW", "SERVER CONTROL")}</div>
        </div>
      </div>

      <ServerSelector />

      <nav className="flex flex-col gap-1 px-3">
        {nav.map((n) => {
          const isActive = view === n.id;
          const Icon = n.icon;
          return (
            <button
              key={n.id}
              onMouseEnter={() => play("hover")}
              onClick={() => {
                if (!isActive) play("click");
                setView(n.id);
              }}
              className={cx("group relative flex h-11 items-center gap-3 rounded-xl px-3.5 text-[13.5px] font-medium transition-colors", isActive ? "text-white" : "text-slate-400 hover:text-slate-100")}
            >
              {isActive && (
                <motion.div
                  layoutId="activeNavIndicator"
                  transition={spring}
                  className="absolute inset-0 rounded-xl border border-neon-purple/40 bg-gradient-to-r from-neon-purple/25 via-fuchsia-500/10 to-neon-cyan/15 shadow-[0_0_24px_-6px_rgba(168,85,247,.8)]"
                >
                  <div className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-gradient-to-b from-neon-purple to-neon-cyan shadow-[0_0_12px_rgba(56,189,248,.9)]" />
                </motion.div>
              )}
              <Icon className={cx("relative h-[18px] w-[18px] transition-transform group-hover:scale-110", isActive && "text-neon-cyan")} />
              <span className="relative">{n.label()}</span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3 px-3">
        <HostMonitor />
        <div className="flex items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => updateSettings({ sounds: !settings.sounds })}
            title={settings.sounds ? L("Wycisz dźwięki", "Mute UI sounds") : L("Włącz dźwięki", "Unmute UI sounds")}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-black/20 text-slate-300 transition hover:border-neon-cyan/40 hover:text-white"
          >
            {settings.sounds ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-rose-300" />}
          </motion.button>
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            onMouseEnter={() => play("hover")}
            onClick={() => {
              play("whoosh");
              setDrawerOpen(true);
            }}
            className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-white/[0.08] bg-black/20 px-2.5 text-left transition hover:border-neon-purple/40"
          >
            {profile?.avatar ? (
              <img src={profile.avatar} className="h-8 w-8 rounded-lg object-cover [image-rendering:pixelated]" />
            ) : (
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-neon-purple to-neon-cyan text-sm font-bold text-white">
                {profile?.username.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-white">{profile?.username}</div>
              <div className="text-[10px] text-slate-500">{profile?.premium ? "Minecraft Premium" : profile?.localOnly ? L("Profil lokalny", "Local profile") : L("Konto Focus", "Focus account")}</div>
            </div>
            <Settings2 className="h-4 w-4 text-slate-400" />
          </motion.button>
        </div>
      </div>
    </aside>
  );
}
