import { getCurrentWindow } from "@tauri-apps/api/window";
import { L } from "../lib/i18n";
import { motion } from "framer-motion";
import { Copy, Expand, Gamepad2, Minus, Music2, Server, Shrink, Square, Wifi, WifiOff, X } from "lucide-react";
import { DynamicIsland } from "../music/DynamicIsland";
import { useEffect, useState } from "react";
import logo from "../assets/logo-256.png";
import { api } from "../lib/api";
import { play } from "../hooks/useSound";
import { useApp } from "../store";
import { cx, spring } from "./ui";
import { StatusDot, statusLabel } from "./StatusDot";

function WinButton({ onClick, children, danger, title }: { onClick: () => void; children: React.ReactNode; danger?: boolean; title?: string }) {
  return (
    <motion.button
      title={title}
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.88 }}
      transition={spring}
      onMouseEnter={() => play("hover")}
      onClick={onClick}
      className={cx(
        "grid h-8 w-10 place-items-center rounded-lg text-slate-400 transition-colors",
        danger ? "hover:bg-rose-500/90 hover:text-white hover:shadow-[0_0_18px_rgba(244,63,94,.7)]" : "hover:bg-white/10 hover:text-white hover:shadow-[0_0_14px_rgba(168,85,247,.45)]",
      )}
    >
      {children}
    </motion.button>
  );
}

function SectionSwitch() {
  const { section, setSection } = useApp();
  const items = [
    { id: "servers" as const, label: L("Serwery", "Servers"), icon: <Server className="h-3.5 w-3.5" /> },
    { id: "launcher" as const, label: "Launcher", icon: <Gamepad2 className="h-3.5 w-3.5" /> },
    { id: "music" as const, label: L("Muzyka", "Music"), icon: <Music2 className="h-3.5 w-3.5" /> },
  ];
  return (
    <div className="ml-3 flex items-center gap-1 rounded-xl border border-white/[0.08] bg-black/30 p-1">
      {items.map((it) => (
        <button
          key={it.id}
          onClick={() => {
            if (section !== it.id) play("whoosh");
            setSection(it.id);
          }}
          className={cx("relative flex h-7 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-semibold tracking-wide transition-colors", section === it.id ? "text-white" : "text-slate-400 hover:text-slate-200")}
        >
          {section === it.id && (
            <motion.span
              layoutId="section-pill"
              transition={spring}
              className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-purple/80 to-fuchsia-500/70 shadow-[0_4px_18px_-4px_rgba(168,85,247,.8)]"
            />
          )}
          <span className="relative z-10 flex items-center gap-1.5">
            {it.icon}
            {it.label}
          </span>
        </button>
      ))}
    </div>
  );
}

export function TitleBar() {
  const { active, statusOf, statuses, profile, section } = useApp();
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [online, setOnline] = useState(true);
  const win = getCurrentWindow();

  useEffect(() => {
    win.isMaximized().then(setMaximized).catch(() => {});
    const un = win.onResized(() => {
      win.isMaximized().then(setMaximized).catch(() => {});
      win.isFullscreen().then(setFullscreen).catch(() => {});
    });
    // Esc leaves "max window" (borderless fullscreen over the taskbar).
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        win
          .isFullscreen()
          .then(async (f) => {
            if (f) {
              await win.setFullscreen(false);
              setFullscreen(false);
            }
          })
          .catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    const poll = () => api.networkInfo().then((n) => setOnline(n.online)).catch(() => {});
    poll();
    const t = setInterval(poll, 20000);
    return () => {
      un.then((f) => f());
      clearInterval(t);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const status = statusOf(active?.name);
  const players = active ? statuses[active.name]?.players ?? 0 : 0;

  return (
    <div data-tauri-drag-region className="relative z-40 flex h-11 shrink-0 items-center gap-3 pl-4 pr-2">
      <div data-tauri-drag-region className="flex items-center gap-2.5">
        <img src={logo} className="pointer-events-none h-5 w-5 rounded-md" draggable={false} />
        <span data-tauri-drag-region className="font-display text-[13px] font-semibold tracking-[0.3em] text-slate-300">FOCUS</span>
        {profile && <SectionSwitch />}
      </div>
      {/* island is absolutely pinned to the exact centre of the title bar */}
      {profile && <DynamicIsland />}
      <div data-tauri-drag-region className="flex flex-1 items-center justify-end gap-3">
        {profile && active && section === "servers" && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="pointer-events-none flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1 text-xs backdrop-blur"
          >
            <StatusDot status={status} size={8} />
            <span className="font-medium text-slate-200">{active.name}</span>
            <span className="text-slate-500">·</span>
            <span className={cx("font-mono text-[11px]", status === "ONLINE" ? "text-emerald-300" : status === "OFFLINE" ? "text-slate-500" : "text-amber-300")}>{statusLabel(status)}</span>
            {status === "ONLINE" && <span className="text-slate-400">· {players} {L("graczy", "online")}</span>}
          </motion.div>
        )}
      </div>
      <div
        title={online ? L("Połączenie z internetem OK", "Internet connection OK") : L("Brak internetu", "No internet connection")}
        className={cx("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px]", online ? "text-emerald-300/90" : "text-rose-300")}
      >
        {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
        <span>{online ? "Online" : "Offline"}</span>
      </div>
      <div className="flex items-center gap-1">
        <WinButton onClick={() => win.minimize()}>
          <Minus className="h-4 w-4" />
        </WinButton>
        <WinButton
          onClick={async () => {
            const next = !fullscreen;
            await win.setFullscreen(next).catch(() => {});
            setFullscreen(next);
          }}
          title={fullscreen ? L("Wyjdź z pełnego ekranu (Esc)", "Exit full screen (Esc)") : L("Pełny ekran bez paska zadań (Esc wychodzi)", "Full screen over the taskbar (Esc exits)")}
        >
          {fullscreen ? <Shrink className="h-3.5 w-3.5" /> : <Expand className="h-3.5 w-3.5" />}
        </WinButton>
        <WinButton onClick={() => win.toggleMaximize()}>
          {maximized ? <Copy className="h-3.5 w-3.5 -scale-x-100" /> : <Square className="h-3.5 w-3.5" />}
        </WinButton>
        <WinButton danger onClick={() => api.closeWindow()}>
          <X className="h-4 w-4" />
        </WinButton>
      </div>
    </div>
  );
}
