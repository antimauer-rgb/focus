import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Download, ExternalLink, Globe2, Heart, Image, Loader2, Package, Puzzle, Search, Sparkles, X } from "lucide-react";
import { WorldsBrowser } from "./WorldsBrowser";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, errMsg, type BrowseHit, type Instance, type MrCategory, type MrProject, type MrVersion } from "../../lib/api";
import { fmtBytes } from "../../lib/format";
import { L } from "../../lib/i18n";
import { play } from "../../hooks/useSound";
import { useApp } from "../../store";
import { Button, cx, GlassCard, Modal, Select } from "../../components/ui";
import { useLauncher } from "../launcherStore";
import { fmtNum, LoaderBadge } from "../meta";
import { VersionPicker } from "../NewInstanceModal";

const TYPES = [
  { id: "mod", label: () => L("Mody", "Mods"), icon: <Puzzle className="h-4 w-4" /> },
  { id: "modpack", label: () => L("Modpacki", "Modpacks"), icon: <Package className="h-4 w-4" /> },
  { id: "resourcepack", label: () => L("Paczki tekstur", "Resource packs"), icon: <Image className="h-4 w-4" /> },
  { id: "shader", label: () => L("Shadery", "Shaders"), icon: <Sparkles className="h-4 w-4" /> },
  { id: "world", label: () => L("Światy / mapy", "Worlds / maps"), icon: <Globe2 className="h-4 w-4" /> },
];
const SORTS = [
  { id: "relevance", label: () => L("Trafność", "Relevance") },
  { id: "downloads", label: () => L("Pobrania", "Downloads") },
  { id: "follows", label: () => L("Popularność", "Follows") },
  { id: "newest", label: () => L("Najnowsze", "Newest") },
  { id: "updated", label: () => L("Aktualizowane", "Updated") },
];
const CAT_PL: Record<string, string> = {
  adventure: "Przygoda", cursed: "Dziwne", decoration: "Dekoracje", economy: "Ekonomia", equipment: "Ekwipunek", food: "Jedzenie", "game-mechanics": "Mechaniki gry",
  library: "Biblioteki", magic: "Magia", management: "Zarządzanie", minigame: "Minigry", mobs: "Moby", optimization: "Optymalizacja", social: "Społeczne",
  storage: "Przechowywanie", technology: "Technologia", transportation: "Transport", utility: "Narzędzia", worldgen: "Generowanie świata",
  "16x": "16x", "32x": "32x", "64x": "64x", "128x": "128x", "256x": "256x", "512x+": "512x+", audio: "Dźwięk", blocks: "Bloki", combat: "Walka", "core-shaders": "Core shadery",
  entities: "Byty", environment: "Otoczenie", fonts: "Czcionki", gui: "GUI", items: "Przedmioty", locale: "Języki", modded: "Do modów", models: "Modele",
  realistic: "Realistyczne", simplistic: "Minimalistyczne", themed: "Tematyczne", tweaks: "Poprawki", "vanilla-like": "Jak vanilla", atmosphere: "Atmosfera",
  bloom: "Bloom", cartoon: "Kreskówkowe", colored_lighting: "Kolorowe światło", fantasy: "Fantasy", foliage: "Roślinność", "path-tracing": "Path tracing",
  pbr: "PBR", reflections: "Odbicia", shadows: "Cienie", "semi-realistic": "Pół-realistyczne", challenging: "Wyzwanie", "kitchen-sink": "Wszystko w jednym",
  lightweight: "Lekkie", multiplayer: "Multiplayer", quests: "Questy", potato: "Słabe PC", low: "Niskie", medium: "Średnie", high: "Wysokie", screenshot: "Do screenów",
};
export const catName = (c: string) => (L("x", "y") === "x" ? CAT_PL[c] ?? c : c.replace(/-/g, " "));

