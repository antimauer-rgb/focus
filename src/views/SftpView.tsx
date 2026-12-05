import { listen } from "@tauri-apps/api/event";
import { L } from "../lib/i18n";
import { motion } from "framer-motion";
import { FolderSync, Globe, KeyRound, Lock, Power, RefreshCw, Server, Share2, ShieldCheck, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, CopyButton, cx, GlassCard, Input, Label, SectionTitle, spring, stagger, Toggle } from "../components/ui";
import { CrewPanel } from "../components/CrewPanel";
import { SftpClientPanel } from "../components/SftpClientPanel";
import { api, errMsg, type PlayitState, type SftpStatus } from "../lib/api";
import { useApp } from "../store";

function SftpShareView() {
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
        toast(L(`Serwer SFTP działa na porcie ${port}`, `SFTP server online on port ${port}`), "success");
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
  const host = lan ?? L("twoje-ip", "your-ip");
  const details = st
    ? `**Focus SFTP — ${st.server ?? s.name}**\n${L("Protokół", "Protocol")}: SFTP\nHost: ${host}\nPort: ${st.port}\n${L("Użytkownik", "Username")}: ${st.username}\n${L("Hasło", "Password")}: ${st.password}\n(${L("Połącz się przez FileZillę albo WinSCP", "Connect with FileZilla or WinSCP")})`
    : "";

  return (
    <div>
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
                <h2 className="font-display text-2xl font-semibold text-white">{running ? L("SFTP działa", "SFTP is live") : L("SFTP wyłączone", "SFTP is off")}</h2>
                <Badge tone={running ? "green" : "slate"}>{running ? L("DZIAŁA", "RUNNING") : L("ZATRZYMANE", "STOPPED")}</Badge>
              </div>
              <p className="mt-1 text-sm text-slate-400">
                {running ? (
                  <>
                    {L("Udostępniam", "Sharing")} <span className="text-white">Focus/servers/{st?.server}</span> {L("na porcie", "on port")} <span className="font-mono text-neon-cyan">{st?.port}</span>
                  </>
                ) : (
                  <>{L(`Kliknij przycisk zasilania, żeby udostępnić „${s.name}”.`, `Click the power button to share “${s.name}”.`)}</>
                )}
              </p>
              {boundElsewhere && <p className="mt-1 text-xs text-amber-300">{L(`Teraz udostępniany jest „${st?.server}”. Zrestartuj, żeby udostępnić „${s.name}”.`, `Currently bound to “${st?.server}”. Restart to share “${s.name}” instead.`)}</p>}
              <div className="mt-3 flex items-center gap-4 text-sm">
                <div className="flex items-center gap-1.5 text-slate-300">
                  <Users className="h-4 w-4 text-neon-purple" />
                  <span className="font-mono">{st?.clients ?? 0}</span> {L("połączonych", "connected")}
                </div>
                <div className="flex items-center gap-1.5 text-emerald-300/90">
                  <ShieldCheck className="h-4 w-4" /> {L("Izolacja chroot aktywna", "Chroot sandbox enforced")}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Button variant={running ? "danger" : "cyan"} loading={busy} onClick={toggle}>
                {running ? L("Zatrzymaj SFTP", "Stop SFTP") : L("Odpal SFTP", "Start SFTP")}
              </Button>
              {boundElsewhere && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    setSt(await api.sftpStart(s.name));
                  }}
                >
                  {L("Udostępnij ten serwer", "Share this server")}
                </Button>
              )}
            </div>
          </div>
        </GlassCard>

        <GlassCard className="col-span-12 p-5 xl:col-span-5">
          <h3 className="mb-3 font-display text-[15px] font-semibold text-white">{L("Dane logowania", "Credentials")}</h3>
          <div className="space-y-3">
            <div className="grid grid-cols-[1fr_110px] gap-3">
              <div>
                <Label>{L("Użytkownik", "Username")}</Label>
                <Input value={user} onChange={(e) => setUser(e.target.value)} onBlur={() => saveSettings()} disabled={running} className="font-mono" />
              </div>
              <div>
                <Label>Port</Label>
                <Input type="number" value={port} onChange={(e) => setPort(Number(e.target.value))} onBlur={() => saveSettings()} disabled={running} className="font-mono" />
              </div>
            </div>
            <div>
              <Label>{L("Hasło", "Password")}</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <Input readOnly value={st?.password ?? ""} className="pl-9 font-mono" />
                </div>
                <CopyButton text={st?.password ?? ""} size="md" />
                <Button
                  variant="ghost"
                  disabled={running}
                  title={running ? L("Zatrzymaj SFTP, żeby zmienić hasło", "Stop SFTP to change the password") : L("Wygeneruj nowe", "Regenerate")}
                  icon={<RefreshCw className="h-4 w-4" />}
                  onClick={async () => {
                    setSt(await api.sftpRegeneratePassword());
                    toast(L("Wygenerowano nowe hasło", "New password generated"), "success");
                  }}
                />
              </div>
            </div>
            <CopyButton text={details} label={L("Kopiuj dane SFTP", "Copy SFTP Details")} variant="primary" size="md" />
          </div>
        </GlassCard>

        <GlassCard className="col-span-12 p-5 xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-neon-cyan" />
            <h3 className="font-display text-[15px] font-semibold text-white">{L("Szczegóły połączenia", "Connection details")}</h3>
          </div>
          <div className="selectable space-y-1.5 rounded-xl border border-white/[0.06] bg-black/40 p-4 font-mono text-[12.5px] text-slate-300">
            <div>
              <span className="text-slate-500">{L("Protokół ", "Protocol ")}</span>SFTP (SSH File Transfer)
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
              <span className="text-slate-500">{L("Login    ", "User     ")}</span>
              {st?.username}
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {L(
              "W FileZilli: Plik → Menedżer stron → Nowa strona → Protokół „SFTP”. Przy pierwszym połączeniu zaakceptuj klucz hosta. Jeśli Windows zapyta, wpuść Focus przez zaporę.",
              "In FileZilla: File → Site Manager → New site → Protocol “SFTP”. Accept the host key on first connect. Allow Focus through Windows Firewall if prompted.",
            )}
          </p>
        </GlassCard>

        <GlassCard className="col-span-12 p-5 xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <Globe className="h-4 w-4 text-neon-purple" />
            <h3 className="font-display text-[15px] font-semibold text-white">{L("Dostęp z internetu przez Playit.gg", "Internet access via Playit.gg")}</h3>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex-1 text-sm text-slate-300">
              {L("Wystaw port SFTP przez agenta Playit.gg (startuje razem z SFTP)", "Expose the SFTP port through your Playit.gg agent (starts it with SFTP)")}
              <div className="text-xs text-slate-500">{L(`Potem dodaj tunel TCP → lokalny port ${st?.port} na Playit.gg.`, `Then add a TCP tunnel → local port ${st?.port} at Playit.gg.`)}</div>
            </div>
            <Toggle checked={!!st?.exposePlayit} onChange={(v) => saveSettings(v)} />
          </div>
          {st?.exposePlayit && (
            <div className="mt-3 space-y-2">
              <Badge tone={playit?.running ? "green" : "slate"}>{playit?.running ? L("Agent działa", "Agent running") : L("Agent zatrzymany", "Agent stopped")}</Badge>
              {playit?.addresses.map((a) => (
                <div key={a} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2">
                  <span className="selectable flex-1 font-mono text-xs text-sky-200">{a}</span>
                  <CopyButton text={a} />
                </div>
              ))}
              <Button size="sm" variant="ghost" onClick={() => api.openUrl("https://playit.gg/account/tunnels")}>
                {L("Otwórz tunele Playit.gg", "Open Playit.gg tunnels")}
              </Button>
            </div>
          )}
        </GlassCard>
      </motion.div>
    </div>
  );
}

