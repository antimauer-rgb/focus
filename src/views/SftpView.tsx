import { listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import { Globe, KeyRound, Lock, Power, RefreshCw, Share2, ShieldCheck, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, CopyButton, GlassCard, Input, Label, SectionTitle, stagger, Toggle } from "../components/ui";
import { api, errMsg, type PlayitState, type SftpStatus } from "../lib/api";
import { useApp } from "../store";

export function SftpView() {
  const { active, toast } = useApp();
  const s = active!;
  const [st, setSt] = useState<SftpStatus | null>(null);
  const [lan, setLan] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState("");
  const [port, setPort] = useState(2022);
  const [playit, setPlayit] = useState<PlayitState | null>(null);

  useEffect(() => {
    api.sftpStatus().then((x) => {
      setSt(x);
      setUser(x.username);
      setPort(x.port);
    });
    api.networkInfo().then((n) => setLan(n.lanIp));
    api.playitStatus().then(setPlayit);
    const a = listen<number>("sftp-clients", (e) => setSt((p) => (p ? { ...p, clients: e.payload } : p)));
    const b = listen<SftpStatus>("sftp-state", (e) => setSt(e.payload));
    const c = listen<PlayitState>("playit-state", (e) => setPlayit(e.payload));
    return () => {
      [a, b, c].forEach((u) => u.then((f) => f()));
    };
  }, []);

  const toggle = async () => {
    setBusy(true);
    try {
      if (st?.running) setSt(await api.sftpStop());
      else {
        if (user !== st?.username || port !== st?.port) await api.sftpUpdateSettings(user, port, st?.exposePlayit ?? false);
        setSt(await api.sftpStart(s.name));
        toast(`SFTP server online on port ${port}`, "success");
        if (st?.exposePlayit && !playit?.running) api.playitStart().catch(() => {});
      }
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (expose = st?.exposePlayit ?? false) => {
    try {
      setSt(await api.sftpUpdateSettings(user, port, expose));
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  const running = !!st?.running;
  const boundElsewhere = running && st?.server !== s.name;
  const host = lan ?? "your-ip";
  const details = st
    ? `**Focus SFTP — ${st.server ?? s.name}**\nProtocol: SFTP\nHost: ${host}\nPort: ${st.port}\nUsername: ${st.username}\nPassword: ${st.password}\n(Connect with FileZilla or WinSCP)`
    : "";

  return (
    <div>
      <SectionTitle icon={<Share2 className="h-5 w-5" />} title="SFTP Share" subtitle="Give a friend secure file access to just this server — nothing else on your PC" />
      <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-12 gap-5">
        <GlassCard glow={running ? "cyan" : null} className="col-span-12 p-6 xl:col-span-7">
          <div className="flex items-center gap-5">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              onClick={toggle}
              disabled={busy}
              className="relative grid h-24 w-24 shrink-0 place-items-center rounded-full border-2 bg-black/40 transition"
              style={{ borderColor: running ? "#38bdf8" : "rgba(255,255,255,.12)", boxShadow: running ? "0 0 40px -4px #38bdf8" : undefined }}
            >
              {running && <motion.span className="absolute inset-0 rounded-full border-2 border-neon-cyan" animate={{ scale: [1, 1.4], opacity: [0.6, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />}
              <Power className={running ? "h-9 w-9 text-neon-cyan" : "h-9 w-9 text-slate-500"} />
            </motion.button>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-2xl font-semibold text-white">{running ? "SFTP is live" : "SFTP is off"}</h2>
                <Badge tone={running ? "green" : "slate"}>{running ? "RUNNING" : "STOPPED"}</Badge>
              </div>
              <p className="mt-1 text-sm text-slate-400">
                {running ? (
                  <>
                    Sharing <span className="text-white">Focus/servers/{st?.server}</span> on port <span className="font-mono text-neon-cyan">{st?.port}</span>
                  </>
                ) : (
                  <>Click the power button to share “{s.name}”.</>
                )}
              </p>
              {boundElsewhere && <p className="mt-1 text-xs text-amber-300">Currently bound to “{st?.server}”. Restart to share “{s.name}” instead.</p>}
              <div className="mt-3 flex items-center gap-4 text-sm">
                <div className="flex items-center gap-1.5 text-slate-300">
                  <Users className="h-4 w-4 text-neon-purple" />
                  <span className="font-mono">{st?.clients ?? 0}</span> connected
                </div>
                <div className="flex items-center gap-1.5 text-emerald-300/90">
                  <ShieldCheck className="h-4 w-4" /> Chroot sandbox enforced
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Button variant={running ? "danger" : "cyan"} loading={busy} onClick={toggle}>
                {running ? "Stop SFTP" : "Start SFTP"}
              </Button>
              {boundElsewhere && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    setSt(await api.sftpStart(s.name));
                  }}
                >
                  Share this server
                </Button>
              )}
            </div>
          </div>
        </GlassCard>

        <GlassCard className="col-span-12 p-5 xl:col-span-5">
          <h3 className="mb-3 font-display text-[15px] font-semibold text-white">Credentials</h3>
          <div className="space-y-3">
            <div className="grid grid-cols-[1fr_110px] gap-3">
              <div>
                <Label>Username</Label>
                <Input value={user} onChange={(e) => setUser(e.target.value)} onBlur={() => saveSettings()} disabled={running} className="font-mono" />
              </div>
              <div>
                <Label>Port</Label>
                <Input type="number" value={port} onChange={(e) => setPort(Number(e.target.value))} onBlur={() => saveSettings()} disabled={running} className="font-mono" />
              </div>
            </div>
            <div>
              <Label>Password</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <Input readOnly value={st?.password ?? ""} className="pl-9 font-mono" />
                </div>
                <CopyButton text={st?.password ?? ""} size="md" />
                <Button
                  variant="ghost"
                  disabled={running}
                  title={running ? "Stop SFTP to change the password" : "Regenerate"}
                  icon={<RefreshCw className="h-4 w-4" />}
                  onClick={async () => {
                    setSt(await api.sftpRegeneratePassword());
                    toast("New password generated", "success");
                  }}
                />
              </div>
            </div>
            <CopyButton text={details} label="Copy SFTP Details" variant="primary" size="md" />
          </div>
        </GlassCard>

        <GlassCard className="col-span-12 p-5 xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-neon-cyan" />
            <h3 className="font-display text-[15px] font-semibold text-white">Connection details</h3>
          </div>
          <div className="selectable space-y-1.5 rounded-xl border border-white/[0.06] bg-black/40 p-4 font-mono text-[12.5px] text-slate-300">
            <div>
              <span className="text-slate-500">Protocol </span>SFTP (SSH File Transfer)
            </div>
            <div>
              <span className="text-slate-500">Host     </span>
              {host} <span className="text-slate-500">(LAN)</span>
            </div>
            <div>
              <span className="text-slate-500">Port     </span>
              {st?.port}
            </div>
            <div>
              <span className="text-slate-500">User     </span>
              {st?.username}
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            In FileZilla: File → Site Manager → New site → Protocol “SFTP”. Accept the host key on first connect. Allow Focus through Windows Firewall if prompted.
          </p>
        </GlassCard>

        <GlassCard className="col-span-12 p-5 xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <Globe className="h-4 w-4 text-neon-purple" />
            <h3 className="font-display text-[15px] font-semibold text-white">Internet access via Playit.gg</h3>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex-1 text-sm text-slate-300">
              Expose the SFTP port through your playit agent (starts it with SFTP)
              <div className="text-xs text-slate-500">Then add a TCP tunnel → local port {st?.port} at playit.gg.</div>
            </div>
            <Toggle checked={!!st?.exposePlayit} onChange={(v) => saveSettings(v)} />
          </div>
          {st?.exposePlayit && (
            <div className="mt-3 space-y-2">
              <Badge tone={playit?.running ? "green" : "slate"}>Agent {playit?.running ? "running" : "stopped"}</Badge>
              {playit?.addresses.map((a) => (
                <div key={a} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2">
                  <span className="selectable flex-1 font-mono text-xs text-sky-200">{a}</span>
                  <CopyButton text={a} />
                </div>
              ))}
              <Button size="sm" variant="ghost" onClick={() => api.openUrl("https://playit.gg/account/tunnels")}>
                Open playit.gg tunnels
              </Button>
            </div>
          )}
        </GlassCard>
      </motion.div>
    </div>
  );
}
