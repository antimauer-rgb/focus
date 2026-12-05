import { motion } from "framer-motion";
import {
  Archive, ChevronRight, File, FileCode2, Folder, Globe2, HardDriveDownload, Home, Loader2, Play, RotateCw, Save, SendHorizontal, Settings2, ShieldCheck, Square, Terminal, Trash2, Wand2, X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CodeEditor } from "../components/CodeEditor";
import { StatusDot, statusColor, statusLabel } from "../components/StatusDot";
import { Badge, Button, cx, GlassCard, Input, Modal, ModalHeader, Toggle } from "../components/ui";
import { api, errMsg, type BackupInfo, type CustomPluginInfo, type FileEntry, type LogLine, type RemoteServer, type SharePerm, type StatusInfo } from "../lib/api";
import { classifyLog, engineLabel, fmtBytes, fmtDate, levelColor } from "../lib/format";
import { L } from "../lib/i18n";
import { useApp } from "../store";

type Tab = "console" | "plugins" | "config" | "files" | "backups";

const can = (r: RemoteServer, p: SharePerm) => r.full || r.perms.includes(p);

export const permLabel = (p: SharePerm) =>
  ({
    console: L("Konsola i komendy", "Console & commands"),
    power: L("Start / stop / restart", "Start / stop / restart"),
    plugins: L("Własne pluginy (ON/OFF)", "Custom plugins (ON/OFF)"),
    config: L("Konfiguracja (server.properties)", "Config (server.properties)"),
    files: L("Pliki serwera (edycja, usuwanie)", "Server files (edit, delete)"),
    backups: L("Kopie zapasowe", "Backups"),
  })[p];

function useRemote(r: RemoteServer) {
  const { toast } = useApp();
  return useCallback(
    async <T,>(cmd: string, args?: Record<string, unknown>, quiet = false): Promise<T | null> => {
      try {
        return await api.remoteCall<T>(r.id, cmd, args);
      } catch (e) {
        if (!quiet) toast(errMsg(e), "error");
        return null;
      }
    },
    [r.id, toast],
  );
}

