import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, Cable, Clock, Crown, ExternalLink, Gamepad2, Globe, Home, Loader2, Play, Power, RotateCw, Skull, Sparkles, Square, Trash2, Users, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { MiniConsole } from "../components/Console";
import { DownloadProgress } from "../components/DownloadProgress";
import { AreaSpark, RingGauge } from "../components/Gauges";
import { StatusDot, statusColor, statusLabel } from "../components/StatusDot";
import { Badge, Button, CopyButton, cx, GlassCard, Modal, ModalHeader, ProgressBar, stagger } from "../components/ui";
import { api, errMsg, type ClientState, type PlayitState, type ProcStats } from "../lib/api";
import { L } from "../lib/i18n";
import { play } from "../hooks/useSound";
import { engineLabel, fmtUptime } from "../lib/format";
import { useApp } from "../store";

function Hero() {
  const { active, statuses, toast, refreshServers, setActive, servers, perf } = useApp();
  const s = active!;
  const info = statuses[s.name];
  const status = info?.status ?? "OFFLINE";
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const act = async (what: "start" | "stop" | "restart") => {
    setBusy(what);
    try {
      if (what === "start") await api.startServer(s.name);
      if (what === "stop") await api.stopServer(s.name);
      if (what === "restart") await api.restartServer(s.name);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const running = status !== "OFFLINE";
  const c = statusColor[status];

  return (
    <GlassCard glow={status === "ONLINE" ? "green" : status === "STARTING" ? "purple" : null} className="col-span-12 overflow-hidden p-6">
      {status === "ONLINE" && !perf && <div className="conic-ring pointer-events-none absolute -inset-[1px] -z-10 rounded-2xl opacity-40 blur-md" />}
      <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full" style={{ background: `radial-gradient(circle, ${c}2e, transparent 70%)` }} />
      <div className="relative flex items-center gap-6">
        <div className="relative grid h-24 w-24 shrink-0 place-items-center">
          {running && !perf && (
            <>
              <motion.div className="absolute inset-0 rounded-full border-2" style={{ borderColor: c }} animate={{ scale: [1, 1.35], opacity: [0.6, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />
              <motion.div className="absolute inset-0 rounded-full border-2" style={{ borderColor: c }} animate={{ scale: [1, 1.35], opacity: [0.6, 0] }} transition={{ duration: 1.6, repeat: Infinity, delay: 0.8 }} />
            </>
          )}
          <motion.div
            className="relative grid h-20 w-20 place-items-center rounded-full border bg-black/40"
            style={{ borderColor: `${c}88`, boxShadow: running ? `0 0 40px -4px ${c}` : undefined }}
            animate={status === "STARTING" || status === "STOPPING" ? { rotate: 360 } : { rotate: 0 }}
            transition={status === "STARTING" || status === "STOPPING" ? { duration: 3, repeat: Infinity, ease: "linear" } : {}}
          >
            <Power className="h-8 w-8" style={{ color: c }} />
          </motion.div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <h2 className="truncate font-display text-3xl font-bold tracking-tight text-white">{s.name}</h2>
            <Badge tone="purple">
              {engineLabel[s.engine]} {s.mcVersion}
            </Badge>
          </div>
          <div className="mt-2 flex items-center gap-5 text-sm">
            <div className="flex items-center gap-2">
              <StatusDot status={status} />
              <AnimatePresence mode="wait">
                <motion.span key={status} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="font-mono font-semibold tracking-wider" style={{ color: c }}>
                  {statusLabel(status)}
                </motion.span>
              </AnimatePresence>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400">
              <Clock className="h-4 w-4" />
              <span className="font-mono">{info?.startedAt ? fmtUptime(now - info.startedAt) : "00:00:00"}</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400">
              <Users className="h-4 w-4" />
              <span>{info?.players ?? 0} {L("graczy", "players")}</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400">
              <Cable className="h-4 w-4" />
              <span className="font-mono">:{s.port}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!running ? (
            <Button variant="success" size="lg" loading={busy === "start"} icon={<Play className="h-4 w-4 fill-current" />} onClick={() => act("start")} className="min-w-[132px]">
              {L("Odpal", "Start")}
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="lg" loading={busy === "restart"} disabled={status === "STOPPING"} icon={<RotateCw className="h-4 w-4" />} onClick={() => act("restart")}>
                {L("Restart", "Restart")}
              </Button>
              <Button variant="danger" size="lg" loading={busy === "stop" || status === "STOPPING"} icon={<Square className="h-4 w-4 fill-current" />} onClick={() => act("stop")} className="min-w-[120px]">
                {L("Zatrzymaj", "Stop")}
              </Button>
            </>
          )}
          <Button variant="subtle" size="lg" className="!w-12 !px-0" title={L("Usuń serwer", "Delete server")} disabled={running} icon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirmDelete(true)} />
        </div>
      </div>
      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <ModalHeader title={L("Usunąć serwer?", "Delete server?")} subtitle={L("To na zawsze kasuje folder serwera, świat i pluginy.", "This permanently removes the server folder, world and plugins.")} icon={<Trash2 className="h-5 w-5" />} onClose={() => setConfirmDelete(false)} />
        <div className="p-6 text-sm text-slate-300">
          {L(`„${s.name}” zostanie usunięty z dysku. Kopie w`, `“${s.name}” will be deleted from disk. Backups in`)} <span className="font-mono text-slate-400">Focus/backups</span> {L("zostają.", "are kept.")}
        </div>
        <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
          <Button onClick={() => setConfirmDelete(false)}>{L("Anuluj", "Cancel")}</Button>
          <Button
            variant="danger"
            onClick={async () => {
              try {
                await api.deleteServer(s.name);
                await refreshServers();
                setActive(servers.find((x) => x.name !== s.name)?.name ?? null);
                toast(L("Serwer usunięty", "Server deleted"), "success");
              } catch (e) {
                toast(errMsg(e), "error");
              }
              setConfirmDelete(false);
            }}
          >
            {L("Usuń na zawsze", "Delete forever")}
          </Button>
        </div>
      </Modal>
    </GlassCard>
  );
}

function Connection() {
  const { active, toast, progress } = useApp();
  const [lan, setLan] = useState<string | null>(null);
  const [playit, setPlayit] = useState<PlayitState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.networkInfo().then((n) => setLan(n.lanIp));
    api.playitStatus().then(setPlayit);
    const un = listen<PlayitState>("playit-state", (e) => setPlayit((p) => ({ ...e.payload, installed: true, lastLines: e.payload.lastLines ?? p?.lastLines ?? [] })));
    return () => {
      un.then((f) => f());
    };
  }, []);

  const port = active!.port;
  const start = async () => {
    setBusy(true);
    try {
      setPlayit(await api.playitStart());
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const AddrRow = ({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) => (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/25 px-3 py-2.5">
      <div className="text-slate-400">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{label}</div>
        <div className="selectable truncate font-mono text-[13px] text-slate-100">{value}</div>
      </div>
      <CopyButton text={value} />
    </div>
  );

  return (
    <GlassCard className="col-span-12 p-5 xl:col-span-5" glow={playit?.addresses.length ? "cyan" : null}>
      <div className="mb-3 flex items-center gap-2">
        <Wifi className="h-4 w-4 text-neon-cyan" />
        <h3 className="font-display text-[15px] font-semibold text-white">{L("Połączenie", "Connection")}</h3>
      </div>
      <div className="space-y-2">
        <AddrRow icon={<Home className="h-4 w-4" />} label={L("Ten komputer", "This PC")} value={`localhost:${port}`} />
        <AddrRow icon={<Wifi className="h-4 w-4" />} label="LAN" value={lan ? `${lan}:${port}` : L("wykrywam…", "detecting…")} />
      </div>
      <div className="mt-4 rounded-xl border border-white/[0.07] bg-gradient-to-br from-neon-cyan/[0.07] to-neon-purple/[0.05] p-3.5">
        <div className="mb-2 flex items-center gap-2">
          <Globe className="h-4 w-4 text-neon-cyan" />
          <span className="text-[13px] font-semibold text-white">{L("Publiczny tunel", "Public Tunnel")}</span>
          <Badge tone={playit?.running ? "green" : "slate"}>{playit?.running ? L("DZIAŁA", "RUNNING") : L("WYŁ.", "OFF")}</Badge>
          <span className="ml-auto text-[10px] text-slate-500">{L("przez", "via")} Playit.gg</span>
        </div>
        <DownloadProgress p={progress["playit"] && !progress["playit"].done ? progress["playit"] : undefined} />
        <AnimatePresence>
          {playit?.claimUrl && (
            <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-2 rounded-lg border border-amber-300/30 bg-amber-300/10 p-2.5 text-xs text-amber-100">
              {L("Pierwsze uruchomienie: połącz agenta ze swoim kontem Playit.gg, potem stwórz tunel", "First run: link this agent to your Playit.gg account, then create a")} <b>Minecraft Java</b> {L("na port", "tunnel pointing to port")} <b>{port}</b>.
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="cyan" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => api.openUrl(playit.claimUrl!)}>
                  {L("Otwórz link", "Open claim link")}
                </Button>
                <CopyButton text={playit.claimUrl} label={L("Kopiuj", "Copy")} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {playit?.addresses.map((a) => (
          <div key={a} className="mb-2 flex items-center gap-2 rounded-lg border border-neon-cyan/30 bg-black/30 px-3 py-2">
            <span className="selectable flex-1 truncate font-mono text-[13px] text-sky-200">{a}</span>
            <CopyButton text={a} label={L("Kopiuj dla ekipy", "Copy for friends")} variant="cyan" />
          </div>
        ))}
        {playit?.running && !playit.claimUrl && playit.addresses.length === 0 && (
          <div className="mb-2 flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {L("Czekam na adres tunelu… (jeśli jeszcze nie masz, stwórz tunel na Playit.gg)", "Waiting for tunnel address… (create a tunnel at Playit.gg if you haven't)")}
          </div>
        )}
        {!playit?.running ? (
          <Button variant="cyan" className="w-full" loading={busy} icon={<Globe className="h-4 w-4" />} onClick={start}>
            {L("Odpal publiczny tunel (Playit.gg)", "Start Public Tunnel (Playit.gg)")}
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={() => api.openUrl("https://playit.gg/account/tunnels")}>
              {L("Zarządzaj tunelami", "Manage tunnels")}
            </Button>
            <Button size="sm" variant="danger" className="ml-auto" onClick={() => api.playitStop()}>
              {L("Zatrzymaj tunel", "Stop tunnel")}
            </Button>
          </div>
        )}
      </div>
    </GlassCard>
  );
}

function Telemetry() {
  const { active, statusOf } = useApp();
  const [stats, setStats] = useState<ProcStats | null>(null);
  const [ramHist, setRamHist] = useState<number[]>([]);
  const [cpuHist, setCpuHist] = useState<number[]>([]);
  const running = statusOf(active?.name) !== "OFFLINE";

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const s = await api.serverStats(active!.name);
        if (!alive) return;
        setStats(s);
        setRamHist((h) => [...h.slice(-59), s.memoryMb]);
        setCpuHist((h) => [...h.slice(-59), s.cpu]);
      } catch {
        /* ignore */
      }
    };
    if (!running) return;
    tick();
    const t = setInterval(tick, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [active?.name, running]);

  const alloc = stats?.allocatedMb ?? 1;
  const mem = stats?.memoryMb ?? 0;
  return (
    <GlassCard className="col-span-12 p-5 xl:col-span-7">
      <div className="mb-2 flex items-center gap-2">
        <Activity className="h-4 w-4 text-neon-purple" />
        <h3 className="font-display text-[15px] font-semibold text-white">{L("Telemetria na żywo", "Live Telemetry")}</h3>
        <span className="text-xs text-slate-500">{L("proces Javy", "Java process")}</span>
        {!running && <Badge tone="slate" className="ml-auto">{L("bezczynny", "idle")}</Badge>}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col items-center gap-2">
          <RingGauge value={(mem / alloc) * 100} label={`${(mem / 1024).toFixed(2)} GB`} sub={`${L("z", "of")} ${(alloc / 1024).toFixed(1)} GB`} color="purple" />
          <div className="w-full">
            <div className="mb-1 flex justify-between text-[11px] text-slate-400">
              <span>RAM</span>
              <span className="font-mono">
                {mem.toFixed(0)} / {alloc} MB
              </span>
            </div>
            <AreaSpark data={ramHist} max={alloc} color="#a855f7" />
          </div>
        </div>
        <div className="flex flex-col items-center gap-2">
          <RingGauge value={stats?.cpu ?? 0} label={`${(stats?.cpu ?? 0).toFixed(1)}%`} sub={L("obciążenie CPU", "CPU load")} color="cyan" />
          <div className="w-full">
            <div className="mb-1 flex justify-between text-[11px] text-slate-400">
              <span>CPU</span>
              <span className="font-mono">{(stats?.cpu ?? 0).toFixed(1)}%</span>
            </div>
            <AreaSpark data={cpuHist} max={100} color="#38bdf8" />
          </div>
        </div>
      </div>
    </GlassCard>
  );
}

function PlayCard() {
  const { active, profile, setProfile, toast, statusOf } = useApp();
  const s = active!;
  const [cs, setCs] = useState<ClientState>({ state: "idle", stage: "", done: 0, total: 0, version: null, error: null, mods: [], shaders: [] });
  const [busy, setBusy] = useState(false);
  const [msBusy, setMsBusy] = useState(false);

  useEffect(() => {
    api.clientStatus().then(setCs).catch(() => {});
    const un = listen<ClientState>("client-state", (e) => {
      setCs((prev) => ({ ...e.payload, mods: e.payload.mods.length ? e.payload.mods : prev.mods, shaders: e.payload.shaders.length ? e.payload.shaders : prev.shaders, packs: e.payload.packs?.length ? e.payload.packs : prev.packs }));
      if (e.payload.state === "running") play("online");
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  const launch = async () => {
    setBusy(true);
    play("whoosh");
    try {
      await api.launchMinecraft(s.name);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const kill = async () => {
    try {
      await api.killMinecraft();
      toast(L("Proces Minecrafta zabity", "Minecraft process killed"), "info");
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };
  const msLogin = async () => {
    setMsBusy(true);
    try {
      const p = await api.msLogin();
      setProfile(p);
      toast(L(`Zalogowano jako ${p.username} — można grać!`, `Signed in as ${p.username} — ready to play!`), "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setMsBusy(false);
    }
  };

  const premium = !!profile?.premium;
  const preparing = cs.state === "preparing" || (busy && cs.state !== "running");
  const runningGame = cs.state === "running";
  const serverUp = statusOf(s.name) === "ONLINE";
  const pct = cs.total ? (cs.done / cs.total) * 100 : preparing ? 8 : 0;
  const shaderNames = cs.shaders.length ? cs.shaders : ["MakeUp", "Miniature", "Complementary", "Unbound", "BSL", "Sildur's", "Solas", "Photon", "Bliss"];
  const packCount = cs.packs?.length || 10;

  return (
    <GlassCard glow={runningGame ? "green" : preparing ? "purple" : null} className="col-span-12 overflow-hidden p-5">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_100%_0%,rgba(52,211,153,.12),transparent_50%)]" />
      <div className="relative flex items-center gap-5">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-emerald-300/30 bg-gradient-to-br from-emerald-400/25 to-neon-cyan/10">
          <Gamepad2 className="h-7 w-7 text-emerald-200" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-lg font-semibold text-white">{L("Szybka gra", "Quick play")}</h3>
            <Badge tone="green">
              Minecraft {s.mcVersion}
            </Badge>
            {runningGame && <Badge tone="cyan">{L("W GRZE", "IN GAME")}</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
            {["Fabric", "Sodium", "Iris"].map((m) => (
              <span key={m} className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-slate-300">
                {m}
              </span>
            ))}
            <Sparkles className="ml-1 h-3 w-3 text-amber-300" />
            {shaderNames.slice(0, 4).map((m) => (
              <span key={m} className="rounded-md border border-amber-300/25 bg-amber-300/[0.07] px-1.5 py-0.5 text-amber-100/90">
                {m}
              </span>
            ))}
            {shaderNames.length > 4 && (
              <span title={shaderNames.join(", ")} className="rounded-md border border-amber-300/25 bg-amber-300/[0.07] px-1.5 py-0.5 text-amber-100/90">
                +{shaderNames.length - 4} {L("shaderów", "shaders")}
              </span>
            )}
            <span className="rounded-md border border-neon-cyan/25 bg-neon-cyan/[0.07] px-1.5 py-0.5 text-sky-100/90">
              {packCount} {L("paczek tekstur", "texture packs")}
            </span>
          </div>
          <div className="mt-1.5 text-[11.5px] text-slate-500">
            {serverUp
              ? L(`Po starcie gra sama wbije na localhost:${s.port}`, `The game auto-joins localhost:${s.port}`)
              : L(`Odpal serwer, a gra sama wbije na localhost:${s.port}`, `Start the server and the game auto-joins localhost:${s.port}`)}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!premium ? (
            <Button variant="primary" size="lg" loading={msBusy} icon={<Crown className="h-4 w-4" />} onClick={msLogin}>
              {L("Zaloguj Microsoft, by grać", "Sign in with Microsoft to play")}
            </Button>
          ) : runningGame ? (
            <Button variant="danger" size="lg" icon={<Skull className="h-4 w-4" />} onClick={kill}>
              {L("Zabij proces Minecrafta", "Kill Minecraft")}
            </Button>
          ) : (
            <Button variant="success" size="lg" loading={preparing} icon={<Play className="h-4 w-4 fill-current" />} onClick={launch} className="min-w-[150px]">
              {preparing ? L("Przygotowuję…", "Preparing…") : L("GRAJ", "PLAY")}
            </Button>
          )}
        </div>
      </div>
      <AnimatePresence>
        {preparing && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="relative overflow-hidden">
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="truncate text-slate-300">{cs.stage || L("Startuję…", "Starting…")}</span>
                {cs.total > 0 && (
                  <span className="font-mono text-slate-400">
                    {cs.done}/{cs.total}
                  </span>
                )}
              </div>
              <ProgressBar value={pct} />
              <div className="mt-1.5 text-[10.5px] text-slate-500">
                {L("Pierwsze odpalenie pobiera grę, Javę, mody, shadery i paczki tekstur (~700 MB) — kolejne startują w kilka sekund. FOV 85 i czułość 25% ustawimy za Ciebie.", "First launch downloads the game, Java, mods, shaders and texture packs (~700 MB) — later launches take seconds. FOV 85 and 25% sensitivity are preset for you.")}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {cs.state === "idle" && cs.error && !busy && (
        <div className="relative mt-3 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">{cs.error}</div>
      )}
    </GlassCard>
  );
}

export function ServerView() {
  const { active, statusOf } = useApp();
  if (!active) return null;
  const running = statusOf(active.name) !== "OFFLINE";
  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className={cx("grid grid-cols-12 gap-5")}>
      <Hero />
      <PlayCard />
      <Telemetry />
      <Connection />
      <div className="col-span-12">
        <MiniConsole server={active.name} running={running} />
      </div>
    </motion.div>
  );
}
