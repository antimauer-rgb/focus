import { listen } from "@tauri-apps/api/event";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { errMsg, spotifyApi, type Lyrics, type SpotifyStatus } from "../lib/api";
import { useApp } from "../store";

export interface SpImage {
  url: string;
  width?: number | null;
}
export interface SpTrack {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  explicit?: boolean;
  artists: { id: string; name: string }[];
  album: { id: string; name: string; uri?: string; images: SpImage[] };
}
export interface Playback {
  isPlaying: boolean;
  progress: number;
  /** performance.now() when `progress` was sampled — used to interpolate smoothly */
  at: number;
  shuffle: boolean;
  repeat: "off" | "context" | "track";
  volume: number;
  device: { id: string; name: string; type: string } | null;
  contextUri: string | null;
  track: SpTrack | null;
}

export interface Palette {
  a: string;
  b: string;
  c: string;
}
const DEFAULT_PALETTE: Palette = { a: "#a855f7", b: "#38bdf8", c: "#e879f9" };

export const pickImage = (imgs: SpImage[] | undefined, min = 0) => {
  if (!imgs?.length) return null;
  const sorted = [...imgs].sort((x, y) => (x.width ?? 0) - (y.width ?? 0));
  return (sorted.find((i) => (i.width ?? 640) >= min) ?? sorted[sorted.length - 1]).url;
};

/** Shared live audio data (updated ~60×/s outside React, read by canvases in rAF). */
export const audio = { bands: new Float32Array(64), energy: 0, live: false, lastEvent: 0 };

interface MusicCtx {
  status: SpotifyStatus | null;
  refreshStatus: () => Promise<void>;
  playback: Playback | null;
  palette: Palette;
  lyrics: Lyrics | null;
  lyricsLoading: boolean;
  error: string | null;
  refresh: () => void;
  progressNow: () => number;
  control: (action: "toggle" | "next" | "previous" | "shuffle" | "repeat", value?: unknown) => Promise<void>;
  seek: (ms: number) => Promise<void>;
  setVolume: (v: number) => Promise<void>;
  playContext: (contextUri: string, offset?: { uri?: string; position?: number }) => Promise<void>;
  playUris: (uris: string[], offsetUri?: string) => Promise<void>;
  handoffPulse: number;
}

const Ctx = createContext<MusicCtx | null>(null);

function toPlayback(p: any): Playback | null {
  if (!p || !p.item) return null;
  return {
    isPlaying: !!p.is_playing,
    progress: p.progress_ms ?? 0,
    at: performance.now(),
    shuffle: !!p.shuffle_state,
    repeat: p.repeat_state ?? "off",
    volume: p.device?.volume_percent ?? 50,
    device: p.device ? { id: p.device.id, name: p.device.name, type: p.device.type } : null,
    contextUri: p.context?.uri ?? null,
    track: p.item.type === "track" ? (p.item as SpTrack) : null,
  };
}

