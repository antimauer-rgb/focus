import { open } from "@tauri-apps/plugin-dialog";
import { Check, Crown, Loader2, LogIn, RefreshCw, Shirt, Upload, UserCircle2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, errMsg, type Profile, type SkinInfo } from "../../lib/api";
import { L } from "../../lib/i18n";
import { useApp } from "../../store";
import { Button, cx, GlassCard, Toggle } from "../../components/ui";

/** Front view of a Minecraft skin (head + hat layer, body, arms, legs) drawn on a canvas. */
function SkinPreview({ url, slim }: { url: string | null; slim: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, c.width, c.height);
    if (!url) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const s = 10;
      const aw = slim ? 3 : 4;
      const part = (sx: number, sy: number, w: number, h: number, dx: number, dy: number) => g.drawImage(img, sx, sy, w, h, dx * s, dy * s, w * s, h * s);
      const ox = 4;
      part(8, 8, 8, 8, ox + 4 - 0, 0); // head
      part(40, 8, 8, 8, ox + 4, 0); // hat
      part(20, 20, 8, 12, ox + 4, 8); // body
      part(44, 20, aw, 12, ox + 4 - aw, 8); // right arm
      if (img.height >= 64) part(36, 52, aw, 12, ox + 12, 8);
      else part(44, 20, aw, 12, ox + 12, 8);
      part(4, 20, 4, 12, ox + 4, 20); // right leg
      if (img.height >= 64) part(20, 52, 4, 12, ox + 8, 20);
      else part(4, 20, 4, 12, ox + 8, 20);
      if (img.height >= 64) {
        part(20, 36, 8, 12, ox + 4, 8); // jacket
        part(4, 36, 4, 12, ox + 4, 20);
        part(4, 52, 4, 12, ox + 8, 20);
      }
    };
    img.src = url;
  }, [url, slim]);
  return <canvas ref={ref} width={240} height={320} className="mx-auto h-[300px] w-[225px] drop-shadow-[0_18px_30px_rgba(168,85,247,.45)] [image-rendering:pixelated]" />;
}

