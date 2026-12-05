import { AnimatePresence, motion, type HTMLMotionProps } from "framer-motion";
import { Check, Copy, Loader2, X } from "lucide-react";
import { forwardRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { play } from "../hooks/useSound";
import { L } from "../lib/i18n";
import { useApp } from "../store";

export const spring = { type: "spring", stiffness: 350, damping: 28 } as const;

export const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};
export const rise = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: spring },
};

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export const GlassCard = forwardRef<HTMLDivElement, HTMLMotionProps<"div"> & { glow?: "purple" | "cyan" | "green" | null; hover?: boolean }>(
  ({ className, glow, hover, children, ...rest }, ref) => {
    const { settings } = useApp();
    return (
      <motion.div
        ref={ref}
        variants={rise}
        whileHover={hover ? { y: -2, scale: 1.01 } : undefined}
        transition={spring}
        className={cx(
          "relative rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.055] to-white/[0.02] shadow-glass backdrop-blur-xl",
          settings.glow && glow === "purple" && "shadow-glow border-neon-purple/40",
          settings.glow && glow === "cyan" && "shadow-glow-cyan border-neon-cyan/40",
          settings.glow && glow === "green" && "border-emerald-400/40 shadow-[0_0_0_1px_rgba(52,211,153,.3),0_0_28px_-6px_rgba(52,211,153,.6)]",
          className,
        )}
        {...rest}
      >
        {children}
      </motion.div>
    );
  },
);

type BtnVariant = "primary" | "cyan" | "ghost" | "danger" | "success" | "subtle";
const btnStyles: Record<BtnVariant, string> = {
  primary: "bg-gradient-to-r from-neon-purple to-fuchsia-500 text-white shadow-[0_8px_24px_-8px_rgba(168,85,247,.8)] hover:shadow-[0_8px_30px_-6px_rgba(168,85,247,1)]",
  cyan: "bg-gradient-to-r from-sky-500 to-cyan-400 text-slate-950 shadow-[0_8px_24px_-8px_rgba(56,189,248,.8)] hover:shadow-[0_8px_30px_-6px_rgba(56,189,248,1)]",
  success: "bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow-[0_8px_24px_-8px_rgba(52,211,153,.8)]",
  danger: "bg-gradient-to-r from-rose-600 to-pink-500 text-white shadow-[0_8px_24px_-8px_rgba(244,63,94,.8)]",
  ghost: "border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] hover:border-white/20",
  subtle: "text-slate-300 hover:text-white hover:bg-white/[0.06]",
};

export function Button({
  variant = "ghost", size = "md", icon, loading, className, children, onClick, disabled, ...rest
}: Omit<HTMLMotionProps<"button">, "children"> & { variant?: BtnVariant; size?: "sm" | "md" | "lg"; icon?: ReactNode; loading?: boolean; children?: ReactNode }) {
  return (
    <motion.button
      whileHover={disabled ? undefined : { y: -1, scale: 1.02 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={spring}
      onMouseEnter={() => !disabled && play("hover")}
      onClick={(e) => {
        if (disabled || loading) return;
        play("click");
        onClick?.(e);
      }}
      disabled={disabled}
      className={cx(
        "inline-flex select-none items-center justify-center gap-2 rounded-xl font-medium transition-[box-shadow,background,border-color,opacity] duration-200",
        size === "sm" && "h-8 px-3 text-xs",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-6 text-[15px]",
        btnStyles[variant],
        (disabled || loading) && "pointer-events-none opacity-45",
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </motion.button>
  );
}

export function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        play("toggle");
        onChange(!checked);
      }}
      className={cx(
        "relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-300",
        checked ? "border-neon-purple/60 bg-gradient-to-r from-neon-purple/80 to-neon-cyan/70" : "border-white/10 bg-white/[0.06]",
        disabled && "opacity-40",
      )}
    >
      <motion.span
        layout
        transition={spring}
        className={cx("absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-md", checked ? "right-0.5" : "left-0.5")}
      />
    </button>
  );
}

export function Slider({ value, min, max, step = 1, onChange, accent = "purple" }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; accent?: "purple" | "cyan" }) {
  const pct = ((value - min) / Math.max(1, max - min)) * 100;
  return (
    <div className="relative flex h-6 items-center">
      <div className="absolute inset-x-0 h-1.5 rounded-full bg-white/[0.07]" />
      <div
        className={cx("absolute h-1.5 rounded-full", accent === "purple" ? "bg-gradient-to-r from-neon-purple to-fuchsia-400" : "bg-gradient-to-r from-sky-500 to-neon-cyan")}
        style={{ width: `${pct}%` }}
      />
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="focus-range relative w-full" />
    </div>
  );
}

