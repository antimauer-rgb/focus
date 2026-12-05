import { open } from "@tauri-apps/plugin-dialog";
import { L } from "../lib/i18n";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronRight, File, FileCode2, FileText, Folder, FolderOpen, FolderPlus, Gamepad2, Globe2, HardDrive, Home, Pencil, Save, Settings2, Shield, Swords, Trash2, Upload, Users, X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CodeEditor } from "../components/CodeEditor";
import { Badge, Button, cx, GlassCard, Input, Label, Modal, ModalHeader, rise, SectionTitle, Select, Slider, spring, stagger, Toggle } from "../components/ui";
import { api, errMsg, type FileEntry, type Prop } from "../lib/api";
import { fmtBytes, fmtDate, mcSegments } from "../lib/format";
import { play } from "../hooks/useSound";
import { useApp } from "../store";

// ---------------------------------------------------------------------------
// Visual server.properties editor
// ---------------------------------------------------------------------------

function PropCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <GlassCard className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-neon-purple/15 text-neon-purple">{icon}</div>
        <h3 className="font-display text-[15px] font-semibold text-white">{title}</h3>
      </div>
      <div className="space-y-4">{children}</div>
    </GlassCard>
  );
}

function PropToggle({ label, desc, value, onChange }: { label: string; desc?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1">
        <div className="text-[13.5px] text-slate-100">{label}</div>
        {desc && <div className="text-[11.5px] text-slate-500">{desc}</div>}
      </div>
      <Toggle checked={value} onChange={onChange} />
    </div>
  );
}

function PropSlider({ label, value, min, max, onChange, unit = "" }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <div>
      <Label hint={`${value}${unit}`}>{label}</Label>
      <Slider min={min} max={max} value={value} onChange={onChange} />
    </div>
  );
}

