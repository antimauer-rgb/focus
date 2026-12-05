import { AnimatePresence, motion } from "framer-motion";
import { L } from "../lib/i18n";
import { Check, Download, Loader2, Package, Puzzle, RefreshCw, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DownloadProgress } from "../components/DownloadProgress";
import { EngineCards } from "../components/EngineCards";
import { Badge, Button, cx, EmptyState, GlassCard, Label, rise, SectionTitle, Select, spring, stagger } from "../components/ui";
import { api, errMsg, type Engine, type ModHit } from "../lib/api";
import { engineLabel, fmtBytes, fmtCount } from "../lib/format";
import { play } from "../hooks/useSound";
import { useApp } from "../store";

const CATEGORIES = [
  { id: "", label: () => L("Wszystkie", "All") },
  { id: "optimization", label: () => L("Optymalizacja", "Optimization") },
  { id: "management", label: () => L("Administracja", "Admin") },
  { id: "economy", label: () => L("Ekonomia", "Economy") },
  { id: "worldgen", label: () => L("Generowanie świata", "WorldGen") },
  { id: "utility", label: () => L("Ochrona i narzędzia", "Security & Utility") },
  { id: "game-mechanics", label: () => L("Rozgrywka", "Gameplay") },
  { id: "social", label: () => L("Społeczność", "Social") },
];

