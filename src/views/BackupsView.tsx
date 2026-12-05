import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { Archive, ArchiveRestore, FolderOpen, HardDriveDownload, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, EmptyState, GlassCard, Modal, ModalHeader, ProgressBar, rise, SectionTitle, stagger } from "../components/ui";
import { api, errMsg, type BackupInfo, type BackupProgress } from "../lib/api";
import { fmtBytes, fmtDate } from "../lib/format";
import { useApp } from "../store";

export function BackupsView() {
  const { active, toast, statusOf, focusRoot } = useApp();
  const s = active!;
  const [list, setList] = useState<BackupInfo[]>([]);
  const [prog, setProg] = useState<BackupProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<BackupInfo | null>(null);
  const [del, setDel] = useState<BackupInfo | null>(null);

  const refresh = useCallback(() => api.listBackups(s.name).then(setList).catch(() => {}), [s.name]);
  useEffect(() => {
    refresh();
    const un = listen<BackupProgress>("backup-progress", (e) => {
      if (e.payload.server !== s.name) return;
      setProg(e.payload);
      if (e.payload.done) {
        refresh();
        setTimeout(() => setProg(null), 1500);
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, [refresh]);

  const create = async () => {
    setBusy(true);
    try {
      const f = await api.createBackup(s.name);
      toast(`Backup created: ${f}`, "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const running = statusOf(s.name) !== "OFFLINE";
  const totalSize = list.reduce((a, b) => a + b.size, 0);

  return (
    <div>
      <SectionTitle
        icon={<Archive className="h-5 w-5" />}
        title="Backups"
        subtitle={`Compressed .zip snapshots of “${s.name}”`}
        right={
          <div className="flex gap-2">
            <Button variant="ghost" icon={<FolderOpen className="h-4 w-4" />} onClick={() => api.openPath(`${focusRoot}\\backups\\${s.name}`).catch(() => toast("No backups folder yet", "info"))}>
              Open folder
            </Button>
            <Button variant="primary" size="lg" loading={busy} icon={<HardDriveDownload className="h-4 w-4" />} onClick={create}>
              Create Backup Now
            </Button>
          </div>
        }
      />
      <AnimatePresence>
        {prog && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
            <GlassCard glow="purple" className="p-4">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-medium text-white">
                  {prog.error ? `Failed: ${prog.error}` : prog.done ? (prog.kind === "create" ? "Backup complete" : "Restore complete") : prog.kind === "create" ? "Compressing server…" : "Restoring backup…"}
                </span>
                <span className="font-mono text-slate-300">{prog.percent.toFixed(0)}%</span>
              </div>
              <ProgressBar value={prog.percent} accent={prog.done ? "green" : "mix"} />
              <div className="mt-1.5 truncate font-mono text-[11px] text-slate-500">{prog.current}</div>
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      <GlassCard className="p-5">
        <div className="mb-3 flex items-center gap-3">
          <h3 className="font-display text-[15px] font-semibold text-white">Saved backups</h3>
          <Badge tone="slate">{list.length}</Badge>
          <span className="ml-auto text-xs text-slate-500">Total {fmtBytes(totalSize)}</span>
        </div>
        {list.length === 0 ? (
          <EmptyState icon={<Archive className="h-6 w-6" />} title="No backups yet" text="Create one now, or schedule automatic backups in Schedules." />
        ) : (
          <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-2">
            {list.map((b) => (
              <motion.div key={b.file} variants={rise} layout whileHover={{ y: -1 }} className="flex items-center gap-4 rounded-xl border border-white/[0.06] bg-black/20 px-4 py-3 hover:border-neon-purple/30">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-neon-purple/15 text-neon-purple">
                  <Archive className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[13px] text-slate-100">{b.file}</div>
                  <div className="text-xs text-slate-500">{fmtDate(b.created)}</div>
                </div>
                <Badge tone="cyan">{(b.size / (1 << 20)).toFixed(1)} MB</Badge>
                <Button size="sm" variant="ghost" icon={<ArchiveRestore className="h-3.5 w-3.5" />} onClick={() => setRestore(b)}>
                  Restore
                </Button>
                <Button size="sm" variant="subtle" className="!w-8 !px-0 hover:!text-rose-300" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setDel(b)} />
              </motion.div>
            ))}
          </motion.div>
        )}
      </GlassCard>

      <Modal open={!!restore} onClose={() => setRestore(null)}>
        <ModalHeader title="Restore backup?" subtitle={restore?.file} icon={<ArchiveRestore className="h-5 w-5" />} onClose={() => setRestore(null)} />
        <div className="space-y-2 p-6 text-sm text-slate-300">
          <p>World folders will be replaced and all other files in the backup will overwrite the current server files.</p>
          {running && <p className="text-amber-300">The server is running — stop it first.</p>}
          <p className="text-slate-500">Tip: create a fresh backup first if you might want to go back.</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
          <Button onClick={() => setRestore(null)}>Cancel</Button>
          <Button
            variant="primary"
            disabled={running}
            onClick={async () => {
              const r = restore!;
              setRestore(null);
              try {
                await api.restoreBackup(s.name, r.file);
                toast("Backup restored", "success");
              } catch (e) {
                toast(errMsg(e), "error");
              }
            }}
          >
            Restore
          </Button>
        </div>
      </Modal>

      <Modal open={!!del} onClose={() => setDel(null)}>
        <ModalHeader title="Delete backup?" subtitle="This permanently deletes the .zip file." icon={<Trash2 className="h-5 w-5" />} onClose={() => setDel(null)} />
        <div className="p-6 font-mono text-sm text-slate-300">{del?.file}</div>
        <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
          <Button onClick={() => setDel(null)}>Cancel</Button>
          <Button
            variant="danger"
            onClick={async () => {
              try {
                await api.deleteBackup(s.name, del!.file);
                refresh();
              } catch (e) {
                toast(errMsg(e), "error");
              }
              setDel(null);
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
