import { motion } from "framer-motion";
import { AlertTriangle, Crown, Globe, KeyRound, Plus, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errMsg, type Share, type ShareOverview, type SharePerm } from "../lib/api";
import { fmtDate } from "../lib/format";
import { L } from "../lib/i18n";
import { useApp } from "../store";
import { permLabel } from "../views/RemoteView";
import { Badge, Button, CopyButton, cx, GlassCard, Input, Label, Modal, ModalHeader, Select, stagger, Toggle } from "./ui";

const ALL: SharePerm[] = ["console", "power", "plugins", "config", "files", "backups"];

function PermPicker({ perms, onChange }: { perms: SharePerm[]; onChange: (p: SharePerm[]) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {ALL.map((p) => {
        const on = perms.includes(p);
        return (
          <button
            key={p}
            type="button"
            onClick={() => onChange(on ? perms.filter((x) => x !== p) : [...perms, p])}
            className={cx("rounded-lg border px-2.5 py-1.5 text-left text-xs transition", on ? "border-neon-cyan/50 bg-neon-cyan/10 text-white" : "border-white/10 text-slate-400 hover:border-white/25")}
          >
            {on ? "✓ " : ""}
            {permLabel(p)}
          </button>
        );
      })}
    </div>
  );
}

/** Confirmation required before granting full control. */
function FullControlConfirm({ open, who, onCancel, onConfirm }: { open: boolean; who: string; onCancel: () => void; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [open]);
  return (
    <Modal open={open} onClose={onCancel}>
      <ModalHeader title={L("Dać pełną kontrolę?", "Grant full control?")} icon={<Crown className="h-5 w-5" />} onClose={onCancel} />
      <div className="space-y-3 p-6 text-sm text-slate-300">
        <p className="flex gap-2 rounded-xl border border-amber-300/30 bg-amber-300/10 p-3 text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {L(
            `${who || "Ten ziomek"} będzie mógł wszystko na tym serwerze: wyłączać go, wysyłać komendy (także /op), edytować i usuwać pliki, przełączać pluginy i robić kopie.`,
            `${who || "This friend"} will be able to do everything on this server: stop it, run commands (including /op), edit and delete files, toggle plugins and make backups.`,
          )}
        </p>
        <label className="flex items-center gap-3">
          <Toggle checked={sure} onChange={setSure} />
          {L("Ufam mu — rozumiem ryzyko", "I trust them — I understand the risk")}
        </label>
      </div>
      <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
        <Button onClick={onCancel}>{L("Anuluj", "Cancel")}</Button>
        <Button variant="danger" disabled={!sure} icon={<Crown className="h-4 w-4" />} onClick={onConfirm}>
          {L("Daj pełną kontrolę", "Grant full control")}
        </Button>
      </div>
    </Modal>
  );
}

