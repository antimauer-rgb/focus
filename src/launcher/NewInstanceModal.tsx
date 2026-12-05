import { motion } from "framer-motion";
import { Check, Sparkles, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, errMsg, type Loader, type McVersion } from "../lib/api";
import { getLang, L } from "../lib/i18n";
import { play } from "../hooks/useSound";
import { useApp } from "../store";
import { Button, cx, Input, Label, Modal, ModalHeader, Select, Toggle } from "../components/ui";
import { useLauncher } from "./launcherStore";
import { INSTANCE_COLORS, INSTANCE_ICONS, InstanceIcon, LOADERS } from "./meta";

export const FOCUS_CLIENT_VERSIONS = ["1.21.11"];

export function VersionPicker({ value, onChange, snapshots }: { value: string; onChange: (v: string) => void; snapshots: boolean }) {
  const [versions, setVersions] = useState<McVersion[]>([]);
  useEffect(() => {
    api.mcVersions(snapshots).then(setVersions).catch(() => {});
  }, [snapshots]);
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      {!versions.some((v) => v.id === value) && value && <option value={value}>{value}</option>}
      {versions.map((v) => (
        <option key={v.id} value={v.id}>
          {v.id}
          {v.kind !== "release" ? ` (${v.kind})` : ""}
          {FOCUS_CLIENT_VERSIONS.includes(v.id) ? "  ★ Focus Client" : ""}
        </option>
      ))}
    </Select>
  );
}

export function LoaderVersionPicker({ loader, mc, value, onChange }: { loader: Loader; mc: string; value: string | null; onChange: (v: string | null) => void }) {
  const [list, setList] = useState<string[] | null>(null);
  useEffect(() => {
    setList(null);
    if (loader === "vanilla" || !mc) return setList([]);
    api.loaderVersions(loader, mc).then(setList).catch(() => setList([]));
  }, [loader, mc]);
  if (loader === "vanilla") return null;
  return (
    <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} disabled={!list}>
      <option value="">{list === null ? L("Wczytuję…", "Loading…") : list.length ? `${L("Najnowsza", "Latest")} (${list[0]})` : L("Brak wersji dla tej wersji gry", "No versions for this game version")}</option>
      {(list ?? []).map((v) => (
        <option key={v} value={v}>
          {v}
        </option>
      ))}
    </Select>
  );
}

