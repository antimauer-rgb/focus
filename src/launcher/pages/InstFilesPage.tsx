import { ArrowUp, ExternalLink, File, FileCode2, Folder, FolderPlus, Loader2, Pencil, RefreshCw, Save, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, errMsg, type InstEntry, type Instance } from "../../lib/api";
import { fmtBytes, fmtDate } from "../../lib/format";
import { L } from "../../lib/i18n";
import { useApp } from "../../store";
import { CodeEditor } from "../../components/CodeEditor";
import { Button, cx, GlassCard, Input, Modal, ModalHeader } from "../../components/ui";

const TEXT = ["txt", "json", "json5", "toml", "properties", "cfg", "conf", "yml", "yaml", "log", "mcmeta", "ini", "md", "js", "snbt", "csv", "xml"];
const isText = (n: string) => TEXT.includes(n.split(".").pop()?.toLowerCase() ?? "");

export function InstFilesPage({ inst }: { inst: Instance }) {
  const { toast } = useApp();
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState<InstEntry[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<{ path: string; content: string; original: string } | null>(null);
  const [prompt, setPrompt] = useState<{ kind: "mkdir" | "rename"; value: string; target?: InstEntry } | null>(null);

  const load = useCallback(
    (p: string) => {
      setEntries(null);
      api.instLs(inst.id, p).then((e) => {
        setEntries(e);
        setPath(p);
        setSel(new Set());
      }).catch((e) => {
        toast(errMsg(e), "error");
        setEntries([]);
      });
    },
    [inst.id, toast],
  );
  useEffect(() => load(""), [load]);

  const crumbs = path ? path.split("/") : [];
  const open = async (e: InstEntry) => {
    if (e.isDir) return load(e.path);
    if (!isText(e.name)) return api.instOpen(inst.id, path);
    try {
      const c = await api.instRead(inst.id, e.path);
      setEdit({ path: e.path, content: c, original: c });
    } catch (err) {
      toast(errMsg(err), "error");
    }
  };
  const selected = (entries ?? []).filter((e) => sel.has(e.path));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={() => load(crumbs.slice(0, -1).join("/"))} disabled={!path} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30">
          <ArrowUp className="h-4 w-4" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2 font-mono text-xs">
          <button onClick={() => load("")} className="text-neon-cyan hover:underline">{inst.name}</button>
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1 text-slate-400">
              /
              <button onClick={() => load(crumbs.slice(0, i + 1).join("/"))} className="hover:text-white">{c}</button>
            </span>
          ))}
        </div>
        <Button size="sm" icon={<FolderPlus className="h-4 w-4" />} onClick={() => setPrompt({ kind: "mkdir", value: "" })}>{L("Folder", "Folder")}</Button>
        <Button size="sm" icon={<Pencil className="h-4 w-4" />} disabled={selected.length !== 1} onClick={() => setPrompt({ kind: "rename", value: selected[0].name, target: selected[0] })}>{L("Nazwa", "Rename")}</Button>
        <Button
          size="sm"
          variant="danger"
          icon={<Trash2 className="h-4 w-4" />}
          disabled={!selected.length}
          onClick={async () => {
            if (!window.confirm(L(`Usunąć ${selected.length} elem.?`, `Delete ${selected.length} item(s)?`))) return;
            await api.instDelete(inst.id, selected.map((s) => s.path)).catch((e) => toast(errMsg(e), "error"));
            load(path);
          }}
        >
          {L("Usuń", "Delete")}
        </Button>
        <Button size="sm" icon={<ExternalLink className="h-4 w-4" />} onClick={() => api.instOpen(inst.id, path)}>{L("Eksplorator", "Explorer")}</Button>
        <button onClick={() => load(path)} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"><RefreshCw className="h-4 w-4" /></button>
      </div>
      <GlassCard className="overflow-hidden">
        {entries === null ? (
          <div className="grid h-40 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-slate-500" /></div>
        ) : entries.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">{L("Pusty folder", "Empty folder")}</div>
        ) : (
          <div className="divide-y divide-white/[0.03] text-[13px]">
            {entries.map((e) => (
              <div
                key={e.path}
                onClick={(ev) => {
                  const next = new Set(ev.ctrlKey ? sel : []);
                  if (sel.has(e.path) && ev.ctrlKey) next.delete(e.path);
                  else next.add(e.path);
                  setSel(next);
                }}
                onDoubleClick={() => open(e)}
                className={cx("flex cursor-default items-center gap-3 px-4 py-2", sel.has(e.path) ? "bg-neon-purple/20" : "hover:bg-white/[0.03]")}
              >
                {e.isDir ? <Folder className="h-4 w-4 text-amber-300" /> : isText(e.name) ? <FileCode2 className="h-4 w-4 text-neon-cyan" /> : <File className="h-4 w-4 text-slate-500" />}
                <span className="min-w-0 flex-1 truncate text-slate-200">{e.name}</span>
                <span className="w-24 text-right text-[11px] text-slate-500">{e.isDir ? "" : fmtBytes(e.size)}</span>
                <span className="w-36 text-right text-[11px] text-slate-600">{e.modified ? fmtDate(e.modified) : ""}</span>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
      <p className="text-[11px] text-slate-500">{L("Dwuklik otwiera folder lub edytor plików tekstowych (options.txt, configi modów…). Ctrl+klik — zaznacz wiele.", "Double-click opens a folder or the text editor (options.txt, mod configs…). Ctrl+click selects multiple.")}</p>

      <Modal open={!!edit} onClose={() => setEdit(null)} wide>
        <ModalHeader title={edit?.path ?? ""} subtitle={inst.name} icon={<FileCode2 className="h-5 w-5" />} onClose={() => setEdit(null)} />
        <div className="h-[58vh] p-4">{edit && <CodeEditor value={edit.content} onChange={(v) => setEdit({ ...edit, content: v })} ext={edit.path.split(".").pop() ?? ""} />}</div>
        <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
          <Button icon={<X className="h-4 w-4" />} onClick={() => setEdit(null)}>{L("Zamknij", "Close")}</Button>
          <Button
            variant="primary"
            icon={<Save className="h-4 w-4" />}
            disabled={!edit || edit.content === edit.original}
            onClick={async () => {
              if (!edit) return;
              try {
                await api.instWrite(inst.id, edit.path, edit.content);
                toast(L("Zapisano", "Saved"), "success");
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
            if (!prompt?.value.trim()) return;
            const base = path ? `${path}/` : "";
            try {
              if (prompt.kind === "mkdir") await api.instMkdir(inst.id, base + prompt.value.trim());
              else if (prompt.target) await api.instRename(inst.id, prompt.target.path, base + prompt.value.trim());
              setPrompt(null);
              load(path);
            } catch (e) {
              toast(errMsg(e), "error");
            }
          }}
        >
          <Input autoFocus value={prompt?.value ?? ""} onChange={(e) => prompt && setPrompt({ ...prompt, value: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setPrompt(null)}>{L("Anuluj", "Cancel")}</Button>
            <Button type="submit" variant="primary">OK</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
