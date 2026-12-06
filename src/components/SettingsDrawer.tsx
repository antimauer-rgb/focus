import { open } from "@tauri-apps/plugin-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Coffee, Crown, FolderOpen, Gauge, Gamepad2, Languages, LogOut, MemoryStick, Search, Sparkles, Users, Volume2, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, errMsg, type JavaInstall } from "../lib/api";
import { L } from "../lib/i18n";
import { play } from "../hooks/useSound";
import { useApp } from "../store";
import { Badge, Button, cx, Input, Label, Slider, spring, Toggle } from "./ui";

function Row({ title, desc, children, icon }: { title: string; desc?: string; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      {icon && <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-slate-300">{icon}</div>}
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-medium text-slate-100">{title}</div>
        {desc && <div className="text-[11.5px] text-slate-500">{desc}</div>}
      </div>
      {children}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-neon-cyan/80">{title}</div>
      <div className="divide-y divide-white/[0.05]">{children}</div>
    </div>
  );
}

export function SettingsDrawer() {
  const { drawerOpen, setDrawerOpen, profile, setProfile, settings, updateSettings, totalRamMb, toast, active, refreshServers, focusRoot } = useApp();
  const [name, setName] = useState(profile?.username ?? "");
  const [javas, setJavas] = useState<JavaInstall[]>([]);
  const [scanning, setScanning] = useState(false);
  const [jvm, setJvm] = useState(settings.jvmArgs);
  const [cfKey, setCfKey] = useState(settings.curseforgeKey);
  const [spId, setSpId] = useState(settings.spotifyClientId);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    setName(profile?.username ?? "");
    setJvm(settings.jvmArgs);
    setCfKey(settings.curseforgeKey);
    setSpId(settings.spotifyClientId);
    if (javas.length === 0) scan();
  }, [drawerOpen]);

  const scan = async () => {
    setScanning(true);
    try {
      setJavas(await api.scanJava());
    } finally {
      setScanning(false);
    }
  };

  const saveName = async () => {
    if (!profile || name === profile.username) return;
    try {
      setProfile(await api.updateProfile(profile.id, name));
      toast(L("Nick zmieniony", "Username updated"), "success");
    } catch (e) {
      toast(errMsg(e), "error");
      setName(profile.username);
    }
  };

  const onAvatar = (file: File) => {
    if (!profile) return;
    const img = new Image();
    const reader = new FileReader();
    reader.onload = () => {
      img.onload = async () => {
        const c = document.createElement("canvas");
        c.width = c.height = 192;
        const ctx = c.getContext("2d")!;
        const s = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 192, 192);
        try {
          setProfile(await api.updateProfile(profile.id, undefined, c.toDataURL("image/png")));
          toast(L("Avatar zaktualizowany", "Avatar updated"), "success");
        } catch (e) {
          toast(errMsg(e), "error");
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const pickJava = async () => {
    const f = await open({ multiple: false, filters: [{ name: "Java", extensions: ["exe"] }], title: L("Wybierz java.exe", "Select java.exe") });
    if (typeof f === "string") {
      try {
        const j = await api.checkJava(f);
        await updateSettings({ javaPath: j.path });
        toast(`${L("Używam", "Using")} ${j.version}`, "success");
      } catch (e) {
        toast(errMsg(e), "error");
      }
    }
  };

  const maxRam = Math.max(2048, Math.floor(totalRamMb / 512) * 512);
  const toSwitcher = async () => {
    await api.logout().catch(() => {});
    setDrawerOpen(false);
    setProfile(null);
  };
  const [msBusy, setMsBusy] = useState(false);
  const msLogin = async () => {
    setMsBusy(true);
    try {
      const p = await api.msLogin();
      setProfile(p);
      toast(L(`Zalogowano jako ${p.username} (Premium)`, `Signed in as ${p.username} (Premium)`), "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setMsBusy(false);
    }
  };
  const serverRam = active?.ramMb ?? null;

  return (
    <AnimatePresence>
      {drawerOpen && (
        <>
          <motion.div
            className="absolute inset-0 z-40 bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDrawerOpen(false)}
          />
          <motion.aside
            initial={{ x: "-104%" }}
            animate={{ x: 0 }}
            exit={{ x: "-104%" }}
            transition={spring}
            className="absolute bottom-0 left-0 top-11 z-50 flex w-[460px] flex-col rounded-r-3xl border-r border-white/10 bg-obsidian-900/95 shadow-[30px_0_80px_-20px_rgba(0,0,0,.9)] backdrop-blur-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">{L("Profil i ustawienia", "Profile & Settings")}</h2>
                <p className="text-xs text-slate-500">{L("Konto, Java i preferencje aplikacji", "Account, Java runtime and app preferences")}</p>
              </div>
              <Button variant="subtle" size="sm" className="!h-8 !w-8 !px-0" icon={<X className="h-4 w-4" />} onClick={() => setDrawerOpen(false)} />
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Profile */}
              <Section title={L("Profil", "Profile")}>
                <div className="flex items-center gap-4 py-3">
                  <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} onClick={() => fileRef.current?.click()} className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl">
                    {profile?.avatar ? (
                      <img src={profile.avatar} className="h-full w-full object-cover [image-rendering:pixelated]" />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-gradient-to-br from-neon-purple to-neon-cyan text-3xl font-bold text-white">{profile?.username.slice(0, 1).toUpperCase()}</div>
                    )}
                    <div className="absolute inset-0 grid place-items-center bg-black/55 opacity-0 transition group-hover:opacity-100">
                      <Camera className="h-5 w-5 text-white" />
                    </div>
                  </motion.button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && onAvatar(e.target.files[0])} />
                  <div className="flex-1 space-y-2">
                    <Label>{L("Nick", "Username")}</Label>
                    <Input value={name} disabled={profile?.premium} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && saveName()} />
                    <div className="flex items-center gap-2">
                      {profile?.premium ? (
                        <Badge tone="amber">
                          <Crown className="h-3 w-3" /> Minecraft Premium
                        </Badge>
                      ) : (
                        <Badge tone={profile?.localOnly ? "cyan" : "purple"}>{profile?.localOnly ? L("Profil lokalny", "Local profile") : L("Konto Focus", "Focus account")}</Badge>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-3">
                  <Button variant="cyan" size="sm" icon={<Users className="h-3.5 w-3.5" />} onClick={toSwitcher}>
                    {L("Przełącz / dodaj konto", "Switch / add account")}
                  </Button>
                  {!profile?.premium && (
                    <Button variant="ghost" size="sm" loading={msBusy} icon={<Crown className="h-3.5 w-3.5 text-amber-300" />} onClick={msLogin}>
                      {L("Zaloguj Microsoft (Premium)", "Sign in with Microsoft")}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" icon={<LogOut className="h-3.5 w-3.5" />} onClick={toSwitcher}>
                    {L("Wyloguj", "Log out")}
                  </Button>
                </div>
              </Section>

              {/* Language & performance */}
              <Section title={L("Język i wydajność", "Language & performance")}>
                <Row title={L("Język", "Language")} icon={<Languages className="h-4 w-4 text-neon-cyan" />}>
                  <div className="flex rounded-xl border border-white/10 bg-black/30 p-1">
                    {(["pl", "en"] as const).map((l) => (
                      <button
                        key={l}
                        onClick={() => {
                          play("click");
                          updateSettings({ language: l });
                        }}
                        className={cx("relative rounded-lg px-3 py-1 text-xs font-medium transition", settings.language === l ? "text-white" : "text-slate-400 hover:text-slate-200")}
                      >
                        {settings.language === l && <motion.div layoutId="langSel" transition={spring} className="absolute inset-0 rounded-lg bg-neon-purple/35" />}
                        <span className="relative">{l === "pl" ? "Polski" : "English"}</span>
                      </button>
                    ))}
                  </div>
                </Row>
                <Row
                  title={L("Tryb wydajności", "Performance mode")}
                  desc={L("Wyłącza rozmycia i ciężkie animacje — dla PC z 8 GB RAM lub słabszą grafiką", "Disables blur and heavy animations — for 8 GB RAM / weaker GPUs")}
                  icon={<Gauge className="h-4 w-4 text-emerald-300" />}
                >
                  <Toggle checked={settings.performanceMode} onChange={(v) => updateSettings({ performanceMode: v })} />
                </Row>
                <div className="py-3">
                  <Label hint={`${(settings.clientRamMb / 1024).toFixed(1)} GB`}>
                    <span className="inline-flex items-center gap-1.5">
                      <Gamepad2 className="h-3.5 w-3.5" /> {L("RAM dla gry (Minecraft)", "Game RAM (Minecraft)")}
                    </span>
                  </Label>
                  <Slider accent="cyan" min={1024} max={Math.min(maxRam, 8192)} step={512} value={Math.min(settings.clientRamMb, maxRam)} onChange={(v) => updateSettings({ clientRamMb: v })} />
                  {settings.ramMb + settings.clientRamMb > totalRamMb - 2048 && (
                    <p className="mt-1.5 text-[11px] text-amber-300/90">
                      {L("Serwer + gra zajmą prawie cały RAM — zmniejsz jedno z nich, żeby Windows nie zaczął przycinać.", "Server + game will use almost all RAM — lower one so Windows doesn't start stuttering.")}
                    </p>
                  )}
                </div>
              </Section>

              {/* Java */}
              <Section title={L("Java", "Java Runtime")}>
                <div className="py-3">
                  <div className="mb-2 flex items-center justify-between">
                    <Label>{L("Wykryte instalacje", "Detected installations")}</Label>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="ghost" loading={scanning} icon={<Search className="h-3.5 w-3.5" />} onClick={scan}>
                        {L("Skanuj", "Rescan")}
                      </Button>
                      <Button size="sm" variant="ghost" icon={<FolderOpen className="h-3.5 w-3.5" />} onClick={pickJava}>
                        {L("Wybierz…", "Browse…")}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <button
                      onClick={() => updateSettings({ javaPath: null })}
                      className={cx("flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-xs transition", !settings.javaPath ? "border-neon-cyan/50 bg-neon-cyan/10" : "border-white/[0.07] hover:border-white/20")}
                    >
                      <Coffee className="h-4 w-4 text-slate-400" />
                      <div className="flex-1">
                        <div className="text-slate-200">{L("Automatycznie (polecane)", "Automatic (recommended)")}</div>
                        <div className="text-slate-500">{L("Focus sam dobierze i pobierze właściwą Javę dla wersji serwera", "Focus picks and downloads the right Java for each version")}</div>
                      </div>
                    </button>
                    {javas.map((j) => (
                      <button
                        key={j.path}
                        onClick={() => {
                          play("click");
                          updateSettings({ javaPath: j.path });
                        }}
                        className={cx("flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-xs transition", settings.javaPath === j.path ? "border-neon-cyan/50 bg-neon-cyan/10" : "border-white/[0.07] hover:border-white/20")}
                      >
                        <Coffee className="h-4 w-4 text-amber-300" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-slate-200">{j.version}</div>
                          <div className="truncate text-slate-500">{j.path}</div>
                        </div>
                        <Badge tone={j.major >= 21 ? "green" : j.major >= 17 ? "cyan" : "amber"}>Java {j.major}</Badge>
                      </button>
                    ))}
                    {settings.javaPath && !javas.some((j) => j.path === settings.javaPath) && (
                      <div className="rounded-xl border border-neon-cyan/50 bg-neon-cyan/10 px-3 py-2 text-xs text-slate-200">{L("Własna", "Custom")}: {settings.javaPath}</div>
                    )}
                    {!scanning && javas.length === 0 && <p className="text-xs text-amber-300/90">{L("Nie znaleziono Javy — spoko, tryb automatyczny pobierze ją sam przy pierwszym starcie.", "No Java found — no worries, automatic mode downloads it on first start.")}</p>}
                  </div>
                </div>
              </Section>

              {/* Memory */}
              <Section title={L("Pamięć i JVM", "Memory & JVM")}>
                <div className="py-3">
                  <Label hint={`${L("wykryto", "detected")} ${(totalRamMb / 1024).toFixed(1)} GB`}>{L("RAM dla serwerów", "Global RAM allocation")}</Label>
                  <div className="flex items-center gap-3">
                    <MemoryStick className="h-4 w-4 text-neon-purple" />
                    <div className="flex-1">
                      <Slider min={1024} max={maxRam} step={512} value={Math.min(settings.ramMb, maxRam)} onChange={(v) => updateSettings({ ramMb: v })} />
                    </div>
                    <span className="w-16 text-right font-mono text-sm text-white">{(settings.ramMb / 1024).toFixed(1)} GB</span>
                  </div>
                  <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="bg-gradient-to-r from-neon-purple to-fuchsia-400" style={{ width: `${(settings.ramMb / totalRamMb) * 100}%` }} />
                    <div className="flex-1" />
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                    <span>{L("Serwer", "Server")}: {(settings.ramMb / 1024).toFixed(1)} GB</span>
                    <span>{L("Zostaje dla Windowsa", "Left for Windows")}: {Math.max(0, (totalRamMb - settings.ramMb) / 1024).toFixed(1)} GB</span>
                  </div>
                </div>
                {active && (
                  <div className="py-3">
                    <Label hint={serverRam ? `${(serverRam / 1024).toFixed(1)} GB` : L("jak globalnie", "uses global")}>{L("Osobno dla", "Override for")} „{active.name}”</Label>
                    <div className="flex items-center gap-3">
                      <Toggle
                        checked={serverRam !== null}
                        onChange={async (v) => {
                          await api.setServerRam(active.name, v ? settings.ramMb : null);
                          await refreshServers();
                        }}
                      />
                      {serverRam !== null && (
                        <div className="flex-1">
                          <Slider
                            accent="cyan"
                            min={1024}
                            max={maxRam}
                            step={512}
                            value={Math.min(serverRam, maxRam)}
                            onChange={async (v) => {
                              await api.setServerRam(active.name, v);
                              await refreshServers();
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <Row title="Aikar's Flags" desc={L("Dopieszczone flagi G1GC — płynniejsze TPS", "Tuned G1GC flags for smoother TPS")} icon={<Zap className="h-4 w-4 text-amber-300" />}>
                  <Toggle checked={settings.aikarFlags} onChange={(v) => updateSettings({ aikarFlags: v })} />
                </Row>
                <div className="py-3">
                  <Label>{L("Własne argumenty JVM", "Custom JVM arguments")}</Label>
                  <Input className="font-mono text-xs" placeholder="-XX:+UseZGC -Dsome.flag=true" value={jvm} onChange={(e) => setJvm(e.target.value)} onBlur={() => jvm !== settings.jvmArgs && updateSettings({ jvmArgs: jvm })} />
                </div>
                <Row title={L("Auto-akceptacja EULA", "Auto-accept EULA")} desc={L("Wpisuje eula=true dla nowych serwerów (aka.ms/MinecraftEULA)", "Writes eula=true for new servers (aka.ms/MinecraftEULA)")}>
                  <Toggle checked={settings.autoEula} onChange={(v) => updateSettings({ autoEula: v })} />
                </Row>
              </Section>

              {/* Integrations */}
              <Section title={L("Integracje", "Integrations")}>
                <div className="py-3">
                  <Label hint={<button className="text-neon-cyan hover:underline" onClick={() => api.openUrl("https://console.curseforge.com/")}>console.curseforge.com ↗</button>}>
                    {L("Klucz API CurseForge (mapy)", "CurseForge API key (maps)")}
                  </Label>
                  <Input type="password" className="font-mono text-xs" placeholder="$2a$10$…" value={cfKey} onChange={(e) => setCfKey(e.target.value)} onBlur={() => cfKey.trim() !== settings.curseforgeKey && updateSettings({ curseforgeKey: cfKey.trim() })} />
                  <p className="mt-1 text-[11px] text-slate-500">{L("Darmowy — potrzebny do wyszukiwarki światów w Launcherze.", "Free — needed for the map browser in the Launcher.")}</p>
                </div>
                <div className="py-3">
                  <Label hint={<button className="text-neon-cyan hover:underline" onClick={() => api.openUrl("https://developer.spotify.com/dashboard")}>Spotify Dashboard ↗</button>}>Spotify Client ID</Label>
                  <Input className="font-mono text-xs" placeholder="32 znaki" value={spId} onChange={(e) => setSpId(e.target.value)} onBlur={() => spId.trim() !== settings.spotifyClientId && updateSettings({ spotifyClientId: spId.trim() })} />
                </div>
                <div className="py-3">
                  <Label hint={`${(settings.spotifyHandoffMs / 1000).toFixed(0)} s`}>{L("Cofnij muzykę po wyjściu z gry", "Rewind music when leaving the game")}</Label>
                  <Slider accent="cyan" min={0} max={10} value={Math.round(settings.spotifyHandoffMs / 1000)} onChange={(v) => updateSettings({ spotifyHandoffMs: v * 1000 })} />
                </div>
              </Section>

              {/* App */}
              <Section title={L("Interfejs", "Interface")}>
                <Row title={L("Dźwięki interfejsu", "UI sound effects")} icon={<Volume2 className="h-4 w-4" />}>
                  <Toggle checked={settings.sounds} onChange={(v) => updateSettings({ sounds: v })} />
                </Row>
                <div className="py-3">
                  <Label hint={`${Math.round(settings.volume * 100)}%`}>{L("Głośność", "Volume")}</Label>
                  <Slider accent="cyan" min={0} max={100} value={Math.round(settings.volume * 100)} onChange={(v) => updateSettings({ volume: v / 100 })} />
                </div>
                <div className="py-3">
                  <Label hint={`${settings.blur}px`}>{L("Rozmycie tła", "Background blur")}</Label>
                  <Slider min={0} max={80} step={4} value={settings.blur} onChange={(v) => updateSettings({ blur: v })} />
                </div>
                <Row title={L("Neonowa poświata", "Accent glow")} desc={L("Świecenie aktywnych kart i krawędzi okna", "Neon glow on active cards and window edge")} icon={<Sparkles className="h-4 w-4 text-neon-purple" />}>
                  <Toggle checked={settings.glow} onChange={(v) => updateSettings({ glow: v })} />
                </Row>
                <Row title={L("Zamknięcie chowa do traya", "Minimize to tray on close")} desc={L("Serwery dalej działają w tle", "Keep servers running in the background")}>
                  <Toggle checked={settings.minimizeToTray} onChange={(v) => updateSettings({ minimizeToTray: v })} />
                </Row>
              </Section>

              <div className="flex items-center justify-between px-1 pb-2 text-[11px] text-slate-600">
                <button className="truncate hover:text-slate-300" onClick={() => api.openPath(focusRoot).catch(() => {})}>
                  {focusRoot}
                </button>
                <span>Focus 1.0 · toNyCertified</span>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
