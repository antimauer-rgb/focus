import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Crown, HardDrive, KeyRound, Loader2, LogIn, Plus, Trash2, User, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import logo from "../assets/logo-256.png";
import { play } from "../hooks/useSound";
import { api, errMsg, type Profile } from "../lib/api";
import { L } from "../lib/i18n";
import { useApp } from "../store";
import { Button, Input, Toggle, cx, spring } from "./ui";

type Mode = "pick" | "add" | "focus" | "password";

function Avatar({ p, size = 76 }: { p: Profile; size?: number }) {
  return p.avatar ? (
    <img src={p.avatar} className="rounded-2xl object-cover [image-rendering:pixelated]" style={{ width: size, height: size }} draggable={false} />
  ) : (
    <div className="grid place-items-center rounded-2xl bg-gradient-to-br from-neon-purple/50 to-neon-cyan/30 font-display text-2xl font-bold text-white" style={{ width: size, height: size }}>
      {p.username.slice(0, 1).toUpperCase()}
    </div>
  );
}

function KindBadge({ p }: { p: Profile }) {
  if (p.premium)
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-300/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
        <Crown className="h-3 w-3" /> Premium
      </span>
    );
  if (p.localOnly)
    return <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300">{L("Lokalny", "Local")}</span>;
  return <span className="rounded-full border border-neon-purple/40 bg-neon-purple/15 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-200">{L("Konto Focus", "Focus account")}</span>;
}

