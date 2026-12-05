import { L } from "../lib/i18n";
import { Loader2, Rocket, ServerCog } from "lucide-react";
import { useEffect, useState } from "react";
import logo from "../assets/logo-256.png";
import { api, errMsg, type Engine } from "../lib/api";
import { play } from "../hooks/useSound";
import { useApp } from "../store";
import { DownloadProgress } from "./DownloadProgress";
import { EngineCards } from "./EngineCards";
import { Button, Input, Label, Modal, ModalHeader, Select, Slider } from "./ui";

export function NewServerWizard() {
  const { wizardOpen, setWizardOpen, settings, totalRamMb, refreshServers, setActive, toast, progress, setView } = useApp();
  const [name, setName] = useState(L("Mój serwer", "My Server"));
  const [engine, setEngine] = useState<Engine>("paper");
  const [versions, setVersions] = useState<string[]>([]);
  const [version, setVersion] = useState("");
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [ram, setRam] = useState(settings.ramMb);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!wizardOpen) return;
    setLoadingVersions(true);
    setVersions([]);
    api
      .engineVersions(engine)
      .then((v) => {
        setVersions(v);
        setVersion(v[0] ?? "");
      })
      .catch((e) => toast(errMsg(e), "error"))
      .finally(() => setLoadingVersions(false));
  }, [engine, wizardOpen]);

  useEffect(() => {
    if (wizardOpen) setRam(settings.ramMb);
  }, [wizardOpen]);

  const create = async () => {
    setBusy(true);
    try {
      const meta = await api.createServer(name, engine, version, ram !== settings.ramMb ? ram : null);
      await refreshServers();
      setActive(meta.name);
      setView("server");
      toast(L(`Serwer „${meta.name}” gotowy do gry!`, `Server “${meta.name}” is ready`), "success");
      setWizardOpen(false);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const maxRam = Math.max(2048, Math.floor(totalRamMb / 512) * 512);
  const dl = busy ? progress[`engine:${name.trim()}`] : undefined;

  return (
    <Modal open={wizardOpen} onClose={() => !busy && setWizardOpen(false)} wide>
      <ModalHeader title={L("Nowy serwer", "New Server")} subtitle={L("Wybierz silnik i wersję — Focus wszystko pobierze i skonfiguruje", "Pick an engine and version — Focus downloads and configures it")} icon={<ServerCog className="h-5 w-5" />} onClose={() => !busy && setWizardOpen(false)} />
      <div className="max-h-[70vh] space-y-5 overflow-y-auto p-6">
        <div className="flex items-center gap-4 rounded-2xl border border-white/[0.07] bg-gradient-to-r from-neon-purple/10 to-transparent p-4">
          <img src={logo} className="h-14 w-14 rounded-2xl" draggable={false} />
          <div className="flex-1">
            <Label>{L("Nazwa serwera", "Server name")}</Label>
            <Input value={name} maxLength={48} onChange={(e) => setName(e.target.value)} placeholder="Survival SMP" />
          </div>
        </div>
        <div>
          <Label>{L("Silnik", "Engine")}</Label>
          <EngineCards value={engine} onChange={setEngine} />
        </div>
        <div className="grid grid-cols-2 gap-5">
          <div>
            <Label hint={loadingVersions ? L("pobieram…", "fetching…") : `${versions.length} ${L("dostępnych", "available")}`}>{L("Wersja Minecrafta", "Minecraft version")}</Label>
            <div className="relative">
              <Select value={version} onChange={(e) => setVersion(e.target.value)} disabled={loadingVersions}>
                {versions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Select>
              {loadingVersions && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-slate-400" />}
            </div>
          </div>
          <div>
            <Label hint={`${(ram / 1024).toFixed(1)} GB`}>RAM</Label>
            <Slider min={1024} max={maxRam} step={512} value={Math.min(ram, maxRam)} onChange={setRam} />
          </div>
        </div>
        <DownloadProgress p={dl} />
        <p className="text-[11.5px] text-slate-500">
          {L("Tworząc serwer akceptujesz", "By creating a server you agree to the")}{" "}
          <button className="text-neon-cyan hover:underline" onClick={() => api.openUrl("https://aka.ms/MinecraftEULA")}>
            Minecraft EULA
          </button>
          {settings.autoEula ? L(" (eula.txt zaakceptujemy automatycznie).", " (eula.txt is accepted automatically).") : "."}
        </p>
      </div>
      <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
        <Button variant="ghost" onClick={() => setWizardOpen(false)} disabled={busy}>
          {L("Anuluj", "Cancel")}
        </Button>
        <Button
          variant="primary"
          icon={<Rocket className="h-4 w-4" />}
          loading={busy}
          disabled={!version || !name.trim()}
          onClick={() => {
            play("whoosh");
            create();
          }}
        >
          {L("Stwórz serwer", "Create Server")}
        </Button>
      </div>
    </Modal>
  );
}
