import { listen } from "@tauri-apps/api/event";
import { L } from "../lib/i18n";
import { motion } from "framer-motion";
import { ArrowDownToLine, ChevronRight, Maximize2, Search, SendHorizontal, Terminal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, errMsg, type LogLine } from "../lib/api";
import { classifyLog, levelColor, type LogLevel } from "../lib/format";
import { play } from "../hooks/useSound";
import { useApp } from "../store";
import { Button, cx, GlassCard, Modal, ModalHeader, Toggle } from "./ui";

export function useServerLogs(server: string | undefined) {
  const [logs, setLogs] = useState<LogLine[]>([]);
  useEffect(() => {
    if (!server) return;
    let alive = true;
    api.serverLogs(server).then((l) => alive && setLogs(l));
    // Buffer incoming lines and flush 4x/s — a chatty server can emit hundreds of lines per second,
    // and re-rendering per line is what made the UI stutter.
    let buf: LogLine[] = [];
    const flush = setInterval(() => {
      if (!buf.length) return;
      const chunk = buf;
      buf = [];
      setLogs((prev) => {
        const next = prev.concat(chunk);
        return next.length > 1500 ? next.slice(-1200) : next;
      });
    }, 250);
    const un = listen<LogLine>("server-log", (e) => {
      if (e.payload.server === server) buf.push(e.payload);
    });
    return () => {
      alive = false;
      clearInterval(flush);
      un.then((f) => f());
    };
  }, [server]);
  return logs;
}

const CHIPS = [
  { label: "/op", cmd: "op " },
  { label: "/gamemode creative", cmd: "gamemode creative " },
  { label: "/whitelist add", cmd: "whitelist add " },
  { label: "/say", cmd: "say " },
  { label: "/save-all", cmd: "save-all", run: true },
  { label: "/stop", cmd: "stop", run: true },
];

function LogRow({ l }: { l: LogLine }) {
  const lvl = classifyLog(l.line, l.stream);
  return (
    <div className={cx("whitespace-pre-wrap break-all leading-[1.55]", levelColor[lvl])}>
      {lvl === "input" && <ChevronRight className="mr-1 inline h-3 w-3" />}
      {lvl === "focus" && <span className="mr-1 text-fuchsia-400">◆</span>}
      {l.line}
    </div>
  );
}

function CommandBar({ server, disabled }: { server: string; disabled: boolean }) {
  const { toast } = useApp();
  const [cmd, setCmd] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [hIdx, setHIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const send = async (c: string) => {
    if (!c.trim()) return;
    try {
      await api.sendCommand(server, c);
      setHistory((h) => [c, ...h.filter((x) => x !== c)].slice(0, 50));
      setHIdx(-1);
      setCmd("");
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {CHIPS.map((c) => (
          <motion.button
            key={c.label}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.95 }}
            disabled={disabled}
            onClick={() => {
              play("click");
              if (c.run) send(c.cmd);
              else {
                setCmd(c.cmd);
                inputRef.current?.focus();
              }
            }}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-slate-300 transition hover:border-neon-cyan/50 hover:text-white disabled:opacity-40"
          >
            {c.label}
          </motion.button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(cmd);
        }}
      >
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-neon-purple">/</span>
          <input
            ref={inputRef}
            value={cmd}
            disabled={disabled}
            onChange={(e) => setCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" && history.length) {
                const i = Math.min(hIdx + 1, history.length - 1);
                setHIdx(i);
                setCmd(history[i]);
                e.preventDefault();
              } else if (e.key === "ArrowDown") {
                const i = hIdx - 1;
                setHIdx(Math.max(-1, i));
                setCmd(i >= 0 ? history[i] : "");
                e.preventDefault();
              }
            }}
            placeholder={disabled ? L("Odpal serwer, żeby wysyłać komendy", "Start the server to send commands") : L("Wpisz komendę…", "Type a console command…")}
            className="h-10 w-full rounded-xl border border-white/10 bg-black/40 pl-7 pr-3 font-mono text-[13px] text-slate-100 outline-none placeholder:text-slate-600 focus:border-neon-cyan/50 disabled:opacity-50"
          />
        </div>
        <Button type="submit" variant="cyan" disabled={disabled || !cmd.trim()} icon={<SendHorizontal className="h-4 w-4" />}>
          {L("Wyślij", "Send")}
        </Button>
      </form>
    </div>
  );
}

