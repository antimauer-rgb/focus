import { AnimatePresence, motion } from "framer-motion";
import { Plus, Server } from "lucide-react";
import { useEffect, useState } from "react";
import bg from "./assets/background.jpg";
import logo from "./assets/logo-256.png";
import { AccountSwitcher } from "./components/AccountSwitcher";
import { NewServerWizard } from "./components/NewServerWizard";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { Toasts } from "./components/Toasts";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LauncherShell } from "./launcher/LauncherShell";
import { LaunchOverlay } from "./launcher/LaunchOverlay";
import { MusicShell } from "./music/MusicShell";
import { MusicProvider } from "./music/musicStore";
import { Button, EmptyState } from "./components/ui";
import { useBlurredImage } from "./hooks/useBlurredImage";
import { L } from "./lib/i18n";
import { useApp, type View } from "./store";
import { BackupsView } from "./views/BackupsView";
import { CustomPluginsView } from "./views/CustomPluginsView";
import { EnginesView } from "./views/EnginesView";
import { FilesView } from "./views/FilesView";
import { SchedulesView } from "./views/SchedulesView";
import { ServerView } from "./views/ServerView";
import { RemoteView } from "./views/RemoteView";
import { SftpView } from "./views/SftpView";

const views: Record<View, () => JSX.Element | null> = {
  server: ServerView,
  engines: EnginesView,
  custom: CustomPluginsView,
  files: FilesView,
  backups: BackupsView,
  sftp: SftpView,
  schedules: SchedulesView,
};

function Splash() {
  return (
    <motion.div
      className="absolute inset-0 top-11 z-[60] flex flex-col items-center justify-center gap-6 bg-[#090712]/70"
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
    >
      <motion.div className="relative" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 220, damping: 20 }}>
        <div className="absolute -inset-6 rounded-[40px] bg-[radial-gradient(circle,rgba(168,85,247,.45),transparent_70%)]" />
        <img src={logo} className="relative h-28 w-28 rounded-[28px] shadow-2xl" draggable={false} />
      </motion.div>
      <div className="text-center">
        <div className="font-display text-3xl font-bold tracking-[0.35em] text-gradient">FOCUS</div>
        <div className="mt-1 text-xs tracking-[0.3em] text-slate-500">BY TONYCERTIFIED</div>
      </div>
      <div className="h-1 w-48 overflow-hidden rounded-full bg-white/10">
        <motion.div className="h-full w-1/3 rounded-full bg-gradient-to-r from-neon-purple to-neon-cyan" animate={{ x: ["-100%", "300%"] }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }} />
      </div>
    </motion.div>
  );
}

function MainShell() {
  const { view, active, setWizardOpen, perf, activeRemote, section } = useApp();
  if (section === "music") {
    return (
      <ErrorBoundary resetKey="music">
        <MusicShell />
      </ErrorBoundary>
    );
  }
  if (section === "launcher") {
    return (
      <ErrorBoundary resetKey="launcher">
        <LauncherShell />
      </ErrorBoundary>
    );
  }
  const ViewComp = views[view];
  const needsServer = view !== "custom" && (view !== "server" || !active);
  return (
    <motion.div className="flex min-h-0 flex-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
      <Sidebar />
      <main className="relative min-w-0 flex-1 overflow-hidden">
        {/* Enter-only page transition: no exit-wait, so a view can never get stuck invisible. */}
        <motion.div
          key={activeRemote ? `remote-${activeRemote.id}` : view + (active?.name ?? "")}
          className="absolute inset-0 overflow-y-auto px-8 pb-8 pt-4"
          initial={{ opacity: 0, y: perf ? 0 : 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={perf ? { duration: 0.15 } : { type: "spring", stiffness: 380, damping: 30 }}
        >
          {activeRemote ? (
            <RemoteView />
          ) : !active && needsServer ? (
            <EmptyState
              icon={<Server className="h-7 w-7" />}
              title={L("Brak serwerów", "No server yet")}
              text={L(
                "Postaw swój pierwszy serwer Minecraft — wybierz silnik i wersję, a Focus pobierze wszystko za Ciebie.",
                "Create your first Minecraft server — pick an engine and version, and Focus downloads everything for you.",
              )}
              action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setWizardOpen(true)}>{L("Stwórz serwer", "Create Server")}</Button>}
            />
          ) : (
            <ErrorBoundary resetKey={view + (active?.name ?? "")} compact>
              <ViewComp />
            </ErrorBoundary>
          )}
        </motion.div>
      </main>
    </motion.div>
  );
}

export default function App() {
  const { ready, profile, settings, perf } = useApp();
  const [splashDone, setSplashDone] = useState(false);
  const wallpaper = useBlurredImage(bg, settings.blur);

  useEffect(() => {
    const t = setTimeout(() => setSplashDone(true), 900);
    return () => clearTimeout(t);
  }, []);

  const showSplash = !ready || !splashDone;

  return (
    <div className={perf ? "perf h-full w-full p-[6px]" : "h-full w-full p-[6px]"}>
      <div
        className="relative h-full w-full overflow-hidden rounded-[22px] border border-white/[0.09] bg-obsidian-950"
        style={{
          boxShadow: settings.glow
            ? "0 0 0 1px rgba(168,85,247,.25), 0 0 22px -2px rgba(168,85,247,.35), 0 0 40px -10px rgba(56,189,248,.35)"
            : "0 0 0 1px rgba(255,255,255,.06)",
        }}
      >
        {/* Atmospheric wallpaper — pre-blurred once, no live GPU filters */}
        <div className="pointer-events-none absolute inset-0">
          {wallpaper && <img src={wallpaper} className="absolute inset-0 h-full w-full object-cover" draggable={false} />}
          <div className="absolute inset-0 bg-[#090712]/80" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_0%_0%,rgba(168,85,247,.22),transparent_45%),radial-gradient(ellipse_at_90%_100%,rgba(56,189,248,.12),transparent_45%)]" />
          <div className="grid-bg absolute inset-0" />
        </div>

        <MusicProvider>
        <div className="relative flex h-full flex-col">
          <TitleBar />
          {ready && (profile ? <MainShell key={profile.id} /> : <AccountSwitcher />)}
          <AnimatePresence>{showSplash && <Splash key="splash" />}</AnimatePresence>
          {profile && <LaunchOverlay />}
          <SettingsDrawer />
          <NewServerWizard />
          <div id="modal-root" className="pointer-events-none absolute inset-0 z-[70] [&>*]:pointer-events-auto" />
          <Toasts />
        </div>
        </MusicProvider>
      </div>
    </div>
  );
}
