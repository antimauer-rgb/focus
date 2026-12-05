import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  ArrowLeft, ArrowRight, ArrowUp, File, FileCode2, Folder, FolderPlus, HardDrive, KeyRound, Loader2, Pencil, Plug, PlugZap, RefreshCw, Save, Trash2, X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errMsg, type FsEntry, type SftpProfile } from "../lib/api";
import { fmtBytes, fmtDate } from "../lib/format";
import { L } from "../lib/i18n";
import { useApp } from "../store";
import { CodeEditor } from "./CodeEditor";
import { Button, cx, GlassCard, Input, Modal, ModalHeader, ProgressBar, Select } from "./ui";

const TEXT_EXT = ["yml", "yaml", "properties", "json", "txt", "toml", "cfg", "conf", "ini", "log", "md", "sh", "bat", "xml", "mcmeta", "csv"];
const isText = (n: string) => TEXT_EXT.includes(n.split(".").pop()?.toLowerCase() ?? "");

function parentLocal(p: string) {
  if (!p) return "";
  const t = p.replace(/[\\/]+$/, "");
  if (/^[A-Za-z]:$/.test(t)) return "";
  const i = Math.max(t.lastIndexOf("\\"), t.lastIndexOf("/"));
  if (i <= 2) return t.slice(0, 3).endsWith("\\") ? t.slice(0, 3) : t.slice(0, 2) + "\\";
  return t.slice(0, i);
}
function parentRemote(p: string) {
  if (!p || p === "/") return "/";
  const t = p.replace(/\/+$/, "");
  const i = t.lastIndexOf("/");
  return i <= 0 ? "/" : t.slice(0, i);
}

type Side = "local" | "remote";
type Drag = { from: Side; items: FsEntry[]; x: number; y: number; active: boolean };