function EngineInstaller() {
  const { active, statusOf, refreshServers, toast, progress } = useApp();
  const s = active!;
  const [engine, setEngine] = useState<Engine>(s.engine);
  const [versions, setVersions] = useState<string[]>([]);
  const [version, setVersion] = useState(s.mcVersion);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .engineVersions(engine)
      .then((v) => {
        setVersions(v);
        setVersion(v.includes(s.mcVersion) ? s.mcVersion : v[0] ?? "");
      })
      .catch((e) => toast(errMsg(e), "error"))
      .finally(() => setLoading(false));
  }, [engine]);

  const install = async () => {
    setBusy(true);
    try {
      await api.installEngine(s.name, engine, version);
      await refreshServers();
      toast(`${L("Zainstalowano", "Installed")} ${engineLabel[engine]} ${version}`, "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const same = engine === s.engine && version === s.mcVersion;
  const running = statusOf(s.name) !== "OFFLINE";
  return (
    <GlassCard className="p-5">
      <div className="mb-4 flex items-center gap-3">
        <h3 className="font-display text-[15px] font-semibold text-white">{L("Silnik serwera", "Server Engine")}</h3>
        <Badge tone="purple">
          {L("Zainstalowany", "Installed")}: {engineLabel[s.engine]} {s.mcVersion}
        </Badge>
        {s.build && <span className="text-[11px] text-slate-500">build {s.build}</span>}
      </div>
      <EngineCards value={engine} onChange={setEngine} />
      <div className="mt-4 flex items-end gap-3">
        <div className="w-60">
          <Label hint={loading ? L("pobieram…", "fetching…") : `${versions.length} ${L("wersji", "versions")}`}>{L("Wersja", "Version")}</Label>
          <Select value={version} onChange={(e) => setVersion(e.target.value)} disabled={loading}>
            {versions.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </Select>
        </div>
        <Button variant="primary" loading={busy} disabled={!version || running} icon={same ? <RefreshCw className="h-4 w-4" /> : <Download className="h-4 w-4" />} onClick={install}>
          {same ? L("Aktualizuj do najnowszego buildu", "Update to latest build") : `${L("Zainstaluj", "Install")} ${engineLabel[engine]} ${version}`}
        </Button>
        {running && <span className="pb-2.5 text-xs text-amber-300">{L("Zatrzymaj serwer, żeby zmienić silnik", "Stop the server to change engines")}</span>}
      </div>
      <div className="mt-3">
        <DownloadProgress p={busy ? progress[`engine:${s.name}`] : undefined} />
      </div>
    </GlassCard>
  );
}

function ModCard({ hit, state, onInstall }: { hit: ModHit; state: "idle" | "busy" | "done"; onInstall: () => void }) {
  return (
    <motion.div
      variants={rise}
      layout
      whileHover={{ y: -2, scale: 1.01 }}
      transition={spring}
      className="group flex flex-col rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-4 backdrop-blur-xl hover:border-neon-purple/40"
    >
      <div className="flex gap-3">
        {hit.iconUrl ? (
          <img src={hit.iconUrl} className="h-12 w-12 shrink-0 rounded-xl bg-black/30 object-cover" loading="lazy" />
        ) : (
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/[0.06]">
            <Package className="h-5 w-5 text-slate-400" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[15px] font-semibold text-white">{hit.title}</div>
          <div className="truncate text-[11.5px] text-slate-500">{L("autor", "by")} {hit.author}</div>
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-neon-cyan">
            <Download className="h-3 w-3" /> {fmtCount(hit.downloads)}
          </div>
        </div>
      </div>
      <p className="mt-3 line-clamp-2 flex-1 text-[12.5px] leading-snug text-slate-300/90">{hit.description}</p>
      <div className="mt-3 flex items-center gap-2">
        <div className="flex flex-1 gap-1 overflow-hidden">
          {hit.categories.slice(0, 2).map((c) => (
            <Badge key={c} tone="slate" className="!text-[10px]">
              {c}
            </Badge>
          ))}
        </div>
        <Button
          size="sm"
          variant={state === "done" ? "success" : "primary"}
          disabled={state !== "idle"}
          className={cx(state === "done" && "!opacity-100")}
          icon={state === "busy" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : state === "done" ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
          onClick={onInstall}
        >
          {state === "busy" ? L("Pobieram…", "Downloading…") : state === "done" ? L("Zainstalowano ✓", "Installed ✓") : L("Instaluj", "Install")}
        </Button>
      </div>
    </motion.div>
  );
}

function Marketplace() {
  const { active, toast } = useApp();
  const s = active!;
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("");
  const [hits, setHits] = useState<ModHit[]>([]);
  const [total, setTotal] = useState(0);
  const [supported, setSupported] = useState(true);
  const [folder, setFolder] = useState("plugins");
  const [loading, setLoading] = useState(false);
  const [states, setStates] = useState<Record<string, "busy" | "done">>({});
  const [installed, setInstalled] = useState<{ file: string; size: number }[]>([]);
  const debounce = useRef<number>();

  const loadInstalled = () => api.installedAddons(s.name).then(setInstalled).catch(() => {});

  const search = async (offset = 0) => {
    setLoading(true);
    try {
      const r = await api.modrinthSearch(s.name, query, cat || null, offset);
      setSupported(r.supported);
      setFolder(r.folder);
      setTotal(r.total);
      setHits((h) => (offset ? [...h, ...r.hits] : r.hits));
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => search(0), 350);
  }, [query, cat, s.engine, s.mcVersion]);
  useEffect(() => {
    loadInstalled();
  }, [s.name]);

  const install = async (h: ModHit) => {
    setStates((x) => ({ ...x, [h.projectId]: "busy" }));
    try {
      const file = await api.modrinthInstall(s.name, h.projectId);
      setStates((x) => ({ ...x, [h.projectId]: "done" }));
      toast(`${h.title} ${L("zainstalowany", "installed")} → ${folder}/${file}`, "success");
      loadInstalled();
    } catch (e) {
      setStates((x) => {
        const n = { ...x };
        delete n[h.projectId];
        return n;
      });
      toast(errMsg(e), "error");
    }
  };

  if (!supported)
    return (
      <GlassCard className="p-5">
        <EmptyState icon={<Puzzle className="h-7 w-7" />} title={L("Vanilla nie obsługuje pluginów", "No plugin support on Vanilla")} text={L("Przejdź na Paper, Purpur lub Folia (pluginy) albo Fabric (mody), żeby korzystać z Modrinth.", "Switch to Paper, Purpur or Folia for plugins, or Fabric for mods, to use the Modrinth marketplace.")} />
      </GlassCard>
    );

  return (
    <div className="space-y-4">
      <GlassCard className="p-5">
        <div className="mb-4 flex items-center gap-3">
          <h3 className="font-display text-[15px] font-semibold text-white">{L("Sklep Modrinth", "Modrinth Marketplace")}</h3>
          <Badge tone="cyan">
            {folder === "mods" ? L("Mody", "Mods") : L("Pluginy", "Plugins")} {L("dla", "for")} {engineLabel[s.engine]} {s.mcVersion}
          </Badge>
          <span className="ml-auto text-xs text-slate-500">{fmtCount(total)} compatible projects</span>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`${L("Szukaj", "Search")} ${folder === "mods" ? L("modów", "mods") : L("pluginów", "plugins")} — ${L("np.", "e.g.")} LuckPerms, EssentialsX, Chunky…`}
            className="h-12 w-full rounded-2xl border border-white/10 bg-black/30 pl-11 pr-4 text-sm outline-none transition focus:border-neon-purple/60 focus:shadow-[0_0_0_4px_rgba(168,85,247,.15)]"
          />
          {loading && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-neon-cyan" />}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                play("click");
                setCat(c.id);
              }}
              className={cx("relative rounded-full px-3.5 py-1.5 text-xs font-medium transition", cat === c.id ? "text-white" : "text-slate-400 hover:text-slate-200")}
            >
              {cat === c.id && <motion.div layoutId="catPill" transition={spring} className="absolute inset-0 rounded-full border border-neon-purple/50 bg-neon-purple/25 shadow-glow" />}
              <span className="relative">{c.label()}</span>
            </button>
          ))}
        </div>
      </GlassCard>

      <motion.div key={query + cat} variants={stagger} initial="hidden" animate="show" className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        {hits.map((h) => (
          <ModCard
            key={h.projectId}
            hit={h}
            state={states[h.projectId] ?? (installed.some((f) => f.file.toLowerCase().includes(h.slug.toLowerCase())) ? "done" : "idle")}
            onInstall={() => install(h)}
          />
        ))}
      </motion.div>
      {!loading && hits.length === 0 && <EmptyState icon={<Search className="h-6 w-6" />} title={L("Nic nie znaleziono", "Nothing found")} text={L("Spróbuj innej frazy albo kategorii.", "Try a different search term or category.")} />}
      {hits.length < total && hits.length > 0 && (
        <div className="flex justify-center">
          <Button variant="ghost" loading={loading} onClick={() => search(hits.length)}>
            {L("Załaduj więcej", "Load more")}
          </Button>
        </div>
      )}

      <GlassCard className="p-5">
        <h3 className="mb-3 font-display text-[15px] font-semibold text-white">
          {L("Zainstalowane w", "Installed in")} /{folder} <span className="text-sm font-normal text-slate-500">({installed.length})</span>
        </h3>
        <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
          <AnimatePresence>
            {installed.map((f) => (
              <motion.div key={f.file} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2 text-xs">
                <Package className="h-3.5 w-3.5 text-neon-purple" />
                <span className="flex-1 truncate font-mono text-slate-200">{f.file}</span>
                <span className="text-slate-500">{fmtBytes(f.size)}</span>
              </motion.div>
            ))}
          </AnimatePresence>
          {installed.length === 0 && <p className="text-xs text-slate-500">{L("Jeszcze nic nie zainstalowano.", "Nothing installed yet.")}</p>}
        </div>
      </GlassCard>
    </div>
  );
}

export function EnginesView() {
  return (
    <div>
      <SectionTitle icon={<Puzzle className="h-5 w-5" />} title={L("Silniki i pluginy", "Engines & Plugins")} subtitle={L("Instaluj silnik serwera i przeglądaj Modrinth w poszukiwaniu dodatków", "Install server software and browse Modrinth for compatible add-ons")} />
      <div className="space-y-5">
        <EngineInstaller />
        <Marketplace />
      </div>
    </div>
  );
}
