import { getLang } from "./i18n";
export const fmtCount = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : `${n}`;

export const fmtBytes = (b: number) =>
  b >= 1 << 30 ? `${(b / (1 << 30)).toFixed(2)} GB` : b >= 1 << 20 ? `${(b / (1 << 20)).toFixed(1)} MB` : b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`;

export const fmtMb = (b: number) => `${(b / (1 << 20)).toFixed(1)} MB`;

export const fmtUptime = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
};

export const fmtDate = (ms: number) =>
  new Date(ms).toLocaleString(getLang() === "en" ? "en-US" : "pl-PL", { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });

export const engineLabel: Record<string, string> = { paper: "Paper", purpur: "Purpur", folia: "Folia", fabric: "Fabric", vanilla: "Vanilla" };

/** Decodes \uXXXX escapes as stored in server.properties. */
export const decodeEscapes = (s: string) => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

const MC_COLORS: Record<string, string> = {
  "0": "#000000", "1": "#0000AA", "2": "#00AA00", "3": "#00AAAA", "4": "#AA0000", "5": "#AA00AA", "6": "#FFAA00", "7": "#AAAAAA",
  "8": "#555555", "9": "#5555FF", a: "#55FF55", b: "#55FFFF", c: "#FF5555", d: "#FF55FF", e: "#FFFF55", f: "#FFFFFF",
};

/** Splits a Minecraft §-coded string into styled segments. */
export function mcSegments(raw: string) {
  const text = decodeEscapes(raw).replace(/\\n/g, "\n");
  const out: { text: string; color: string; bold: boolean; italic: boolean; underline: boolean; strike: boolean }[] = [];
  let st = { color: "#AAAAAA", bold: false, italic: false, underline: false, strike: false };
  let buf = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ((ch === "§" || ch === "&") && i + 1 < text.length) {
      const code = text[i + 1].toLowerCase();
      if (MC_COLORS[code] || "lmnokr".includes(code)) {
        if (buf) out.push({ text: buf, ...st });
        buf = "";
        if (MC_COLORS[code]) st = { color: MC_COLORS[code], bold: false, italic: false, underline: false, strike: false };
        else if (code === "l") st = { ...st, bold: true };
        else if (code === "o") st = { ...st, italic: true };
        else if (code === "n") st = { ...st, underline: true };
        else if (code === "m") st = { ...st, strike: true };
        else if (code === "r") st = { color: "#AAAAAA", bold: false, italic: false, underline: false, strike: false };
        i++;
        continue;
      }
    }
    buf += ch;
  }
  if (buf) out.push({ text: buf, ...st });
  return out;
}

export type LogLevel = "info" | "warn" | "error" | "join" | "leave" | "input" | "focus" | "chat";

export function classifyLog(line: string, stream: string): LogLevel {
  if (stream === "input") return "input";
  if (stream === "focus") return "focus";
  if (/ joined the game/.test(line)) return "join";
  if (/ left the game/.test(line)) return "leave";
  if (/\b(ERROR|SEVERE|FATAL)\b|Exception|^\s+at /.test(line) || stream === "stderr") return "error";
  if (/\bWARN(ING)?\b/.test(line)) return "warn";
  if (/<[^>]+>/.test(line)) return "chat";
  return "info";
}

export const levelColor: Record<LogLevel, string> = {
  info: "text-slate-300",
  warn: "text-amber-300",
  error: "text-rose-400",
  join: "text-emerald-300",
  leave: "text-orange-300",
  input: "text-cyan-300",
  focus: "text-fuchsia-300",
  chat: "text-sky-200",
};
