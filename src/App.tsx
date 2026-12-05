import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import bg from "./assets/background.jpg";
import logo from "./assets/logo.png";
import { AuthGate } from "./components/AuthGate";
import { NewServerWizard } from "./components/NewServerWizard";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { Toasts } from "./components/Toasts";
import { Button, EmptyState } from "./components/ui";
import { useApp, type View } from "./store";
import { BackupsView } from "./views/BackupsView";
import { EnginesView } from "./views/EnginesView";
import { FilesView } from "./views/FilesView";
import { SchedulesView } from "./views/SchedulesView";
import { ServerView } from "./views/ServerView";
import { SftpView } from "./views/SftpView";
import { Plus, Server } from "lucide-react";

const views: Record<View, () => JSX.Element | null> = {
  server: ServerView,
  engines: EnginesView,
  files: FilesView,
  backups: BackupsView,
  sftp: SftpView,
  schedules: SchedulesView,
};

function Splash() {
  return (
    <motion.div
      key="splash"
      className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-6"
      exit={{ opacity: 0, scale: 1.04, filter: "blur(10px)" }}
      transition={{ duration: 0.5 }}
    >
      <motion.div className="relative" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 18 }}>
        <motion.div
          className="absolute -inset-6 rounded-[40px] bg-gradient-to-tr from-neon-purple/50 to-neon-cyan/40 blur-2xl"
          animate={{ opacity: [0.4, 0.9, 0.4] }}
          transition={{ duration: 2, repeat: Infinity }}
        />
        <img src={logo} className="relative h-28 w-28 rounded-[28px] shadow-2xl" draggable={false} />
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="text-center">
        <div className="font-display text-3xl font-bold tracking-[0.35em] text-gradient">FOCUS</div>
        <div className="mt-1 text-xs tracking-[0.3em] text-slate-500">BY TONYCERTIFIED</div>
      </motion.div>
      <div className="h-1 w-48 overflow-hidden rounded-full bg-white/10">
        <motion.div className="h-full w-1/3 rounded-full bg-gradient-to-r from-neon-purple to-neon-cyan" animate={{ x: ["-100%", "300%"] }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }} />
      </div>
    </motion.div>
  );
}

export default function App() {
  const { ready, profile, settings, view, active, setWizardOpen } = useApp();
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSplashDone(true), 1300);
    return () => clearTimeout(t);
  }, []);

  const showSplash = !ready || !splashDone;
  const ViewComp = views[view];
  const needsServer = view !== "server" || !active;

  return (
    <div className="h-full w-full p-[6px]">
      <div
        className="relative h-full w-full overflow-hidden rounded-[22px] border border-white/[0.09] bg-obsidian-950"
        style={{
          boxShadow: settings.glow
            ? "0 0 0 1px rgba(168,85,247,.25), 0 0 22px -2px rgba(168,85,247,.35), 0 0 40px -10px rgba(56,189,248,.35)"
            : "0 0 0 1px rgba(255,255,255,.06)",
        }}
      >
        {/* Atmospheric wallpaper */}
        <div className="pointer-events-none absolute inset-0">
          <img
            src={bg}
            className="absolute inset-0 h-full w-full scale-110 object-cover"
            style={{ filter: `blur(${settings.blur}px) saturate(1.25)` }}
            draggable={false}
          />
          <div className="absolute inset-0 bg-[#090712]/80" />
          <div className="absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-neon-purple/20 blur-[120px]" />
          <div className="absolute -bottom-40 right-0 h-[420px] w-[520px] rounded-full bg-neon-cyan/10 blur-[120px]" />
          <div className="grid-bg absolute inset-0" />
        </div>

        <div className="relative flex h-full flex-col">
          <TitleBar />
          <AnimatePresence mode="wait">
            {showSplash ? (
              <Splash key="splash" />
            ) : !profile ? (
              <AuthGate key="auth" />
            ) : (
              <motion.div key="main" className="flex min-h-0 flex-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
                <Sidebar />
                <main className="relative min-w-0 flex-1 overflow-hidden">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={view + (active?.name ?? "")}
                      className="absolute inset-0 overflow-y-auto px-8 pb-8 pt-4"
                      initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
                      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                      exit={{ opacity: 0, y: -8, filter: "blur(6px)" }}
                      transition={{ type: "spring", stiffness: 350, damping: 28 }}
                    >
                      {!active && needsServer ? (
                        <EmptyState
                          icon={<Server className="h-7 w-7" />}
                          title="No server yet"
                          text="Create your first Minecraft server — pick an engine and version, and Focus downloads everything for you."
                          action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setWizardOpen(true)}>Create Server</Button>}
                        />
                      ) : (
                        <ViewComp />
                      )}
                    </motion.div>
                  </AnimatePresence>
                </main>
              </motion.div>
            )}
          </AnimatePresence>
          <SettingsDrawer />
          <NewServerWizard />
          <Toasts />
        </div>
      </div>
    </div>
  );
}
