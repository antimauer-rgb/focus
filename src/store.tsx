import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, errMsg, type Profile, type Progress, type ServerMeta, type Settings, type StatusInfo } from "./lib/api";
import { configureSound, play } from "./hooks/useSound";

export type View = "server" | "engines" | "files" | "backups" | "sftp" | "schedules";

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
  drawerOpen: boolean;
  setDrawerOpen: (b: boolean) => void;
  wizardOpen: boolean;
  setWizardOpen: (b: boolean) => void;
}

const defaultSettings: Settings = {
  javaPath: null, ramMb: 4096, aikarFlags: true, jvmArgs: "", autoEula: true, sounds: true, volume: 0.5, blur: 40, glow: true, minimizeToTray: false,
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const toastId = useRef(0);

  const toast = useCallback((message: string, kind: Toast["kind"] = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-4), { id, kind, message }]);
    if (kind === "error") play("error");
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3200);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  useEffect(() => {
    (async () => {
      try {
        const b = await api.bootstrap();
        setSettings(b.settings);
        configureSound({ enabled: b.settings.sounds, volume: b.settings.volume });
        setServers(b.servers);
        setActiveName(b.activeServer ?? b.servers[0]?.name ?? null);
        setTotalRam(b.totalRamMb);
        setFocusRoot(b.focusRoot);
        const st = await api.allStatuses();
        setStatuses(Object.fromEntries(st.map((s) => [s.server, s])));
      } catch (e) {
        console.error(e);
      } finally {
        setReady(true);
      }
    })();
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
        setProgress((p) => ({ ...p, [e.payload.id]: e.payload }));
        if (e.payload.done && !e.payload.error) play("chime");
      }),
      listen<{ kind: Toast["kind"]; message: string }>("toast", (e) => toast(e.payload.message, e.payload.kind)),
      listen<{ server: string; kind: string; error: string | null }>("schedule-fired", (e) => {
        if (e.payload.error) toast(`Schedule (${e.payload.kind}) failed: ${e.payload.error}`, "error");
        else toast(`Scheduled ${e.payload.kind} ran on ${e.payload.server}`, "info");
      }),
    ];
    return () => unsubs.forEach((u) => u.then((f) => f()));
  }, [toast]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    configureSound({ enabled: next.sounds, volume: next.volume });
    try {
      setSettings(await api.saveSettings(next));
    } catch (e) {
      toast(errMsg(e), "error");
    }
  }, [settings, toast]);

  const refreshServers = useCallback(async () => {
    const s = await api.listServers();
    setServers(s);
    return s;
  }, []);

  const setActive = useCallback((name: string | null) => {
    setActiveName(name);
    api.setActiveServer(name).catch(() => {});
  }, []);

  const active = useMemo(() => servers.find((s) => s.name === activeName) ?? null, [servers, activeName]);
  const statusOf = useCallback((name?: string | null) => (name && statuses[name]?.status) || "OFFLINE", [statuses]);

  const value: Ctx = {
    ready, profile, setProfile, settings, updateSettings, servers, refreshServers, active, setActive, statuses, statusOf,
    progress, toast, toasts, dismissToast, totalRamMb, focusRoot, view, setView, drawerOpen, setDrawerOpen, wizardOpen, setWizardOpen,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