export function Input({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        "h-10 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-neon-purple/60 focus:shadow-[0_0_0_3px_rgba(168,85,247,.18)]",
        className,
      )}
      {...rest}
    />
  );
}

export function Select({ className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cx(
        "h-10 w-full appearance-none rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-slate-100 outline-none transition focus:border-neon-purple/60",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Badge({ children, tone = "purple", className }: { children: ReactNode; tone?: "purple" | "cyan" | "green" | "amber" | "slate" | "rose"; className?: string }) {
  const t = {
    purple: "border-neon-purple/40 bg-neon-purple/15 text-fuchsia-200",
    cyan: "border-neon-cyan/40 bg-neon-cyan/10 text-sky-200",
    green: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
    amber: "border-amber-400/40 bg-amber-400/10 text-amber-200",
    slate: "border-white/10 bg-white/5 text-slate-300",
    rose: "border-rose-400/40 bg-rose-400/10 text-rose-200",
  }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide", t, className)}>{children}</span>;
}

export function ProgressBar({ value, className, accent = "mix" }: { value: number; className?: string; accent?: "mix" | "cyan" | "green" }) {
  return (
    <div className={cx("relative h-2 overflow-hidden rounded-full bg-white/[0.07]", className)}>
      <motion.div
        className={cx(
          "absolute inset-y-0 left-0 rounded-full",
          accent === "mix" && "bg-gradient-to-r from-neon-purple via-fuchsia-400 to-neon-cyan",
          accent === "cyan" && "bg-gradient-to-r from-sky-500 to-neon-cyan",
          accent === "green" && "bg-gradient-to-r from-emerald-500 to-teal-300",
        )}
        initial={false}
        animate={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        transition={{ type: "spring", stiffness: 120, damping: 24 }}
      />
      <div className="shimmer absolute inset-0" />
    </div>
  );
}

export function Modal({ open, onClose, children, className, wide }: { open: boolean; onClose: () => void; children: ReactNode; className?: string; wide?: boolean }) {
  // Portal to the window-level layer: a modal rendered inside a card (e.g. the console) would
  // otherwise be positioned and clipped by that card.
  const host = document.getElementById("modal-root") ?? document.body;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="absolute inset-0 z-50 flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={spring}
            className={cx(
              "relative max-h-full w-full overflow-hidden rounded-3xl border border-white/10 bg-obsidian-900/90 shadow-[0_30px_80px_-20px_rgba(0,0,0,.9),0_0_0_1px_rgba(168,85,247,.15)] backdrop-blur-2xl",
              wide ? "max-w-5xl" : "max-w-lg",
              className,
            )}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    host,
  );
}

export function ModalHeader({ title, subtitle, icon, onClose }: { title: string; subtitle?: string; icon?: ReactNode; onClose: () => void }) {
  return (
    <div className="flex items-center gap-3 border-b border-white/[0.06] px-6 py-4">
      {icon && <div className="grid h-10 w-10 place-items-center rounded-xl bg-neon-purple/15 text-neon-purple">{icon}</div>}
      <div className="flex-1">
        <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
        {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
      </div>
      <Button variant="subtle" size="sm" className="!h-8 !w-8 !px-0" onClick={onClose} icon={<X className="h-4 w-4" />} />
    </div>
  );
}

export function CopyButton({ text, label, size = "sm", variant = "ghost" }: { text: string; label?: string; size?: "sm" | "md"; variant?: BtnVariant }) {
  const { toast } = useApp();
  const [done, setDone] = useState(false);
  return (
    <Button
      size={size}
      variant={variant}
      icon={done ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          toast(L("Skopiowano do schowka", "Copied to clipboard"), "success");
          setTimeout(() => setDone(false), 1400);
        } catch {
          toast(L("Schowek niedostępny", "Clipboard unavailable"), "error");
        }
      }}
    >
      {label}
    </Button>
  );
}

export function SectionTitle({ title, subtitle, right, icon }: { title: string; subtitle?: string; right?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div className="flex items-center gap-3">
        {icon && <div className="grid h-11 w-11 place-items-center rounded-2xl border border-white/10 bg-gradient-to-br from-neon-purple/25 to-neon-cyan/10 text-white">{icon}</div>}
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-3xl border border-white/10 bg-white/[0.04] text-slate-400">{icon}</div>
      <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
      <p className="max-w-sm text-sm text-slate-400">{text}</p>
      {action}
    </div>
  );
}

export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-center justify-between">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{children}</span>
      {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
    </div>
  );
}