function Pane({
  side, title, path, entries, selected, setSelected, onOpen, onUp, onRefresh, busy, onDragStart, dropActive, actions, pathInput,
}: {
  side: Side;
  title: string;
  path: string;
  entries: FsEntry[];
  selected: Set<string>;
  setSelected: (s: Set<string>) => void;
  onOpen: (e: FsEntry) => void;
  onUp: () => void;
  onRefresh: () => void;
  busy: boolean;
  onDragStart: (side: Side, items: FsEntry[], x: number, y: number) => void;
  dropActive: boolean;
  actions?: React.ReactNode;
  pathInput: (v: string) => void;
}) {
  const [editPath, setEditPath] = useState(path);
  useEffect(() => setEditPath(path), [path]);
  return (
    <div data-pane={side} className={cx("flex min-h-0 flex-col rounded-xl border bg-black/25 transition", dropActive ? "border-neon-cyan/70 shadow-glow-cyan" : "border-white/[0.07]")}>
      <div className="flex items-center gap-1.5 border-b border-white/[0.06] p-2">
        <span className="px-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{title}</span>
        <button onClick={onUp} title={L("W górę", "Up")} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white">
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <input
          value={editPath}
          onChange={(e) => setEditPath(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && pathInput(editPath)}
          placeholder={side === "local" ? L("Ten komputer", "This PC") : "/"}
          className="h-7 min-w-0 flex-1 rounded-md border border-white/10 bg-black/30 px-2 font-mono text-[11px] text-slate-200 outline-none focus:border-neon-purple/50"
        />
        <button onClick={onRefresh} title={L("Odśwież", "Refresh")} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        </button>
        {actions}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1 text-[12.5px]">
        {entries.map((e) => {
          const sel = selected.has(e.path);
          return (
            <div
              key={e.path}
              onMouseDown={(ev) => {
                if (ev.button !== 0) return;
                let next = new Set(selected);
                if (ev.ctrlKey) {
                  if (sel) next.delete(e.path);
                  else next.add(e.path);
                } else if (!sel) next = new Set([e.path]);
                setSelected(next);
                const items = entries.filter((x) => next.has(x.path));
                onDragStart(side, items.length ? items : [e], ev.clientX, ev.clientY);
              }}
              onDoubleClick={() => onOpen(e)}
              className={cx("flex cursor-default items-center gap-2 rounded-md px-2 py-1", sel ? "bg-neon-purple/25 text-white" : "text-slate-300 hover:bg-white/[0.05]")}
            >
              {e.isDir ? (
                side === "local" && /^[A-Z]:\\$/.test(e.path) ? <HardDrive className="h-3.5 w-3.5 shrink-0 text-sky-300" /> : <Folder className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              ) : isText(e.name) ? (
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-neon-cyan" />
              ) : (
                <File className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              )}
              <span className="min-w-0 flex-1 truncate">{e.name}</span>
              <span className="w-16 shrink-0 text-right text-[10.5px] text-slate-500">{e.isDir ? "" : fmtBytes(e.size)}</span>
              <span className="hidden w-28 shrink-0 text-right text-[10.5px] text-slate-600 2xl:block">{e.modified ? fmtDate(e.modified) : ""}</span>
            </div>
          );
        })}
        {entries.length === 0 && !busy && <div className="p-4 text-center text-xs text-slate-600">{L("Pusto", "Empty")}</div>}
      </div>
    </div>
  );
}

const blank: SftpProfile = { id: "", name: "", host: "", port: 22, username: "", password: null, keyPath: null };

export function SftpClientPanel() {
  const { toast } = useApp();
  const [profiles, setProfiles] = useState<SftpProfile[]>([]);
  const [form, setForm] = useState<SftpProfile>(blank);
  const [password, setPassword] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [remember, setRemember] = useState(false);
  const [useKey, setUseKey] = useState(false);
  const [sid, setSid] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const [lPath, setLPath] = useState("");
  const [lEntries, setLEntries] = useState<FsEntry[]>([]);
  const [lSel, setLSel] = useState<Set<string>>(new Set());
  const [rPath, setRPath] = useState("/");
  const [rEntries, setREntries] = useState<FsEntry[]>([]);
  const [rSel, setRSel] = useState<Set<string>>(new Set());
  const [rBusy, setRBusy] = useState(false);
  const [transfer, setTransfer] = useState<{ name: string; done: number; total: number } | null>(null);
  const [edit, setEdit] = useState<{ path: string; content: string; original: string } | null>(null);
  const [prompt, setPrompt] = useState<{ kind: "mkdir" | "rename"; value: string; target?: FsEntry } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<Side | null>(null);
  const [ghost, setGhost] = useState({ x: 0, y: 0 });
  const sidRef = useRef<string | null>(null);
  sidRef.current = sid;

  useEffect(() => {
    api.sftpProfiles().then(setProfiles).catch(() => {});
    const un = listen<{ name: string; done: number; total: number; finished: boolean }>("sftp-transfer", (e) =>
      setTransfer(e.payload.finished ? null : { name: e.payload.name, done: e.payload.done, total: e.payload.total }),
    );
    return () => {
      un.then((f) => f());
      if (sidRef.current) api.sftpDisconnect(sidRef.current).catch(() => {});
    };
  }, []);

  const loadLocal = useCallback(
    (p: string) =>
      api
        .localLs(p)
        .then((e) => {
          setLEntries(e);
          setLPath(p);
          setLSel(new Set());
        })
        .catch((e) => toast(errMsg(e), "error")),
    [toast],
  );
  const loadRemote = useCallback(
    async (p: string, id = sid) => {
      if (!id) return;
      setRBusy(true);
      try {
        setREntries(await api.sftpLs(id, p));
        setRPath(p);
        setRSel(new Set());
      } catch (e) {
        toast(errMsg(e), "error");
      } finally {
        setRBusy(false);
      }
    },
    [sid, toast],
  );
  useEffect(() => {
    loadLocal("");
  }, [loadLocal]);

  const connect = async () => {
    setConnecting(true);
    try {
      const r = await api.sftpConnect({
        host: form.host,
        port: form.port || 22,
        username: form.username,
        password: useKey ? null : password,
        keyPath: useKey ? form.keyPath : null,
        passphrase: useKey ? passphrase : null,
      });
      setSid(r.id);
      if (r.firstTime) toast(L(`Zaufano kluczowi hosta ${r.fingerprint}`, `Trusted host key ${r.fingerprint}`), "info");
      await loadRemote(r.home, r.id);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setConnecting(false);
    }
  };
  const disconnect = async () => {
    if (sid) await api.sftpDisconnect(sid).catch(() => {});
    setSid(null);
    setREntries([]);
  };
  const saveProfile = async () => {
    try {
      const p = await api.sftpProfileSave({ ...form, password: remember && !useKey ? password : null, keyPath: useKey ? form.keyPath : null });
      setForm(p);
      setProfiles(await api.sftpProfiles());
      toast(L("Profil zapisany", "Profile saved"), "success");
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };
  const pickProfile = (id: string) => {
    const p = profiles.find((x) => x.id === id);
    if (!p) return setForm(blank);
    setForm(p);
    setPassword(p.password ?? "");
    setRemember(!!p.password);
    setUseKey(!!p.keyPath);
  };

  const upload = async (paths: string[]) => {
    if (!sid || !paths.length) return;
    try {
      const n = await api.sftpUpload(sid, paths, rPath);
      toast(`${L("Wysłano plików", "Uploaded files")}: ${n}`, "success");
      loadRemote(rPath);
    } catch (e) {
      toast(errMsg(e), "error");
      setTransfer(null);
    }
  };
  const download = async (paths: string[]) => {
    if (!sid || !paths.length) return;
    if (!lPath) return toast(L("Najpierw otwórz folder po lewej (lokalny)", "Open a local folder on the left first"), "info");
    try {
      const n = await api.sftpDownload(sid, paths, lPath);
      toast(`${L("Pobrano plików", "Downloaded files")}: ${n}`, "success");
      loadLocal(lPath);
    } catch (e) {
      toast(errMsg(e), "error");
      setTransfer(null);
    }
  };

  // Pointer-based drag between panes (HTML5 DnD is unavailable while Tauri's file-drop is on).
  const onDragStart = (from: Side, items: FsEntry[], x: number, y: number) => setDrag({ from, items, x, y, active: false });
  useEffect(() => {
    if (!drag) return;
    const move = (e: MouseEvent) => {
      const active = drag.active || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8;
      if (active) setGhost({ x: e.clientX, y: e.clientY });
      if (active !== drag.active) setDrag({ ...drag, active });
      const pane = (e.target as HTMLElement).closest?.("[data-pane]")?.getAttribute("data-pane") as Side | null;
      setHover(active && pane && pane !== drag.from ? pane : null);
    };
    const up = (e: MouseEvent) => {
      const pane = (e.target as HTMLElement).closest?.("[data-pane]")?.getAttribute("data-pane") as Side | null;
      if (drag.active && pane && pane !== drag.from) {
        const paths = drag.items.map((i) => i.path);
        if (pane === "remote") upload(paths);
        else download(paths);
      }
      setDrag(null);
      setHover(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [drag, sid, rPath, lPath]);

  // Files dropped from Windows Explorer → upload to the remote folder.
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent((e) => {
      if (e.payload.type === "drop" && sidRef.current) upload(e.payload.paths);
    });
    return () => {
      un.then((f) => f());
    };
  }, [sid, rPath]);

  const openRemote = async (e: FsEntry) => {
    if (e.isDir) return loadRemote(e.path);
    if (!isText(e.name) || !sid) return download([e.path]);
    try {
      const c = await api.sftpReadText(sid, e.path);
      setEdit({ path: e.path, content: c, original: c });
    } catch (err) {
      toast(errMsg(err), "error");
    }
  };
  const remoteSelected = rEntries.filter((e) => rSel.has(e.path));

  return (
    <div className="space-y-3">
      <GlassCard className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select className="!h-9 !w-44 text-xs" value={form.id} onChange={(e) => pickProfile(e.target.value)}>
            <option value="">{L("— nowe połączenie —", "— new connection —")}</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Input className="!h-9 !w-48 font-mono text-xs" placeholder="host" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} />
          <Input className="!h-9 !w-20 font-mono text-xs" placeholder="22" value={String(form.port || "")} onChange={(e) => setForm({ ...form, port: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
          <Input className="!h-9 !w-36 text-xs" placeholder={L("login", "username")} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          {useKey ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="!h-9"
                icon={<KeyRound className="h-3.5 w-3.5" />}
                onClick={async () => {
                  const f = await open({ multiple: false, title: L("Wybierz klucz prywatny", "Pick a private key") });
                  if (typeof f === "string") setForm({ ...form, keyPath: f });
                }}
              >
                <span className="max-w-[120px] truncate">{form.keyPath ? form.keyPath.split(/[\\/]/).pop() : L("Klucz…", "Key…")}</span>
              </Button>
              <Input className="!h-9 !w-32 text-xs" type="password" placeholder={L("hasło klucza", "passphrase")} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
            </>
          ) : (
            <Input className="!h-9 !w-36 text-xs" type="password" placeholder={L("hasło", "password")} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !sid && connect()} />
          )}
          <button onClick={() => setUseKey(!useKey)} className="text-[11px] text-slate-400 underline-offset-2 hover:text-white hover:underline">
            {useKey ? L("hasło", "password") : L("klucz", "key")}
          </button>
          {!useKey && (
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-fuchsia-500" />
              {L("zapamiętaj hasło", "remember password")}
            </label>
          )}
          <div className="ml-auto flex gap-1.5">
            <Button size="sm" variant="ghost" className="!h-9" icon={<Save className="h-3.5 w-3.5" />} onClick={saveProfile} disabled={!form.host}>
              {L("Zapisz", "Save")}
            </Button>
            {form.id && (
              <Button
                size="sm"
                variant="subtle"
                className="!h-9 !w-9 !px-0"
                title={L("Usuń profil", "Delete profile")}
                icon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={async () => {
                  await api.sftpProfileDelete(form.id);
                  setProfiles(await api.sftpProfiles());
                  setForm(blank);
                }}
              />
            )}
            {sid ? (
              <Button size="sm" variant="danger" className="!h-9" icon={<Plug className="h-3.5 w-3.5" />} onClick={disconnect}>
                {L("Rozłącz", "Disconnect")}
              </Button>
            ) : (
              <Button size="sm" variant="cyan" className="!h-9" loading={connecting} icon={<PlugZap className="h-3.5 w-3.5" />} onClick={connect} disabled={!form.host || !form.username}>
                {L("Połącz", "Connect")}
              </Button>
            )}
          </div>
        </div>
        {transfer && (
          <div className="mt-2 flex items-center gap-3 text-xs text-slate-300">
            <span className="w-56 truncate">{transfer.name}</span>
            <ProgressBar className="flex-1" value={(transfer.done / Math.max(1, transfer.total)) * 100} accent="cyan" />
            <span className="font-mono text-slate-500">
              {transfer.done}/{transfer.total}
            </span>
          </div>
        )}
      </GlassCard>

      <div className="grid h-[calc(100vh-300px)] min-h-[360px] grid-cols-[1fr_auto_1fr] gap-2">
        <Pane
          side="local"
          title={L("Lokalnie", "Local")}
          path={lPath}
          entries={lEntries}
          selected={lSel}
          setSelected={setLSel}
          onOpen={(e) => (e.isDir ? loadLocal(e.path) : null)}
          onUp={() => loadLocal(parentLocal(lPath))}
          onRefresh={() => loadLocal(lPath)}
          busy={false}
          onDragStart={onDragStart}
          dropActive={hover === "local"}
          pathInput={loadLocal}
        />
        <div className="flex flex-col items-center justify-center gap-2">
          <Button size="sm" variant="cyan" className="!w-9 !px-0" title={L("Wyślij na serwer", "Upload")} disabled={!sid || lSel.size === 0} icon={<ArrowRight className="h-4 w-4" />} onClick={() => upload([...lSel])} />
          <Button size="sm" variant="primary" className="!w-9 !px-0" title={L("Pobierz", "Download")} disabled={!sid || rSel.size === 0} icon={<ArrowLeft className="h-4 w-4" />} onClick={() => download([...rSel])} />
        </div>
        {sid ? (
          <Pane
            side="remote"
            title={form.host}
            path={rPath}
            entries={rEntries}
            selected={rSel}
            setSelected={setRSel}
            onOpen={openRemote}
            onUp={() => loadRemote(parentRemote(rPath))}
            onRefresh={() => loadRemote(rPath)}
            busy={rBusy}
            onDragStart={onDragStart}
            dropActive={hover === "remote"}
            pathInput={(p) => loadRemote(p)}
            actions={
              <>
                <button title={L("Nowy folder", "New folder")} onClick={() => setPrompt({ kind: "mkdir", value: "" })} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white">
                  <FolderPlus className="h-3.5 w-3.5" />
                </button>
                <button
                  title={L("Zmień nazwę", "Rename")}
                  disabled={remoteSelected.length !== 1}
                  onClick={() => setPrompt({ kind: "rename", value: remoteSelected[0].name, target: remoteSelected[0] })}
                  className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  title={L("Usuń", "Delete")}
                  disabled={remoteSelected.length === 0}
                  onClick={async () => {
                    if (!window.confirm(L(`Usunąć ${remoteSelected.length} elem. na serwerze?`, `Delete ${remoteSelected.length} item(s) on the server?`))) return;
                    try {
                      await api.sftpDelete(sid, remoteSelected.map((e) => e.path));
                      loadRemote(rPath);
                    } catch (e) {
                      toast(errMsg(e), "error");
                    }
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            }
          />
        ) : (
          <div data-pane="remote" className="grid place-items-center rounded-xl border border-dashed border-white/10 bg-black/15 p-6 text-center text-sm text-slate-500">
            <div>
              <PlugZap className="mx-auto mb-2 h-6 w-6 text-slate-600" />
              {L("Połącz się z dowolnym serwerem SFTP/SSH, żeby zobaczyć jego pliki.", "Connect to any SFTP/SSH server to see its files.")}
            </div>
          </div>
        )}
      </div>
      <p className="text-[11px] text-slate-500">
        {L(
          "Przeciągnij pliki między kolumnami (albo z Eksploratora Windows na prawą stronę). Dwuklik na .yml/.properties/.json otwiera szybką edycję.",
          "Drag files between columns (or from Windows Explorer onto the right side). Double-click .yml/.properties/.json to quick-edit.",
        )}
      </p>

      {drag?.active && (
        <div className="pointer-events-none fixed z-[90] rounded-lg border border-neon-cyan/50 bg-obsidian-900/90 px-2.5 py-1 text-xs text-white shadow-glow-cyan" style={{ left: ghost.x + 14, top: ghost.y + 10 }}>
          {drag.items.length} × {drag.items[0]?.name}
        </div>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} wide>
        <ModalHeader title={edit?.path ?? ""} subtitle={form.host} icon={<FileCode2 className="h-5 w-5" />} onClose={() => setEdit(null)} />
        <div className="h-[55vh] p-4">{edit && <CodeEditor value={edit.content} onChange={(v) => setEdit({ ...edit, content: v })} ext={edit.path.split(".").pop() ?? ""} />}</div>
        <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
          <Button icon={<X className="h-4 w-4" />} onClick={() => setEdit(null)}>
            {L("Zamknij", "Close")}
          </Button>
          <Button
            variant="primary"
            disabled={!edit || edit.content === edit.original}
            icon={<Save className="h-4 w-4" />}
            onClick={async () => {
              if (!edit || !sid) return;
              try {
                await api.sftpWriteText(sid, edit.path, edit.content);
                toast(L("Zapisano na serwerze", "Saved on the server"), "success");
                setEdit(null);
              } catch (e) {
                toast(errMsg(e), "error");
              }
            }}
          >
            {L("Zapisz", "Save")}
          </Button>
        </div>
      </Modal>

      <Modal open={!!prompt} onClose={() => setPrompt(null)}>
        <ModalHeader title={prompt?.kind === "mkdir" ? L("Nowy folder", "New folder") : L("Zmień nazwę", "Rename")} onClose={() => setPrompt(null)} />
        <form
          className="space-y-4 p-6"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!prompt?.value.trim() || !sid) return;
            const base = rPath.endsWith("/") ? rPath : rPath + "/";
            try {
              if (prompt.kind === "mkdir") await api.sftpMkdir(sid, base + prompt.value.trim());
              else if (prompt.target) await api.sftpRename(sid, prompt.target.path, base + prompt.value.trim());
              setPrompt(null);
              loadRemote(rPath);
            } catch (e) {
              toast(errMsg(e), "error");
            }
          }}
        >
          <Input autoFocus value={prompt?.value ?? ""} onChange={(e) => prompt && setPrompt({ ...prompt, value: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setPrompt(null)}>
              {L("Anuluj", "Cancel")}
            </Button>
            <Button type="submit" variant="primary">
              OK
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