function ConsoleTab({ r, canSend }: { r: RemoteServer; canSend: boolean }) {
  const call = useRemote(r);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [cmd, setCmd] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const l = await call<LogLine[]>("logs", undefined, true);
      if (alive && l) setLogs(l);
    };
    tick();
    const t = setInterval(tick, 1500);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [call]);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [logs.length]);
  const send = async () => {
    if (!cmd.trim()) return;
    await call("command", { line: cmd.replace(/^\//, "") });
    setCmd("");
  };
  return (
    <div className="space-y-3">
      <div ref={box} className="selectable h-[46vh] overflow-y-auto rounded-xl border border-white/[0.06] bg-black/55 p-3 font-mono text-[11.5px]">
        {logs.length === 0 && <div className="text-slate-600">{L("Brak logów (serwer wyłączony?)", "No logs (server offline?)")}</div>}
        {logs.map((l, i) => (
          <div key={l.ts + "-" + i} className={cx("whitespace-pre-wrap break-all leading-[1.55]", levelColor[classifyLog(l.line, l.stream)])}>
            {l.line}
          </div>
        ))}
      </div>
      {canSend && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <Input className="font-mono" placeholder={L("Wpisz komendę…", "Type a command…")} value={cmd} onChange={(e) => setCmd(e.target.value)} />
          <Button type="submit" variant="cyan" icon={<SendHorizontal className="h-4 w-4" />}>
            {L("Wyślij", "Send")}
          </Button>
        </form>
      )}
    </div>
  );
}

function PluginsTab({ r }: { r: RemoteServer }) {
  const call = useRemote(r);
  const [list, setList] = useState<CustomPluginInfo[] | null>(null);
  const load = useCallback(() => call<CustomPluginInfo[]>("plugins").then((l) => setList(l ?? [])), [call]);
  useEffect(() => {
    load();
  }, [load]);
  if (!list) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />;
  return (
    <div className="space-y-2">
      {list.map((p) => {
        const st = p.servers[0];
        const on = st?.state === "on";
        return (
          <div key={p.id} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-black/20 px-4 py-3">
            <Wand2 className="h-4 w-4 text-neon-cyan" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-white">
                {p.name} <span className="text-xs text-slate-500">v{p.version}</span>
              </div>
              <div className="truncate text-xs text-slate-500">{p.description}</div>
            </div>
            <span className={cx("font-mono text-xs", on ? "text-emerald-300" : "text-slate-500")}>{on ? "ON" : "OFF"}</span>
            <Toggle checked={on} disabled={!st?.compatible} onChange={async (v) => (await call("plugin_set", { id: p.id, enabled: v })) !== null && load()} />
          </div>
        );
      })}
    </div>
  );
}

function ConfigTab({ r }: { r: RemoteServer }) {
  const { toast } = useApp();
  const call = useRemote(r);
  const [props, setProps] = useState<{ key: string; value: string }[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    call<{ key: string; value: string }[]>("properties").then((p) => setProps(p ?? []));
  }, [call]);
  if (!props) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />;
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Input placeholder={L("Szukaj klucza…", "Search key…")} value={q} onChange={(e) => setQ(e.target.value)} />
        <Button
          variant="primary"
          icon={<Save className="h-4 w-4" />}
          onClick={async () => {
            if ((await call("save_properties", { props })) !== null) toast(L("Zapisano — restart wczyta zmiany", "Saved — restart to apply"), "success");
          }}
        >
          {L("Zapisz", "Save")}
        </Button>
      </div>
      <div className="max-h-[48vh] space-y-1 overflow-y-auto pr-1">
        {props
          .map((p, i) => ({ p, i }))
          .filter(({ p }) => !q || p.key.includes(q.toLowerCase()))
          .map(({ p, i }) => (
            <div key={p.key} className="grid grid-cols-[1fr_1.2fr] items-center gap-2">
              <span className="truncate font-mono text-xs text-slate-300">{p.key}</span>
              <Input className="!h-8 font-mono text-xs" value={p.value} onChange={(e) => setProps(props.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
            </div>
          ))}
      </div>
    </div>
  );
}

function FilesTab({ r }: { r: RemoteServer }) {
  const { toast } = useApp();
  const call = useRemote(r);
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [edit, setEdit] = useState<{ path: string; content: string } | null>(null);
  const load = useCallback(() => call<FileEntry[]>("ls", { path }).then((e) => setEntries(e ?? [])), [call, path]);
  useEffect(() => {
    load();
  }, [load]);
  const crumbs = path ? path.split("/") : [];
  return (
    <div>
      <div className="mb-2 flex items-center gap-1 rounded-xl border border-white/[0.06] bg-black/25 px-2 py-1.5 text-sm">
        <button onClick={() => setPath("")} className="flex items-center gap-1 rounded px-1.5 text-slate-300 hover:text-white">
          <Home className="h-3.5 w-3.5" /> {r.server}
        </button>
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
            <button onClick={() => setPath(crumbs.slice(0, i + 1).join("/"))} className="rounded px-1.5 text-slate-300 hover:text-white">
              {c}
            </button>
          </span>
        ))}
      </div>
      <div className="max-h-[48vh] overflow-y-auto">
        {entries.map((e) => (
          <div key={e.path} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white/[0.04]">
            <button
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
              onClick={async () => {
                if (e.isDir) return setPath(e.path);
                const c = await call<string>("read", { path: e.path });
                if (c !== null) setEdit({ path: e.path, content: c });
              }}
            >
              {e.isDir ? <Folder className="h-4 w-4 text-amber-300" /> : <File className="h-4 w-4 text-slate-400" />}
              <span className="truncate text-slate-200">{e.name}</span>
            </button>
            <span className="text-xs text-slate-500">{e.isDir ? "" : fmtBytes(e.size)}</span>
            <button
              title={L("Usuń", "Delete")}
              className="rounded p-1 text-slate-500 opacity-0 hover:text-rose-300 group-hover:opacity-100"
              onClick={async () => {
                if (!window.confirm(L(`Usunąć ${e.name}?`, `Delete ${e.name}?`))) return;
                if ((await call("delete", { path: e.path })) !== null) load();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} wide>
        <ModalHeader title={edit?.path ?? ""} icon={<FileCode2 className="h-5 w-5" />} onClose={() => setEdit(null)} />
        <div className="h-[55vh] p-4">{edit && <CodeEditor value={edit.content} onChange={(v) => setEdit({ ...edit, content: v })} ext={edit.path.split(".").pop() ?? ""} />}</div>
        <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
          <Button icon={<X className="h-4 w-4" />} onClick={() => setEdit(null)}>
            {L("Zamknij", "Close")}
          </Button>
          <Button
            variant="primary"
            icon={<Save className="h-4 w-4" />}
            onClick={async () => {
              if (edit && (await call("write", { path: edit.path, content: edit.content })) !== null) {
                toast(L("Plik zapisany", "File saved"), "success");
                setEdit(null);
              }
            }}
          >
            {L("Zapisz", "Save")}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function BackupsTab({ r }: { r: RemoteServer }) {
  const { toast } = useApp();
  const call = useRemote(r);
  const [list, setList] = useState<BackupInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => call<BackupInfo[]>("backups").then((l) => setList(l ?? [])), [call]);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <div className="space-y-3">
      <Button
        variant="primary"
        loading={busy}
        icon={<HardDriveDownload className="h-4 w-4" />}
        onClick={async () => {
          setBusy(true);
          const f = await call<string>("backup");
          setBusy(false);
          if (f) {
            toast(`${L("Kopia gotowa", "Backup created")}: ${f}`, "success");
            load();
          }
        }}
      >
        {L("Zrób kopię teraz", "Create backup now")}
      </Button>
      {list.map((b) => (
        <div key={b.file} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-4 py-2.5">
          <Archive className="h-4 w-4 text-neon-purple" />
          <span className="flex-1 truncate font-mono text-xs text-slate-200">{b.file}</span>
          <span className="text-xs text-slate-500">{fmtDate(b.created)}</span>
          <Badge tone="cyan">{fmtBytes(b.size)}</Badge>
        </div>
      ))}
    </div>
  );
}

export function RemoteView() {
  const { activeRemote, refreshRemotes } = useApp();
  const r = activeRemote!;
  const call = useRemote(r);
  const [status, setStatus] = useState<StatusInfo | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const tabs: { id: Tab; label: string; icon: typeof Terminal; perm: SharePerm }[] = [
    { id: "console", label: L("Konsola", "Console"), icon: Terminal, perm: "console" },
    { id: "plugins", label: L("Pluginy", "Plugins"), icon: Wand2, perm: "plugins" },
    { id: "config", label: L("Konfiguracja", "Config"), icon: Settings2, perm: "config" },
    { id: "files", label: L("Pliki", "Files"), icon: Folder, perm: "files" },
    { id: "backups", label: L("Kopie", "Backups"), icon: Archive, perm: "backups" },
  ];
  const visible = tabs.filter((t) => can(r, t.perm));
  const [tab, setTab] = useState<Tab | null>(visible[0]?.id ?? null);

  useEffect(() => {
    call("info", undefined, true).then(() => refreshRemotes());
    let alive = true;
    const tick = async () => {
      try {
        const s = await api.remoteCall<StatusInfo>(r.id, "status");
        if (alive) {
          setStatus(s);
          setOffline(false);
        }
      } catch {
        if (alive) setOffline(true);
      }
    };
    tick();
    const t = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [r.id]);

  const st = status?.status ?? "OFFLINE";
  const power = async (what: "start" | "stop" | "restart") => {
    setBusy(what);
    await call(what);
    setBusy(null);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <GlassCard className="p-6" glow={st === "ONLINE" ? "green" : null}>
        <div className="flex items-center gap-5">
          <div className="grid h-16 w-16 place-items-center rounded-2xl border border-neon-cyan/30 bg-neon-cyan/10">
            <Globe2 className="h-8 w-8 text-neon-cyan" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-display text-2xl font-bold text-white">{r.server}</h2>
              <Badge tone="purple">
                {engineLabel[r.engine] ?? r.engine} {r.mcVersion}
              </Badge>
              <Badge tone={r.full ? "amber" : "cyan"}>
                <ShieldCheck className="h-3 w-3" /> {r.full ? L("Pełna kontrola", "Full control") : `${r.perms.length} ${L("uprawnień", "permissions")}`}
              </Badge>
            </div>
            <div className="mt-1.5 flex items-center gap-3 text-sm text-slate-400">
              <StatusDot status={st} />
              <span className="font-mono font-semibold" style={{ color: statusColor[st] }}>
                {offline ? L("BRAK POŁĄCZENIA", "UNREACHABLE") : statusLabel(st)}
              </span>
              <span>
                · {L("właściciel", "owner")}: <span className="text-slate-200">{r.owner || "?"}</span>
              </span>
              <span className="font-mono text-xs text-slate-500">
                {r.host}:{r.port}
              </span>
            </div>
          </div>
          {can(r, "power") && (
            <div className="flex gap-2">
              {st === "OFFLINE" ? (
                <Button variant="success" size="lg" loading={busy === "start"} icon={<Play className="h-4 w-4 fill-current" />} onClick={() => power("start")}>
                  {L("Odpal", "Start")}
                </Button>
              ) : (
                <>
                  <Button variant="ghost" size="lg" loading={busy === "restart"} icon={<RotateCw className="h-4 w-4" />} onClick={() => power("restart")}>
                    Restart
                  </Button>
                  <Button variant="danger" size="lg" loading={busy === "stop"} icon={<Square className="h-4 w-4 fill-current" />} onClick={() => power("stop")}>
                    {L("Zatrzymaj", "Stop")}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </GlassCard>

      {visible.length === 0 ? (
        <GlassCard className="p-6 text-sm text-slate-400">{L("Właściciel nie nadał Ci jeszcze żadnych uprawnień poza podglądem statusu.", "The owner hasn't granted you any permissions beyond viewing status.")}</GlassCard>
      ) : (
        <GlassCard className="p-5">
          <div className="mb-4 flex gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
            {visible.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cx("relative flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm transition", tab === t.id ? "text-white" : "text-slate-400 hover:text-slate-200")}
              >
                {tab === t.id && <motion.div layoutId="remoteTab" className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-purple/35 to-neon-cyan/20" />}
                <t.icon className="relative h-4 w-4" />
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>
          {tab === "console" && <ConsoleTab r={r} canSend />}
          {tab === "plugins" && <PluginsTab r={r} />}
          {tab === "config" && <ConfigTab r={r} />}
          {tab === "files" && <FilesTab r={r} />}
          {tab === "backups" && <BackupsTab r={r} />}
        </GlassCard>
      )}
    </motion.div>
  );
}
