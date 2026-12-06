import { AnimatePresence, motion } from "framer-motion";
import {
  Clock, Disc3, ExternalLink, Heart, ListMusic, Loader2, LogOut, Mic2, Music2, Pause, Play, Repeat, Repeat1, Search, Shuffle, SkipBack, SkipForward, Sparkles, Volume1, Volume2, VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, CopyButton, cx, Input } from "../components/ui";
import { api, errMsg, spotifyApi } from "../lib/api";
import { L } from "../lib/i18n";
import { useApp } from "../store";
import { MiniBars, Visualizer, type VizMode } from "./Visualizer";
import { audio, fmtMs, pickImage, useMusic, type SpImage, type SpTrack } from "./musicStore";

type Page =
  | { kind: "now" }
  | { kind: "search" }
  | { kind: "liked" }
  | { kind: "recent" }
  | { kind: "playlist"; id: string; name: string }
  | { kind: "album"; id: string; name: string };

interface Collection {
  title: string;
  subtitle: string;
  image: string | null;
  contextUri: string | null;
  tracks: SpTrack[];
  note?: string;
}

interface PlaylistLite {
  id: string;
  name: string;
  uri: string;
  images: SpImage[] | null;
  owner: { id: string; display_name: string };
  collaborative: boolean;
  total: number;
}

// ---------------------------------------------------------------------------
// Setup (Client ID + login)
// ---------------------------------------------------------------------------

