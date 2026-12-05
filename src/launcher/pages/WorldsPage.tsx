import { FolderOpen, Globe2, Loader2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errMsg, type Instance, type WorldInfo } from "../../lib/api";
import { fmtBytes, fmtDate } from "../../lib/format";
import { L } from "../../lib/i18n";
import { useApp } from "../../store";
import { EmptyState, GlassCard } from "../../components/ui";

export function WorldsPage({ inst }: { inst: Instance }) {
  const { toast } = useApp();
  const [worlds, setWorlds] = useState<WorldInfo[] | null>(null);
  const load = () => api.worlds(inst.id).then(setWorlds).catch(() => setWorlds([]));
  useEffect(() => {
    load();
  }, [inst.id]);
  if (worlds === null) return <Loader2 className="mx-auto mt-10 h-5 w-5 animate-spin text-slate-500" />;
  if (!worlds.length)
    return <EmptyState icon={<Globe2 className="h-7 w-7" />} title={L("Brak światów", "No worlds yet")} text={L("Światy z trybu jednoosobowego tej instancji pojawią się tutaj.", "Singleplayer worlds of this instance show up here.")} />;
  return (
    <div className="grid grid-cols-2 gap-3 2xl:grid-cols-3">
      {worlds.map((w) => (
        <GlassCard key={w.folder} className="flex items-center gap-3 p-3">
          {w.icon ? <img src={w.icon} className="h-14 w-14 rounded-xl [image-rendering:pixelated]" /> : <div className="grid h-14 w-14 place-items-center rounded-xl bg-emerald-500/15"><Globe2 className="h-6 w-6 text-emerald-300" /></div>}
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold text-white">{w.name}</div>
            <div className="text-[11px] text-slate-500">{w.modified ? fmtDate(w.modified) : ""} · {fmtBytes(w.size)}</div>
          </div>
          <button onClick={() => api.instOpen(inst.id, `saves/${w.folder}`)} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white" title={L("Otwórz folder", "Open folder")}>
            <FolderOpen className="h-4 w-4" />
          </button>
          <button
            onClick={async () => {
              if (!window.confirm(L(`Usunąć świat „${w.name}”? Tego nie da się cofnąć.`, `Delete world “${w.name}”? This can't be undone.`))) return;
              try {
                await api.instDelete(inst.id, [`saves/${w.folder}`]);
                load();
              } catch (e) {
                toast(errMsg(e), "error");
              }
            }}
            className="rounded-lg p-2 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
            title={L("Usuń", "Delete")}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </GlassCard>
      ))}
    </div>
  );
}
