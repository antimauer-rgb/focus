import { AnimatePresence, motion } from "framer-motion";
import { getLang, L } from "../lib/i18n";
import { Archive, CalendarClock, Pencil, Plus, RotateCw, Terminal, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, cx, EmptyState, GlassCard, Input, Label, Modal, ModalHeader, rise, SectionTitle, spring, stagger, Toggle } from "../components/ui";
import { api, errMsg, type ScheduleRule } from "../lib/api";
import { fmtDate } from "../lib/format";
import { play } from "../hooks/useSound";
import { useApp } from "../store";

const days = () => (getLang() === "en" ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"]);
const KINDS = [
  { id: "restart" as const, label: () => L("Auto-restart", "Auto-Restart"), icon: RotateCw, color: "text-amber-300" },
  { id: "backup" as const, label: () => L("Auto-kopia", "Auto-Backup"), icon: Archive, color: "text-neon-purple" },
  { id: "command" as const, label: () => L("Komenda konsoli", "Console Command"), icon: Terminal, color: "text-neon-cyan" },
];

const blank = (server: string): ScheduleRule => ({ id: "", server, kind: "backup", command: L("say Startuje kopia zapasowa serwera!", "say Server backup starting!"), mode: "interval", intervalMinutes: 360, time: "04:00", days: [], enabled: true, lastRun: null });

function describe(r: ScheduleRule) {
  if (r.mode === "interval") {
    const h = Math.floor(r.intervalMinutes / 60);
    const m = r.intervalMinutes % 60;
    return `${L("Co", "Every")} ${h ? `${h}h` : ""}${m ? ` ${m}m` : ""}`.trim();
  }
  const d = r.days.length === 0 || r.days.length === 7 ? L("codziennie", "every day") : [...r.days].sort().map((x) => days()[x]).join(", ");
  return `${L("O", "At")} ${r.time}, ${d}`;
}

export function SchedulesView() {
  const { active, toast } = useApp();
  const s = active!;
  const [rules, setRules] = useState<ScheduleRule[]>([]);
  const [edit, setEdit] = useState<ScheduleRule | null>(null);

  const refresh = useCallback(() => api.listSchedules(s.name).then(setRules), [s.name]);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, [refresh]);

  const save = async (r: ScheduleRule) => {
    try {
      await api.saveSchedule(r);
      refresh();
      return true;
    } catch (e) {
      toast(errMsg(e), "error");
      return false;
    }
  };

  return (
    <div>
      <SectionTitle
        icon={<CalendarClock className="h-5 w-5" />}
        title={L("Harmonogram", "Schedules")}
        subtitle={L("Automatyczne restarty, kopie i komendy, dopóki Focus jest otwarty", "Automated restarts, backups and console commands while Focus is open")}
        right={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit(blank(s.name))}>
            {L("Nowa reguła", "New rule")}
          </Button>
        }
      />
      {rules.length === 0 ? (
        <GlassCard className="p-5">
          <EmptyState icon={<CalendarClock className="h-6 w-6" />} title={L("Brak zaplanowanych zadań", "No scheduled tasks")} text={L("Dodaj regułę: nocny restart, kopia co kilka godzin albo ogłoszenia na czacie.", "Create a rule to restart nightly, back up every few hours, or broadcast messages.")} action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit(blank(s.name))}>{L("Nowa reguła", "New rule")}</Button>} />
        </GlassCard>
      ) : (
        <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <AnimatePresence>
            {rules.map((r) => {
              const k = KINDS.find((x) => x.id === r.kind)!;
              return (
                <motion.div key={r.id} variants={rise} layout exit={{ opacity: 0, scale: 0.95 }}>
                  <GlassCard hover glow={r.enabled ? "purple" : null} className={cx("p-4", !r.enabled && "opacity-60")}>
                    <div className="flex items-start gap-3">
                      <div className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-black/30">
                        <k.icon className={cx("h-5 w-5", k.color)} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-[15px] font-semibold text-white">{k.label()}</span>
                          <Badge tone={r.mode === "interval" ? "cyan" : "purple"}>{r.mode === "interval" ? L("Interwał", "Interval") : L("Codziennie", "Daily")}</Badge>
                        </div>
                        <div className="mt-0.5 text-sm text-slate-300">{describe(r)}</div>
                        {r.kind === "command" && <div className="mt-1 truncate font-mono text-xs text-neon-cyan">/{r.command.replace(/^\//, "")}</div>}
                        <div className="mt-1 text-[11px] text-slate-500">{r.lastRun ? `${L("Ostatnio", "Last run")} ${fmtDate(r.lastRun * 1000)}` : L("Jeszcze nie odpalone", "Not run yet")}</div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <Toggle checked={r.enabled} onChange={(v) => save({ ...r, enabled: v })} />
                        <div className="flex gap-1">
                          <button onClick={() => setEdit(r)} className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              await api.deleteSchedule(r.id);
                              play("click");
                              refresh();
                            }}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </GlassCard>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}
      <RuleEditor rule={edit} onClose={() => setEdit(null)} onSave={async (r) => (await save(r)) && setEdit(null)} />
    </div>
  );
}

function RuleEditor({ rule, onClose, onSave }: { rule: ScheduleRule | null; onClose: () => void; onSave: (r: ScheduleRule) => void }) {
  const [r, setR] = useState<ScheduleRule | null>(rule);
  useEffect(() => setR(rule), [rule]);
  const upd = (p: Partial<ScheduleRule>) => setR((x) => (x ? { ...x, ...p } : x));
  const hours = r ? Math.floor(r.intervalMinutes / 60) : 0;
  const mins = r ? r.intervalMinutes % 60 : 0;

  return (
    <Modal open={!!rule} onClose={onClose}>
      <ModalHeader title={rule?.id ? L("Edytuj regułę", "Edit rule") : L("Nowa reguła", "New scheduled rule")} icon={<CalendarClock className="h-5 w-5" />} onClose={onClose} />
      {r && (
        <div className="space-y-5 p-6">
          <div>
            <Label>{L("Akcja", "Action")}</Label>
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  onClick={() => {
                    play("click");
                    upd({ kind: k.id });
                  }}
                  className={cx("relative flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs transition", r.kind === k.id ? "border-neon-purple/60 bg-neon-purple/15 text-white" : "border-white/10 text-slate-400 hover:border-white/25")}
                >
                  <k.icon className={cx("h-5 w-5", k.color)} />
                  {k.label()}
                </button>
              ))}
            </div>
          </div>
          {r.kind === "command" && (
            <div>
              <Label>{L("Komenda konsoli", "Console command")}</Label>
              <Input className="font-mono" value={r.command} onChange={(e) => upd({ command: e.target.value })} placeholder={L("/say Startuje kopia zapasowa!", "/say Server backup starting!")} />
            </div>
          )}
          <div>
            <Label>{L("Kiedy", "Trigger")}</Label>
            <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-black/30 p-1">
              {(["interval", "daily"] as const).map((m) => (
                <button key={m} onClick={() => upd({ mode: m })} className={cx("relative h-9 rounded-lg text-sm", r.mode === m ? "text-white" : "text-slate-400")}>
                  {r.mode === m && <motion.div layoutId="ruleMode" transition={spring} className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-purple/35 to-neon-cyan/20" />}
                  <span className="relative">{m === "interval" ? L("Co X godzin/minut", "Every X hours/minutes") : L("Codziennie o godzinie", "Daily at time")}</span>
                </button>
              ))}
            </div>
          </div>
          {r.mode === "interval" ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{L("Godziny", "Hours")}</Label>
                <Input type="number" min={0} max={168} value={hours} onChange={(e) => upd({ intervalMinutes: Math.max(0, Number(e.target.value)) * 60 + mins })} />
              </div>
              <div>
                <Label>{L("Minuty", "Minutes")}</Label>
                <Input type="number" min={0} max={59} value={mins} onChange={(e) => upd({ intervalMinutes: hours * 60 + Math.min(59, Math.max(0, Number(e.target.value))) })} />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="w-40">
                <Label>{L("Godzina", "Time")}</Label>
                <Input type="time" value={r.time} onChange={(e) => upd({ time: e.target.value })} />
              </div>
              <div>
                <Label hint={L("nic nie zaznaczone = codziennie", "none selected = every day")}>{L("Dni", "Days")}</Label>
                <div className="flex gap-1.5">
                  {days().map((d, i) => {
                    const on = r.days.includes(i);
                    return (
                      <motion.button
                        key={d}
                        whileTap={{ scale: 0.9 }}
                        onClick={() => {
                          play("toggle");
                          upd({ days: on ? r.days.filter((x) => x !== i) : [...r.days, i] });
                        }}
                        className={cx("h-10 flex-1 rounded-xl border text-xs font-semibold transition", on ? "border-neon-cyan/60 bg-neon-cyan/15 text-white" : "border-white/10 text-slate-400 hover:border-white/25")}
                      >
                        {d}
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-300">{L("Włączona", "Enabled")}</span>
            <Toggle checked={r.enabled} onChange={(v) => upd({ enabled: v })} />
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
        <Button onClick={onClose}>{L("Anuluj", "Cancel")}</Button>
        <Button variant="primary" onClick={() => r && onSave(r)}>
          {L("Zapisz regułę", "Save rule")}
        </Button>
      </div>
    </Modal>
  );
}
