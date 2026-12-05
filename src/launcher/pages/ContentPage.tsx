import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { ArrowUpCircle, FilePlus2, Image, Loader2, Package, Puzzle, RefreshCw, Search, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errMsg, type ContentItem, type ContentKind, type Instance, type UpdateInfo } from "../../lib/api";
import { fmtBytes } from "../../lib/format";
import { L } from "../../lib/i18n";
import { useApp } from "../../store";
import { Button, cx, GlassCard, Toggle } from "../../components/ui";
import { useLauncher } from "../launcherStore";

const KINDS: { id: ContentKind; label: () => string; icon: JSX.Element; ext: string[] }[] = [
  { id: "mods", label: () => L("Mody", "Mods"), icon: <Puzzle className="h-4 w-4" />, ext: ["jar"] },
  { id: "resourcepacks", label: () => L("Paczki tekstur", "Resource packs"), icon: <Image className="h-4 w-4" />, ext: ["zip"] },
  { id: "shaderpacks", label: () => L("Shadery", "Shaders"), icon: <Sparkles className="h-4 w-4" />, ext: ["zip"] },
];

export function ContentPage({ inst }: { inst: Instance }) {
  const { toast } = useApp();
  const { setPage } = useLauncher();
  const [kind, setKind] = useState<ContentKind>("mods");
  const [items, setItems] = useState<ContentItem[] | null>(null);
  const [q, setQ] = useState("");
  const [updates, setUpdates] = useState<UpdateInfo[]>([]);
  const [checking, setChecking] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [busyFile, setBusyFile] = useState<string | null>(null);

  const load = useCallback(() => {
    setItems(null);
    api.content(inst.id, kind).then(setItems).catch((e) => {
      toast(errMsg(e), "error");
      setItems([]);
    });
  }, [inst.id, kind, toast]);
  useEffect(() => {
    load();
    setUpdates([]);
  }, [load]);

  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent(async (e) => {
      if (e.payload.type === "over" || e.payload.type === "enter") setDragOver(true);
      else if (e.payload.type === "leave") setDragOver(false);
      else if (e.payload.type === "drop") {
        setDragOver(false);
        try {
          const n = await api.contentAdd(inst.id, kind, e.payload.paths);
          toast(`${L("Dodano", "Added")}: ${n}`, "success");
          load();
        } catch (err) {
          toast(errMsg(err), "error");
        }
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, [inst.id, kind, load, toast]);

  const shown = useMemo(() => (items ?? []).filter((i) => (i.title ?? i.file).toLowerCase().includes(q.toLowerCase())), [items, q]);
  const k = KINDS.find((x) => x.id === kind)!;

  const checkUpdates = async () => {
    setChecking(true);
    try {
      const u = await api.contentUpdates(inst.id, kind);
      setUpdates(u);
      toast(u.length ? L(`Dostępne aktualizacje: ${u.length}`, `Updates available: ${u.length}`) : L("Wszystko aktualne ✓", "Everything up to date ✓"), u.length ? "info" : "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setChecking(false);
    }
  };
  const updateOne = async (u: UpdateInfo) => {
    setBusyFile(u.file);
    try {
      await api.contentUpdate(inst.id, kind, u.file, u.versionId);
      setUpdates((list) => list.filter((x) => x.file !== u.file));
      load();
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusyFile(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1">
          {KINDS.map((x) => (
            <button key={x.id} onClick={() => setKind(x.id)} className={cx("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition", kind === x.id ? "bg-white/10 text-white" : "text-slate-400 hover:text-slate-200")}>
              {x.icon}
              {x.label()}
            </button>
          ))}
        </div>
        <div className="flex h-9 flex-1 items-center gap-2 rounded-xl border border-white/[0.07] bg-black/25 px-3">
          <Search className="h-4 w-4 text-slate-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("Filtruj…", "Filter…")} className="flex-1 bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600" />
        </div>
        <Button size="sm" icon={checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUpCircle className="h-4 w-4" />} onClick={checkUpdates} disabled={checking}>
          {L("Sprawdź aktualizacje", "Check updates")}
        </Button>
        {updates.length > 0 && (
          <Button size="sm" variant="cyan" onClick={async () => { for (const u of updates) await updateOne(u); }}>
            {L(`Aktualizuj wszystko (${updates.length})`, `Update all (${updates.length})`)}
          </Button>
        )}
        <Button
          size="sm"
          icon={<FilePlus2 className="h-4 w-4" />}
          onClick={async () => {
            const f = await open({ multiple: true, filters: [{ name: k.label(), extensions: k.ext }] });
            if (!f) return;
            const n = await api.contentAdd(inst.id, kind, Array.isArray(f) ? f : [f]);
            toast(`${L("Dodano", "Added")}: ${n}`, "success");
            load();
          }}
        >
          {L("Dodaj plik", "Add file")}
        </Button>
        <Button size="sm" variant="primary" icon={<Package className="h-4 w-4" />} onClick={() => setPage("browse")}>
          {L("Przeglądaj", "Browse")}
        </Button>
        <button onClick={load} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white" title={L("Odśwież", "Refresh")}>
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      <GlassCard className={cx("overflow-hidden transition", dragOver && "shadow-glow-cyan border-neon-cyan/60")}>
        {items === null ? (
          <div className="grid h-40 place-items-center text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : shown.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {L("Pusto. Przeciągnij tu pliki albo zainstaluj coś z przeglądarki.", "Empty. Drag files here or install something from the browser.")}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.04]">
            {shown.map((it) => {
              const up = updates.find((u) => u.file === it.file);
              return (
                <div key={it.file} className={cx("flex items-center gap-3 px-4 py-2.5", !it.enabled && "opacity-50")}>
                  {it.iconUrl ? (
                    <img src={it.iconUrl} className="h-9 w-9 rounded-lg" loading="lazy" />
                  ) : (
                    <div className="grid h-9 w-9 place-items-center rounded-lg bg-white/[0.06] text-slate-500">{k.icon}</div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-100">{it.title ?? it.file.replace(/\.disabled$/, "")}</span>
                      {it.managed && <span className="rounded bg-fuchsia-500/15 px-1.5 text-[10px] font-semibold text-fuchsia-300">FOCUS</span>}
                      {up && <span className="rounded bg-sky-500/15 px-1.5 text-[10px] font-semibold text-sky-300">→ {up.version}</span>}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {it.version && <span className="mr-2 font-mono text-slate-400">{it.version}</span>}
                      {it.description ?? it.file}
                    </div>
                  </div>
                  <span className="w-16 text-right text-[11px] text-slate-500">{fmtBytes(it.size)}</span>
                  {up && (
                    <Button size="sm" variant="cyan" className="!h-7" loading={busyFile === it.file} onClick={() => updateOne(up)}>
                      {L("Aktualizuj", "Update")}
                    </Button>
                  )}
                  <Toggle
                    checked={it.enabled}
                    onChange={async (v) => {
                      try {
                        await api.contentToggle(inst.id, kind, it.file, v);
                        load();
                      } catch (e) {
                        toast(errMsg(e), "error");
                      }
                    }}
                  />
                  <button
                    title={L("Usuń", "Delete")}
                    onClick={async () => {
                      if (!window.confirm(L(`Usunąć ${it.title ?? it.file}?`, `Delete ${it.title ?? it.file}?`))) return;
                      await api.contentDelete(inst.id, kind, [it.file]).catch((e) => toast(errMsg(e), "error"));
                      load();
                    }}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