export function NewInstanceModal() {
  const { newOpen, setNewOpen, refresh, select, setPage, settings } = useLauncher();
  const { toast } = useApp();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("swords");
  const [color, setColor] = useState(INSTANCE_COLORS[0]);
  const [mc, setMc] = useState("1.21.11");
  const [loader, setLoader] = useState<Loader>("fabric");
  const [lv, setLv] = useState<string | null>(null);
  const [focusClient, setFocusClient] = useState(true);
  const [perfPack, setPerfPack] = useState(true);
  const [preset, setPreset] = useState(true);
  const [snapshots, setSnapshots] = useState(settings.showSnapshots);
  const [busy, setBusy] = useState(false);
  const pl = getLang() === "pl";

  const fabricish = loader === "fabric" || loader === "quilt";
  const fcSupported = fabricish && FOCUS_CLIENT_VERSIONS.includes(mc);
  const autoName = useMemo(() => `${LOADERS.find((l) => l.id === loader)?.name} ${mc}`, [loader, mc]);

  const create = async () => {
    setBusy(true);
    try {
      const inst = await api.instanceCreate({
        name: name.trim() || autoName, icon, color, mcVersion: mc, loader, loaderVersion: lv,
        focusClient: fcSupported && focusClient, perfPack: fabricish && perfPack, applyPreset: preset,
      });
      await refresh();
      select(inst.id);
      setPage("overview");
      play("chime");
      toast(L(`Instancja „${inst.name}” gotowa — kliknij Graj!`, `Instance “${inst.name}” is ready — hit Play!`), "success");
      setNewOpen(false);
      setName("");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={newOpen} onClose={() => setNewOpen(false)} wide>
      <ModalHeader title={L("Nowa instancja", "New instance")} subtitle={L("Osobny folder gry z własnymi modami, światami i ustawieniami", "A separate game folder with its own mods, worlds and settings")} icon={<Wand2 className="h-5 w-5" />} onClose={() => setNewOpen(false)} />
      <div className="grid max-h-[68vh] grid-cols-[220px_1fr] gap-6 overflow-y-auto p-6">
        <div className="space-y-4">
          <div className="grid place-items-center rounded-2xl border border-white/[0.07] bg-black/25 p-5">
            <InstanceIcon icon={icon} color={color} size="xl" />
            <div className="mt-3 max-w-full truncate text-center font-display font-semibold text-white">{name || autoName}</div>
          </div>
          <div>
            <Label>{L("Ikona", "Icon")}</Label>
            <div className="mt-1.5 grid grid-cols-6 gap-1">
              {Object.keys(INSTANCE_ICONS).filter((k) => k !== "sword").map((k) => (
                <button key={k} onClick={() => setIcon(k)} className={cx("grid h-8 place-items-center rounded-lg text-slate-300 transition", icon === k ? "bg-white/15 text-white" : "hover:bg-white/[0.07]")}>
                  {INSTANCE_ICONS[k]("h-4 w-4")}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label>{L("Kolor", "Color")}</Label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {INSTANCE_COLORS.map((c) => (
                <button key={c} onClick={() => setColor(c)} className="grid h-6 w-6 place-items-center rounded-full" style={{ background: c, boxShadow: color === c ? `0 0 0 2px #090712, 0 0 0 4px ${c}` : undefined }}>
                  {color === c && <Check className="h-3 w-3 text-white" />}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{L("Nazwa", "Name")}</Label>
              <Input className="mt-1.5" placeholder={autoName} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            </div>
            <div>
              <Label hint={<label className="flex items-center gap-1.5"><input type="checkbox" className="accent-fuchsia-500" checked={snapshots} onChange={(e) => setSnapshots(e.target.checked)} />snapshoty</label>}>
                {L("Wersja Minecrafta", "Minecraft version")}
              </Label>
              <div className="mt-1.5">
                <VersionPicker value={mc} onChange={(v) => { setMc(v); setLv(null); }} snapshots={snapshots} />
              </div>
            </div>
          </div>
          <div>
            <Label>Loader</Label>
            <div className="mt-1.5 grid grid-cols-5 gap-2">
              {LOADERS.map((l) => (
                <motion.button
                  key={l.id}
                  whileHover={{ y: -2 }}
                  onClick={() => { setLoader(l.id); setLv(null); }}
                  className={cx("rounded-xl border p-3 text-left transition", loader === l.id ? "bg-white/[0.07]" : "border-white/[0.07] bg-black/20 hover:bg-white/[0.04]")}
                  style={loader === l.id ? { borderColor: l.color, boxShadow: `0 0 22px -8px ${l.color}` } : undefined}
                >
                  <div className="font-display text-sm font-bold" style={{ color: l.color }}>{l.name}</div>
                  <div className="mt-1 text-[10.5px] leading-snug text-slate-400">{pl ? l.desc[0] : l.desc[1]}</div>
                </motion.button>
              ))}
            </div>
          </div>
          {loader !== "vanilla" && (
            <div>
              <Label>{L("Wersja loadera", "Loader version")}</Label>
              <div className="mt-1.5">
                <LoaderVersionPicker loader={loader} mc={mc} value={lv} onChange={setLv} />
              </div>
            </div>
          )}
          <div className="space-y-2 rounded-2xl border border-white/[0.07] bg-black/20 p-4">
            <Row
              title={<span className="flex items-center gap-2">Focus Client <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" /></span>}
              text={fcSupported ? L("Menu modów (Prawy Shift), HUD, motion blur, animacje 1.7, celowniki, zoom, freelook, przelogowywanie kont…", "Mod menu (Right Shift), HUD, motion blur, 1.7 animations, crosshairs, zoom, freelook, account switching…") : L("Dostępny dla Fabric/Quilt na wersji 1.21.11", "Available for Fabric/Quilt on 1.21.11")}
              checked={fcSupported && focusClient}
              disabled={!fcSupported}
              onChange={setFocusClient}
            />
            <Row
              title={L("Pakiet wydajności", "Performance pack")}
              text={fabricish ? L("Sodium + Iris + 9 shaderów + 10 paczek tekstur", "Sodium + Iris + 9 shaders + 10 resource packs") : L("Tylko Fabric/Quilt", "Fabric/Quilt only")}
              checked={fabricish && perfPack}
              disabled={!fabricish}
              onChange={setPerfPack}
            />
            <Row title={L("Ustawienia Focus", "Focus settings")} text={L("FOV 85, czułość 25%, 144 FPS, bez auto-skoku… (raz, przy pierwszym starcie)", "FOV 85, 25% sensitivity, 144 FPS, no auto-jump… (once, on first start)")} checked={preset} onChange={setPreset} />
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
        <Button onClick={() => setNewOpen(false)}>{L("Anuluj", "Cancel")}</Button>
        <Button variant="primary" loading={busy} icon={<Wand2 className="h-4 w-4" />} onClick={create}>
          {L("Stwórz instancję", "Create instance")}
        </Button>
      </div>
    </Modal>
  );
}

function Row({ title, text, checked, onChange, disabled }: { title: React.ReactNode; text: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className={cx("flex items-center gap-3", disabled && "opacity-50")}>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-100">{title}</div>
        <div className="text-[11.5px] text-slate-400">{text}</div>
      </div>
      <Toggle checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}