export function MiniConsole({ server, running }: { server: string; running: boolean }) {
  const logs = useServerLogs(server);
  const [expanded, setExpanded] = useState(false);
  const last = logs.slice(-20);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight });
  }, [logs.length]);

  return (
    <GlassCard className="flex flex-col p-5">
      <div className="mb-3 flex items-center gap-2">
        <Terminal className="h-4 w-4 text-neon-cyan" />
        <h3 className="font-display text-[15px] font-semibold text-white">{L("Konsola", "Console")}</h3>
        <span className="text-xs text-slate-500">{L("ostatnie 20 linii", "last 20 lines")}</span>
        <div className="flex-1" />
        <Button size="sm" variant="ghost" icon={<Maximize2 className="h-3.5 w-3.5" />} onClick={() => setExpanded(true)}>
          {L("Pełna konsola", "Expand Console")}
        </Button>
      </div>
      <div ref={boxRef} className="selectable scanlines mb-3 h-[260px] overflow-y-auto rounded-xl border border-white/[0.06] bg-black/55 p-3 font-mono text-[11.5px]">
        {last.length === 0 ? <div className="text-slate-600">{L("Czekam na logi… Odpal serwer, żeby zobaczyć konsolę na żywo.", "Waiting for output… Start the server to see live logs.")}</div> : last.map((l, i) => <LogRow key={l.ts + "-" + i} l={l} />)}
      </div>
      <CommandBar server={server} disabled={!running} />
      <ExpandedConsole open={expanded} onClose={() => setExpanded(false)} server={server} logs={logs} running={running} />
    </GlassCard>
  );
}

const FILTERS: { id: LogLevel | "all"; label: () => string }[] = [
  { id: "all", label: () => L("Wszystko", "All") },
  { id: "info", label: () => "Info" },
  { id: "warn", label: () => L("Ostrzeżenia", "Warn") },
  { id: "error", label: () => L("Błędy", "Error") },
  { id: "join", label: () => L("Wejścia", "Joins") },
  { id: "chat", label: () => "Chat" },
];

function ExpandedConsole({ open, onClose, server, logs, running }: { open: boolean; onClose: () => void; server: string; logs: LogLine[]; running: boolean }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<LogLevel | "all">("all");
  const [auto, setAuto] = useState(true);
  const boxRef = useRef<HTMLDivElement>(null);
  const filtered = useMemo(
    () =>
      logs.filter((l) => {
        const lvl = classifyLog(l.line, l.stream);
        if (filter !== "all" && !(lvl === filter || (filter === "join" && lvl === "leave"))) return false;
        return !q || l.line.toLowerCase().includes(q.toLowerCase());
      }),
    [logs, q, filter],
  );
  useEffect(() => {
    if (auto && open) boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight });
  }, [filtered.length, auto, open]);

  return (
    <Modal open={open} onClose={onClose} wide className="!max-w-6xl">
      <ModalHeader title={`${L("Konsola", "Console")} — ${server}`} subtitle={`${filtered.length} ${L("z", "of")} ${logs.length} ${L("linii", "lines")}`} icon={<Terminal className="h-5 w-5" />} onClose={onClose} />
      <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] px-6 py-3">
        <div className="relative w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={L("Szukaj w logach…", "Search logs…")}
            className="h-9 w-full rounded-xl border border-white/10 bg-black/30 pl-9 pr-3 text-sm outline-none focus:border-neon-purple/50"
          />
        </div>
        <div className="flex gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => {
                play("click");
                setFilter(f.id);
              }}
              className={cx("relative rounded-lg px-3 py-1 text-xs transition", filter === f.id ? "text-white" : "text-slate-400 hover:text-slate-200")}
            >
              {filter === f.id && <motion.div layoutId="logFilter" className="absolute inset-0 rounded-lg bg-neon-purple/30" />}
              <span className="relative">{f.label()}</span>
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <ArrowDownToLine className="h-3.5 w-3.5" /> {L("Auto-przewijanie", "Auto-scroll")}
          <Toggle checked={auto} onChange={setAuto} />
        </label>
      </div>
      <div ref={boxRef} className="selectable scanlines h-[52vh] overflow-y-auto bg-black/60 px-6 py-4 font-mono text-[12px]">
        {filtered.slice(-800).map((l, i) => (
          <LogRow key={l.ts + "-" + i} l={l} />
        ))}
        {filtered.length === 0 && <div className="text-slate-600">{L("Brak pasujących linii.", "No matching lines.")}</div>}
      </div>
      <div className="border-t border-white/[0.06] px-6 py-4">
        <CommandBar server={server} disabled={!running} />
      </div>
    </Modal>
  );
}
