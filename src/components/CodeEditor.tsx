import { useMemo, useRef } from "react";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Tiny line-based highlighter for yml / json / properties / toml / txt. */
function highlight(code: string, ext: string): string {
  const lines = code.split("\n");
  return lines
    .map((raw) => {
      const line = esc(raw);
      if (ext === "txt" || ext === "log") return line;
      const commentIdx = ext === "json" ? -1 : raw.search(/(^|\s)#/);
      if (/^\s*#/.test(raw) || /^\s*\/\//.test(raw)) return `<span class="text-slate-500 italic">${line}</span>`;
      let body = line;
      let comment = "";
      if (commentIdx > 0 && ext !== "properties") {
        body = esc(raw.slice(0, commentIdx));
        comment = `<span class="text-slate-500 italic">${esc(raw.slice(commentIdx))}</span>`;
      }
      if (ext === "json") {
        body = body
          .replace(/(&quot;|")([^"]*?)("\s*:)/g, '<span class="text-fuchsia-300">"$2"</span>:')
          .replace(/:\s*"([^"]*)"/g, ': <span class="text-emerald-300">"$1"</span>')
          .replace(/\b(true|false|null)\b/g, '<span class="text-amber-300">$1</span>')
          .replace(/(?<![\w"#-])(-?\d+(?:\.\d+)?)(?![\w"])/g, '<span class="text-sky-300">$1</span>');
      } else if (ext === "properties") {
        body = body.replace(/^([^=]+)=(.*)$/, '<span class="text-fuchsia-300">$1</span><span class="text-slate-500">=</span><span class="text-emerald-300">$2</span>');
      } else if (ext === "toml" && /^\s*\[.*\]\s*$/.test(raw)) {
        body = `<span class="text-sky-300 font-semibold">${body}</span>`;
      } else {
        body = body
          .replace(/^(\s*-?\s*)([\w.\-"' ]+?)(\s*[:=])(?=\s|$)/, '$1<span class="text-fuchsia-300">$2</span><span class="text-slate-500">$3</span>')
          .replace(/(["'])(.*?)\1/g, '<span class="text-emerald-300">$1$2$1</span>')
          .replace(/\b(true|false|null|yes|no|on|off)\b/gi, '<span class="text-amber-300">$1</span>')
          .replace(/(:\s*|=\s*)(-?\d+(?:\.\d+)?)\s*$/g, '$1<span class="text-sky-300">$2</span>');
      }
      return body + comment;
    })
    .join("\n");
}

export function CodeEditor({ value, onChange, ext }: { value: string; onChange: (v: string) => void; ext: string }) {
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => highlight(value, ext) + "\n", [value, ext]);
  const lineCount = value.split("\n").length;
  return (
    <div className="relative flex h-full overflow-hidden rounded-xl border border-white/[0.07] bg-black/55 font-mono text-[12.5px] leading-[1.6]">
      <div ref={gutterRef} className="w-12 shrink-0 select-none overflow-hidden border-r border-white/[0.05] bg-black/30 py-3 pr-2 text-right text-slate-600">
        {Array.from({ length: lineCount }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <div className="relative flex-1">
        <pre ref={preRef} aria-hidden className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-3 text-slate-200" dangerouslySetInnerHTML={{ __html: html }} />
        <textarea
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => {
            const t = e.currentTarget;
            if (preRef.current) {
              preRef.current.scrollTop = t.scrollTop;
              preRef.current.scrollLeft = t.scrollLeft;
            }
            if (gutterRef.current) gutterRef.current.scrollTop = t.scrollTop;
          }}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              const t = e.currentTarget;
              const s = t.selectionStart;
              const next = value.slice(0, s) + "  " + value.slice(t.selectionEnd);
              onChange(next);
              requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2));
            }
          }}
          className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-3 text-transparent caret-neon-cyan outline-none selection:bg-neon-purple/40"
          wrap="off"
        />
      </div>
    </div>
  );
}
