import { AnimatePresence, motion } from "framer-motion";
import {
  Compass, FolderOpen, Gamepad2, Globe2, LayoutGrid, Loader2, Play, Plus, Puzzle, Search, Settings2, Shirt, SlidersHorizontal, Square, Terminal,
} from "lucide-react";
import { useMemo, useState } from "react";
import { api, errMsg, type Instance } from "../lib/api";
import { getLang, L } from "../lib/i18n";
import { play } from "../hooks/useSound";
import { useApp } from "../store";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Button, cx, EmptyState, spring } from "../components/ui";
import { LauncherProvider, useLauncher, type LauncherPage } from "./launcherStore";
import { fmtAgo, InstanceIcon, LoaderBadge } from "./meta";
import { NewInstanceModal } from "./NewInstanceModal";
import { OverviewPage } from "./pages/OverviewPage";
import { ContentPage } from "./pages/ContentPage";
import { BrowsePage } from "./pages/BrowsePage";
import { WorldsPage } from "./pages/WorldsPage";
import { InstFilesPage } from "./pages/InstFilesPage";
import { McConsolePage } from "./pages/McConsolePage";
import { InstanceSettingsPage } from "./pages/InstanceSettingsPage";
import { AccountsPage } from "./pages/AccountsPage";
import { LauncherSettingsPage } from "./pages/LauncherSettingsPage";

const INSTANCE_TABS: { id: LauncherPage; label: () => string; icon: JSX.Element }[] = [
  { id: "overview", label: () => L("Przegląd", "Overview"), icon: <LayoutGrid className="h-4 w-4" /> },
  { id: "content", label: () => L("Zawartość", "Content"), icon: <Puzzle className="h-4 w-4" /> },
  { id: "browse", label: () => L("Przeglądarka", "Browse"), icon: <Compass className="h-4 w-4" /> },
  { id: "worlds", label: () => L("Światy", "Worlds"), icon: <Globe2 className="h-4 w-4" /> },
  { id: "files", label: () => L("Pliki", "Files"), icon: <FolderOpen className="h-4 w-4" /> },
  { id: "console", label: () => L("Konsola", "Console"), icon: <Terminal className="h-4 w-4" /> },
  { id: "settings", label: () => L("Ustawienia", "Settings"), icon: <SlidersHorizontal className="h-4 w-4" /> },
];

export function PlayButton({ inst, size = "md" }: { inst: Instance; size?: "sm" | "md" | "lg" }) {
  const { client, launch } = useLauncher();
  const { toast } = useApp();
  const mine = client.instance === inst.id;
  const running = client.state === "running" && mine;
  const preparing = client.state === "preparing" && mine;
  const otherBusy = client.state !== "idle" && !mine;
  if (running) {
    return (
      <Button
        variant="danger"
        size={size === "lg" ? "lg" : "md"}
        icon={<Square className="h-4 w-4 fill-current" />}
        onClick={() => api.killMinecraft().catch((e) => toast(errMsg(e), "error"))}
        className={size === "lg" ? "min-w-[170px]" : ""}
      >
        {L("Zamknij grę", "Stop game")}
      </Button>
    );
  }
  return (
    <Button
      variant="success"
      size={size === "lg" ? "lg" : "md"}
      disabled={otherBusy || preparing}
      icon={preparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
      onClick={() => {
        play("whoosh");
        launch(inst);
      }}
      className={cx(size === "lg" && "min-w-[170px] text-base", size === "sm" && "!h-8 !px-3")}
    >
      {preparing ? L("Uruchamiam…", "Launching…") : L("Graj", "Play")}
    </Button>
  );
}

function InstanceList() {
  const { instances, selected, select, setPage, page, setNewOpen, client } = useLauncher();
  const [q, setQ] = useState("");
  const pl = getLang() === "pl";
  const list = useMemo(() => instances.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()) || i.mcVersion.includes(q)), [instances, q]);
  return (
    <aside className="flex w-[270px] shrink-0 flex-col border-r border-white/[0.06] bg-black/20">
      <div className="flex items-center gap-2 px-4 pb-2 pt-4">
        <div className="font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">{L("Biblioteka", "Library")}</div>
        <div className="ml-auto">
          <Button size="sm" variant="primary" className="!h-7 !px-2.5" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setNewOpen(true)}>
            {L("Nowa", "New")}
          </Button>
        </div>
      </div>
      <div className="px-3 pb-2">
        <div className="flex h-8 items-center gap-2 rounded-lg border border-white/[0.07] bg-black/30 px-2.5">
          <Search className="h-3.5 w-3.5 text-slate-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("Szukaj instancji…", "Search instances…")} className="min-w-0 flex-1 bg-transparent text-xs text-slate-200 outline-none placeholder:text-slate-600" />
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-2">
        {list.map((i) => {
          const sel = selected?.id === i.id && page !== "accounts" && page !== "launcher-settings";
          const live = client.instance === i.id && client.state !== "idle";
          return (
            <motion.button
              key={i.id}
              layout
              onClick={() => {
                select(i.id);
                if (page === "accounts" || page === "launcher-settings") setPage("overview");
              }}
              className={cx("group relative flex w-full items-center gap-3 rounded-xl p-2 text-left transition", sel ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}
            >
              {sel && <motion.span layoutId="inst-sel" transition={spring} className="absolute inset-y-2 left-0 w-[3px] rounded-full" style={{ background: i.color }} />}
              <InstanceIcon icon={i.icon} color={i.color} size="md" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-slate-100">{i.name}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-500">
                  <LoaderBadge loader={i.loader} />
                  <span className="font-mono">{i.mcVersion}</span>
                  {live ? <span className="text-emerald-400">● {client.state === "running" ? L("w grze", "in game") : L("start", "starting")}</span> : <span className="truncate">· {fmtAgo(i.lastPlayed, pl)}</span>}
                </div>
              </div>
            </motion.button>
          );
        })}
        {instances.length === 0 && (
          <div className="p-4 text-center text-xs text-slate-500">{L("Brak instancji. Stwórz pierwszą — wybierz wersję i loader.", "No instances yet. Create one — pick a version and a loader.")}</div>
        )}
      </div>
      <div className="space-y-1 border-t border-white/[0.06] p-2">
        {[
          { id: "accounts" as const, label: L("Konta i skiny", "Accounts & skins"), icon: <Shirt className="h-4 w-4" /> },
          { id: "launcher-settings" as const, label: L("Ustawienia launchera", "Launcher settings"), icon: <Settings2 className="h-4 w-4" /> },
        ].map((n) => (
          <button
            key={n.id}
            onClick={() => setPage(n.id)}
            className={cx("flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition", page === n.id ? "bg-white/[0.07] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200")}
          >
            {n.icon}
            {n.label}
          </button>
        ))}
      </div>
    </aside>
  );
}