function Setup() {
  const { status, refreshStatus } = useMusic();
  const { settings, updateSettings, toast } = useApp();
  const [cid, setCid] = useState(settings.spotifyClientId);
  const [busy, setBusy] = useState(false);

  const login = async () => {
    setBusy(true);
    try {
      if (cid.trim() !== settings.spotifyClientId) await updateSettings({ spotifyClientId: cid.trim() });
      await spotifyApi.login();
      await refreshStatus();
      toast(L("Połączono ze Spotify 🎧", "Connected to Spotify 🎧"), "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const steps = [
    {
      n: 1,
      title: L("Utwórz aplikację w Spotify for Developers", "Create an app in Spotify for Developers"),
      body: (
        <>
          <p>{L("Zaloguj się, kliknij „Create app”, zaznacz „Web API”. Nazwa i opis dowolne (np. Focus).", "Log in, click “Create app”, tick “Web API”. Any name/description (e.g. Focus).")}</p>
          <Button size="sm" variant="ghost" className="mt-2" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => api.openUrl("https://developer.spotify.com/dashboard")}>
            developer.spotify.com/dashboard
          </Button>
        </>
      ),
    },
    {
      n: 2,
      title: L("Wklej ten Redirect URI", "Add this Redirect URI"),
      body: (
        <div className="mt-1 flex items-center gap-2">
          <code className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-[12px] text-emerald-200">{status?.redirectUri ?? "http://127.0.0.1:8898/callback"}</code>
          <CopyButton text={status?.redirectUri ?? "http://127.0.0.1:8898/callback"} />
        </div>
      ),
    },
    {
      n: 3,
      title: L("Skopiuj Client ID i zaloguj się", "Copy the Client ID and log in"),
      body: (
        <div className="mt-2 flex gap-2">
          <Input value={cid} onChange={(e) => setCid(e.target.value)} placeholder="Client ID (32 znaki)" className="font-mono" />
          <Button variant="success" loading={busy} disabled={cid.trim().length < 20} onClick={login} icon={<SpotifyGlyph className="h-4 w-4" />}>
            {L("Zaloguj ze Spotify", "Log in with Spotify")}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="relative flex h-full items-center justify-center overflow-y-auto p-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,rgba(30,215,96,.18),transparent_55%),radial-gradient(ellipse_at_80%_90%,rgba(168,85,247,.18),transparent_50%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-60">
        <Visualizer mode="wave" palette={{ a: "#1ed760", b: "#a855f7", c: "#38bdf8" }} playing className="h-full w-full" quality="low" />
      </div>
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="relative w-full max-w-xl rounded-3xl border border-white/10 bg-obsidian-900/90 p-7 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#1ed760] text-black shadow-[0_0_30px_-4px_#1ed760]">
            <SpotifyGlyph className="h-7 w-7" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-white">{L("Muzyka ze Spotify", "Music from Spotify")}</h2>
            <p className="text-[12.5px] text-slate-400">{L("Twoje playlisty i biblioteka w Focus — w aplikacji i w grze.", "Your playlists and library inside Focus — in the app and in game.")}</p>
          </div>
        </div>
        <div className="mt-6 space-y-4">
          {steps.map((s) => (
            <div key={s.n} className="flex gap-3">
              <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[#1ed760]/40 bg-[#1ed760]/10 text-[12px] font-bold text-[#1ed760]">{s.n}</div>
              <div className="min-w-0 flex-1 text-[12.5px] text-slate-400">
                <div className="mb-0.5 text-[13.5px] font-semibold text-slate-100">{s.title}</div>
                {s.body}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-6 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-[11.5px] text-amber-100/80">
          {L(
            "Wymagane Spotify Premium. Słuchasz w Focus i w grze — dźwięk gra zainstalowana aplikacja Spotify, którą Focus sam uruchamia niewidocznie w tle (Spotify nie pozwala innym programom odtwarzać dźwięku samodzielnie). Dzięki temu nigdy nie zagrają dwie piosenki naraz.",
            "Spotify Premium required. Listen in Focus and in game — audio comes from the installed Spotify app, which Focus starts hidden in the background (Spotify doesn't let other programs play its audio themselves). So two songs never play at once.",
          )}
        </p>
      </motion.div>
    </div>
  );
}

export function SpotifyGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm5.5 17.3a.75.75 0 0 1-1 .25c-2.85-1.74-6.43-2.13-10.66-1.17a.75.75 0 1 1-.33-1.46c4.62-1.06 8.6-.6 11.75 1.33.36.22.47.69.25 1.05Zm1.47-3.26a.94.94 0 0 1-1.29.31c-3.26-2-8.23-2.59-12.09-1.42a.94.94 0 1 1-.54-1.8c4.41-1.34 9.89-.69 13.62 1.6.44.27.58.85.3 1.3Zm.13-3.4C15.2 8.33 8.74 8.12 5.02 9.25a1.13 1.13 0 1 1-.65-2.16c4.27-1.3 11.39-1.05 15.88 1.62a1.13 1.13 0 0 1-1.15 1.94Z" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Data hooks
// ---------------------------------------------------------------------------

function useLibrary() {
  const [playlists, setPlaylists] = useState<PlaylistLite[]>([]);
  const [albums, setAlbums] = useState<{ id: string; name: string; uri: string; images: SpImage[]; artists: { name: string }[] }[]>([]);
  const [me, setMe] = useState<{ id: string; display_name: string; images?: SpImage[] } | null>(null);
  useEffect(() => {
    spotifyApi.call("GET", "/v1/me").then(setMe).catch(() => {});
    spotifyApi
      .call("GET", "/v1/me/playlists?limit=50")
      .then((r) => setPlaylists((r?.items ?? []).filter(Boolean).map((p: any) => ({ ...p, total: p.items?.total ?? p.tracks?.total ?? 0 }))))
      .catch(() => {});
    spotifyApi
      .call("GET", "/v1/me/albums?limit=50")
      .then((r) => setAlbums((r?.items ?? []).map((x: any) => x.album).filter(Boolean)))
      .catch(() => {});
  }, []);
  return { playlists, albums, me };
}

function useCollection(page: Page, meId: string | null, playlists: PlaylistLite[]): { data: Collection | null; loading: boolean; error: string | null } {
  const [data, setData] = useState<Collection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(page);
  useEffect(() => {
    if (page.kind === "now" || page.kind === "search") return;
    let cancel = false;
    setLoading(true);
    setError(null);
    setData(null);
    (async () => {
      if (page.kind === "liked") {
        const r = await spotifyApi.call("GET", "/v1/me/tracks?limit=50");
        return { title: L("Polubione utwory", "Liked Songs"), subtitle: `${r?.total ?? 0} ${L("utworów", "songs")}`, image: null, contextUri: null, tracks: (r?.items ?? []).map((x: any) => x.track ?? x.item).filter(Boolean) };
      }
      if (page.kind === "recent") {
        const r = await spotifyApi.call("GET", "/v1/me/player/recently-played?limit=50");
        const seen = new Set<string>();
        const tracks = (r?.items ?? []).map((x: any) => x.track).filter((t: SpTrack) => t && !seen.has(t.id) && seen.add(t.id));
        return { title: L("Ostatnio grane", "Recently played"), subtitle: L("Twoja historia słuchania", "Your listening history"), image: null, contextUri: null, tracks };
      }
      if (page.kind === "album") {
        const a = await spotifyApi.call("GET", `/v1/albums/${page.id}`);
        const tracks = (a?.tracks?.items ?? []).map((t: any) => ({ ...t, album: { id: a.id, name: a.name, uri: a.uri, images: a.images } }));
        return { title: a.name, subtitle: `${(a.artists ?? []).map((x: any) => x.name).join(", ")} · ${(a.release_date ?? "").slice(0, 4)}`, image: pickImage(a.images, 300), contextUri: a.uri, tracks };
      }
      // playlist
      const pl = playlists.find((p) => p.id === page.id);
      const info = await spotifyApi.call("GET", `/v1/playlists/${page.id}?fields=name,uri,images,owner,description,collaborative`).catch(() => null);
      const owned = !!meId && (info?.owner?.id === meId || pl?.owner.id === meId || info?.collaborative);
      let tracks: SpTrack[] = [];
      let note: string | undefined;
      if (owned) {
        const r = await spotifyApi.call("GET", `/v1/playlists/${page.id}/items?limit=100`).catch(async () => spotifyApi.call("GET", `/v1/playlists/${page.id}/tracks?limit=100`));
        tracks = (r?.items ?? []).map((x: any) => x.item ?? x.track).filter((t: any) => t && t.type !== "episode");
      } else {
        note = L("Spotify pokazuje listę utworów tylko dla Twoich playlist — tę możesz po prostu odtworzyć.", "Spotify only lists songs for your own playlists — you can still play this one.");
      }
      return {
        title: info?.name ?? pl?.name ?? page.name,
        subtitle: `${L("Playlista", "Playlist")} · ${info?.owner?.display_name ?? pl?.owner.display_name ?? ""}${pl?.total ? ` · ${pl.total} ${L("utworów", "songs")}` : ""}`,
        image: pickImage(info?.images ?? pl?.images ?? undefined, 300),
        contextUri: info?.uri ?? pl?.uri ?? `spotify:playlist:${page.id}`,
        tracks,
        note,
      };
    })()
      .then((c) => !cancel && setData(c))
      .catch((e) => !cancel && setError(errMsg(e)))
      .finally(() => !cancel && setLoading(false));
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, meId]);
  return { data, loading, error };
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

function useProgress(durationMs: number) {
  const { progressNow } = useMusic();
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const v = progressNow();
      if (Math.abs(v - last) > 200) {
        last = v;
        setP(v);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [progressNow, durationMs]);
  return p;
}

function SeekBar({ duration, accent }: { duration: number; accent: [string, string] }) {
  const { seek } = useMusic();
  const p = useProgress(duration);
  const [drag, setDrag] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const value = drag ?? p;
  const pct = duration ? Math.min(100, (value / duration) * 100) : 0;
  const posFrom = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration;
  };
  return (
    <div className="flex items-center gap-3">
      <span className="w-10 text-right font-mono text-[11px] text-white/50">{fmtMs(value)}</span>
      <div
        ref={ref}
        className="group relative h-5 flex-1 cursor-pointer"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          setDrag(posFrom(e.clientX));
        }}
        onPointerMove={(e) => drag !== null && setDrag(posFrom(e.clientX))}
        onPointerUp={(e) => {
          const v = posFrom(e.clientX);
          setDrag(null);
          seek(v);
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/15 transition-all group-hover:h-1.5" />
        <div className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full transition-[height] group-hover:h-1.5" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${accent[0]}, ${accent[1]})`, boxShadow: `0 0 12px ${accent[0]}` }} />
        <div className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 scale-0 rounded-full bg-white shadow-lg transition-transform group-hover:scale-100" style={{ left: `${pct}%` }} />
      </div>
      <span className="w-10 font-mono text-[11px] text-white/50">{fmtMs(duration)}</span>
    </div>
  );
}

function Controls({ size = "md" }: { size?: "md" | "lg" }) {
  const { playback, control, palette } = useMusic();
  const playing = !!playback?.isPlaying;
  const big = size === "lg";
  const RepeatIcon = playback?.repeat === "track" ? Repeat1 : Repeat;
  return (
    <div className={cx("flex items-center justify-center", big ? "gap-5" : "gap-3")}>
      <CtlBtn active={playback?.shuffle} color={palette.a} onClick={() => control("shuffle")} title="Shuffle">
        <Shuffle className={big ? "h-5 w-5" : "h-4 w-4"} />
      </CtlBtn>
      <CtlBtn onClick={() => control("previous")}>
        <SkipBack className={cx("fill-current", big ? "h-6 w-6" : "h-5 w-5")} />
      </CtlBtn>
      <motion.button
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.88 }}
        onClick={() => control("toggle")}
        className={cx("relative grid place-items-center rounded-full bg-white text-black", big ? "h-16 w-16" : "h-11 w-11")}
        style={{ boxShadow: playing ? `0 0 0 6px ${palette.a}22, 0 0 40px -4px ${palette.a}` : undefined }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={playing ? "p" : "s"} initial={{ scale: 0.4, rotate: -30, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} exit={{ scale: 0.4, rotate: 30, opacity: 0 }} transition={{ duration: 0.15 }}>
            {playing ? <Pause className={cx("fill-current", big ? "h-7 w-7" : "h-5 w-5")} /> : <Play className={cx("translate-x-0.5 fill-current", big ? "h-7 w-7" : "h-5 w-5")} />}
          </motion.span>
        </AnimatePresence>
      </motion.button>
      <CtlBtn onClick={() => control("next")}>
        <SkipForward className={cx("fill-current", big ? "h-6 w-6" : "h-5 w-5")} />
      </CtlBtn>
      <CtlBtn active={playback?.repeat !== "off"} color={palette.a} onClick={() => control("repeat")} title="Repeat">
        <RepeatIcon className={big ? "h-5 w-5" : "h-4 w-4"} />
      </CtlBtn>
    </div>
  );
}

function CtlBtn({ children, onClick, active, color, title }: { children: React.ReactNode; onClick: () => void; active?: boolean; color?: string; title?: string }) {
  return (
    <motion.button title={title} whileHover={{ scale: 1.15 }} whileTap={{ scale: 0.85 }} onClick={onClick} className={cx("relative grid h-9 w-9 place-items-center rounded-full transition-colors", active ? "" : "text-white/70 hover:text-white")} style={active ? { color } : undefined}>
      {children}
      {active && <span className="absolute bottom-0.5 h-1 w-1 rounded-full" style={{ background: color }} />}
    </motion.button>
  );
}

function VolumeControl() {
  const { playback, setVolume } = useMusic();
  const [v, setV] = useState(playback?.volume ?? 50);
  const timer = useRef<number>();
  useEffect(() => setV(playback?.volume ?? 50), [playback?.volume]);
  const Icon = v === 0 ? VolumeX : v < 50 ? Volume1 : Volume2;
  return (
    <div className="flex items-center gap-2">
      <button onClick={() => setVolume(v === 0 ? 50 : 0)} className="text-white/60 hover:text-white">
        <Icon className="h-4 w-4" />
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={v}
        onChange={(e) => {
          const n = Number(e.target.value);
          setV(n);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setVolume(n), 250);
        }}
        className="h-1 w-24 cursor-pointer accent-white"
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lyrics
// ---------------------------------------------------------------------------

function LyricsPanel() {
  const { lyrics, lyricsLoading, playback, progressNow, seek, palette } = useMusic();
  const [idx, setIdx] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const synced = lyrics?.synced ?? [];

  useEffect(() => {
    if (!synced.length) return;
    let raf = 0;
    let cur = -2;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const p = progressNow() + 300;
      let i = -1;
      for (let k = 0; k < synced.length; k++) {
        if (synced[k].t <= p) i = k;
        else break;
      }
      if (i !== cur) {
        cur = i;
        setIdx(i);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [synced, progressNow]);

  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-i="${idx}"]`);
    if (el && box.current) {
      box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
    }
  }, [idx]);

  if (!playback?.track) return null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/50">
        <Mic2 className="h-3.5 w-3.5" /> {L("Tekst", "Lyrics")}
        {lyrics?.source && (synced.length || lyrics.plain) ? <span className="font-normal normal-case tracking-normal text-white/30">· {lyrics.source}</span> : null}
      </div>
      <div ref={box} className="relative min-h-0 flex-1 overflow-y-auto pr-2 [mask-image:linear-gradient(transparent,black_12%,black_88%,transparent)]">
        {lyricsLoading ? (
          <div className="flex h-full items-center justify-center text-white/40">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : synced.length ? (
          <div className="py-[40%]">
            {synced.map((l, i) => (
              <motion.button
                key={i}
                data-i={i}
                onClick={() => seek(l.t)}
                animate={{ opacity: i === idx ? 1 : Math.abs(i - idx) <= 2 ? 0.5 : 0.28, scale: i === idx ? 1.04 : 1, x: i === idx ? 6 : 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 26 }}
                className="block w-full origin-left py-1.5 text-left font-display text-[22px] font-bold leading-snug text-white"
                style={i === idx ? { textShadow: `0 0 24px ${palette.a}, 0 0 2px #fff` } : undefined}
              >
                {l.text || "♪"}
              </motion.button>
            ))}
          </div>
        ) : lyrics?.instrumental ? (
          <div className="flex h-full items-center justify-center font-display text-xl text-white/50">♪ {L("Utwór instrumentalny", "Instrumental")} ♪</div>
        ) : lyrics?.plain ? (
          <pre className="whitespace-pre-wrap py-6 font-sans text-[16px] font-semibold leading-relaxed text-white/80">{lyrics.plain}</pre>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-white/50">
            <Mic2 className="h-8 w-8 opacity-40" />
            <div className="text-sm">{L("Brak tekstu w bazie LRCLIB", "No lyrics found on LRCLIB")}</div>
            {lyrics?.url && (
              <Button size="sm" variant="ghost" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => api.openUrl(lyrics.url!)}>
                {L("Otwórz tekst na Genius", "Open lyrics on Genius")}
              </Button>
            )}
          </div>
        )}
      </div>
      {lyrics?.url && (synced.length > 0 || lyrics.plain) && (
        <button onClick={() => api.openUrl(lyrics.url!)} className="mt-2 self-start text-[11px] text-white/35 hover:text-white/70">
          Genius ↗
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Now playing (immersive)
// ---------------------------------------------------------------------------

const VIZ_MODES: { id: VizMode; label: () => string }[] = [
  { id: "ring", label: () => L("Pierścień", "Ring") },
  { id: "bars", label: () => L("Słupki", "Bars") },
  { id: "wave", label: () => L("Fale", "Waves") },
  { id: "galaxy", label: () => L("Galaktyka", "Galaxy") },
];

function AnimatedBackdrop({ image }: { image: string | null }) {
  const { palette, playback } = useMusic();
  const { perf } = useApp();
  const blobs = useRef<(HTMLDivElement | null)[]>([]);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    let raf = 0;
    let bass = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      let low = 0;
      for (let i = 0; i < 6; i++) low += audio.bands[i];
      bass = bass * 0.8 + (playback?.isPlaying ? low / 6 : 0) * 0.2;
      blobs.current.forEach((b, i) => {
        if (!b) return;
        const ph = t / (5200 + i * 1700) + i * 2;
        b.style.transform = `translate(${Math.sin(ph) * 18}%, ${Math.cos(ph * 1.3) * 14}%) scale(${1 + bass * (0.35 + i * 0.1)})`;
      });
      if (imgRef.current) imgRef.current.style.transform = `scale(${1.25 + bass * 0.06})`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playback?.isPlaying]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {image && !perf && <img ref={imgRef} src={image} className="absolute inset-0 h-full w-full object-cover opacity-45 transition-[transform] duration-100" style={{ filter: "blur(70px) saturate(1.6)" }} />}
      {[palette.a, palette.b, palette.c].map((c, i) => (
        <div
          key={i}
          ref={(el) => (blobs.current[i] = el)}
          className="absolute h-[70%] w-[60%] rounded-full opacity-40 mix-blend-screen transition-[background] duration-1000"
          style={{ left: ["-10%", "45%", "15%"][i], top: ["-15%", "35%", "55%"][i], background: `radial-gradient(circle, ${c} 0%, transparent 65%)` }}
        />
      ))}
      <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/20 to-black/70" />
    </div>
  );
}

function NowPlaying() {
  const { playback, palette, error, control, engine } = useMusic();
  const [mode, setMode] = useState<VizMode>(() => (localStorage.getItem("focus.viz") as VizMode) || "ring");
  const [showLyrics, setShowLyrics] = useState(() => localStorage.getItem("focus.lyrics") !== "0");
  const coverRef = useRef<HTMLDivElement>(null);
  const t = playback?.track;
  const cover = pickImage(t?.album.images, 500);

  useEffect(() => {
    let raf = 0;
    let s = 1;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      let low = 0;
      for (let i = 0; i < 5; i++) low += audio.bands[i];
      s = s * 0.7 + (1 + (playback?.isPlaying ? low / 5 : 0) * 0.07) * 0.3;
      if (coverRef.current) coverRef.current.style.transform = `scale(${s})`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playback?.isPlaying]);

  if (!t) {
    return (
      <div className="relative flex h-full flex-col items-center justify-center gap-4 text-center">
        <AnimatedBackdrop image={null} />
        <Disc3 className="relative h-16 w-16 animate-spin text-white/30 [animation-duration:6s]" />
        <div className="relative font-display text-xl font-bold text-white">{engine ? L("Uruchamiam odtwarzanie…", "Starting playback…") : L("Nic teraz nie gra", "Nothing playing")}</div>
        <div className="relative max-w-sm text-sm text-white/50">
          {engine
            ? L("Focus włącza silnik Spotify w tle — to zajmuje kilka sekund tylko za pierwszym razem.", "Focus is starting the Spotify engine in the background — only takes a few seconds the first time.")
            : L("Wybierz playlistę z biblioteki albo wciśnij Graj, żeby wznowić ostatnią muzykę.", "Pick a playlist from your library or press Play to resume your last music.")}
        </div>
        <motion.button whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.92 }} disabled={!!engine} onClick={() => control("toggle")} className="relative flex h-12 items-center gap-2 rounded-full bg-[#1ed760] px-6 font-semibold text-black shadow-[0_8px_30px_-6px_#1ed760] disabled:opacity-60">
          {engine ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5 fill-current" />}
          {L("Graj", "Play")}
        </motion.button>
        {error && !/urządzeni|device/i.test(error) && <div className="relative max-w-sm text-xs text-rose-300/80">{error}</div>}
      </div>
    );
  }

  return (
    <div className="relative h-full overflow-hidden">
      <AnimatedBackdrop image={cover} />
      <div className="absolute inset-0">
        <Visualizer mode={mode} palette={palette} playing={playback!.isPlaying} hole={0.2} className={cx("h-full w-full", showLyrics ? "translate-x-[-18%]" : "")} />
      </div>
      <div className={cx("relative grid h-full gap-8 px-10 py-8", showLyrics ? "grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]" : "grid-cols-1")}>
        <div className="flex min-h-0 flex-col items-center justify-center">
          <motion.div key={t.id} initial={{ opacity: 0, scale: 0.85, rotate: -4 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 200, damping: 18 }} className="relative">
            <div ref={coverRef} className="relative">
              <div className="absolute -inset-6 rounded-[36px] opacity-70 blur-2xl" style={{ background: `conic-gradient(from 0deg, ${palette.a}, ${palette.b}, ${palette.c}, ${palette.a})`, animation: "spin 10s linear infinite" }} />
              {cover && <img src={cover} className="relative h-[min(34vh,300px)] w-[min(34vh,300px)] rounded-[28px] object-cover shadow-[0_30px_80px_-20px_rgba(0,0,0,.9)]" />}
            </div>
          </motion.div>
          <motion.div key={t.id + "t"} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="mt-7 w-full max-w-xl text-center">
            <div className="truncate font-display text-[28px] font-bold text-white drop-shadow-[0_2px_12px_rgba(0,0,0,.6)]">{t.name}</div>
            <div className="mt-1 truncate text-[15px] text-white/65">
              {t.artists.map((a) => a.name).join(", ")} <span className="text-white/35">· {t.album.name}</span>
            </div>
          </motion.div>
          <div className="mt-6 w-full max-w-xl">
            <SeekBar duration={t.duration_ms} accent={[palette.a, palette.b]} />
          </div>
          <div className="mt-4">
            <Controls size="lg" />
          </div>
          <div className="mt-6 flex w-full max-w-xl items-center justify-between">
            <div className="flex rounded-full border border-white/10 bg-black/30 p-1 backdrop-blur">
              {VIZ_MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setMode(m.id);
                    localStorage.setItem("focus.viz", m.id);
                  }}
                  className={cx("relative rounded-full px-3 py-1 text-[11.5px] font-medium transition-colors", mode === m.id ? "text-black" : "text-white/60 hover:text-white")}
                >
                  {mode === m.id && <motion.span layoutId="viz-pill" className="absolute inset-0 rounded-full bg-white" />}
                  <span className="relative">{m.label()}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  setShowLyrics(!showLyrics);
                  localStorage.setItem("focus.lyrics", showLyrics ? "0" : "1");
                }}
                className={cx("grid h-8 w-8 place-items-center rounded-full transition-colors", showLyrics ? "bg-white text-black" : "text-white/60 hover:text-white")}
                title={L("Tekst", "Lyrics")}
              >
                <Mic2 className="h-4 w-4" />
              </button>
              <VolumeControl />
            </div>
          </div>
          {playback?.device && <div className="mt-3 text-[11px] text-white/35">{L("Gra na", "Playing on")}: {playback.device.name}</div>}
        </div>
        {showLyrics && (
          <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} className="min-h-0 rounded-3xl border border-white/10 bg-black/35 p-5 backdrop-blur-xl">
            <LyricsPanel />
          </motion.div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Collections & search
// ---------------------------------------------------------------------------

function TrackRow({ t, i, onPlay }: { t: SpTrack; i: number; onPlay: () => void }) {
  const { playback, palette } = useMusic();
  const current = playback?.track?.id === t.id;
  return (
    <motion.button
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i, 20) * 0.015 }}
      onDoubleClick={onPlay}
      onClick={onPlay}
      className={cx("group grid w-full grid-cols-[36px_minmax(0,1fr)_minmax(0,0.7fr)_56px] items-center gap-3 rounded-xl px-3 py-1.5 text-left transition-colors", current ? "bg-white/[0.08]" : "hover:bg-white/[0.05]")}
    >
      <span className="grid place-items-center text-[12px] text-white/40">
        {current ? <MiniBars playing={!!playback?.isPlaying} color={palette.a} className="h-4 w-5" /> : (
          <>
            <span className="group-hover:hidden">{i + 1}</span>
            <Play className="hidden h-3.5 w-3.5 fill-white text-white group-hover:block" />
          </>
        )}
      </span>
      <span className="flex min-w-0 items-center gap-3">
        {pickImage(t.album?.images, 40) && <img src={pickImage(t.album.images, 40)!} className="h-9 w-9 rounded-md object-cover" />}
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] font-medium" style={current ? { color: palette.a } : { color: "#fff" }}>
            {t.name}
          </span>
          <span className="block truncate text-[12px] text-white/50">
            {t.explicit && <span className="mr-1 rounded bg-white/20 px-1 text-[9px] font-bold text-white/80">E</span>}
            {t.artists.map((a) => a.name).join(", ")}
          </span>
        </span>
      </span>
      <span className="truncate text-[12.5px] text-white/45">{t.album?.name}</span>
      <span className="text-right font-mono text-[12px] text-white/40">{fmtMs(t.duration_ms)}</span>
    </motion.button>
  );
}

