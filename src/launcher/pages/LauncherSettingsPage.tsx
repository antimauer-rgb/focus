import { L } from "../../lib/i18n";
import { useApp } from "../../store";
import { GlassCard, Input, Label, Select, Slider, Toggle } from "../../components/ui";
import { useLauncher } from "../launcherStore";

function Row({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 py-3">
      <div className="flex-1">
        <div className="text-sm font-medium text-slate-100">{title}</div>
        {text && <div className="text-[11.5px] text-slate-500">{text}</div>}
      </div>
      {children}
    </div>
  );
}

export function LauncherSettingsPage() {
  const { settings: s, saveSettings } = useLauncher();
  const { settings: app, updateSettings, totalRamMb } = useApp();
  const maxRam = Math.max(2048, Math.floor((totalRamMb * 0.75) / 512) * 512);
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="font-display text-2xl font-bold text-white">{L("Ustawienia launchera", "Launcher settings")}</h1>
      <GlassCard className="divide-y divide-white/[0.05] px-5">
        <Row title={L("Domyślny RAM dla gry", "Default game RAM")} text={`${(app.clientRamMb / 1024).toFixed(1)} GB · ${L("każda instancja może to nadpisać", "each instance can override it")}`}>
          <div className="w-64"><Slider value={app.clientRamMb} min={1024} max={maxRam} step={512} onChange={(v) => updateSettings({ clientRamMb: v })} /></div>
        </Row>
        <Row title={L("Rozdzielczość okna", "Window resolution")}>
          <div className="flex items-center gap-2">
            <Input className="!w-24" value={s.width ?? ""} onChange={(e) => saveSettings({ width: Number(e.target.value.replace(/\D/g, "")) || null })} />
            <span className="text-slate-500">×</span>
            <Input className="!w-24" value={s.height ?? ""} onChange={(e) => saveSettings({ height: Number(e.target.value.replace(/\D/g, "")) || null })} />
          </div>
        </Row>
        <Row title={L("Pełny ekran", "Fullscreen")}>
          <Toggle checked={s.fullscreen} onChange={(v) => saveSettings({ fullscreen: v })} />
        </Row>
        <Row title={L("Po uruchomieniu gry", "After the game launches")}>
          <Select className="!w-56" value={s.afterLaunch} onChange={(e) => saveSettings({ afterLaunch: e.target.value as "keep" | "minimize" })}>
            <option value="keep">{L("zostaw launcher otwarty", "keep the launcher open")}</option>
            <option value="minimize">{L("zminimalizuj launcher", "minimize the launcher")}</option>
          </Select>
        </Row>
        <Row title={L("Animacja ładowania gry", "Game loading animation")} text={L("Pełnoekranowe ładowanie, dopóki okno Minecrafta się nie pokaże", "Full-window loading screen until the Minecraft window appears")}>
          <Toggle checked={s.loadingScreen} onChange={(v) => saveSettings({ loadingScreen: v })} />
        </Row>
        <Row title={L("Otwieraj konsolę przy starcie", "Open the console on launch")}>
          <Toggle checked={s.openConsoleOnLaunch} onChange={(v) => saveSettings({ openConsoleOnLaunch: v })} />
        </Row>
        <Row title={L("Pokazuj snapshoty", "Show snapshots")} text={L("Wersje testowe Minecrafta na liście wersji", "Minecraft test versions in the version list")}>
          <Toggle checked={s.showSnapshots} onChange={(v) => saveSettings({ showSnapshots: v })} />
        </Row>
        <div className="py-3">
          <Label>{L("Globalne argumenty JVM", "Global JVM arguments")}</Label>
          <Input className="mt-1.5 font-mono text-xs" value={s.jvmArgs} placeholder="-XX:+AlwaysPreTouch" onChange={(e) => saveSettings({ jvmArgs: e.target.value })} />
        </div>
      </GlassCard>
    </div>
  );
}
