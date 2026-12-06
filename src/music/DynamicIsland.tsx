import { AnimatePresence, motion } from "framer-motion";
import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { L } from "../lib/i18n";
import { useApp } from "../store";
import { MiniBars } from "./Visualizer";
import { fmtMs, pickImage, useMusic } from "./musicStore";

const island = { type: "spring", stiffness: 420, damping: 32, mass: 0.8 } as const;

/** iOS-style Dynamic Island in the title bar: a black pill that morphs into a mini player. */
export function DynamicIsland() {
  const { playback, palette, control, progressNow, handoffPulse, status } = useMusic();
  const { setSection, section } = useApp();
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const t = playback?.track;

  // Briefly expand when music comes back from the game.
  useEffect(() => {
    if (!handoffPulse) return;
    setPinned(true);
    const id = setTimeout(() => setPinned(false), 4500);
    return () => clearTimeout(id);
  }, [handoffPulse]);

  // progress bar without re-rendering
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const d = t?.duration_ms ?? 0;
      const p = progressNow();
      if (barRef.current) barRef.current.style.width = d ? `${(p / d) * 100}%` : "0%";
      if (timeRef.current) timeRef.current.textContent = `${fmtMs(p)} / ${fmtMs(d)}`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [t?.duration_ms, progressNow]);

  if (!status?.loggedIn || !t) return null;
  const open = hover || pinned;
  const cover = pickImage(t.album.images, 60);
  const playing = playback!.isPlaying;

  return (
    // Fixed-width slot; the pill is centred with flexbox (no transforms + no `layout`), so it
    // morphs symmetrically and never drifts sideways.
    <div className="pointer-events-none absolute inset-x-0 top-1 z-50 flex justify-center">
      <motion.div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        initial={false}
        animate={{ width: open ? 360 : 220, height: open ? 124 : 32, borderRadius: open ? 26 : 16 }}
        transition={island}
        className="pointer-events-auto relative shrink-0 overflow-hidden bg-black text-white"
        style={{
          boxShadow: playing ? `0 0 0 1px rgba(255,255,255,.07), 0 8px 30px -6px ${palette.a}66` : "0 10px 40px -8px rgba(0,0,0,.9)",
        }}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {!open ? (
            <motion.button
              key="compact"
              initial={{ opacity: 0, filter: "blur(6px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(6px)" }}
              transition={{ duration: 0.18 }}
              onClick={() => setSection("music")}
              className="absolute inset-0 flex items-center gap-2 px-1.5"
            >
              {cover && <img src={cover} className="h-5 w-5 rounded-full object-cover" style={{ animation: playing ? "spin 8s linear infinite" : undefined }} />}
              <span className="min-w-0 flex-1 truncate text-left text-[11.5px] font-medium text-white/90">{t.name}</span>
              <MiniBars playing={playing} color={palette.a} className="h-4 w-6 shrink-0" />
            </motion.button>
          ) : (
            <motion.div
              key="expanded"
              initial={{ opacity: 0, filter: "blur(6px)", scale: 0.96 }}
              animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
              exit={{ opacity: 0, filter: "blur(6px)", scale: 0.96 }}
              transition={{ duration: 0.22 }}
              className="absolute inset-x-0 top-0 p-3"
            >
              <div className="flex items-center gap-3">
                <button onClick={() => setSection("music")} className="relative shrink-0">
                  {cover && <img src={pickImage(t.album.images, 120) ?? cover} className="h-14 w-14 rounded-xl object-cover" />}
                  <div className="absolute -inset-1 -z-10 rounded-2xl opacity-70 blur-md" style={{ background: palette.a }} />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold">{t.name}</div>
                  <div className="truncate text-[12px] text-white/55">{t.artists.map((a) => a.name).join(", ")}</div>
                  {pinned && !hover && <div className="mt-0.5 text-[10.5px] font-medium" style={{ color: palette.b }}>{L("Muzyka wróciła z gry", "Music handed back from the game")}</div>}
                </div>
                <MiniBars playing={playing} color={palette.a} className="h-6 w-8 shrink-0" />
              </div>
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/15">
                <div ref={barRef} className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${palette.a}, ${palette.b})` }} />
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span ref={timeRef} className="font-mono text-[10.5px] text-white/45" />
                <div className="flex items-center gap-1">
                  <IslandBtn onClick={() => control("previous")}>
                    <SkipBack className="h-4 w-4 fill-current" />
                  </IslandBtn>
                  <IslandBtn big onClick={() => control("toggle")}>
                    {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 translate-x-px fill-current" />}
                  </IslandBtn>
                  <IslandBtn onClick={() => control("next")}>
                    <SkipForward className="h-4 w-4 fill-current" />
                  </IslandBtn>
                </div>
                <span className="w-[70px] truncate text-right text-[10.5px] text-white/40">{section === "music" ? "" : playback?.device?.name}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

function IslandBtn({ children, onClick, big }: { children: React.ReactNode; onClick: () => void; big?: boolean }) {
  return (
    <motion.button whileHover={{ scale: 1.12 }} whileTap={{ scale: 0.85 }} onClick={onClick} className={big ? "grid h-9 w-9 place-items-center rounded-full bg-white text-black" : "grid h-8 w-8 place-items-center rounded-full text-white/85 hover:bg-white/10"}>
      {children}
    </motion.button>
  );
}