async function extractPalette(url: string): Promise<Palette> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 24;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0, 24, 24);
        const d = ctx.getImageData(0, 0, 24, 24).data;
        // bucket by hue, weight by saturation*value so we get vivid colours, not greys
        const buckets: { w: number; r: number; g: number; b: number }[] = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
        for (let i = 0; i < d.length; i += 4) {
          const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          const s = max === 0 ? 0 : (max - min) / max;
          const v = max / 255;
          let h = 0;
          if (max !== min) {
            if (max === r) h = ((g - b) / (max - min)) % 6;
            else if (max === g) h = (b - r) / (max - min) + 2;
            else h = (r - g) / (max - min) + 4;
          }
          h = (h * 60 + 360) % 360;
          const w = s * s * v + 0.02;
          const k = Math.floor(h / 30) % 12;
          buckets[k].w += w;
          buckets[k].r += r * w;
          buckets[k].g += g * w;
          buckets[k].b += b * w;
        }
        const top = buckets.filter((x) => x.w > 0).sort((x, y) => y.w - x.w).slice(0, 3);
        const hex = (x: { w: number; r: number; g: number; b: number }) => {
          // brighten so colours glow on the dark UI
          let [r, g, b] = [x.r / x.w, x.g / x.w, x.b / x.w];
          const m = Math.max(r, g, b, 1);
          const boost = Math.min(2.2, 235 / m);
          [r, g, b] = [r * boost, g * boost, b * boost];
          return "#" + [r, g, b].map((v) => Math.round(Math.min(255, v)).toString(16).padStart(2, "0")).join("");
        };
        if (!top.length) return resolve(DEFAULT_PALETTE);
        resolve({ a: hex(top[0]), b: hex(top[1] ?? top[0]), c: hex(top[2] ?? top[1] ?? top[0]) });
      } catch {
        resolve(DEFAULT_PALETTE);
      }
    };
    img.onerror = () => resolve(DEFAULT_PALETTE);
    img.src = url;
  });
}

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const { toast, section } = useApp();
  const [status, setStatus] = useState<SpotifyStatus | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [palette, setPalette] = useState<Palette>(DEFAULT_PALETTE);
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handoffPulse, setHandoffPulse] = useState(0);
  const pbRef = useRef<Playback | null>(null);
  pbRef.current = playback;
  const trackId = playback?.track?.id;

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await spotifyApi.status());
    } catch {
      /* ignore */
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const p = await spotifyApi.call("GET", "/v1/me/player?additional_types=track");
      setPlayback(toPlayback(p));
      setError(null);
    } catch (e) {
      const m = errMsg(e);
      setError(m);
      if (/zaloguj|log in|Nie zalogowano|Not logged/i.test(m)) refreshStatus();
    }
  }, [refreshStatus]);

  useEffect(() => {
    refreshStatus();
    const un = listen<boolean>("spotify-auth", () => refreshStatus());
    const un2 = listen("spotify-changed", () => setTimeout(refresh, 250));
    const un3 = listen("spotify-handoff", () => {
      setHandoffPulse((x) => x + 1);
      setTimeout(refresh, 300);
    });
    return () => {
      un.then((f) => f());
      un2.then((f) => f());
      un3.then((f) => f());
    };
  }, [refresh, refreshStatus]);

  // Poll: faster while the music tab is open, slower in the background.
  useEffect(() => {
    if (!status?.loggedIn) return;
    refresh();
    const ms = section === "music" ? 2000 : 4000;
    const t = setInterval(() => {
      if (!document.hidden) refresh();
    }, ms);
    return () => clearInterval(t);
  }, [status?.loggedIn, section, refresh]);

  // Live spectrum from the backend (WASAPI loopback).
  useEffect(() => {
    if (!status?.loggedIn) return;
    spotifyApi.vizStart().catch(() => {});
    const un = listen<[number[], number]>("audio-spectrum", (e) => {
      const [bands, energy] = e.payload;
      for (let i = 0; i < Math.min(64, bands.length); i++) audio.bands[i] = bands[i];
      audio.energy = energy;
      audio.lastEvent = performance.now();
      audio.live = energy > 0.0005 || bands.some((b) => b > 0.02);
    });
    return () => {
      un.then((f) => f());
      spotifyApi.vizStop().catch(() => {});
    };
  }, [status?.loggedIn]);

  // Track change → palette + lyrics.
  useEffect(() => {
    const t = playback?.track;
    if (!t) {
      setLyrics(null);
      return;
    }
    const cover = pickImage(t.album.images, 200);
    if (cover) extractPalette(cover).then(setPalette);
    let cancelled = false;
    setLyricsLoading(true);
    setLyrics(null);
    spotifyApi
      .lyrics(t.artists.map((a) => a.name).join(", "), t.name, t.album.name, t.duration_ms)
      .then((l) => !cancelled && setLyrics(l))
      .catch(() => !cancelled && setLyrics(null))
      .finally(() => !cancelled && setLyricsLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId]);

  const progressNow = useCallback(() => {
    const p = pbRef.current;
    if (!p) return 0;
    const dur = p.track?.duration_ms ?? 0;
    return Math.min(dur || Infinity, p.progress + (p.isPlaying ? performance.now() - p.at : 0));
  }, []);

  const wrap = useCallback(
    async (fn: () => Promise<unknown>, optimistic?: (p: Playback) => Playback) => {
      if (optimistic && pbRef.current) setPlayback(optimistic({ ...pbRef.current, progress: progressNow(), at: performance.now() }));
      try {
        await fn();
      } catch (e) {
        toast(errMsg(e), "error");
      }
      setTimeout(refresh, 350);
    },
    [refresh, toast, progressNow],
  );

  const ensureDevice = useCallback(async (): Promise<string | null> => {
    if (pbRef.current?.device?.id) return null; // an active device exists — no need to target one
    const d = await spotifyApi.call<{ devices: { id: string; type: string; is_active: boolean }[] }>("GET", "/v1/me/player/devices");
    const list = d?.devices ?? [];
    const pick = list.find((x) => x.is_active) ?? list.find((x) => x.type === "Computer") ?? list[0];
    if (!pick) throw new Error("NO_DEVICE");
    return pick.id;
  }, []);

  const control = useCallback<MusicCtx["control"]>(
    async (action, value) => {
      const p = pbRef.current;
      if (action === "toggle") {
        if (!p) {
          // nothing loaded on any device yet: resume on the best available device
          return wrap(async () => {
            const dev = await ensureDevice().catch(() => null);
            await spotifyApi.call("PUT", `/v1/me/player/play${dev ? `?device_id=${dev}` : ""}`);
          });
        }
        return wrap(() => spotifyApi.call("PUT", p.isPlaying ? "/v1/me/player/pause" : "/v1/me/player/play"), (x) => ({ ...x, isPlaying: !x.isPlaying }));
      }
      if (action === "next") return wrap(() => spotifyApi.call("POST", "/v1/me/player/next"));
      if (action === "previous") return wrap(() => spotifyApi.call("POST", "/v1/me/player/previous"));
      if (action === "shuffle") return wrap(() => spotifyApi.call("PUT", `/v1/me/player/shuffle?state=${!p?.shuffle}`), (x) => ({ ...x, shuffle: !x.shuffle }));
      if (action === "repeat") {
        const next = (value as Playback["repeat"]) ?? (p?.repeat === "off" ? "context" : p?.repeat === "context" ? "track" : "off");
        return wrap(() => spotifyApi.call("PUT", `/v1/me/player/repeat?state=${next}`), (x) => ({ ...x, repeat: next }));
      }
    },
    [wrap, ensureDevice],
  );

  const seek = useCallback((ms: number) => wrap(() => spotifyApi.call("PUT", `/v1/me/player/seek?position_ms=${Math.max(0, Math.round(ms))}`), (x) => ({ ...x, progress: ms })), [wrap]);
  const setVolume = useCallback((v: number) => wrap(() => spotifyApi.call("PUT", `/v1/me/player/volume?volume_percent=${Math.round(v)}`), (x) => ({ ...x, volume: v })), [wrap]);

  const startPlay = useCallback(
    async (body: unknown) => {
      try {
        const dev = await ensureDevice();
        await spotifyApi.call("PUT", `/v1/me/player/play${dev ? `?device_id=${dev}` : ""}`, body);
      } catch (e) {
        const m = errMsg(e);
        toast(m === "NO_DEVICE" || /NO_DEVICE/.test(m) ? "Otwórz aplikację Spotify (na PC albo telefonie) — Focus steruje nią jak pilot." : m, "error");
      }
      setTimeout(refresh, 400);
    },
    [ensureDevice, refresh, toast],
  );
  const playContext = useCallback<MusicCtx["playContext"]>((contextUri, offset) => startPlay({ context_uri: contextUri, ...(offset ? { offset } : {}) }), [startPlay]);
  const playUris = useCallback<MusicCtx["playUris"]>((uris, offsetUri) => startPlay({ uris: uris.slice(0, 100), ...(offsetUri ? { offset: { uri: offsetUri } } : {}) }), [startPlay]);

  const value = useMemo<MusicCtx>(
    () => ({ status, refreshStatus, playback, palette, lyrics, lyricsLoading, error, refresh, progressNow, control, seek, setVolume, playContext, playUris, handoffPulse }),
    [status, refreshStatus, playback, palette, lyrics, lyricsLoading, error, refresh, progressNow, control, seek, setVolume, playContext, playUris, handoffPulse],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMusic() {
  const c = useContext(Ctx);
  if (!c) throw new Error("MusicProvider missing");
  return c;
}

export const fmtMs = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Spectrum for drawing: live loopback data, or a synthetic beat when nothing is captured
 *  (e.g. Spotify playing on a phone) so the visuals still dance while music plays. */
export function sampleBands(out: Float32Array, playing: boolean, t: number) {
  const live = audio.live && performance.now() - audio.lastEvent < 400;
  if (live) {
    out.set(audio.bands);
    return audio.energy;
  }
  if (!playing) {
    for (let i = 0; i < out.length; i++) out[i] *= 0.9;
    return 0;
  }
  const beat = Math.pow(Math.max(0, Math.sin(t * 0.0042 * Math.PI)), 6);
  for (let i = 0; i < out.length; i++) {
    const f = i / out.length;
    const v = 0.25 + 0.35 * (1 - f) * beat + 0.18 * Math.sin(t * 0.003 + i * 0.45) * Math.sin(t * 0.0017 + i * 0.13) + 0.12 * Math.sin(t * 0.009 + i);
    out[i] = out[i] * 0.7 + Math.max(0, Math.min(1, v * (1 - f * 0.45))) * 0.3;
  }
  return 0.15 + beat * 0.25;
}