function CollectionView({ c, loading, error }: { c: Collection | null; loading: boolean; error: string | null }) {
  const { playContext, playUris, palette } = useMusic();
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-white/40" />
      </div>
    );
  }
  if (error) return <div className="p-8 text-sm text-rose-300">{error}</div>;
  if (!c) return null;
  const playAll = () => (c.contextUri ? playContext(c.contextUri) : playUris(c.tracks.map((t) => t.uri)));
  const playAt = (t: SpTrack, i: number) => (c.contextUri ? playContext(c.contextUri, { position: i }) : playUris(c.tracks.map((x) => x.uri), t.uri));
  return (
    <div className="h-full overflow-y-auto">
      <div className="relative overflow-hidden px-8 pb-6 pt-8">
        <div className="pointer-events-none absolute inset-0 opacity-50" style={{ background: `linear-gradient(180deg, ${palette.a}55, transparent)` }} />
        <div className="relative flex items-end gap-6">
          <div className="grid h-40 w-40 shrink-0 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-neon-purple to-neon-cyan shadow-2xl">
            {c.image ? <img src={c.image} className="h-full w-full object-cover" /> : <Heart className="h-14 w-14 fill-white text-white" />}
          </div>
          <div className="min-w-0">
            <div className="truncate font-display text-[34px] font-bold leading-tight text-white">{c.title}</div>
            <div className="mt-1 text-[13px] text-white/55">{c.subtitle}</div>
            <motion.button whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.92 }} onClick={playAll} className="mt-4 grid h-12 w-12 place-items-center rounded-full bg-[#1ed760] text-black shadow-[0_8px_30px_-6px_#1ed760]">
              <Play className="h-5 w-5 translate-x-0.5 fill-current" />
            </motion.button>
          </div>
        </div>
      </div>
      <div className="px-5 pb-28">
        {c.note && <div className="mx-3 mb-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[12px] text-white/55">{c.note}</div>}
        {c.tracks.map((t, i) => (
          <TrackRow key={t.id + i} t={t} i={i} onPlay={() => playAt(t, i)} />
        ))}
      </div>
    </div>
  );
}