export function AccountSwitcher() {
  const { setProfile, toast } = useApp();
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [mode, setMode] = useState<Mode>("pick");
  const [target, setTarget] = useState<Profile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // focus-account form
  const [register, setRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);

  const reload = async () => {
    const list = await api.listProfiles().catch(() => []);
    setProfiles(list);
    if (list.length === 0) setMode("add");
  };
  useEffect(() => {
    reload();
  }, []);

  const enter = (p: Profile) => {
    play("chime");
    setProfile(p);
  };

  const run = async (key: string, fn: () => Promise<Profile>) => {
    setBusy(key);
    try {
      enter(await fn());
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const pick = (p: Profile) => {
    if (busy) return;
    if (p.remember) run(p.id, () => api.loginSaved(p.id));
    else {
      setTarget(p);
      setUsername(p.username);
      setPassword("");
      setMode("password");
    }
  };

  const remove = async (p: Profile) => {
    try {
      await api.removeProfile(p.id);
      toast(L(`Usunięto konto ${p.username} z tego komputera`, `Removed ${p.username} from this PC`), "info");
      reload();
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  const submitFocus = () => {
    if (!username.trim() || !password) return toast(L("Wpisz nick i hasło", "Enter a username and password"), "error");
    run("focus", () => (register ? api.register(username.trim(), password, remember) : api.login(username.trim(), password, remember)));
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-8 py-6">
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-8 flex flex-col items-center gap-3">
        <img src={logo} className="h-16 w-16 rounded-2xl shadow-2xl" draggable={false} />
        <div className="text-center">
          <h1 className="font-display text-2xl font-semibold text-white">
            {mode === "pick" ? L("Kto dziś gra?", "Who's playing?") : mode === "password" ? L("Podaj hasło", "Enter password") : L("Dodaj konto", "Add account")}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {mode === "pick"
              ? L("Wybierz konto — zapamiętane logują się jednym kliknięciem.", "Pick an account — remembered ones sign in with one click.")
              : L("Zaloguj się kontem Microsoft (Minecraft Premium) albo kontem Focus.", "Sign in with Microsoft (Minecraft Premium) or a Focus account.")}
          </p>
        </div>
      </motion.div>

      <AnimatePresence mode="popLayout" initial={false}>
        {mode === "pick" && profiles && (
          <motion.div key="pick" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={spring} className="flex max-w-4xl flex-wrap justify-center gap-4">
            {profiles.map((p, i) => (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0, transition: { ...spring, delay: i * 0.04 } }}
                whileHover={{ y: -4 }}
                onMouseEnter={() => play("hover")}
                onClick={() => pick(p)}
                className="group relative flex w-40 cursor-pointer flex-col items-center gap-3 rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-5 transition-colors hover:border-neon-purple/60 hover:shadow-glow"
              >
                <div className="relative">
                  <Avatar p={p} />
                  {busy === p.id && (
                    <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60">
                      <Loader2 className="h-6 w-6 animate-spin text-white" />
                    </div>
                  )}
                </div>
                <div className="w-full truncate text-center font-display font-semibold text-white">{p.username}</div>
                <KindBadge p={p} />
                {!p.remember && (
                  <div className="flex items-center gap-1 text-[10px] text-slate-500">
                    <KeyRound className="h-3 w-3" /> {L("wymaga hasła", "needs password")}
                  </div>
                )}
                <button
                  title={L("Usuń z tego komputera", "Remove from this PC")}
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(p);
                  }}
                  className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-lg text-slate-500 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-300 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ))}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0, transition: { ...spring, delay: profiles.length * 0.04 } }}
              whileHover={{ y: -4 }}
              onClick={() => {
                play("click");
                setMode("add");
              }}
              className="flex w-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 p-5 text-slate-400 transition-colors hover:border-neon-cyan/60 hover:text-white"
            >
              <div className="grid h-[76px] w-[76px] place-items-center rounded-2xl bg-white/[0.04]">
                <Plus className="h-8 w-8" />
              </div>
              <div className="font-display font-semibold">{L("Dodaj konto", "Add account")}</div>
            </motion.div>
          </motion.div>
        )}

        {mode === "add" && (
          <motion.div key="add" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={spring} className="grid w-full max-w-3xl grid-cols-3 gap-4">
            {[
              {
                id: "ms",
                icon: <Crown className="h-7 w-7" />,
                title: "Microsoft Premium",
                text: L("Twoje konto Minecraft — skin, nick i gra online. Polecane!", "Your Minecraft account — skin, name and online play. Recommended!"),
                tone: "from-amber-400/30 to-neon-purple/20 border-amber-300/40",
                act: () => run("ms", api.msLogin),
              },
              {
                id: "focus",
                icon: <User className="h-7 w-7" />,
                title: L("Konto Focus", "Focus account"),
                text: L("Klasyczny login i hasło, zapisane tylko na tym PC.", "Classic username + password, stored on this PC only."),
                tone: "from-neon-purple/30 to-fuchsia-500/10 border-neon-purple/40",
                act: () => {
                  setRegister(false);
                  setUsername("");
                  setPassword("");
                  setMode("focus");
                },
              },
              {
                id: "local",
                icon: <HardDrive className="h-7 w-7" />,
                title: L("Szybki profil lokalny", "Quick local profile"),
                text: L("Bez hasła, od razu do gry. Do hostowania wystarczy.", "No password, straight in. Fine for hosting."),
                tone: "from-neon-cyan/25 to-sky-500/10 border-neon-cyan/40",
                act: () => run("local", api.continueLocal),
              },
            ].map((o, i) => (
              <motion.button
                key={o.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0, transition: { ...spring, delay: i * 0.05 } }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.98 }}
                disabled={!!busy}
                onMouseEnter={() => play("hover")}
                onClick={() => {
                  play("click");
                  o.act();
                }}
                className={cx("flex flex-col items-start gap-3 rounded-2xl border bg-gradient-to-br p-5 text-left transition-shadow hover:shadow-glow", o.tone)}
              >
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-black/30 text-white">{busy === o.id ? <Loader2 className="h-6 w-6 animate-spin" /> : o.icon}</div>
                <div className="font-display text-lg font-semibold text-white">{o.title}</div>
                <div className="text-xs leading-relaxed text-slate-300">{o.text}</div>
              </motion.button>
            ))}
            {busy === "ms" && (
              <div className="col-span-3 text-center text-xs text-slate-400">
                {L("Zaloguj się w oknie Microsoft, które właśnie się otworzyło…", "Sign in in the Microsoft window that just opened…")}
              </div>
            )}
          </motion.div>
        )}

        {(mode === "focus" || mode === "password") && (
          <motion.form
            key="focus"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={spring}
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === "password" && target) run("focus", () => api.login(target.username, password, remember));
              else submitFocus();
            }}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-6"
          >
            {mode === "password" && target ? (
              <div className="mb-2 flex items-center gap-3">
                <Avatar p={target} size={48} />
                <div>
                  <div className="font-display font-semibold text-white">{target.username}</div>
                  <KindBadge p={target} />
                </div>
              </div>
            ) : (
              <div className="mb-1 flex rounded-xl bg-black/30 p-1">
                {[false, true].map((r) => (
                  <button
                    type="button"
                    key={String(r)}
                    onClick={() => setRegister(r)}
                    className={cx("relative flex-1 rounded-lg py-1.5 text-sm transition", register === r ? "text-white" : "text-slate-400")}
                  >
                    {register === r && <motion.div layoutId="authTab" className="absolute inset-0 rounded-lg bg-neon-purple/30" transition={spring} />}
                    <span className="relative">{r ? L("Rejestracja", "Register") : L("Logowanie", "Sign in")}</span>
                  </button>
                ))}
              </div>
            )}
            {mode === "focus" && <Input autoFocus placeholder={L("Nick", "Username")} value={username} onChange={(e) => setUsername(e.target.value)} />}
            <Input autoFocus={mode === "password"} type="password" placeholder={L("Hasło", "Password")} value={password} onChange={(e) => setPassword(e.target.value)} />
            <label className="flex items-center justify-between rounded-xl bg-black/20 px-3 py-2 text-sm text-slate-300">
              {L("Zapamiętaj mnie (auto-logowanie)", "Remember me (auto sign-in)")}
              <Toggle checked={remember} onChange={setRemember} />
            </label>
            <Button type="submit" variant="primary" className="w-full" loading={busy === "focus"} icon={register && mode === "focus" ? <UserPlus className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}>
              {register && mode === "focus" ? L("Załóż konto", "Create account") : L("Wchodzę", "Sign in")}
            </Button>
          </motion.form>
        )}
      </AnimatePresence>

      {mode !== "pick" && profiles && profiles.length > 0 && (
        <Button variant="subtle" className="mt-6" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => setMode(mode === "focus" ? "add" : "pick")}>
          {L("Wróć", "Back")}
        </Button>
      )}
      {mode === "focus" && (!profiles || profiles.length === 0) && (
        <Button variant="subtle" className="mt-6" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => setMode("add")}>
          {L("Wróć", "Back")}
        </Button>
      )}
    </div>
  );
}
