import { open } from "@tauri-apps/plugin-dialog";
import { Check, Copy, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errMsg, type Instance } from "../../lib/api";
import { L } from "../../lib/i18n";
import { useApp } from "../../store";
import { Button, cx, GlassCard, Input, Label, Select, Slider, Toggle } from "../../components/ui";
import { useLauncher } from "../launcherStore";
import { INSTANCE_COLORS, INSTANCE_ICONS, LOADERS } from "../meta";
import { FOCUS_CLIENT_VERSIONS, LoaderVersionPicker, VersionPicker } from "../NewInstanceModal";

export function InstanceSettingsPage({ inst }: { inst: Instance }) {
  const { toast, totalRamMb } = useApp();
  const { refresh, select, settings } = useLauncher();
  const [d, setD] = useState<Instance>(inst);
  const [busy, setBusy] = useState(false);
  useEffect(() => setD(inst), [inst]);
  const dirty = JSON.stringify(d) !== JSON.stringify(inst);
  const set = <K extends keyof Instance>(k: K, v: Instance[K]) => setD({ ...d, [k]: v });
  const fabricish = d.loader === "fabric" || d.loader === "quilt";
  const maxRam = Math.max(2048, Math.floor((totalRamMb * 0.75) / 512) * 512);

  const save = async () => {
    setBusy(true);
    try {
      await api.instanceUpdate(d);
      await refresh();
      toast(L("Zapisano ustawienia instancji", "Instance settings saved"), "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-4 pb-16">
      <GlassCard className="space-y-4 p-5">
        <div className="font-display font-semibold text-white">{L("Wygląd", "Appearance")}</div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>{L("Nazwa", "Name")}</Label>
            <Input className="mt-1.5" value={d.name} maxLength={40} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div>
            <Label>{L("Kolor", "Color")}</Label>
            <div className="mt-2.5 flex gap-1.5">
              {INSTANCE_COLORS.map((c) => (
                <button key={c} onClick={() => set("color", c)} className="grid h-6 w-6 place-items-center rounded-full" style={{ background: c, boxShadow: d.color === c ? `0 0 0 2px #090712, 0 0 0 4px ${c}` : undefined }}>
                  {d.color === c && <Check className="h-3 w-3 text-white" />}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {Object.keys(INSTANCE_ICONS).filter((k) => k !== "sword").map((k) => (
            <button key={k} onClick={() => set("icon", k)} className={cx("grid h-9 w-9 place-items-center rounded-lg text-slate-300", d.icon === k ? "bg-white/15 text-white" : "hover:bg-white/[0.07]")}>
              {INSTANCE_ICONS[k]("h-4 w-4")}
            </button>
          ))}
        </div>
      </GlassCard>

      <GlassCard className="space-y-4 p-5">
        <div className="font-display font-semibold text-white">{L("Wersja i loader", "Version & loader")}</div>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <Label>Minecraft</Label>
            <div className="mt-1.5"><VersionPicker value={d.mcVersion} onChange={(v) => setD({ ...d, mcVersion: v, loaderVersion: null })} snapshots={settings.showSnapshots} /></div>
          </div>
          <div>
            <Label>Loader</Label>
            <Select className="mt-1.5" value={d.loader} onChange={(e) => setD({ ...d, loader: e.target.value as Instance["loader"], loaderVersion: null })}>
              {LOADERS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </Select>
          </div>
          <div>
            <Label>{L("Wersja loadera", "Loader version")}</Label>
            <div className="mt-1.5"><LoaderVersionPicker loader={d.loader} mc={d.mcVersion} value={d.loaderVersion} onChange={(v) => set("loaderVersion", v)} /></div>
          </div>
        </div>
        {(d.mcVersion !== inst.mcVersion || d.loader !== inst.loader) && (
          <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            {L("Po zmianie wersji lub loadera część modów może przestać działać — sprawdź aktualizacje w zakładce Zawartość.", "After changing the version or loader some mods may stop working — check for updates in the Content tab.")}
          </p>
        )}
        <div className="space-y-3">
          <Row title="Focus Client" text={FOCUS_CLIENT_VERSIONS.includes(d.mcVersion) && fabricish ? L("Menu modów pod Prawym Shiftem, HUD, motion blur, animacje 1.7…", "Mod menu on Right Shift, HUD, motion blur, 1.7 animations…") : L("Wymaga Fabric/Quilt 1.21.11", "Needs Fabric/Quilt 1.21.11")} checked={d.focusClient} onChange={(v) => set("focusClient", v)} disabled={!fabricish || !FOCUS_CLIENT_VERSIONS.includes(d.mcVersion)} />
          <Row title={L("Pakiet wydajności", "Performance pack")} text="Sodium + Iris + shadery + paczki tekstur" checked={d.perfPack} onChange={(v) => set("perfPack", v)} disabled={!fabricish} />
          <Row title={L("Ustawienia Focus (FOV 85, czułość 25%)", "Focus settings (FOV 85, 25% sensitivity)")} text={L("Wpisywane raz przy pierwszym starcie", "Applied once on first start")} checked={d.applyPreset} onChange={(v) => set("applyPreset", v)} />
        </div>
      </GlassCard>

      <GlassCard className="space-y-4 p-5">
        <div className="font-display font-semibold text-white">{L("Java i pamięć", "Java & memory")}</div>
        <div>
          <Label hint={<span className="font-mono">{d.ramMb ? `${(d.ramMb / 1024).toFixed(1)} GB` : L("domyślnie", "default")}</span>}>RAM</Label>
          <div className="mt-2 flex items-center gap-3">
            <Toggle checked={d.ramMb !== null} onChange={(v) => set("ramMb", v ? 4096 : null)} />
            {d.ramMb !== null && <div className="flex-1"><Slider value={d.ramMb} min={1024} max={maxRam} step={512} onChange={(v) => set("ramMb", v)} /></div>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>{L("Własna Java (opcjonalnie)", "Custom Java (optional)")}</Label>
            <div className="mt-1.5 flex gap-2">
              <Input value={d.javaPath ?? ""} placeholder={L("auto (pobierana przez Focus)", "auto (downloaded by Focus)")} onChange={(e) => set("javaPath", e.target.value || null)} className="font-mono text-xs" />
              <Button size="sm" onClick={async () => { const f = await open({ filters: [{ name: "Java", extensions: ["exe"] }] }); if (typeof f === "string") set("javaPath", f); }}>…</Button>
            </div>
          </div>
          <div>
            <Label>{L("Argumenty JVM", "JVM arguments")}</Label>
            <Input className="mt-1.5 font-mono text-xs" value={d.jvmArgs} placeholder="-XX:+UseZGC" onChange={(e) => set("jvmArgs", e.target.value)} />
          </div>
        </div>
      </GlassCard>

      <GlassCard className="space-y-4 p-5">
        <div className="font-display font-semibold text-white">{L("Okno gry", "Game window")}</div>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <Label>{L("Szerokość", "Width")}</Label>
            <Input className="mt-1.5" value={d.width ?? ""} placeholder={String(settings.width ?? 1280)} onChange={(e) => set("width", Number(e.target.value.replace(/\D/g, "")) || null)} />
          </div>
          <div>
            <Label>{L("Wysokość", "Height")}</Label>
            <Input className="mt-1.5" value={d.height ?? ""} placeholder={String(settings.height ?? 720)} onChange={(e) => set("height", Number(e.target.value.replace(/\D/g, "")) || null)} />
          </div>
          <div>
            <Label>{L("Pełny ekran", "Fullscreen")}</Label>
            <Select className="mt-1.5" value={d.fullscreen === null ? "" : String(d.fullscreen)} onChange={(e) => set("fullscreen", e.target.value === "" ? null : e.target.value === "true")}>
              <option value="">{L("jak w launcherze", "launcher default")}</option>
              <option value="true">{L("tak", "yes")}</option>
              <option value="false">{L("nie", "no")}</option>
            </Select>
          </div>
        </div>
        <div>
          <Label>{L("Serwer domyślny (szybkie dołączenie)", "Default server (quick join)")}</Label>
          <Input className="mt-1.5 font-mono text-xs" value={d.server ?? ""} placeholder="play.serwer.pl" onChange={(e) => set("server", e.target.value || null)} />
        </div>
      </GlassCard>

      <GlassCard className="flex items-center gap-3 p-5">
        <div className="flex-1">
          <div className="font-semibold text-white">{L("Zarządzanie", "Manage")}</div>
          <div className="text-xs text-slate-500">{L("Kopia zabiera mody, światy i ustawienia.", "A copy keeps mods, worlds and settings.")}</div>
        </div>
        <Button icon={<Copy className="h-4 w-4" />} onClick={async () => { try { const c = await api.instanceDuplicate(inst.id); await refresh(); select(c.id); toast(L("Zduplikowano", "Duplicated"), "success"); } catch (e) { toast(errMsg(e), "error"); } }}>
          {L("Duplikuj", "Duplicate")}
        </Button>
        <Button
          variant="danger"
          icon={<Trash2 className="h-4 w-4" />}
          onClick={async () => {
            if (!window.confirm(L(`Usunąć „${inst.name}” razem ze światami i modami? Tego nie da się cofnąć.`, `Delete “${inst.name}” with its worlds and mods? This can't be undone.`))) return;
            try {
              await api.instanceDelete(inst.id);
              const list = await refresh();
              select(list[0]?.id ?? null);
            } catch (e) {
              toast(errMsg(e), "error");
            }
          }}
        >
          {L("Usuń instancję", "Delete instance")}
        </Button>
      </GlassCard>

      {dirty && (
        <div className="fixed bottom-6 right-8 z-30 flex items-center gap-3 rounded-2xl border border-neon-purple/40 bg-obsidian-900/95 px-4 py-3 shadow-glow">
          <span className="text-sm text-slate-300">{L("Masz niezapisane zmiany", "You have unsaved changes")}</span>
          <Button size="sm" onClick={() => setD(inst)}>{L("Cofnij", "Revert")}</Button>
          <Button size="sm" variant="primary" loading={busy} icon={<Save className="h-4 w-4" />} onClick={save}>{L("Zapisz", "Save")}</Button>
        </div>
      )}
    </div>
  );
}

function Row({ title, text, checked, onChange, disabled }: { title: string; text: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className={cx("flex items-center gap-3", disabled && "opacity-50")}>
      <div className="flex-1">
        <div className="text-sm font-medium text-slate-100">{title}</div>
        <div className="text-[11.5px] text-slate-500">{text}</div>
      </div>
      <Toggle checked={checked && !disabled} onChange={onChange} disabled={disabled} />
    </div>
  );
}