function InviteModal({ share, lanIp, port, onClose }: { share: Share | null; lanIp: string | null; port: number; onClose: () => void }) {
  const { toast } = useApp();
  const [host, setHost] = useState("");
  const [code, setCode] = useState("");
  useEffect(() => {
    setHost(lanIp ?? "");
    setCode("");
  }, [share?.id, lanIp]);
  const gen = async () => {
    if (!share) return;
    try {
      setCode(await api.shareInviteCode(share.id, host));
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };
  useEffect(() => {
    if (share && host) gen();
  }, [share?.id, host]);
  return (
    <Modal open={!!share} onClose={onClose}>
      <ModalHeader title={L(`Kod dla ${share?.label ?? ""}`, `Code for ${share?.label ?? ""}`)} subtitle={share?.server} icon={<KeyRound className="h-5 w-5" />} onClose={onClose} />
      <div className="space-y-3 p-6">
        <div>
          <Label hint={L(`domyślnie port ${port}`, `default port ${port}`)}>{L("Adres Twojego komputera", "Your computer's address")}</Label>
          <Input className="font-mono" value={host} onChange={(e) => setHost(e.target.value)} placeholder="192.168.1.20 / xyz.at.ply.gg:12345" />
          <p className="mt-1.5 text-[11px] text-slate-500">
            {L(
              `W tej samej sieci wystarczy IP z LAN. Przez internet: w Playit.gg dodaj tunel TCP → lokalny port ${port} i wpisz tu jego adres (z portem).`,
              `On the same network the LAN IP is enough. Over the internet: add a Playit.gg TCP tunnel → local port ${port} and enter its address (with port) here.`,
            )}
          </p>
        </div>
        {code && (
          <div className="rounded-xl border border-neon-cyan/30 bg-black/40 p-3">
            <div className="selectable break-all font-mono text-[11px] text-sky-200">{code}</div>
            <div className="mt-2 flex justify-end">
              <CopyButton text={code} label={L("Kopiuj kod", "Copy code")} variant="cyan" />
            </div>
          </div>
        )}
        <p className="text-[11px] text-slate-500">
          {L("Ziomek wkleja kod w Focusie: lista serwerów → „Dołącz kodem zaproszenia”. Kod działa, dopóki go nie usuniesz albo nie wyłączysz.", "Your friend pastes it in Focus: server list → “Join with an invite code”. It works until you delete or disable it.")}
        </p>
      </div>
    </Modal>
  );
}

export function CrewPanel() {
  const { servers, active, toast } = useApp();
  const [ov, setOv] = useState<ShareOverview | null>(null);
  const [label, setLabel] = useState("");
  const [server, setServer] = useState(active?.name ?? "");
  const [mode, setMode] = useState<"custom" | "full">("custom");
  const [perms, setPerms] = useState<SharePerm[]>(["console", "plugins", "config"]);
  const [confirm, setConfirm] = useState<null | (() => void)>(null);
  const [invite, setInvite] = useState<Share | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.shareList().then(setOv).catch(() => {});
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!server && active) setServer(active.name);
  }, [active?.name]);

  const create = async (full: boolean) => {
    setBusy(true);
    try {
      const s = await api.shareCreate(server, label, perms, full);
      setLabel("");
      await load();
      setInvite(s);
      toast(L(`Dodano ${s.label} do ekipy`, `Added ${s.label} to the crew`), "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const update = async (s: Share, patch: Partial<Pick<Share, "perms" | "full" | "enabled">>) => {
    try {
      await api.shareUpdate(s.id, patch.perms ?? s.perms, patch.full ?? s.full, patch.enabled ?? s.enabled);
      load();
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-12 gap-5">
      <GlassCard className="col-span-12 p-5 xl:col-span-5">
        <div className="mb-3 flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-neon-cyan" />
          <h3 className="font-display text-[15px] font-semibold text-white">{L("Dodaj ziomka do zarządzania", "Add a friend as manager")}</h3>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{L("Ksywka", "Name")}</Label>
              <Input placeholder={L("np. Kuba", "e.g. Alex")} value={label} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div>
              <Label>{L("Serwer", "Server")}</Label>
              <Select value={server} onChange={(e) => setServer(e.target.value)}>
                {servers.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex rounded-xl border border-white/10 bg-black/30 p-1">
            {(["custom", "full"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={cx("flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs transition", mode === m ? (m === "full" ? "bg-amber-400/20 text-amber-100" : "bg-neon-purple/30 text-white") : "text-slate-400")}
              >
                {m === "full" ? <Crown className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                {m === "full" ? L("Pełna kontrola", "Full control") : L("Wybrane uprawnienia", "Pick permissions")}
              </button>
            ))}
          </div>
          {mode === "custom" ? (
            <PermPicker perms={perms} onChange={setPerms} />
          ) : (
            <p className="rounded-lg border border-amber-300/25 bg-amber-300/[0.07] p-2.5 text-xs text-amber-100/90">
              {L("Wszystko, co możesz Ty — przed nadaniem poprosimy o potwierdzenie.", "Everything you can do — we'll ask you to confirm first.")}
            </p>
          )}
          <Button
            variant="primary"
            className="w-full"
            loading={busy}
            disabled={!label.trim() || !server || (mode === "custom" && perms.length === 0)}
            icon={<Plus className="h-4 w-4" />}
            onClick={() => (mode === "full" ? setConfirm(() => () => create(true)) : create(false))}
          >
            {L("Dodaj i wygeneruj kod", "Add & generate code")}
          </Button>
        </div>
      </GlassCard>

      <GlassCard className="col-span-12 p-5 xl:col-span-7">
        <div className="mb-3 flex items-center gap-2">
          <Users className="h-4 w-4 text-neon-purple" />
          <h3 className="font-display text-[15px] font-semibold text-white">{L("Twoja ekipa", "Your crew")}</h3>
          <Badge tone="slate">{ov?.shares.length ?? 0}</Badge>
          <span className={cx("ml-auto flex items-center gap-1.5 text-[11px]", ov?.running ? "text-emerald-300" : "text-slate-500")}>
            <Globe className="h-3.5 w-3.5" />
            {ov?.running ? L(`nasłuchuję na porcie ${ov.port}`, `listening on port ${ov.port}`) : L("dostęp wyłączony", "access off")}
          </span>
        </div>
        {!ov || ov.shares.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">{L("Nikt jeszcze nie ma dostępu. Dodaj ziomka obok.", "Nobody has access yet. Add a friend on the left.")}</p>
        ) : (
          <div className="space-y-2">
            {ov.shares.map((s) => (
              <div key={s.id} className={cx("rounded-xl border p-3", s.enabled ? "border-white/[0.08] bg-black/20" : "border-white/[0.05] bg-black/10 opacity-60")}>
                <div className="flex items-center gap-3">
                  <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-neon-purple/40 to-neon-cyan/25 text-sm font-bold text-white">{s.label.slice(0, 1).toUpperCase()}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      {s.label}
                      {s.full && (
                        <Badge tone="amber">
                          <Crown className="h-3 w-3" /> {L("pełna kontrola", "full control")}
                        </Badge>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {s.server} · {s.lastUsed ? `${L("ostatnio", "last seen")} ${fmtDate(s.lastUsed)}` : L("jeszcze nie używał", "never used")}
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" icon={<KeyRound className="h-3.5 w-3.5" />} onClick={() => setInvite(s)}>
                    {L("Kod", "Code")}
                  </Button>
                  <Toggle checked={s.enabled} onChange={(v) => update(s, { enabled: v })} />
                  <button
                    title={L("Odbierz dostęp", "Revoke access")}
                    className="rounded p-1.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                    onClick={async () => {
                      await api.shareDelete(s.id).catch((e) => toast(errMsg(e), "error"));
                      load();
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {!s.full ? (
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="flex-1">
                      <PermPicker perms={s.perms} onChange={(p) => update(s, { perms: p })} />
                    </div>
                    <Button size="sm" variant="ghost" icon={<Crown className="h-3.5 w-3.5 text-amber-300" />} onClick={() => setConfirm(() => () => update(s, { full: true }))}>
                      {L("Pełna", "Full")}
                    </Button>
                  </div>
                ) : (
                  <div className="mt-2 flex justify-end">
                    <Button size="sm" variant="subtle" onClick={() => update(s, { full: false })}>
                      {L("Zabierz pełną kontrolę", "Remove full control")}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-[11px] text-slate-500">
          {L(
            "Każda akcja ziomka trafia do konsoli serwera jako [Ekipa]. Przy pierwszym dodaniu Windows może zapytać o zaporę — zezwól Focusowi.",
            "Every action your friend takes is logged to the server console as [Crew]. Windows may ask about the firewall the first time — allow Focus.",
          )}
        </p>
      </GlassCard>

      <FullControlConfirm
        open={!!confirm}
        who={label}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const fn = confirm;
          setConfirm(null);
          fn?.();
        }}
      />
      <InviteModal share={invite} lanIp={ov?.lanIp ?? null} port={ov?.port ?? 25590} onClose={() => setInvite(null)} />
    </motion.div>
  );
}