function PropertiesEditor() {
  const { active, toast, refreshServers, statusOf } = useApp();
  const s = active!;
  const [props, setProps] = useState<Prop[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => api.readProperties(s.name).then((p) => { setProps(p); setDirty(false); }), [s.name]);
  useEffect(() => {
    load();
  }, [load]);

  const get = (k: string, d = "") => props.find((p) => p.key === k)?.value ?? d;
  const set = (k: string, v: string | number | boolean) => {
    setDirty(true);
    setProps((ps) => (ps.some((p) => p.key === k) ? ps.map((p) => (p.key === k ? { ...p, value: String(v) } : p)) : [...ps, { key: k, value: String(v) }]));
  };
  const bool = (k: string, d = false) => (get(k, String(d)) || String(d)).trim() === "true";
  const num = (k: string, d: number) => {
    const n = parseInt(get(k, String(d)), 10);
    return Number.isFinite(n) ? n : d;
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.writeProperties(s.name, props);
      await refreshServers();
      setDirty(false);
      toast(statusOf(s.name) !== "OFFLINE" ? L("Zapisano — zrestartuj serwer, żeby wczytać zmiany", "Saved — restart the server to apply") : L("Zapisano server.properties", "server.properties saved"), "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setSaving(false);
    }
  };

  const motd = get("motd", "A Minecraft Server");

  return (
    <div className="relative pb-20">
      <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <PropCard title={L("Tożsamość", "Identity")} icon={<Globe2 className="h-4 w-4" />}>
          <div>
            <Label hint={L("obsługuje kolory § / &", "§ / & color codes supported")}>MOTD</Label>
            <Input value={motd} onChange={(e) => set("motd", e.target.value)} className="font-mono text-xs" />
            <div className="mt-2 rounded-xl border border-white/[0.06] bg-[#1d1d1d] p-3">
              <div className="flex gap-3">
                <div className="grid h-12 w-12 place-items-center rounded bg-gradient-to-br from-neon-purple to-neon-cyan text-lg font-bold">{s.name.slice(0, 1)}</div>
                <div className="min-w-0 flex-1 font-mono text-[13px] leading-tight">
                  <div className="text-white">{s.name}</div>
                  <div className="whitespace-pre-wrap">
                    {mcSegments(motd).map((seg, i) => (
                      <span key={i} style={{ color: seg.color, fontWeight: seg.bold ? 700 : 400, fontStyle: seg.italic ? "italic" : undefined, textDecoration: [seg.underline && "underline", seg.strike && "line-through"].filter(Boolean).join(" ") || undefined }}>
                        {seg.text}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-400">
                  0/{num("max-players", 20)}
                  <div className="mt-1 flex justify-end gap-0.5">
                    {[1, 2, 3, 4, 5].map((b) => (
                      <span key={b} className="w-1 bg-emerald-400" style={{ height: 3 + b * 2 }} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{L("Port serwera", "Server port")}</Label>
              <Input type="number" min={1024} max={65535} value={get("server-port", "25565")} onChange={(e) => set("server-port", e.target.value)} />
            </div>
            <div>
              <Label>{L("Nazwa świata", "Level name")}</Label>
              <Input value={get("level-name", "world")} onChange={(e) => set("level-name", e.target.value)} />
            </div>
          </div>
        </PropCard>

        <PropCard title={L("Rozgrywka", "Gameplay")} icon={<Gamepad2 className="h-4 w-4" />}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{L("Tryb gry", "Gamemode")}</Label>
              <Select value={get("gamemode", "survival")} onChange={(e) => set("gamemode", e.target.value)}>
                {["survival", "creative", "adventure", "spectator"].map((g) => (
                  <option key={g} value={g}>
                    {({ survival: L("przetrwanie", "survival"), creative: L("kreatywny", "creative"), adventure: L("przygoda", "adventure"), spectator: L("obserwator", "spectator") } as Record<string, string>)[g]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>{L("Poziom trudności", "Difficulty")}</Label>
              <Select value={get("difficulty", "easy")} onChange={(e) => set("difficulty", e.target.value)}>
                {["peaceful", "easy", "normal", "hard"].map((g) => (
                  <option key={g} value={g}>
                    {({ peaceful: L("pokojowy", "peaceful"), easy: L("łatwy", "easy"), normal: L("normalny", "normal"), hard: L("trudny", "hard") } as Record<string, string>)[g]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <PropToggle label="PvP" desc={L("Gracze mogą się nawzajem bić", "Players can damage each other")} value={bool("pvp", true)} onChange={(v) => set("pvp", v)} />
          <PropToggle label="Hardcore" value={bool("hardcore")} onChange={(v) => set("hardcore", v)} />
          <PropToggle label={L("Zezwól na latanie", "Allow flight")} desc={L("Bez kicków za latanie (mody / lag elytry)", "Prevents kicks for flying with mods/elytra lag")} value={bool("allow-flight")} onChange={(v) => set("allow-flight", v)} />
          <PropToggle label={L("Bloki poleceń", "Command blocks")} value={bool("enable-command-block")} onChange={(v) => set("enable-command-block", v)} />
        </PropCard>

        <PropCard title={L("Gracze i dostęp", "Players & Access")} icon={<Users className="h-4 w-4" />}>
          <PropSlider label={L("Maks. graczy", "Max players")} min={1} max={200} value={num("max-players", 20)} onChange={(v) => set("max-players", v)} />
          <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 p-3">
            <Shield className={cx("h-5 w-5", bool("online-mode", true) ? "text-emerald-300" : "text-amber-300")} />
            <div className="flex-1">
              <div className="text-[13.5px] text-slate-100">{bool("online-mode", true) ? "Premium (online-mode)" : L("Non-premium (offline-mode)", "Cracked (offline-mode)")}</div>
              <div className="text-[11.5px] text-slate-500">{bool("online-mode", true) ? L("Wejdą tylko zweryfikowane konta Minecraft", "Only verified Minecraft accounts can join") : L("Każdy wejdzie z dowolnym nickiem — użyj whitelisty lub pluginu do logowania", "Anyone can join with any name — use a whitelist/auth plugin")}</div>
            </div>
            <Toggle checked={bool("online-mode", true)} onChange={(v) => set("online-mode", v)} />
          </div>
          <PropToggle label="Whitelist" desc={L("Wejdą tylko gracze z whitelisty", "Only whitelisted players can join")} value={bool("white-list")} onChange={(v) => set("white-list", v)} />
          <PropSlider label={L("Ochrona spawnu", "Spawn protection")} min={0} max={64} value={num("spawn-protection", 16)} onChange={(v) => set("spawn-protection", v)} unit={L(" bloków", " blocks")} />
        </PropCard>

        <PropCard title={L("Wydajność", "Performance")} icon={<Swords className="h-4 w-4" />}>
          <PropSlider label={L("Zasięg widzenia", "View distance")} min={2} max={32} value={num("view-distance", 10)} onChange={(v) => set("view-distance", v)} unit={L(" chunków", " chunks")} />
          <PropSlider label={L("Zasięg symulacji", "Simulation distance")} min={2} max={32} value={num("simulation-distance", 10)} onChange={(v) => set("simulation-distance", v)} unit={L(" chunków", " chunks")} />
          <PropToggle label={L("Spawn potworów", "Spawn monsters")} value={bool("spawn-monsters", true)} onChange={(v) => set("spawn-monsters", v)} />
          <PropToggle label={L("Generuj struktury", "Generate structures")} value={bool("generate-structures", true)} onChange={(v) => set("generate-structures", v)} />
        </PropCard>
      </motion.div>

      <AnimatePresence>
        {dirty && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={spring}
            className="fixed bottom-8 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-neon-purple/40 bg-obsidian-850/90 px-4 py-3 shadow-glow backdrop-blur-xl"
            style={{ marginLeft: 134 }}
          >
            <span className="text-sm text-slate-300">{L("Niezapisane zmiany", "Unsaved changes")}</span>
            <Button size="sm" variant="ghost" onClick={load}>
              {L("Odrzuć", "Discard")}
            </Button>
            <Button size="sm" variant="primary" loading={saving} icon={<Save className="h-3.5 w-3.5" />} onClick={save}>
              {L("Zapisz zmiany", "Save Changes")}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------------------
// File explorer + editor
// ---------------------------------------------------------------------------

const EDITABLE = ["yml", "yaml", "json", "properties", "toml", "txt", "conf", "cfg", "log", "ini", "md", "json5", "mcmeta"];
const extOf = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";

function iconFor(e: FileEntry) {
  if (e.isDir) return <Folder className="h-4 w-4 text-amber-300" />;
  const x = extOf(e.name);
  if (["yml", "yaml", "json", "toml", "properties"].includes(x)) return <FileCode2 className="h-4 w-4 text-neon-cyan" />;
  if (["txt", "log", "md"].includes(x)) return <FileText className="h-4 w-4 text-slate-300" />;
  if (x === "jar") return <HardDrive className="h-4 w-4 text-neon-purple" />;
  return <File className="h-4 w-4 text-slate-400" />;
}

function Explorer() {
  const { active, toast, focusRoot } = useApp();
  const s = active!;
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [editing, setEditing] = useState<{ path: string; content: string; original: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [prompt, setPrompt] = useState<{ kind: "folder" | "rename"; target?: FileEntry; value: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<FileEntry | null>(null);

  const refresh = useCallback(() => api.listDir(s.name, path).then(setEntries).catch((e) => toast(errMsg(e), "error")), [s.name, path]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Native drag & drop upload
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent(async (e) => {
      if (e.payload.type === "over" || e.payload.type === "enter") setDragOver(true);
      else if (e.payload.type === "leave") setDragOver(false);
      else if (e.payload.type === "drop") {
        setDragOver(false);
        try {
          const n = await api.uploadFiles(s.name, path, e.payload.paths);
          toast(`${L("Wgrano elementów", "Uploaded items")}: ${n}`, "success");
          refresh();
        } catch (err) {
          toast(errMsg(err), "error");
        }
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, [s.name, path, refresh]);

  const crumbs = path ? path.split("/") : [];
  const join = (name: string) => (path ? `${path}/${name}` : name);

  const openEntry = async (e: FileEntry) => {
    play("click");
    if (e.isDir) return setPath(e.path);
    if (!EDITABLE.includes(extOf(e.name))) return toast(L("Tego typu pliku nie da się tu edytować", "This file type can't be edited here"), "info");
    try {
      const content = await api.readTextFile(s.name, e.path);
      setEditing({ path: e.path, content, original: content });
    } catch (err) {
      toast(errMsg(err), "error");
    }
  };

  const upload = async () => {
    const files = await open({ multiple: true, title: L("Wgraj pliki na serwer", "Upload files to server") });
    if (!files) return;
    const list = Array.isArray(files) ? files : [files];
    try {
      const n = await api.uploadFiles(s.name, path, list as string[]);
      toast(`${L("Wgrano plików", "Uploaded files")}: ${n}`, "success");
      refresh();
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await api.writeTextFile(s.name, editing.path, editing.content);
      setEditing({ ...editing, original: editing.content });
      toast(L("Plik zapisany", "File saved"), "success");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    const dirtyFile = editing.content !== editing.original;
    return (
      <GlassCard className="relative flex h-[calc(100vh-230px)] min-h-[420px] flex-col p-4">
        <div className="mb-3 flex items-center gap-2">
          <FileCode2 className="h-4 w-4 text-neon-cyan" />
          <span className="font-mono text-sm text-slate-200">{editing.path}</span>
          {dirtyFile && <Badge tone="amber">{L("zmieniony", "modified")}</Badge>}
          <div className="flex-1" />
          <Button size="sm" variant="ghost" icon={<X className="h-3.5 w-3.5" />} onClick={() => setEditing(null)}>
            {L("Zamknij", "Close")}
          </Button>
        </div>
        <div className="min-h-0 flex-1">
          <CodeEditor value={editing.content} onChange={(v) => setEditing({ ...editing, content: v })} ext={extOf(editing.path)} />
        </div>
        <AnimatePresence>
          {dirtyFile && (
            <motion.div initial={{ y: 30, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 30, opacity: 0 }} transition={spring} className="absolute bottom-8 right-8">
              <Button variant="primary" size="lg" loading={saving} icon={<Save className="h-4 w-4" />} onClick={save} className="shadow-glow">
                {L("Zapisz zmiany", "Save Changes")}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </GlassCard>
    );
  }

  return (
    <GlassCard className={cx("relative p-4 transition", dragOver && "border-neon-cyan/60 shadow-glow-cyan")}>
      <div className="mb-3 flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl border border-white/[0.06] bg-black/25 px-2 py-1.5 text-sm">
          <button onClick={() => setPath("")} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-300 hover:bg-white/10 hover:text-white">
            <Home className="h-3.5 w-3.5" /> {s.name}
          </button>
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
              <button onClick={() => setPath(crumbs.slice(0, i + 1).join("/"))} className="rounded-md px-1.5 py-0.5 text-slate-300 hover:bg-white/10 hover:text-white">
                {c}
              </button>
            </span>
          ))}
        </div>
        <Button size="sm" variant="ghost" icon={<FolderPlus className="h-3.5 w-3.5" />} onClick={() => setPrompt({ kind: "folder", value: "" })}>
          {L("Nowy folder", "New folder")}
        </Button>
        <Button size="sm" variant="ghost" icon={<Upload className="h-3.5 w-3.5" />} onClick={upload}>
          {L("Wgraj", "Upload")}
        </Button>
        <Button size="sm" variant="ghost" icon={<FolderOpen className="h-3.5 w-3.5" />} onClick={() => api.openPath(`${focusRoot}\\servers\\${s.name}${path ? "\\" + path.replace(/\//g, "\\") : ""}`).catch((e) => toast(errMsg(e), "error"))}>
          {L("Eksplorator", "Explorer")}
        </Button>
      </div>
      <div className="grid grid-cols-[1fr_110px_170px_80px] gap-2 px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
        <span>{L("Nazwa", "Name")}</span>
        <span>{L("Rozmiar", "Size")}</span>
        <span>{L("Zmodyfikowano", "Modified")}</span>
        <span />
      </div>
      <motion.div key={path} variants={stagger} initial="hidden" animate="show" className="space-y-1">
        {path && (
          <button onClick={() => setPath(crumbs.slice(0, -1).join("/"))} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-slate-400 hover:bg-white/[0.05]">
            <Folder className="h-4 w-4" /> ..
          </button>
        )}
        {entries.map((e) => (
          <motion.div
            key={e.path}
            variants={rise}
            onDoubleClick={() => openEntry(e)}
            className="group grid grid-cols-[1fr_110px_170px_80px] items-center gap-2 rounded-xl border border-transparent px-3 py-2 text-sm transition hover:border-white/[0.06] hover:bg-white/[0.04]"
          >
            <button onClick={() => openEntry(e)} className="flex min-w-0 items-center gap-3 text-left">
              {iconFor(e)}
              <span className="truncate text-slate-200">{e.name}</span>
            </button>
            <span className="font-mono text-xs text-slate-500">{e.isDir ? "—" : fmtBytes(e.size)}</span>
            <span className="text-xs text-slate-500">{e.modified ? fmtDate(e.modified) : ""}</span>
            <div className="flex justify-end gap-1 opacity-0 transition group-hover:opacity-100">
              <button title={L("Zmień nazwę", "Rename")} onClick={() => setPrompt({ kind: "rename", target: e, value: e.name })} className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button title={L("Usuń", "Delete")} onClick={() => setConfirmDel(e)} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        ))}
        {entries.length === 0 && <div className="py-10 text-center text-sm text-slate-500">{L("Pusty folder — przeciągnij tu pliki, żeby je wgrać", "Empty folder — drag files here to upload")}</div>}
      </motion.div>
      <AnimatePresence>
        {dragOver && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-neon-cyan/10 backdrop-blur-sm">
            <div className="flex flex-col items-center gap-2 text-neon-cyan">
              <Upload className="h-8 w-8 animate-bounce" />
              <span className="font-display font-semibold">Drop to upload into /{path}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Modal open={!!prompt} onClose={() => setPrompt(null)}>
        <ModalHeader title={prompt?.kind === "folder" ? L("Nowy folder", "New folder") : L("Zmień nazwę", "Rename")} onClose={() => setPrompt(null)} icon={prompt?.kind === "folder" ? <FolderPlus className="h-5 w-5" /> : <Pencil className="h-5 w-5" />} />
        <form
          className="space-y-4 p-6"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!prompt?.value.trim()) return;
            try {
              if (prompt.kind === "folder") await api.createFolder(s.name, join(prompt.value.trim()));
              else if (prompt.target) await api.renamePath(s.name, prompt.target.path, join(prompt.value.trim()));
              setPrompt(null);
              refresh();
            } catch (e) {
              toast(errMsg(e), "error");
            }
          }}
        >
          <Input autoFocus value={prompt?.value ?? ""} onChange={(e) => prompt && setPrompt({ ...prompt, value: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setPrompt(null)}>
              {L("Anuluj", "Cancel")}
            </Button>
            <Button type="submit" variant="primary">
              {prompt?.kind === "folder" ? L("Utwórz", "Create") : L("Zmień nazwę", "Rename")}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!confirmDel} onClose={() => setConfirmDel(null)}>
        <ModalHeader title={confirmDel?.isDir ? L("Usunąć folder?", "Delete folder?") : L("Usunąć plik?", "Delete file?")} subtitle={L("Tego nie da się cofnąć.", "This cannot be undone.")} icon={<Trash2 className="h-5 w-5" />} onClose={() => setConfirmDel(null)} />
        <div className="p-6 font-mono text-sm text-slate-300">{confirmDel?.path}</div>
        <div className="flex justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
          <Button onClick={() => setConfirmDel(null)}>{L("Anuluj", "Cancel")}</Button>
          <Button
            variant="danger"
            onClick={async () => {
              try {
                await api.deletePath(s.name, confirmDel!.path);
                refresh();
              } catch (e) {
                toast(errMsg(e), "error");
              }
              setConfirmDel(null);
            }}
          >
            {L("Usuń", "Delete")}
          </Button>
        </div>
      </Modal>
    </GlassCard>
  );
}

export function FilesView() {
  const [tab, setTab] = useState<"settings" | "files">("settings");
  const tabs = [
    { id: "settings" as const, label: L("Ustawienia serwera", "Server Settings"), icon: Settings2 },
    { id: "files" as const, label: L("Menedżer plików", "File Explorer"), icon: FolderOpen },
  ];
  return (
    <div>
      <SectionTitle
        icon={<Settings2 className="h-5 w-5" />}
        title={L("Pliki i konfiguracja", "Files & Config")}
        subtitle={L("Wizualny edytor server.properties i bezpieczny menedżer plików", "Visual server.properties editor and a sandboxed file browser")}
        right={
          <div className="flex rounded-xl border border-white/10 bg-black/30 p-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  play("click");
                  setTab(t.id);
                }}
                className={cx("relative flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm transition", tab === t.id ? "text-white" : "text-slate-400 hover:text-slate-200")}
              >
                {tab === t.id && <motion.div layoutId="filesTab" transition={spring} className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-purple/35 to-neon-cyan/20" />}
                <t.icon className="relative h-4 w-4" />
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>
        }
      />
      <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
        {tab === "settings" ? <PropertiesEditor /> : <Explorer />}
      </motion.div>
    </div>
  );
}
