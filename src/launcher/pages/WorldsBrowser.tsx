import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Download, ExternalLink, Globe2, HardDrive, KeyRound, Loader2, Search, Server, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, cx, GlassCard, Input, Modal, Select } from "../../components/ui";
import { api, errMsg, worldsApi, type CfWorld, type CfWorldFile, type Instance } from "../../lib/api";
import { fmtBytes } from "../../lib/format";
import { L } from "../../lib/i18n";
import { useApp } from "../../store";
import { fmtNum } from "../meta";

const SORTS = [
  { id: "popularity", label: () => L("Popularność", "Popularity") },
  { id: "downloads", label: () => L("Pobrania", "Downloads") },
  { id: "updated", label: () => L("Aktualizowane", "Updated") },
  { id: "name", label: () => L("Nazwa", "Name") },
];

function KeySetup() {
  const { settings, updateSettings } = useApp();
  const [key, setKey] = useState(settings.curseforgeKey);
  return (
    <GlassCard className="mx-auto mt-8 max-w-lg p-6 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-orange-500/20 text-orange-300">
        <KeyRound className="h-6 w-6" />
      </div>
      <h3 className="mt-3 font-display text-lg font-bold text-white">{L("Mapy z CurseForge", "Maps from CurseForge")}</h3>
      <p className="mt-1 text-[12.5px] text-slate-400">
        {L(
          "Tysiące darmowych map (przygodowe, parkour, miasta, survival). CurseForge wymaga darmowego klucza API — załóż konto na console.curseforge.com, skopiuj klucz z zakładki „API keys” i wklej go tutaj.",
          "Thousands of free maps (adventure, parkour, cities, survival). CurseForge needs a free API key — sign up at console.curseforge.com, copy the key from “API keys” and paste it here.",
        )}
      </p>
      <div className="mt-4 flex gap-2">
        <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="$2a$10$…" className="font-mono text-xs" />
        <Button variant="primary" disabled={key.trim().length < 10} onClick={() => updateSettings({ curseforgeKey: key.trim() })}>
          {L("Zapisz", "Save")}
        </Button>
      </div>
      <Button size="sm" variant="subtle" className="mt-3" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => api.openUrl("https://console.curseforge.com/")}>
        console.curseforge.com
      </Button>
    </GlassCard>
  );
}

