import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { islandApi, spotifyApi } from "../lib/api";
import { L, setLang, type Lang } from "../lib/i18n";
import { MiniBars } from "./Visualizer";
import { DEFAULT_PALETTE, audio, extractPalette, fmtMs, pickImage, toPlayback, type Palette, type Playback } from "./musicStore";

const spring = { type: "spring", stiffness: 380, damping: 32, mass: 0.8 } as const;
const COMPACT = { w: 230, h: 34, r: 17 };
const OPEN = { w: 380, h: 124, r: 28 };

/**
 * Standalone desktop Dynamic Island (rendered in the separate always-on-top "island" window).
 * The native window is pinned at the top-centre of the screen by the backend; this pill is
 * centred inside it with flexbox (no transforms), so it never drifts while morphing.
 */
export function DesktopIsland() {
  const [pb, setPb] = useState<Playback | null>(null);
  const [palette, setPalette] = useState<Palette>(DEFAULT_PALETTE);
  const [open, setOpen] = useState(false);
  const pbRef = useRef<Playback | null>(null);
  pbRef.current = pb;
  const closeTimer = useRef<number>();
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    try {
      const l = localStorage.getItem("focus.lang");
      if (l === "pl" || l === "en") setLang(l as Lang);
    } catch {
      /* ignore */
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const p = toPlayback(await spotifyApi.call("GET", "/v1/me/player?additional_types=track"));
      setPb(p);
      islandApi.content(!!p?.track).catch(() => {});
    } catch {
      /* keep last state; network hiccups shouldn't flicker the island */
    }
  }, []);

  // Poll quickly while visible, slowly while hidden (so it reappears if music starts elsewhere).
  useEffect(() => {
    refresh();
    let t = 0;
    const tick = () => {
      refresh();
      t = window.setTimeout(tick, document.hidden ? 6000 : 1500);
    };
    t = window.setTimeout(tick, 1500);
    const un = listen("island-shown", () => {
      setOpen(false);
      refresh();
    });
    const un2 = listen("spotify-changed", () => setTimeout(refresh, 250));
    return () => {
      clearTimeout(t);
      un.then((f) => f());
      un2.then((f) => f());
    };
  }, [refresh]);

  // Live spectrum (broadcast by the backend to every window).
  useEffect(() => {
    const un = listen<[number[], number]>("audio-spectrum", (e) => {
      const [bands, energy] = e.payload;
      for (let i = 0; i < Math.min(64, bands.length); i++) audio.bands[i] = bands[i];
      audio.energy = energy;
      audio.lastEvent = performance.now();
      audio.live = energy > 0.0005 || bands.some((b) => b > 0.02);
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  const t = pb?.track ?? null;
  const coverUrl = t ? pickImage(t.album.images, 120) : null;
  useEffect(() => {
    if (coverUrl) extractPalette(coverUrl).then(setPalette);
  }, [coverUrl]);

  const progressNow = useCallback(() => {
    const p = pbRef.current;
    if (!p) return 0;
    const v = p.isPlaying ? p.progress + (performance.now() - p.at) : p.progress;
    return Math.min(v, p.track?.duration_ms ?? v);
  }, []);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const d = pbRef.current?.track?.duration_ms ?? 0;
      const p = progressNow();
      if (barRef.current) barRef.current.style.width = d ? `${(p / d) * 100}%` : "0%";
      if (timeRef.current) timeRef.current.textContent = `${fmtMs(p)} / ${fmtMs(d)}`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [progressNow]);

  // Grow the native window first, then morph; morph back, then shrink the window.
  const enter = () => {
    window.clearTimeout(closeTimer.current);
    if (open) return;
    islandApi.resize(true).finally(() => setOpen(true));
  };
  const leave = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      closeTimer.current = window.setTimeout(() => islandApi.resize(false).catch(() => {}), 320);
    }, 250);
  };

  const act = async (action: "toggle" | "next" | "previous") => {
    const p = pbRef.current;
    try {
      if (action === "toggle") {
        if (!p?.device) await spotifyApi.play();
        else {
          setPb({ ...p, isPlaying: !p.isPlaying, progress: progressNow(), at: performance.now() });
          await spotifyApi.call("PUT", p.isPlaying ? "/v1/me/player/pause" : "/v1/me/player/play");
        }
      } else await spotifyApi.call("POST", action === "next" ? "/v1/me/player/next" : "/v1/me/player/previous");
    } catch {
      /* surfaced in the main window */
    }
    setTimeout(refresh, 350);
  };

  if (!t) return null;
  const playing = pb!.isPlaying;
  const cover = pickImage(t.album.images, 60);
  const size = open ? OPEN : COMPACT;

  return (
    <div className="flex h-full w-full items-start justify-center pt-1">
      <motion.div
        onMouseEnter={enter}
        onMouseLeave={leave}
        initial={{ opacity: 0, scale: 0.6, y: -16 }}
        animate={{ opacity: 1, scale: 1, y: 0, width: size.w, height: size.h, borderRadius: size.r }}
        transition={spring}
        className="relative shrink-0 overflow-hidden bg-black text-white"
        style={{
          transformOrigin: "50% 0%",
          boxShadow: playing ? `0 0 0 1px rgba(255,255,255,.08), 0 6px 22px -6px ${palette.a}88` : "0 0 0 1px rgba(255,255,255,.06)",
        }}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {!open ? (
            <motion.button
              key="compact"
              initial={{ opacity: 0, filter: "blur(6px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(6px)" }}
              transition={{ duration: 0.16 }}
              onClick={() => islandApi.openMain()}
              className="absolute inset-0 flex items-center gap-2 px-2"
            >
              {cover && <img src={cover} className="h-6 w-6 rounded-full object-cover" style={{ animation: playing ? "spin 8s linear infinite" : undefined }} />}
              <span className="min-w-0 flex-1 truncate text-left text-[12px] font-medium text-white/90">{t.name}</span>
              <MiniBars playing={playing} color={palette.a} className="h-4 w-6 shrink-0" />
            </motion.button>
          ) : (
            <motion.div
              key="open"
              initial={{ opacity: 0, filter: "blur(6px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(6px)" }}
              transition={{ duration: 0.2, delay: 0.05 }}
              className="absolute inset-0 p-3"
            >
              <div className="flex items-center gap-3">
                <button onClick={() => islandApi.openMain()} className="relative shrink-0" title={L("Otwórz Focus", "Open Focus")}>
                  {coverUrl && <img src={coverUrl} className="h-14 w-14 rounded-xl object-cover" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold">{t.name}</div>
                  <div className="truncate text-[12px] text-white/55">{t.artists.map((a) => a.name).join(", ")}</div>
                </div>
                <MiniBars playing={playing} color={palette.a} className="h-6 w-8 shrink-0" />
              </div>
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/15">
                <div ref={barRef} className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${palette.a}, ${palette.b})` }} />
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <span ref={timeRef} className="w-[80px] font-mono text-[10.5px] text-white/45" />
                <div className="flex items-center gap-1">
                  <Btn onClick={() => act("previous")}>
                    <SkipBack className="h-4 w-4 fill-current" />
                  </Btn>
                  <Btn big onClick={() => act("toggle")}>
                    {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 translate-x-px fill-current" />}
                  </Btn>
                  <Btn onClick={() => act("next")}>
                    <SkipForward className="h-4 w-4 fill-current" />
                  </Btn>
                </div>
                <span className="w-[80px] truncate text-right text-[10.5px] text-white/40">{pb?.device?.name}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

function Btn({ children, onClick, big }: { children: React.ReactNode; onClick: () => void; big?: boolean }) {
  return (
    <motion.button
      whileHover={{ scale: 1.12 }}
      whileTap={{ scale: 0.85 }}
      onClick={onClick}
      className={big ? "grid h-9 w-9 place-items-center rounded-full bg-white text-black" : "grid h-8 w-8 place-items-center rounded-full text-white/85 hover:bg-white/10"}
    >
      {children}
    </motion.button>
  );
}
