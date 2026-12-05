import { motion } from "framer-motion";
import type { ServerStatus } from "../lib/api";
import { L } from "../lib/i18n";
import { useApp } from "../store";

const colors: Record<ServerStatus, string> = {
  OFFLINE: "#64748b",
  STARTING: "#fbbf24",
  ONLINE: "#34d399",
  STOPPING: "#fb7185",
};

export function StatusDot({ status, size = 10 }: { status: ServerStatus; size?: number }) {
  const c = colors[status];
  const { perf } = useApp();
  const pulsing = status !== "OFFLINE";
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      {pulsing && !perf && (
        <motion.span
          className="absolute rounded-full"
          style={{ width: size, height: size, background: c }}
          animate={{ scale: [1, 2.6], opacity: [0.55, 0] }}
          transition={{ duration: status === "ONLINE" ? 1.8 : 1, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      <span className="relative rounded-full" style={{ width: size, height: size, background: c, boxShadow: pulsing ? `0 0 10px ${c}` : undefined }} />
    </span>
  );
}

export const statusColor = colors;

export const statusLabel = (s: ServerStatus) =>
  ({ OFFLINE: L("OFFLINE", "OFFLINE"), STARTING: L("STARTUJE", "STARTING"), ONLINE: L("ONLINE", "ONLINE"), STOPPING: L("WYŁĄCZA SIĘ", "STOPPING") })[s];
