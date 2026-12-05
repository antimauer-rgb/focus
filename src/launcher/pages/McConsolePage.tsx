import { ArrowDownToLine, Eraser, MessageSquare, Plug, PlugZap, Search, SendHorizontal, Terminal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, errMsg, type Instance, type McLog } from "../../lib/api";
import { L } from "../../lib/i18n";
import { useApp } from "../../store";
import { cx, GlassCard, Toggle } from "../../components/ui";
import { useLauncher } from "../launcherStore";

type Filter = "all" | "chat" | "warn" | "error";
const color: Record<McLog["level"], string> = {
  info: "text-slate-300",
  warn: "text-amber-300",
  error: "text-rose-300",
  chat: "text-sky-200",
  focus: "text-fuchsia-300",
};

/** Strips the "[12:00:00] [Render thread/INFO]: [CHAT] " prefix for the chat view. */
const chatText = (l: string) => l.replace(/^.*?\[CHAT\]\s?/, "");
const stripColors = (s: string) => s.replace(/§[0-9a-fk-or]/gi, "");

export function McConsolePage({ inst }: { inst: Instance }) {
  const { logs, setLogs, client, modConnected } = useLauncher();
  const { toast } = useApp();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [input, setInput] = useState("");
  const [follow, setFollow] = useState(true);
  const [history, setHistory] = useState<string[]>([]);
  const [hIdx, setHIdx] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const mine = client.instance === inst.id;
  const running = mine && client.state === "running";

  const shown = useMemo(() => {
    const ql = q.toLowerCase();
    return logs.filter((l) => {
      if (filter === "chat" && l.level !== "chat" && !l.line.startsWith("»")) return false;
      if (filter === "warn" && l.level !== "warn" && l.level !== "error") return false;
      if (filter === "error" && l.level !== "error") return false;
      return !ql || l.line.toLowerCase().includes(ql);
    });
  }, [logs, filter, q]);

  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [shown, follow]);

  const send = async () => {
    const t = input.trim();
    if (!t) return;
    try {
      await api.mcSend(t);
      setHistory((h) => [t, ...h.filter((x) => x !== t)].slice(0, 50));
      setHIdx(-1);
      setInput("");
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  const counts = useMemo(() => ({ chat: logs.filter((l) => l.level === "chat").length, warn: logs.filter((l) => l.level === "warn").length, error: logs.filter((l) => l.level === "error").length }), [logs]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1">
          {([
            ["all", L("Wszystko", "All"), <Terminal key="a" className="h-3.5 w-3.5" />],
            ["chat", `${L("Czat", "Chat")} ${counts.chat || ""}`, <MessageSquare key="c" className="h-3.5 w-3.5" />],
            ["warn", `${L("Ostrzeżenia", "Warnings")} ${counts.warn + counts.error || ""}`, null],
            ["error", `${L("Błędy", "Errors")} ${counts.error || ""}`, null],
          ] as const).map(([id, label, icon]) => (
            <button key={id} onClick={() => setFilter(id)} className={cx("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium", filter === id ? "bg-white/10 text-white" : "text-slate-400 hover:text-slate-200")}>
              {icon}
              {label}
            </button>
          ))}
        </div>
        <div className="flex h-9 flex-1 items-center gap-2 rounded-xl border border-white/[0.07] bg-black/25 px-3">
          <Search className="h-4 w-4 text-slate-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("Szukaj w logach…", "Search logs…")} className="flex-1 bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600" />
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-400">
          <ArrowDownToLine className="h-3.5 w-3.5" /> {L("Śledź", "Follow")}
          <Toggle checked={follow} onChange={setFollow} />
        </label>
        <button onClick={() => { api.mcClearConsole(); setLogs([]); }} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white" title={L("Wyczyść", "Clear")}>
          <Eraser className="h-4 w-4" />
        </button>
        <span className={cx("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px]", modConnected ? "bg-fuchsia-500/15 text-fuchsia-300" : "bg-white/[0.05] text-slate-500")} title={L("Focus Client pozwala pisać na czat z launchera", "Focus Client lets you chat from the launcher")}>
          {modConnected ? <PlugZap className="h-3.5 w-3.5" /> : <Plug className="h-3.5 w-3.5" />}
          Focus Client {modConnected ? L("połączony", "connected") : L("rozłączony", "offline")}
        </span>
      </div>

      <GlassCard className="flex min-h-0 flex-1 flex-col overflow-hidden !bg-black/50">
        <div ref={box} onWheel={() => box.current && setFollow(box.current.scrollTop + box.current.clientHeight >= box.current.scrollHeight - 8)} className="selectable min-h-0 flex-1 overflow-y-auto p-4 font-mono text-[12px] leading-[1.55]">
          {shown.length === 0 ? (
            <div className="grid h-full place-items-center text-sm text-slate-600">
              {running ? L("Czekam na logi gry…", "Waiting for game logs…") : L("Uruchom grę — tutaj zobaczysz czat i wszystko, co dzieje się w tle.", "Start the game — chat and everything happening in the background shows up here.")}
            </div>
          ) : (
            shown.slice(-1500).map((l, i) => (
              <div key={i} className={cx("whitespace-pre-wrap break-all", color[l.level])}>
                {filter === "chat" && l.level === "chat" ? (
                  <>
                    <span className="mr-2 text-slate-600">{new Date(l.ts).toLocaleTimeString()}</span>
                    {stripColors(chatText(l.line))}
                  </>
                ) : (
                  stripColors(l.line)
                )}
              </div>
            ))
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-white/[0.06] bg-black/30 p-2">
          <span className="pl-2 font-mono text-sm text-fuchsia-400">›</span>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
              else if (e.key === "ArrowUp" && history.length) {
                const n = Math.min(hIdx + 1, history.length - 1);
                setHIdx(n);
                setInput(history[n]);
              } else if (e.key === "ArrowDown") {
                const n = hIdx - 1;
                setHIdx(Math.max(-1, n));
                setInput(n >= 0 ? history[n] : "");
              }
            }}
            disabled={!running}
            placeholder={running ? (modConnected ? L("Napisz na czat albo /komenda…", "Type a chat message or /command…") : L("Czat z launchera działa z modem Focus Client", "Chat from the launcher needs the Focus Client mod")) : L("Gra nie działa", "Game is not running")}
            className="flex-1 bg-transparent font-mono text-sm text-slate-100 outline-none placeholder:text-slate-600 disabled:opacity-50"
          />
          <button onClick={send} disabled={!running || !input.trim()} className="rounded-lg bg-gradient-to-r from-neon-purple to-fuchsia-500 p-2 text-white disabled:opacity-30">
            <SendHorizontal className="h-4 w-4" />
          </button>
        </div>
      </GlassCard>
    </div>
  );
}