function InstanceHeader({ inst }: { inst: Instance }) {
  const { page, setPage, client } = useLauncher();
  const running = client.instance === inst.id && client.state === "running";
  return (
    <div className="relative shrink-0 overflow-hidden border-b border-white/[0.06]">
      <div className="pointer-events-none absolute inset-0 opacity-60" style={{ background: `radial-gradient(ellipse at 0% 0%, ${inst.color}40, transparent 55%), radial-gradient(ellipse at 100% 100%, ${inst.color}1f, transparent 50%)` }} />
      <div className="relative flex items-center gap-4 px-7 pb-3 pt-5">
        <InstanceIcon icon={inst.icon} color={inst.color} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate font-display text-2xl font-bold text-white">{inst.name}</h1>
            {running && <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-300">● {L("W GRZE", "IN GAME")}</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-mono text-slate-300">Minecraft {inst.mcVersion}</span>
            <LoaderBadge loader={inst.loader} version={inst.loaderVersion ?? undefined} />
            {inst.focusClient && (inst.loader === "fabric" || inst.loader === "quilt") && (
              <span className="rounded-md border border-fuchsia-400/40 bg-fuchsia-500/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-fuchsia-300">Focus Client</span>
            )}
          </div>
        </div>
        <PlayButton inst={inst} size="lg" />
      </div>
      <div className="relative flex gap-1 px-5">
        {INSTANCE_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setPage(t.id)}
            className={cx("relative flex items-center gap-2 px-3.5 pb-3 pt-1.5 text-[13px] font-medium transition-colors", page === t.id ? "text-white" : "text-slate-400 hover:text-slate-200")}
          >
            {t.icon}
            {t.label()}
            {page === t.id && <motion.span layoutId="inst-tab" transition={spring} className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-neon-purple to-neon-cyan" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function Body() {
  const { selected, page, setNewOpen } = useLauncher();
  const { perf } = useApp();
  const global = page === "accounts" || page === "launcher-settings";
  if (!selected && !global) {
    return (
      <div className="grid flex-1 place-items-center p-8">
        <EmptyState
          icon={<Gamepad2 className="h-7 w-7" />}
          title={L("Twój launcher Minecrafta", "Your Minecraft launcher")}
          text={L(
            "Stwórz instancję: wybierz wersję i loader (Fabric, Quilt, Forge, NeoForge lub Vanilla). Mody, shadery i paczki tekstur zainstalujesz z przeglądarki jednym kliknięciem.",
            "Create an instance: pick a version and loader (Fabric, Quilt, Forge, NeoForge or Vanilla). Install mods, shaders and resource packs from the browser in one click.",
          )}
          action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setNewOpen(true)}>{L("Nowa instancja", "New instance")}</Button>}
        />
      </div>
    );
  }
  const pages: Record<LauncherPage, () => JSX.Element> = {
    overview: () => <OverviewPage inst={selected!} />,
    content: () => <ContentPage inst={selected!} />,
    browse: () => <BrowsePage inst={selected!} />,
    worlds: () => <WorldsPage inst={selected!} />,
    files: () => <InstFilesPage inst={selected!} />,
    console: () => <McConsolePage inst={selected!} />,
    settings: () => <InstanceSettingsPage inst={selected!} />,
    accounts: () => <AccountsPage />,
    "launcher-settings": () => <LauncherSettingsPage />,
  };
  const key = global ? page : `${selected!.id}-${page}`;
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {!global && <InstanceHeader inst={selected!} />}
      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={key}
            className={cx("absolute inset-0 overflow-y-auto px-7 pb-8 pt-5", page === "console" && "flex flex-col overflow-hidden")}
            initial={{ opacity: 0, y: perf ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <ErrorBoundary resetKey={key} compact>
              {pages[page]()}
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

export function LauncherShell() {
  return (
    <LauncherProvider>
      <motion.div className="flex min-h-0 flex-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
        <InstanceList />
        <Body />
        <NewInstanceModal />
      </motion.div>
    </LauncherProvider>
  );
}

