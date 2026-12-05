import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Code2, FolderOpen, Loader2, Package, Snowflake, Terminal, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, cx, GlassCard, SectionTitle, stagger, Toggle } from "../components/ui";
import { api, errMsg, type CustomPluginInfo } from "../lib/api";
import { L } from "../lib/i18n";
import { engineLabel, fmtBytes } from "../lib/format";
import { useApp } from "../store";

function PluginCard({ p, onChange }: { p: CustomPluginInfo; onChange: () => void }) {
  const { toast, servers } = useApp();
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (server: string, on: boolean) => {
    setBusy(server);
    try {
      await api.customPluginSet(server, p.id, on);
      const running = p.servers.find((s) => s.server === server)?.running;
      toast(
        on
          ? L(`${p.name} włączony na „${server}”${running ? " — zrestartuj serwer" : ""}`, `${p.name} enabled on “${server}”${running ? " — restart the server" : ""}`)
          : L(`${p.name} wyłączony na „${server}”`, `${p.name} disabled on “${server}”`),
        "success",
      );
      onChange();
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const exportSrc = async () => {
    try {
      const dir = await api.customPluginExportSource(p.id);
      await api.openPath(dir);
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  return (
    <GlassCard className="overflow-hidden p-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_0%_0%,rgba(56,189,248,.14),transparent_55%)]" />
      <div className="relative flex gap-5">
        <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-neon-cyan/30 bg-gradient-to-br from-sky-400/25 to-neon-purple/15">
          <Snowflake className="h-8 w-8 text-sky-200" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl font-semibold text-white">{p.name}</h2>
            <Badge tone="cyan">v{p.version}</Badge>
            <Badge tone="purple">{p.target}</Badge>
            {p.built ? (
              <Badge tone="green">
                <Package className="h-3 w-3" /> {fmtBytes(p.size)}
              </Badge>
            ) : (
              <Badge tone="rose">{L("jar niezbudowany", "jar not built")}</Badge>
            )}
          </div>
          <p className="mt-1.5 max-w-3xl text-sm text-slate-300">{p.description}</p>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{L("Funkcje", "Features")}</div>
              <ul className="space-y-1 text-[12.5px] text-slate-300">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" /> {f}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{L("Komendy", "Commands")}</div>
              <ul className="space-y-1 font-mono text-[11.5px] text-sky-200/90">
                {p.commands.map((c) => (
                  <li key={c} className="flex gap-2">
                    <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" /> {c}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="shrink-0">
          <Button size="sm" variant="ghost" icon={<Code2 className="h-3.5 w-3.5" />} onClick={exportSrc}>
            {L("Kod źródłowy", "Source code")}
          </Button>
        </div>
      </div>

      <div className="relative mt-5 border-t border-white/[0.06] pt-4">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{L("Aktywny na serwerach", "Active on servers")}</div>
        {servers.length === 0 && <p className="text-xs text-slate-500">{L("Nie masz jeszcze żadnego serwera.", "You have no servers yet.")}</p>}
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {p.servers.map((s) => {
            const meta = servers.find((x) => x.name === s.server);
            const on = s.state === "on";
            return (
              <div
                key={s.server}
                className={cx(
                  "flex items-center gap-3 rounded-xl border px-3 py-2.5 transition",
                  on ? "border-emerald-400/40 bg-emerald-400/[0.07]" : "border-white/[0.07] bg-black/20",
                  !s.compatible && "opacity-60",
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-white">{s.server}</div>
                  <div className="text-[11px] text-slate-500">
                    {meta ? `${engineLabel[meta.engine]} ${meta.mcVersion}` : ""}
                    {!s.compatible && ` · ${L("brak obsługi pluginów", "no plugin support")}`}
                    {s.compatible && s.running && on && ` · ${L("restart wczyta zmiany", "restart to apply")}`}
                  </div>
                </div>
                <span className={cx("font-mono text-[11px] font-semibold", on ? "text-emerald-300" : "text-slate-500")}>{on ? "ON" : "OFF"}</span>
                {busy === s.server ? (
                  <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                ) : (
                  <Toggle checked={on} disabled={!s.compatible || !p.built} onChange={(v) => toggle(s.server, v)} />
                )}
              </div>
            );
          })}
        </div>
        {p.servers.some((s) => s.compatible && meta1121(servers.find((x) => x.name === s.server)?.mcVersion)) || (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-300/90">
            <AlertTriangle className="h-3.5 w-3.5" /> {L("Plugin jest pisany pod Purpur/Paper 1.21.11.", "This plugin targets Purpur/Paper 1.21.11.")}
          </p>
        )}
      </div>
    </GlassCard>
  );
}

const meta1121 = (v?: string) => !!v && v.startsWith("1.21");

export function CustomPluginsView() {
  const { focusRoot } = useApp();
  const [list, setList] = useState<CustomPluginInfo[] | null>(null);
  const refresh = () => api.customPlugins().then(setList).catch(() => setList([]));
  useEffect(() => {
    refresh();
  }, []);

  return (
    <div>
      <SectionTitle
        icon={<Wand2 className="h-5 w-5" />}
        title={L("Własne pluginy", "Custom plugins")}
        subtitle={L("Pluginy zrobione specjalnie dla Ciebie — włączasz je jednym kliknięciem na wybranym serwerze", "Plugins made just for you — switch them on per server with one click")}
        right={
          <Button variant="ghost" icon={<FolderOpen className="h-4 w-4" />} onClick={() => api.openPath(`${focusRoot}\\custom-plugins`).catch(() => {})}>
            {L("Folder źródeł", "Sources folder")}
          </Button>
        }
      />
      {!list ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        </div>
      ) : (
        <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-5">
          {list.map((p) => (
            <PluginCard key={p.id} p={p} onChange={refresh} />
          ))}
        </motion.div>
      )}
    </div>
  );
}
