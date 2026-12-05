import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useApp } from "../store";
import { spring } from "./ui";

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none absolute bottom-5 right-5 z-[80] flex w-80 flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 40, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.95, filter: "blur(4px)" }}
            transition={spring}
            className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-white/10 bg-obsidian-850/90 p-3.5 shadow-2xl backdrop-blur-xl"
          >
            {t.kind === "success" && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />}
            {t.kind === "error" && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />}
            {t.kind === "info" && <Info className="mt-0.5 h-4 w-4 shrink-0 text-neon-cyan" />}
            <p className="selectable flex-1 text-[13px] leading-snug text-slate-200">{t.message}</p>
            <button onClick={() => dismissToast(t.id)} className="text-slate-500 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