export function AccountsPage() {
  const { profile, setProfile, toast } = useApp();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [skin, setSkin] = useState<SkinInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slim, setSlim] = useState(false);

  const loadProfiles = () => api.listProfiles().then(setProfiles).catch(() => {});
  useEffect(() => {
    loadProfiles();
  }, []);
  const loadSkin = () => {
    if (!profile?.premium) return setSkin(null);
    setLoading(true);
    api.skinInfo(profile.id).then((s) => { setSkin(s); setSlim(s.slim); }).catch((e) => toast(errMsg(e), "error")).finally(() => setLoading(false));
  };
  useEffect(loadSkin, [profile?.id]);

  return (
    <div className="grid max-w-6xl grid-cols-[1fr_360px] gap-5">
      <div className="space-y-4">
        <GlassCard className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="font-display text-lg font-semibold text-white">{L("Konta", "Accounts")}</div>
            <Button
              size="sm"
              variant="primary"
              icon={<LogIn className="h-4 w-4" />}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const p = await api.msLogin();
                  setProfile(p);
                  await loadProfiles();
                  toast(L(`Dodano konto ${p.username}`, `Added account ${p.username}`), "success");
                } catch (e) {
                  toast(errMsg(e), "error");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {L("Dodaj konto Microsoft", "Add Microsoft account")}
            </Button>
          </div>
          <div className="space-y-2">
            {profiles.map((p) => {
              const active = p.id === profile?.id;
              return (
                <div key={p.id} className={cx("flex items-center gap-3 rounded-xl border p-3", active ? "border-neon-purple/50 bg-neon-purple/10" : "border-white/[0.06] bg-black/20")}>
                  {p.uuid ? <img src={`https://mc-heads.net/avatar/${p.uuid}/40`} className="h-10 w-10 rounded-lg [image-rendering:pixelated]" /> : <UserCircle2 className="h-10 w-10 text-slate-500" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-semibold text-white">
                      {p.username}
                      {p.premium && <span className="flex items-center gap-1 rounded bg-amber-400/15 px-1.5 text-[10px] font-bold text-amber-300"><Crown className="h-3 w-3" /> PREMIUM</span>}
                    </div>
                    <div className="text-[11px] text-slate-500">{p.premium ? "Microsoft" : L("Konto lokalne — gra w trybie offline", "Local account — plays offline")}</div>
                  </div>
                  {active ? (
                    <span className="flex items-center gap-1 text-xs text-emerald-300"><Check className="h-4 w-4" /> {L("aktywne", "active")}</span>
                  ) : (
                    <Button size="sm" onClick={async () => { try { setProfile(await api.switchProfile(p.id)); } catch (e) { toast(errMsg(e), "error"); } }}>
                      {L("Przełącz", "Switch")}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            {L("W grze z Focus Client przełączysz konto bez restartu: menu Prawy Shift → Konta.", "In game with Focus Client you can switch accounts without restarting: Right Shift menu → Accounts.")}
          </p>
        </GlassCard>

        {skin && skin.capes.length > 0 && (
          <GlassCard className="p-5">
            <div className="mb-3 font-display text-lg font-semibold text-white">{L("Peleryny", "Capes")}</div>
            <div className="flex flex-wrap gap-3">
              <button onClick={async () => { await api.capeSet(profile!.id, null).catch((e) => toast(errMsg(e), "error")); loadSkin(); }} className={cx("grid h-24 w-20 place-items-center rounded-xl border text-xs", skin.capes.every((c) => !c.active) ? "border-neon-cyan bg-neon-cyan/10 text-white" : "border-white/10 text-slate-400")}>
                {L("Brak", "None")}
              </button>
              {skin.capes.map((c) => (
                <button key={c.id} onClick={async () => { await api.capeSet(profile!.id, c.id).catch((e) => toast(errMsg(e), "error")); loadSkin(); }} className={cx("flex h-24 w-20 flex-col items-center justify-center gap-1 rounded-xl border p-2 text-[10px]", c.active ? "border-neon-cyan bg-neon-cyan/10 text-white" : "border-white/10 text-slate-400 hover:text-white")}>
                  <div className="h-12 w-8 rounded-sm bg-cover [image-rendering:pixelated]" style={{ backgroundImage: `url(${c.url})`, backgroundSize: "640% 200%", backgroundPosition: "1.6% 3%" }} />
                  {c.alias}
                </button>
              ))}
            </div>
          </GlassCard>
        )}
      </div>

      <GlassCard className="p-5">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-lg font-semibold text-white"><Shirt className="h-5 w-5 text-neon-cyan" /> Skin</div>
          <button onClick={loadSkin} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"><RefreshCw className={cx("h-4 w-4", loading && "animate-spin")} /></button>
        </div>
        {!profile?.premium ? (
          <p className="text-sm text-slate-500">{L("Zmiana skina wymaga konta Microsoft (Premium).", "Changing your skin needs a Microsoft (premium) account.")}</p>
        ) : loading && !skin ? (
          <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-slate-500" />
        ) : (
          <>
            <div className="relative rounded-2xl bg-[radial-gradient(ellipse_at_center,rgba(168,85,247,.25),transparent_65%)] py-4">
              <SkinPreview url={skin?.skinUrl ?? null} slim={slim} />
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-black/20 px-3 py-2 text-sm text-slate-300">
              {L("Model Alex (cienkie ręce)", "Alex model (slim arms)")}
              <Toggle checked={slim} onChange={setSlim} />
            </div>
            <Button
              className="mt-3 w-full"
              variant="cyan"
              loading={busy}
              icon={<Upload className="h-4 w-4" />}
              onClick={async () => {
                const f = await open({ filters: [{ name: "Skin PNG", extensions: ["png"] }] });
                if (typeof f !== "string" || !profile) return;
                setBusy(true);
                try {
                  await api.skinUpload(profile.id, f, slim);
                  toast(L("Skin zmieniony! W grze odśwież przez ponowne wejście na serwer.", "Skin changed! Rejoin a server in game to see it."), "success");
                  setTimeout(loadSkin, 1500);
                } catch (e) {
                  toast(errMsg(e), "error");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {L("Wgraj nowy skin (PNG)", "Upload a new skin (PNG)")}
            </Button>
          </>
        )}
      </GlassCard>
    </div>
  );
}