/** Minimal, safe markdown/HTML → HTML (escapes everything, then re-adds a few constructs). */
function renderMarkdown(src: string) {
  let s = src
    .replace(/<img[^>]*?src=["']([^"']+)["'][^>]*>/gi, (_, u) => `![](${u})`)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|center|span|details|summary|font|a|b|strong|i|em|u|h\d|ul|ol|li|table|tr|td|th|thead|tbody|hr)[^>]*>/gi, (m) => (/^<\/?(p|div|h\d|li|tr|hr)/i.test(m) ? "\n" : ""))
    .replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const safeUrl = (u: string) => (/^https:\/\//.test(u) ? u : "#");
  s = s
    .replace(/```([\s\S]*?)```/g, (_, c) => `<pre class="md-pre">${c}</pre>`)
    .replace(/!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g, (_, u) => `<img class="md-img" src="${safeUrl(u)}" loading="lazy"/>`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_, t, u) => `<a class="md-a" data-href="${safeUrl(u)}">${t}</a>`)
    .replace(/^###### (.*)$/gm, "<h6>$1</h6>")
    .replace(/^#### (.*)$/gm, "<h4>$1</h4>")
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/^# (.*)$/gm, "<h1>$1</h1>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|\W)\*([^*\n]+)\*(?=\W|$)/g, "$1<i>$2</i>")
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/^\s*[-*] (.*)$/gm, "<li>$1</li>")
    .replace(/^---+$/gm, "<hr/>")
    .replace(/\n{2,}/g, "<br/><br/>")
    .replace(/\n/g, "<br/>");
  return s;
}

