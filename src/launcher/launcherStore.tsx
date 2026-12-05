import { listen } from "@tauri-apps/api/event";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, errMsg, type ClientState, type Instance, type LauncherSettings, type McLog } from "../lib/api";
import { useApp } from "../store";

export type LauncherPage = "overview" | "content" | "browse" | "worlds" | "files" | "console" | "settings" | "accounts" | "launcher-settings";

interface LCtx {
  instances: Instance[];
  refresh: () => Promise<Instance[]>;
  selected: Instance | null;
  select: (id: string | null) => void;
  page: LauncherPage;
  setPage: (p: LauncherPage) => void;
  settings: LauncherSettings;
  saveSettings: (patch: Partial<LauncherSettings>) => Promise<void>;
  client: ClientState;
  logs: McLog[];
  setLogs: (l: McLog[]) => void;
  modConnected: boolean;
  launch: (inst: Instance, join?: string | null) => Promise<void>;
  newOpen: boolean;
  setNewOpen: (b: boolean) => void;
}

const defaults: LauncherSettings = {
  width: 1280, height: 720, fullscreen: false, jvmArgs: "", afterLaunch: "keep", loadingScreen: true, showSnapshots: false, openConsoleOnLaunch: false, selectedInstance: null,
};
const idle: ClientState = { state: "idle", stage: "", done: 0, total: 0, version: null, error: null, mods: [], shaders: [] };

const Ctx = createContext<LCtx>(null!);
export const useLauncher = () => useContext(Ctx);

export function LauncherProvider({ children }: { children: ReactNode }) {
  const { toast } = useApp();
  const [instances, setInstances] = useState<Instance[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState<LauncherPage>("overview");
  const [settings, setSettings] = useState<LauncherSettings>(defaults);
  const [client, setClient] = useState<ClientState>(idle);
  const [logs, setLogs] = useState<McLog[]>([]);
  const [modConnected, setModConnected] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  const refresh = useCallback(async () => {
    const list = await api.instances();
    setInstances(list);
    return list;
  }, []);

  useEffect(() => {
    Promise.all([refresh(), api.launcherSettings()])
      .then(([list, s]) => {
        setSettings(s);
        setSelectedId((cur) => cur ?? s.selectedInstance ?? list[0]?.id ?? null);
      })
      .catch(() => {});
    api.clientStatus().then(setClient).catch(() => {});
    api.mcConsole().then((c) => {
      setLogs(c.logs);
      setModConnected(c.modConnected);
    }).catch(() => {});
    // Batch console lines (a starting game prints thousands).
    let buf: McLog[] = [];
    const flush = setInterval(() => {
      if (!buf.length) return;
      const chunk = buf;
      buf = [];
      setLogs((prev) => {
        const next = prev.concat(chunk);
        return next.length > 4000 ? next.slice(-3500) : next;
      });
      if (chunk.some((l) => l.line.includes("Focus Client połączony"))) setModConnected(true);
    }, 200);
    const un1 = listen<McLog>("mc-log", (e) => buf.push(e.payload));
    const un2 = listen<ClientState>("client-state", (e) => {
      setClient((prev) => ({
        ...e.payload,
        mods: e.payload.mods.length ? e.payload.mods : e.payload.state === "idle" ? [] : prev.mods,
        shaders: e.payload.shaders.length ? e.payload.shaders : prev.shaders,
      }));
      if (e.payload.state === "idle") {
        setModConnected(false);
        refresh().catch(() => {});
      }
    });
    return () => {
      clearInterval(flush);
      un1.then((f) => f());
      un2.then((f) => f());
    };
  }, [refresh]);

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    setSettings((s) => {
      const next = { ...s, selectedInstance: id };
      api.launcherSettingsSave(next).catch(() => {});
      return next;
    });
  }, []);

  const saveSettings = useCallback(
    async (patch: Partial<LauncherSettings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      try {
        setSettings(await api.launcherSettingsSave(next));
      } catch (e) {
        toast(errMsg(e), "error");
      }
    },
    [settings, toast],
  );

  const launch = useCallback(
    async (inst: Instance, join?: string | null) => {
      setLogs([]);
      if (settings.openConsoleOnLaunch) setPage("console");
      try {
        await api.launchInstance(inst.id, join);
      } catch (e) {
        toast(errMsg(e), "error");
      }
    },
    [settings.openConsoleOnLaunch, toast],
  );

  const selected = useMemo(() => instances.find((i) => i.id === selectedId) ?? instances[0] ?? null, [instances, selectedId]);

  const value: LCtx = {
    instances, refresh, selected, select, page, setPage, settings, saveSettings, client, logs, setLogs, modConnected, launch, newOpen, setNewOpen,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
