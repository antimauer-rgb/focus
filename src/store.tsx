import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, errMsg, type Profile, type Progress, type RemoteServer, type ServerMeta, type Settings, type StatusInfo } from "./lib/api";
import { L, setLang } from "./lib/i18n";
import { configureSound, play } from "./hooks/useSound";

export type Section = "servers" | "launcher" | "music";
export type View = "server" | "engines" | "custom" | "files" | "backups" | "sftp" | "schedules";

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  message: string;
}

interface Ctx {
  ready: boolean;
  profile: Profile | null;
  setProfile: (p: Profile | null) => void;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  servers: ServerMeta[];
  refreshServers: () => Promise<ServerMeta[]>;
  active: ServerMeta | null;
  setActive: (name: string | null) => void;
  statuses: Record<string, StatusInfo>;
  statusOf: (name?: string | null) => StatusInfo["status"];
  progress: Record<string, Progress>;
  toast: (message: string, kind?: Toast["kind"]) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  totalRamMb: number;
  focusRoot: string;
  view: View;
  setView: (v: View) => void;
  section: Section;
  setSection: (s: Section) => void;
  drawerOpen: boolean;
  setDrawerOpen: (b: boolean) => void;
  wizardOpen: boolean;
  setWizardOpen: (b: boolean) => void;
  perf: boolean;
  remotes: RemoteServer[];
  refreshRemotes: () => Promise<RemoteServer[]>;
  activeRemote: RemoteServer | null;
  setActiveRemote: (id: string | null) => void;
}

const defaultSettings: Settings = {
  javaPath: null, ramMb: 3072, aikarFlags: true, jvmArgs: "", autoEula: true, sounds: true, volume: 0.5, blur: 24, glow: true, minimizeToTray: false,
  language: "pl", performanceMode: true, clientRamMb: 2048, perfAutoSet: true, curseforgeKey: "", spotifyClientId: "", spotifyHandoffMs: 3000,
};

const AppCtx = createContext<Ctx>(null!);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [servers, setServers] = useState<ServerMeta[]>([]);
  const [activeName, setActiveName] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, StatusInfo>>({});
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [totalRamMb, setTotalRam] = useState(8192);
  const [focusRoot, setFocusRoot] = useState("");
  const [view, setView] = useState<View>("server");
  const [section, setSectionState] = useState<Section>(() => {
    const v = localStorage.getItem("focus.section");
    return v === "launcher" || v === "music" ? v : "servers";
  });
  const setSection = useCallback((s: Section) => {
    localStorage.setItem("focus.section", s);
    setSectionState(s);
  }, []);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [remotes, setRemotes] = useState<RemoteServer[]>([]);
  const [activeRemoteId, setActiveRemoteId] = useState<string | null>(null);
  const toastId = useRef(0);
  const progressThrottle = useRef<Record<string, number>>({});

  const toast = useCallback((message: string, kind: Toast["kind"] = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-4), { id, kind, message }]);
    if (kind === "error") play("error");
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3200);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  useEffect(() => {
    let alive = true;
    // Never leave the user on a blank screen: unblock the UI even if the backend is slow.
    const failsafe = setTimeout(() => alive && setReady(true), 4000);
    (async () => {
      try {
        const b = await api.bootstrap();
        setLang(b.settings.language ?? "pl");
        setSettings(b.settings);
        configureSound({ enabled: b.settings.sounds, volume: b.settings.volume });
        setServers(b.servers);
        setActiveName(b.activeServer ?? b.servers[0]?.name ?? null);
        setTotalRam(b.totalRamMb);
        setFocusRoot(b.focusRoot);
        const [st, auto] = await Promise.all([api.allStatuses().catch(() => []), api.autoLogin().catch(() => null)]);
        setStatuses(Object.fromEntries(st.map((s) => [s.server, s])));
        if (auto) setProfile(auto);
        api.remoteList().then(setRemotes).catch(() => {});
      } catch (e) {
        console.error(e);
      } finally {
        clearTimeout(failsafe);
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
      clearTimeout(failsafe);
    };
  }, []);

  useEffect(() => {
    const unsubs = [
      listen<StatusInfo>("server-status", (e) => {
        setStatuses((s) => {
          const prev = s[e.payload.server]?.status;
          if (prev !== "ONLINE" && e.payload.status === "ONLINE") play("online");
          return { ...s, [e.payload.server]: e.payload };
        });
      }),
      listen<Progress>("download-progress", (e) => {
        // Throttle UI updates to ~6/s per download (keeps weak PCs smooth).
        const now = performance.now();
        const last = progressThrottle.current[e.payload.id] ?? 0;
        if (!e.payload.done && now - last < 160) return;
        progressThrottle.current[e.payload.id] = now;
        setProgress((p) => ({ ...p, [e.payload.id]: e.payload }));
        if (e.payload.done && !e.payload.error) play("chime");
      }),
      listen<{ kind: Toast["kind"]; message: string }>("toast", (e) => toast(e.payload.message, e.payload.kind)),
      listen<{ server: string; kind: string; error: string | null }>("schedule-fired", (e) => {
        if (e.payload.error) toast(`${L("Harmonogram", "Schedule")} (${e.payload.kind}): ${e.payload.error}`, "error");
        else toast(`${L("Wykonano zadanie", "Ran scheduled task")}: ${e.payload.kind} · ${e.payload.server}`, "info");
      }),
    ];
    return () => unsubs.forEach((u) => u.then((f) => f()));
  }, [toast]);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = { ...settings, ...patch };
      if (patch.language) setLang(patch.language);
      setSettings(next);
      configureSound({ enabled: next.sounds, volume: next.volume });
      try {
        setSettings(await api.saveSettings(next));
      } catch (e) {
        toast(errMsg(e), "error");
      }
    },
    [settings, toast],
  );

  const refreshServers = useCallback(async () => {
    const s = await api.listServers();
    setServers(s);
    return s;
  }, []);

  const refreshRemotes = useCallback(async () => {
    const r = await api.remoteList();
    setRemotes(r);
    return r;
  }, []);

  const setActive = useCallback((name: string | null) => {
    setActiveRemoteId(null);
    setActiveName(name);
    api.setActiveServer(name).catch(() => {});
  }, []);

  const activeRemote = useMemo(() => remotes.find((r) => r.id === activeRemoteId) ?? null, [remotes, activeRemoteId]);
  const active = useMemo(() => servers.find((s) => s.name === activeName) ?? null, [servers, activeName]);
  const statusOf = useCallback((name?: string | null) => (name && statuses[name]?.status) || "OFFLINE", [statuses]);

  const value: Ctx = {
    ready, profile, setProfile, settings, updateSettings, servers, refreshServers, active, setActive, statuses, statusOf,
    progress, toast, toasts, dismissToast, totalRamMb, focusRoot, view, setView, section, setSection, drawerOpen, setDrawerOpen, wizardOpen, setWizardOpen,
    perf: settings.performanceMode,
    remotes, refreshRemotes, activeRemote, setActiveRemote: setActiveRemoteId,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