function SearchView({ open }: { open: (p: Page) => void }) {
  const { playUris } = useMusic();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ tracks: SpTrack[]; albums: any[]; playlists: any[] } | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!q.trim()) {
      setRes(null);
      return;
    }
    const id = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await spotifyApi.call("GET", `/v1/search?type=track,album,playlist&limit=10&q=${encodeURIComponent(q.trim())}`);
        setRes({ tracks: r?.tracks?.items?.filter(Boolean) ?? [], albums: r?.albums?.items?.filter(Boolean) ?? [], playlists: r?.playlists?.items?.filter(Boolean) ?? [] });
      } catch {
        setRes(null);
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => clearTimeout(id);
  }, [q]);
  return (
    <div className="h-full overflow-y-auto px-8 pb-28 pt-8">
      <div className="relative max-w-xl">
        <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("Czego chcesz posłuchać?", "What do you want to listen to?")} className="h-12 w-full rounded-full border border-white/10 bg-white/[0.06] pl-11 pr-4 text-[14px] text-white outline-none placeholder:text-white/35 focus:border-white/30" />
        {loading && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-white/40" />}
      </div>
      {res && (
        <div className="mt-6 space-y-8">
          {res.tracks.length > 0 && (
            <section>
              <h3 className="mb-2 font-display text-lg font-bold text-white">{L("Utwory", "Songs")}</h3>
              {res.tracks.map((t, i) => (
                <TrackRow key={t.id} t={t} i={i} onPlay={() => playUris(res.tracks.map((x) => x.uri), t.uri)} />
              ))}
            </section>
          )}
          {[
            { title: L("Albumy", "Albums"), items: res.albums, kind: "album" as const },
            { title: L("Playlisty", "Playlists"), items: res.playlists, kind: "playlist" as const },
          ].map((g) =>
            g.items.length ? (
              <section key={g.kind}>
                <h3 className="mb-3 font-display text-lg font-bold text-white">{g.title}</h3>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4">
                  {g.items.map((x: any) => (
                    <motion.button key={x.id} whileHover={{ y: -4 }} onClick={() => open({ kind: g.kind, id: x.id, name: x.name })} className="rounded-2xl bg-white/[0.04] p-3 text-left transition-colors hover:bg-white/[0.08]">
                      <img src={pickImage(x.images, 200) ?? ""} className="aspect-square w-full rounded-xl bg-white/5 object-cover" />
                      <div className="mt-2 truncate text-[13px] font-semibold text-white">{x.name}</div>
                      <div className="truncate text-[11.5px] text-white/45">{g.kind === "album" ? x.artists?.map((a: any) => a.name).join(", ") : x.owner?.display_name}</div>
                    </motion.button>
                  ))}
                </div>
              </section>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

function PlayerBar({ onOpen }: { onOpen: () => void }) {
  const { playback, palette } = useMusic();
  const t = playback?.track;
  if (!t) return null;
  return (
    <motion.div initial={{ y: 80 }} animate={{ y: 0 }} className="absolute inset-x-4 bottom-4 z-20 grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] items-center gap-4 rounded-2xl border border-white/10 bg-black/70 px-4 py-2.5 shadow-2xl backdrop-blur-xl">
      <button onClick={onOpen} className="flex min-w-0 items-center gap-3 text-left">
        <img src={pickImage(t.album.images, 64) ?? ""} className="h-11 w-11 rounded-lg object-cover" style={{ boxShadow: `0 0 20px -4px ${palette.a}` }} />
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold text-white">{t.name}</div>
          <div className="truncate text-[11.5px] text-white/50">{t.artists.map((a) => a.name).join(", ")}</div>
        </div>
      </button>
      <div>
        <Controls />
        <SeekBar duration={t.duration_ms} accent={[palette.a, palette.b]} />
      </div>
      <div className="flex justify-end">
        <VolumeControl />
      </div>
    </motion.div>
  );
}

function NavItem({ active, icon, label, onClick, image }: { active: boolean; icon?: React.ReactNode; label: string; onClick: () => void; image?: string | null }) {
  return (
    <button onClick={onClick} className={cx("relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors", active ? "text-white" : "text-white/55 hover:bg-white/[0.04] hover:text-white")}>
      {active && <motion.span layoutId="music-nav" className="absolute inset-0 rounded-xl bg-white/[0.08]" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
      <span className="relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/[0.06]">{image ? <img src={image} className="h-full w-full object-cover" /> : icon}</span>
      <span className="relative truncate font-medium">{label}</span>
    </button>
  );
}

export function MusicShell() {
  const { status } = useMusic();
  const [page, setPage] = useState<Page>({ kind: "now" });
  const ready = !!status?.loggedIn;
  if (!status) return null;
  if (!ready) return <Setup />;
  return <Library page={page} setPage={setPage} />;
}

function Library({ page, setPage }: { page: Page; setPage: (p: Page) => void }) {
  const { playlists, albums, me } = useLibrary();
  const { refreshStatus } = useMusic();
  const coll = useCollection(page, me?.id ?? null, playlists);
  const is = useCallback((p: Page) => JSON.stringify(p) === JSON.stringify(page), [page]);
  const fixed = useMemo(
    () => [
      { p: { kind: "now" } as Page, icon: <Sparkles className="h-4 w-4" />, label: L("Teraz gra", "Now playing") },
      { p: { kind: "search" } as Page, icon: <Search className="h-4 w-4" />, label: L("Szukaj", "Search") },
      { p: { kind: "liked" } as Page, icon: <Heart className="h-4 w-4 fill-current text-fuchsia-300" />, label: L("Polubione", "Liked Songs") },
      { p: { kind: "recent" } as Page, icon: <Clock className="h-4 w-4" />, label: L("Ostatnio grane", "Recently played") },
    ],
    [],
  );
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-64 shrink-0 flex-col border-r border-white/[0.06] bg-black/20 px-3 pb-3 pt-4">
        <div className="mb-3 flex items-center gap-2 px-2">
          {me?.images?.[0]?.url ? <img src={me.images[0].url} className="h-7 w-7 rounded-full" /> : <SpotifyGlyph className="h-6 w-6 text-[#1ed760]" />}
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{me?.display_name ?? "Spotify"}</span>
          <button
            title={L("Wyloguj ze Spotify", "Log out of Spotify")}
            onClick={async () => {
              await spotifyApi.logout();
              refreshStatus();
            }}
            className="text-white/35 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="space-y-0.5">
          {fixed.map((f) => (
            <NavItem key={f.label} active={is(f.p)} icon={f.icon} label={f.label} onClick={() => setPage(f.p)} />
          ))}
        </div>
        <div className="mb-1 mt-4 flex items-center gap-2 px-2 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-white/35">
          <ListMusic className="h-3.5 w-3.5" /> {L("Biblioteka", "Library")}
        </div>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
          {playlists.map((p) => (
            <NavItem key={p.id} active={is({ kind: "playlist", id: p.id, name: p.name })} image={pickImage(p.images ?? undefined, 60)} icon={<Music2 className="h-4 w-4" />} label={p.name} onClick={() => setPage({ kind: "playlist", id: p.id, name: p.name })} />
          ))}
          {albums.map((a) => (
            <NavItem key={a.id} active={is({ kind: "album", id: a.id, name: a.name })} image={pickImage(a.images, 60)} icon={<Disc3 className="h-4 w-4" />} label={a.name} onClick={() => setPage({ kind: "album", id: a.id, name: a.name })} />
          ))}
          {!playlists.length && !albums.length && <div className="px-2 py-3 text-[12px] text-white/35">{L("Ładuję bibliotekę…", "Loading library…")}</div>}
        </div>
      </aside>
      <main className="relative min-w-0 flex-1 overflow-hidden">
        <motion.div key={JSON.stringify(page)} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
          {page.kind === "now" ? <NowPlaying /> : page.kind === "search" ? <SearchView open={setPage} /> : <CollectionView c={coll.data} loading={coll.loading} error={coll.error} />}
        </motion.div>
        {page.kind !== "now" && <PlayerBar onOpen={() => setPage({ kind: "now" })} />}
      </main>
    </div>
  );
}

