import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import logo from "../assets/logo-256.png";
import { api, type ClientState } from "../lib/api";
import { L } from "../lib/i18n";
import { useApp } from "../store";

const TIPS: [string, string][] = [
  ["W grze naciśnij Prawy Shift, żeby otworzyć menu Focus Client.", "Press Right Shift in game to open the Focus Client menu."],
  ["HUD przesuniesz myszką w edytorze HUD — elementy same się przyciągają.", "Drag HUD elements in the HUD editor — they snap into place."],
  ["Zoom trzymasz pod klawiszem C, a Freelook pod lewym Altem.", "Zoom is on C, Freelook on Left Alt."],
  ["Konto przełączysz w grze bez restartu: menu → Konta.", "Switch accounts in game without restarting: menu → Accounts."],
  ["Pierwsze uruchomienie pobiera grę — kolejne starty są błyskawiczne.", "The first launch downloads the game — later starts are instant."],
  ["Motion blur ustawisz w menu modów, od subtelnego do kinowego.", "Set motion blur in the mod menu, from subtle to cinematic."],
  ["Czat z gry widzisz na żywo w zakładce Konsola w launcherze.", "See in-game chat live in the launcher's Console tab."],
];

/** Full-window animated loading screen shown while Minecraft prepares and boots. */
export function LaunchOverlay() {
  const { perf } = useApp();
  const [cs, setCs] = useState<ClientState | null>(null);
  const [visible, setVisible] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [tip, setTip] = useState(0);
  const [startedAt, setStartedAt] = useState(0);

  useEffect(() => {
    const un = listen<ClientState>("client-state", (e) => {
      const p = e.payload;
      setCs(p);
      if (p.state === "preparing") {
        setVisible((v) => {
          if (!v) {
            setStartedAt(Date.now());
            api.launcherSettings().then((s) => setEnabled(s.loadingScreen)).catch(() => {});
          }
          return true;
        });
      } else if (p.state === "running" && p.ready) {
        setTimeout(() => setVisible(false), 600);
      } else if (p.state === "idle") {
        if (!p.error) setVisible(false);
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, []);
  useEffect(() => {
    if (!visible) return;
    const t = setInterval(() => setTip((x) => (x + 1) % TIPS.length), 4200);
    return () => clearInterval(t);
  }, [visible]);

  const pct = cs?.total ? Math.round((cs.done / cs.total) * 100) : null;
  const booting = cs?.state === "running" && !cs.ready;
  const failed = cs?.state === "idle" && !!cs.error;
  const stage = booting ? L("Minecraft się uruchamia…", "Minecraft is starting…") : cs?.stage || L("Przygotowuję…", "Preparing…");
  const particles = useMemo(() => Array.from({ length: perf ? 10 : 26 }, (_, i) => ({ i, x: Math.random() * 100, d: 6 + Math.random() * 8, s: 2 + Math.random() * 4, delay: Math.random() * 6 })), [perf]);
  const isPl = L("x", "y") === "x";

  return (
    <AnimatePresence>
      {visible && enabled && (
        <motion.div
          key="launch"
          className="absolute inset-0 z-[80] overflow-hidden bg-[#07050f]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.04, filter: "blur(8px)" }}
          transition={{ duration: 0.45 }}
        >
          {/* Aurora */}
          <motion.div
            className="absolute -inset-[30%] opacity-70"
            style={{ background: "conic-gradient(from 0deg at 50% 50%, #a855f7, #38bdf8, #e879f9, #6366f1, #a855f7)", filter: "blur(120px)" }}
            animate={perf ? undefined : { rotate: 360 }}
            transition={{ duration: 24, repeat: Infinity, ease: "linear" }}
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,#07050f_70%)]" />
          <div className="grid-bg absolute inset-0 opacity-40" />
          {/* Floating particles */}
          {particles.map((p) => (
            <motion.span
              key={p.i}
              className="absolute bottom-[-10px] rounded-full bg-white/70"
              style={{ left: `${p.x}%`, width: p.s, height: p.s, boxShadow: "0 0 12px rgba(168,85,247,.9)" }}
              animate={{ y: [0, -900], opacity: [0, 1, 0] }}
              transition={{ duration: p.d, repeat: Infinity, delay: p.delay, ease: "easeOut" }}
            />
          ))}

          <div className="relative flex h-full flex-col items-center justify-center">
            <div className="relative grid h-56 w-56 place-items-center">
              {[0, 1, 2].map((r) => (
                <motion.div
                  key={r}
                  className="absolute rounded-full border border-white/10"
                  style={{ inset: r * 18 }}
                  animate={{ rotate: r % 2 ? -360 : 360 }}
                  transition={{ duration: 10 + r * 6, repeat: Infinity, ease: "linear" }}
                >
                  <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full" style={{ background: ["#a855f7", "#38bdf8", "#e879f9"][r], boxShadow: `0 0 14px ${["#a855f7", "#38bdf8", "#e879f9"][r]}` }} />
                </motion.div>
              ))}
              <motion.div className="absolute inset-12 rounded-full bg-[radial-gradient(circle,rgba(168,85,247,.55),transparent_70%)]" animate={{ scale: [1, 1.15, 1], opacity: [0.7, 1, 0.7] }} transition={{ duration: 2.4, repeat: Infinity }} />
              <motion.img
                src={logo}
                draggable={false}
                className="relative h-28 w-28 rounded-[30px] shadow-[0_20px_60px_-10px_rgba(168,85,247,.9)]"
                initial={{ scale: 0.6, opacity: 0, rotate: -12 }}
                animate={{ scale: [1, 1.04, 1], opacity: 1, rotate: 0 }}
                transition={{ scale: { duration: 2.4, repeat: Infinity }, opacity: { duration: 0.5 }, rotate: { type: "spring", stiffness: 120 } }}
              />
            </div>

            <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }} className="mt-6 text-center">
              <div className="font-display text-4xl font-bold tracking-[0.3em] text-gradient">FOCUS</div>
              <div className="mt-2 text-sm font-medium text-slate-300">
                {cs?.instanceName ?? "Minecraft"} <span className="text-slate-500">·</span> <span className="font-mono text-slate-400">{cs?.version}</span>
                {cs?.loader && cs.loader !== "vanilla" && <span className="ml-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] uppercase text-slate-300">{cs.loader}</span>}
              </div>
            </motion.div>

            {failed ? (
              <div className="mt-8 w-[520px] rounded-2xl border border-rose-400/40 bg-rose-500/10 p-5 text-center">
                <AlertTriangle className="mx-auto h-6 w-6 text-rose-300" />
                <div className="mt-2 whitespace-pre-wrap text-sm text-rose-100">{cs?.error}</div>
                <button onClick={() => setVisible(false)} className="mt-4 rounded-lg bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20">{L("Zamknij", "Close")}</button>
              </div>
            ) : (
              <div className="mt-9 w-[460px]">
                <div className="mb-2 flex items-end justify-between text-xs">
                  <AnimatePresence mode="wait">
                    <motion.span key={stage} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="text-slate-300">
                      {stage}
                    </motion.span>
                  </AnimatePresence>
                  <span className="font-mono text-slate-500">{pct !== null && !booting ? `${pct}%` : `${Math.max(0, Math.round((Date.now() - startedAt) / 1000))}s`}</span>
                </div>
                <div className="relative h-2 overflow-hidden rounded-full bg-white/10">
                  {pct !== null && !booting ? (
                    <motion.div className="h-full rounded-full bg-gradient-to-r from-neon-purple via-fuchsia-400 to-neon-cyan shadow-[0_0_16px_rgba(168,85,247,.9)]" animate={{ width: `${pct}%` }} transition={{ ease: "easeOut" }} />
                  ) : (
                    <motion.div className="absolute h-full w-1/3 rounded-full bg-gradient-to-r from-transparent via-fuchsia-400 to-transparent" animate={{ x: ["-100%", "320%"] }} transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }} />
                  )}
                </div>
                {(cs?.mods?.length ?? 0) > 0 && (
                  <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                    {cs!.mods.map((m) => <span key={m} className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10.5px] text-slate-300">{m}</span>)}
                  </div>
                )}
                <AnimatePresence mode="wait">
                  <motion.p key={tip} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-6 text-center text-xs text-slate-500">
                    💡 {isPl ? TIPS[tip][0] : TIPS[tip][1]}
                  </motion.p>
                </AnimatePresence>
              </div>
            )}

            {!failed && (
              <div className="absolute bottom-6 flex gap-2">
                <button onClick={() => setVisible(false)} className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-white/10 hover:text-white">{L("Ukryj", "Hide")}</button>
                <button onClick={() => api.killMinecraft().catch(() => {})} className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-rose-500/20 hover:text-rose-200">
                  <X className="h-3.5 w-3.5" /> {L("Anuluj start", "Cancel launch")}
                </button>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