type SubTab = "crew" | "server" | "client";

export function SftpView() {
  const [tab, setTab] = useState<SubTab>("crew");
  const tabs: { id: SubTab; label: string; icon: typeof Users }[] = [
    { id: "crew", label: L("Ekipa (dostęp do serwera)", "Crew (server access)"), icon: Users },
    { id: "server", label: L("Serwer SFTP", "SFTP server"), icon: Server },
    { id: "client", label: L("Klient SFTP", "SFTP client"), icon: FolderSync },
  ];
  return (
    <div>
      <SectionTitle
        icon={<Share2 className="h-5 w-5" />}
        title={L("Udostępnianie", "Sharing")}
        subtitle={L("Daj ziomkowi dostęp do serwera, udostępnij pliki przez SFTP albo połącz się z innym serwerem", "Give a friend access, share files over SFTP or connect to another server")}
        right={
          <div className="flex rounded-xl border border-white/10 bg-black/30 p-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cx("relative flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm transition", tab === t.id ? "text-white" : "text-slate-400 hover:text-slate-200")}
              >
                {tab === t.id && <motion.div layoutId="shareTab" transition={spring} className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-purple/35 to-neon-cyan/20" />}
                <t.icon className="relative h-4 w-4" />
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>
        }
      />
      {tab === "crew" && <CrewPanel />}
      {tab === "server" && <SftpShareView />}
      {tab === "client" && <SftpClientPanel />}
    </div>
  );
}