function InstallModal({ world, inst, onClose }: { world: CfWorld | null; inst: Instance; onClose: () => void }) {
  const { toast, servers, statusOf } = useApp();
  const [files, setFiles] = useState<CfWorldFile[] | null>(null);
  const [fileId, setFileId] = useState<number | null>(null);
  const [target, setTarget] = useState<"instance" | "server">("instance");
  const [server, setServer] = useState<string>(servers[0]?.name ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!world) return;
    setFiles(null);
    setFileId(null);
    worldsApi
      .files(world.id)
      .then((f) => {
        setFiles(f);
        const best = f.find((x) => x.downloadUrl && x.versions.includes(inst.mcVersion)) ?? f.find((x) => x.downloadUrl) ?? f[0];
        setFileId(best?.id ?? null);
      })
      .catch((e) => {
        setFiles([]);
        toast(errMsg(e), "error");
      });
  }, [world?.id]);

  if (!world) return null;
  const file = files?.find((f) => f.id === fileId) ?? null;
  const serverBusy = target === "server" && !!server && statusOf(server) !== "OFFLINE";

  const install = async () => {
    if (!file?.downloadUrl) return;
    setBusy(true);
    try {
      const where = await worldsApi.install(file.downloadUrl, file.fileName, world.name, target, target === "instance" ? inst.id : server);
      toast(
        target === "instance"
          ? L(`„${world.name}” jest w Twoich światach (${where}) — odpal grę i wybierz go w Jednym graczu.`, `“${world.name}” is in your worlds (${where}) — start the game and pick it in Singleplayer.`)
          : L(`„${world.name}” jest teraz głównym światem serwera ${server}. Stary świat zachowano jako kopię.`, `“${world.name}” is now the main world of ${server}. The old world was kept as a backup.`),
        "success",
      );
      onClose();
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!world} onClose={onClose} wide>
      <div className="relative h-44 overflow-hidden">
        {world.screenshot || world.logo ? <img src={world.screenshot ?? world.logo!} className="h-full w-full object-cover" /> : <div className="h-full w-full bg-gradient-to-br from-emerald-500/30 to-sky-500/20" />}
        <div className="absolute inset-0 bg-gradient-to-t from-obsidian-900 via-obsidian-900/40 to-transparent" />
        <button onClick={onClose} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-black/50 text-white/80 hover:text-white">
          <X className="h-4 w-4" />
        </button>
        <div className="absolute bottom-3 left-5 right-5">
          <div className="font-display text-2xl font-bold text-white">{world.name}</div>
          <div className="text-[12px] text-slate-300">
            {L("od", "by")} {world.author} · <Download className="inline h-3 w-3" /> {fmtNum(world.downloads)} · {L("darmowa", "free")}
          </div>
        </div>
      </div>
      <div className="space-y-4 p-5">
        <p className="text-[13px] text-slate-300">{world.summary}</p>
        <div>
          <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{L("Wersja mapy", "Map version")}</div>
          {files === null ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> {L("Ładuję pliki…", "Loading files…")}
            </div>
          ) : files.length === 0 ? (
            <div className="text-xs text-slate-500">{L("Brak plików do pobrania.", "No downloadable files.")}</div>
          ) : (
            <Select value={fileId ?? ""} onChange={(e) => setFileId(Number(e.target.value))}>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} {f.versions.length ? `· MC ${f.versions.slice(0, 3).join(", ")}` : ""} · {fmtBytes(f.size)}
                  {f.downloadUrl ? "" : ` · ${L("tylko na stronie", "website only")}`}
                </option>
              ))}
            </Select>
          )}
        </div>
        <div>
          <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{L("Gdzie wgrać", "Install to")}</div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: "instance" as const, icon: <HardDrive className="h-4 w-4" />, title: L("Moje światy", "My worlds"), text: L(`Folder saves instancji „${inst.name}”`, `Saves of “${inst.name}”`) },
              { id: "server" as const, icon: <Server className="h-4 w-4" />, title: L("Serwer — główny świat", "Server — main world"), text: L("Podmienia świat serwera (stary zostaje jako kopia)", "Replaces the server world (old one kept as backup)") },
            ].map((o) => (
              <button
                key={o.id}
                disabled={o.id === "server" && servers.length === 0}
                onClick={() => setTarget(o.id)}
                className={cx("rounded-xl border p-3 text-left transition disabled:opacity-40", target === o.id ? "border-neon-purple/60 bg-neon-purple/15" : "border-white/10 bg-white/[0.03] hover:border-white/20")}
              >
                <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
                  {o.icon}
                  {o.title}
                </div>
                <div className="mt-0.5 text-[11.5px] text-slate-400">{o.text}</div>
              </button>
            ))}
          </div>
          {target === "server" && (
            <div className="mt-2">
              <Select value={server} onChange={(e) => setServer(e.target.value)}>
                {servers.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name} · {s.engine} {s.mcVersion}
                  </option>
                ))}
              </Select>
              {serverBusy && <div className="mt-1.5 text-[11.5px] text-amber-300">{L("Najpierw zatrzymaj ten serwer.", "Stop this server first.")}</div>}
            </div>
          )}
        </div>
        <div className="flex items-center justify-between pt-1">
          {world.url ? (
            <Button size="sm" variant="subtle" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => api.openUrl(world.url!)}>
              CurseForge
            </Button>
          ) : (
            <span />
          )}
          {file && !file.downloadUrl ? (
            <Button variant="ghost" icon={<ExternalLink className="h-4 w-4" />} onClick={() => world.url && api.openUrl(`${world.url}/files/${file.id}`)}>
              {L("Autor pozwala pobrać tylko ze strony", "Author allows website downloads only")}
            </Button>
          ) : (
            <Button variant="primary" loading={busy} disabled={!file || serverBusy || (target === "server" && !server)} icon={<Download className="h-4 w-4" />} onClick={install}>
              {target === "instance" ? L("Pobierz do światów", "Download to worlds") : L("Ustaw jako świat serwera", "Set as server world")}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function WorldsBrowser({ inst, version }: { inst: Instance; version: string }) {
  const { settings, toast } = useApp();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sort, setSort] = useState("popularity");
  const [hits, setHits] = useState<CfWorld[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<CfWorld | null>(null);
  const hasKey = !!settings.curseforgeKey.trim();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 350);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => setOffset(0), [debounced, sort, version]);
  useEffect(() => {
    if (!hasKey) return;
    let alive = true;
    setHits(null);
    worldsApi
      .search({ query: debounced, gameVersion: version || null, sort, offset })
      .then((r) => {
        if (!alive) return;
        setHits(r.hits);
        setTotal(r.total);
      })
      .catch((e) => {
        if (!alive) return;
        setHits([]);
        toast(errMsg(e), "error");
      });
    return () => {
      alive = false;
    };
  }, [debounced, sort, offset, version, hasKey, toast]);

  if (!hasKey) return <KeySetup />;

  return (
    <div className="min-w-0 flex-1 space-y-3">
      <div className="flex gap-2">
        <div className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-white/[0.08] bg-black/30 px-3 focus-within:border-neon-purple/50">
          <Search className="h-4 w-4 text-slate-500" />
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L("Szukaj map (darmowe, CurseForge)…", "Search maps (free, CurseForge)…")} className="flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-600" />
          {query && (
            <button onClick={() => setQuery("")}>
              <X className="h-4 w-4 text-slate-500" />
            </button>
          )}
        </div>
        <Select className="!w-40" value={sort} onChange={(e) => setSort(e.target.value)}>
          {SORTS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label()}
            </option>
          ))}
        </Select>
      </div>
      <div className="text-xs text-slate-500">{hits ? `${fmtNum(total)} ${L("map", "maps")}${version ? ` · MC ${version}` : ""}` : " "}</div>
      {hits === null ? (
        <div className="grid grid-cols-2 gap-3 2xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-[210px] animate-pulse rounded-2xl bg-white/[0.04]" />
          ))}
        </div>
      ) : hits.length === 0 ? (
        <div className="py-16 text-center text-sm text-slate-500">
          <Globe2 className="mx-auto mb-2 h-8 w-8 opacity-40" />
          {L("Nic nie znaleziono — spróbuj innej wersji gry albo frazy.", "Nothing found — try another game version or phrase.")}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 2xl:grid-cols-3">
          <AnimatePresence>
            {hits.map((w, i) => (
              <motion.div key={w.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }}>
                <GlassCard hover onClick={() => setOpen(w)} className="group cursor-pointer overflow-hidden p-0">
                  <div className="relative h-28 overflow-hidden">
                    {w.screenshot || w.logo ? (
                      <img src={w.screenshot ?? w.logo!} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
                    ) : (
                      <div className="h-full w-full bg-gradient-to-br from-emerald-500/30 to-sky-500/20" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
                    <span className="absolute right-2 top-2 rounded-md bg-emerald-500/90 px-1.5 py-0.5 text-[10px] font-bold text-black">{L("DARMOWA", "FREE")}</span>
                    <div className="absolute bottom-2 left-3 right-3 truncate font-semibold text-white">{w.name}</div>
                  </div>
                  <div className="p-3">
                    <p className="line-clamp-2 h-[34px] text-[12px] leading-snug text-slate-400">{w.summary}</p>
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                      <span className="truncate">{w.author}</span>
                      <span className="ml-auto flex items-center gap-1">
                        <Download className="h-3 w-3" />
                        {fmtNum(w.downloads)}
                      </span>
                      {w.versions[0] && <span className="rounded bg-white/[0.06] px-1.5 py-0.5">{w.versions[0]}</span>}
                    </div>
                  </div>
                </GlassCard>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      {hits && total > 24 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button size="sm" disabled={offset === 0} icon={<ChevronLeft className="h-4 w-4" />} onClick={() => setOffset(Math.max(0, offset - 24))}>
            {L("Wstecz", "Prev")}
          </Button>
          <span className="text-xs text-slate-500">
            {Math.floor(offset / 24) + 1} / {Math.ceil(Math.min(total, 10000) / 24)}
          </span>
          <Button size="sm" disabled={offset + 24 >= total} onClick={() => setOffset(offset + 24)}>
            {L("Dalej", "Next")} <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
      <InstallModal world={open} inst={inst} onClose={() => setOpen(null)} />
    </div>
  );
}