function InstallButton({ hit, inst, installed, onInstalled, size = "sm" }: { hit: { projectId: string; projectType: string; title: string }; inst: Instance; installed: boolean; onInstalled: () => void; size?: "sm" | "md" }) {
  const { toast } = useApp();
  const { refresh, select, setPage } = useLauncher();
  const [busy, setBusy] = useState(false);
  const modpack = hit.projectType === "modpack";
  return (
    <Button
      size={size}
      variant={installed ? "ghost" : modpack ? "primary" : "cyan"}
      disabled={installed}
      loading={busy}
      icon={installed ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        try {
          if (modpack) {
            const ni = await api.mrpackInstall(hit.projectId);
            await refresh();
            select(ni.id);
            setPage("overview");
            toast(L(`Modpack „${ni.name}” zainstalowany jako nowa instancja`, `Modpack “${ni.name}” installed as a new instance`), "success");
          } else {
            const names = await api.instanceInstall(inst.id, hit.projectId);
            toast(`${L("Zainstalowano", "Installed")}: ${names.join(", ")}`, "success");
            play("chime");
            onInstalled();
          }
        } catch (err) {
          toast(errMsg(err), "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      {installed ? L("Zainstalowano", "Installed") : modpack ? L("Zainstaluj modpack", "Install modpack") : L("Zainstaluj", "Install")}
    </Button>
  );
}

function ProjectModal({ hit, inst, onClose, installed, onInstalled }: { hit: BrowseHit | null; inst: Instance; onClose: () => void; installed: boolean; onInstalled: () => void }) {
  const { toast } = useApp();
  const [p, setP] = useState<MrProject | null>(null);
  const [versions, setVersions] = useState<MrVersion[] | null>(null);
  const [tab, setTab] = useState<"about" | "gallery" | "versions">("about");
  const [img, setImg] = useState(0);
  const [allVersions, setAllVersions] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hit) return;
    setP(null);
    setVersions(null);
    setTab("about");
    api.mrProject(hit.projectId).then(setP).catch((e) => toast(errMsg(e), "error"));
  }, [hit, toast]);
  useEffect(() => {
    if (!hit || tab !== "versions") return;
    setVersions(null);
    const loaders = hit.projectType === "mod" ? [inst.loader === "quilt" ? "quilt" : inst.loader] : null;
    api.mrVersions(hit.projectId, allVersions ? null : inst.mcVersion, allVersions ? null : loaders).then(setVersions).catch(() => setVersions([]));
  }, [hit, tab, allVersions, inst]);

  const html = useMemo(() => (p ? renderMarkdown(p.body) : ""), [p]);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a[data-href]") as HTMLElement | null;
      if (a) {
        e.preventDefault();
        const u = a.dataset.href;
        if (u && u !== "#") api.openUrl(u);
      }
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [html]);

  return (
    <Modal open={!!hit} onClose={onClose} wide className="!max-w-5xl">
      {hit && (
        <div className="flex max-h-[80vh] flex-col">
          <div className="relative flex items-start gap-4 border-b border-white/[0.06] p-6">
            {hit.iconUrl ? <img src={hit.iconUrl} className="h-20 w-20 rounded-2xl" /> : <div className="grid h-20 w-20 place-items-center rounded-2xl bg-white/[0.06]"><Package className="h-8 w-8 text-slate-500" /></div>}
            <div className="min-w-0 flex-1">
              <div className="font-display text-2xl font-bold text-white">{hit.title}</div>
              <div className="text-sm text-slate-400">{L("od", "by")} <span className="text-slate-200">{hit.author}</span></div>
              <p className="mt-1.5 text-sm text-slate-300">{hit.description}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                <span className="flex items-center gap-1"><Download className="h-3.5 w-3.5" /> {fmtNum(hit.downloads)}</span>
                <span className="flex items-center gap-1"><Heart className="h-3.5 w-3.5" /> {fmtNum(hit.follows)}</span>
                {p?.license && <span>{p.license}</span>}
                {p?.sourceUrl && <button onClick={() => api.openUrl(p.sourceUrl!)} className="flex items-center gap-1 hover:text-white"><ExternalLink className="h-3.5 w-3.5" /> {L("Kod", "Source")}</button>}
                <button onClick={() => api.openUrl(`https://modrinth.com/${hit.projectType}/${hit.slug}`)} className="flex items-center gap-1 hover:text-white"><ExternalLink className="h-3.5 w-3.5" /> Modrinth</button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <InstallButton hit={hit} inst={inst} installed={installed} onInstalled={onInstalled} size="md" />
              <button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
          </div>
          <div className="flex gap-1 border-b border-white/[0.06] px-6">
            {(["about", "gallery", "versions"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={cx("relative px-3 py-2.5 text-[13px] font-medium", tab === t ? "text-white" : "text-slate-400 hover:text-slate-200")}>
                {t === "about" ? L("Opis", "About") : t === "gallery" ? `${L("Galeria", "Gallery")}${p?.gallery.length ? ` (${p.gallery.length})` : ""}` : L("Wersje", "Versions")}
                {tab === t && <motion.span layoutId="proj-tab" className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-neon-cyan" />}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            {!p ? (
              <div className="grid h-40 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-slate-500" /></div>
            ) : tab === "about" ? (
              <div ref={body} className="md-body selectable text-sm leading-relaxed text-slate-300" dangerouslySetInnerHTML={{ __html: html }} />
            ) : tab === "gallery" ? (
              p.gallery.length === 0 ? (
                <div className="text-center text-sm text-slate-500">{L("Brak zdjęć", "No images")}</div>
              ) : (
                <div>
                  <div className="relative overflow-hidden rounded-2xl bg-black/40">
                    <AnimatePresence mode="wait">
                      <motion.img key={img} src={p.gallery[img]} initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="mx-auto max-h-[46vh] object-contain" />
                    </AnimatePresence>
                    <button onClick={() => setImg((img - 1 + p.gallery.length) % p.gallery.length)} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"><ChevronLeft className="h-5 w-5" /></button>
                    <button onClick={() => setImg((img + 1) % p.gallery.length)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"><ChevronRight className="h-5 w-5" /></button>
                  </div>
                  <div className="mt-3 flex gap-2 overflow-x-auto">
                    {p.gallery.map((g, i) => (
                      <img key={g} src={g} onClick={() => setImg(i)} className={cx("h-16 cursor-pointer rounded-lg object-cover transition", i === img ? "ring-2 ring-neon-cyan" : "opacity-60 hover:opacity-100")} />
                    ))}
                  </div>
                </div>
              )
            ) : (
              <div>
                <label className="mb-3 flex items-center gap-2 text-xs text-slate-400">
                  <input type="checkbox" className="accent-fuchsia-500" checked={allVersions} onChange={(e) => setAllVersions(e.target.checked)} />
                  {L(`Pokaż wszystkie (nie tylko ${inst.mcVersion} / ${inst.loader})`, `Show all (not only ${inst.mcVersion} / ${inst.loader})`)}
                </label>
                {versions === null ? (
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />
                ) : versions.length === 0 ? (
                  <div className="text-center text-sm text-slate-500">{L("Brak zgodnych wersji", "No compatible versions")}</div>
                ) : (
                  <div className="divide-y divide-white/[0.04] rounded-xl border border-white/[0.06]">
                    {versions.map((v) => (
                      <div key={v.id} className="flex items-center gap-3 px-3 py-2.5">
                        <span className={cx("rounded px-1.5 text-[10px] font-bold uppercase", v.versionType === "release" ? "bg-emerald-500/15 text-emerald-300" : v.versionType === "beta" ? "bg-amber-500/15 text-amber-300" : "bg-rose-500/15 text-rose-300")}>{v.versionType[0]}</span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-slate-100">{v.name || v.versionNumber}</div>
                          <div className="truncate text-[11px] text-slate-500">{v.gameVersions.slice(-4).join(", ")} · {v.loaders.join(", ")} · {fmtBytes(v.size)}</div>
                        </div>
                        <span className="text-[11px] text-slate-500">{fmtNum(v.downloads)}</span>
                        <Button
                          size="sm"
                          className="!h-7"
                          icon={<Download className="h-3.5 w-3.5" />}
                          onClick={async () => {
                            try {
                              if (hit.projectType === "modpack") await api.mrpackInstall(hit.projectId, v.id);
                              else await api.instanceInstall(inst.id, hit.projectId, v.id);
                              toast(`${L("Zainstalowano", "Installed")}: ${v.versionNumber}`, "success");
                              onInstalled();
                            } catch (e) {
                              toast(errMsg(e), "error");
                            }
                          }}
                        >
                          {L("Instaluj", "Install")}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

export function BrowsePage({ inst }: { inst: Instance }) {
  const { toast } = useApp();
  const [type, setType] = useState("mod");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [version, setVersion] = useState(inst.mcVersion);
  const [cats, setCats] = useState<string[]>([]);
  const [sort, setSort] = useState("relevance");
  const [allCats, setAllCats] = useState<MrCategory[]>([]);
  const [hits, setHits] = useState<BrowseHit[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<BrowseHit | null>(null);
  const [installedIds, setInstalledIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    api.mrTags().then((t) => setAllCats(t.categories)).catch(() => {});
  }, []);
  const refreshInstalled = () => {
    Promise.all((["mods", "resourcepacks", "shaderpacks"] as const).map((k) => api.content(inst.id, k).catch(() => [])))
      .then((all) => setInstalledIds(new Set(all.flat().map((i) => i.projectId).filter(Boolean) as string[])))
      .catch(() => {});
  };
  useEffect(refreshInstalled, [inst.id]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    setOffset(0);
  }, [debounced, type, version, cats, sort]);
  useEffect(() => {
    if (type === "world") return;
    let alive = true;
    setHits(null);
    api
      .mrSearch({ query: debounced, projectType: type, gameVersion: type === "modpack" ? (version || null) : version, loader: type === "mod" ? inst.loader : null, categories: cats, sort, offset })
      .then((r) => {
        if (!alive) return;
        setHits(r.hits);
        setTotal(r.total);
      })
      .catch((e) => {
        if (alive) {
          setHits([]);
          toast(errMsg(e), "error");
        }
      });
    return () => {
      alive = false;
    };
  }, [debounced, type, version, cats, sort, offset, inst.loader, toast]);

  const typeCats = useMemo(() => {
    const t = type === "modpack" ? "modpack" : type;
    const list = allCats.filter((c) => c.project_type === t && c.header !== "resolutions" && c.header !== "performance impact");
    const groups: Record<string, MrCategory[]> = {};
    for (const c of list) (groups[c.header] ??= []).push(c);
    return groups;
  }, [allCats, type]);

  const modsBlocked = type === "mod" && inst.loader === "vanilla";

  return (
    <div className="flex gap-5">
      <div className="w-56 shrink-0 space-y-4">
        <div className="space-y-1">
          {TYPES.map((t) => (
            <button key={t.id} onClick={() => { setType(t.id); setCats([]); }} className={cx("flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition", type === t.id ? "bg-gradient-to-r from-neon-purple/30 to-transparent text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200")}>
              {t.icon}
              {t.label()}
            </button>
          ))}
        </div>
        <div>
          <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{L("Wersja gry", "Game version")}</div>
          <VersionPicker value={version} onChange={setVersion} snapshots={false} />
          {version !== inst.mcVersion && (
            <button onClick={() => setVersion(inst.mcVersion)} className="mt-1 text-[11px] text-neon-cyan hover:underline">← {inst.mcVersion} ({L("instancja", "instance")})</button>
          )}
        </div>
        {type === "mod" && (
          <div>
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">Loader</div>
            <LoaderBadge loader={inst.loader} />
          </div>
        )}
        {Object.entries(typeCats).map(([header, list]) => (
          <div key={header}>
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{header === "categories" ? L("Kategorie", "Categories") : header === "features" ? L("Funkcje", "Features") : header}</div>
            <div className="flex flex-wrap gap-1">
              {list.map((c) => {
                const on = cats.includes(c.name);
                return (
                  <button key={c.name} onClick={() => setCats(on ? cats.filter((x) => x !== c.name) : [...cats, c.name])} className={cx("flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition", on ? "border-neon-cyan/60 bg-neon-cyan/15 text-white" : "border-white/[0.07] text-slate-400 hover:text-slate-200")}>
                    <span className="h-3 w-3 [&>svg]:h-3 [&>svg]:w-3" dangerouslySetInnerHTML={{ __html: c.icon.startsWith("<svg") ? c.icon : "" }} />
                    {catName(c.name)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {type === "world" ? <WorldsBrowser inst={inst} version={version} /> : <div className="min-w-0 flex-1 space-y-3">
        <div className="flex gap-2">
          <div className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-white/[0.08] bg-black/30 px-3 focus-within:border-neon-purple/50">
            <Search className="h-4 w-4 text-slate-500" />
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L("Szukaj na Modrinth…", "Search Modrinth…")} className="flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-600" />
            {query && <button onClick={() => setQuery("")}><X className="h-4 w-4 text-slate-500" /></button>}
          </div>
          <Select className="!w-40" value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label()}</option>)}
          </Select>
        </div>
        {modsBlocked && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            {L("To instancja Vanilla — mody wymagają loadera. Zmień loader w Ustawieniach instancji albo stwórz nową (np. Fabric).", "This is a Vanilla instance — mods need a loader. Change it in instance Settings or create a new one (e.g. Fabric).")}
          </div>
        )}
        <div className="text-xs text-slate-500">{hits ? `${fmtNum(total)} ${L("wyników", "results")}` : " "}</div>
        {hits === null ? (
          <div className="grid grid-cols-2 gap-3 2xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[118px] animate-pulse rounded-2xl bg-white/[0.04]" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 2xl:grid-cols-3">
            {hits.map((h) => (
              <GlassCard key={h.projectId} hover onClick={() => setOpen(h)} className="cursor-pointer overflow-hidden p-3.5">
                <div className="flex gap-3">
                  {h.iconUrl ? <img src={h.iconUrl} loading="lazy" className="h-14 w-14 shrink-0 rounded-xl" /> : <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-white/[0.06]"><Package className="h-6 w-6 text-slate-500" /></div>}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-white">{h.title}</div>
                    <div className="truncate text-[11px] text-slate-500">{L("od", "by")} {h.author}</div>
                    <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-slate-400">{h.description}</p>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                    {h.categories.slice(0, 3).map((c) => <span key={c} className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-slate-400">{catName(c)}</span>)}
                  </div>
                  <span className="flex items-center gap-1 text-[11px] text-slate-500"><Download className="h-3 w-3" />{fmtNum(h.downloads)}</span>
                  {!modsBlocked && <InstallButton hit={h} inst={inst} installed={installedIds.has(h.projectId)} onInstalled={refreshInstalled} />}
                </div>
              </GlassCard>
            ))}
          </div>
        )}
        {hits && total > 24 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button size="sm" disabled={offset === 0} icon={<ChevronLeft className="h-4 w-4" />} onClick={() => setOffset(Math.max(0, offset - 24))}>{L("Wstecz", "Prev")}</Button>
            <span className="text-xs text-slate-500">{Math.floor(offset / 24) + 1} / {Math.ceil(Math.min(total, 10000) / 24)}</span>
            <Button size="sm" disabled={offset + 24 >= total} onClick={() => setOffset(offset + 24)}>{L("Dalej", "Next")} <ChevronRight className="h-4 w-4" /></Button>
          </div>
        )}
      </div>}
      <ProjectModal hit={open} inst={inst} onClose={() => setOpen(null)} installed={!!open && installedIds.has(open.projectId)} onInstalled={refreshInstalled} />
    </div>
  );
}
