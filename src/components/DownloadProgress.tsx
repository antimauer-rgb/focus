import { AnimatePresence, motion } from "framer-motion";
import { L } from "../lib/i18n";
import { CheckCircle2, Download, XCircle } from "lucide-react";
import type { Progress } from "../lib/api";
import { fmtBytes } from "../lib/format";
import { ProgressBar } from "./ui";

export function DownloadProgress({ p }: { p?: Progress }) {
  return (
    <AnimatePresence>
      {p && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
          <div className="rounded-xl border border-white/[0.08] bg-black/25 p-3">
            <div className="mb-2 flex items-center gap-2 text-xs">
              {p.error ? <XCircle className="h-4 w-4 text-rose-400" /> : p.done ? <CheckCircle2 className="h-4 w-4 text-emerald-300" /> : <Download className="h-4 w-4 animate-bounce text-neon-cyan" />}
              <span className="flex-1 truncate font-medium text-slate-200">{p.error ? `${L("Błąd", "Failed")}: ${p.error}` : p.done ? `${p.label} — ${L("pobrano", "downloaded")}` : `${L("Pobieranie", "Downloading")} ${p.label}`}</span>
              {!p.error && <span className="font-mono text-slate-300">{p.percent.toFixed(0)}%</span>}
            </div>
            <ProgressBar value={p.error ? 0 : p.total ? p.percent : p.done ? 100 : 50} accent={p.done ? "green" : "mix"} />
            {!p.error && (
              <div className="mt-1.5 flex justify-between font-mono text-[10.5px] text-slate-500">
                <span>
                  {fmtBytes(p.downloaded)} {p.total ? `/ ${fmtBytes(p.total)}` : ""}
                </span>
                <span>{(p.speed / (1 << 20)).toFixed(2)} MB/s</span>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
