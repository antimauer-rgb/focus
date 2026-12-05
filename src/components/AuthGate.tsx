import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, KeyRound, Laptop, Lock, User } from "lucide-react";
import { useEffect, useState } from "react";
import logo from "../assets/logo.png";
import { api, errMsg, type Profile } from "../lib/api";
import { play } from "../hooks/useSound";
import { useApp } from "../store";
import { Button, cx, Input, spring } from "./ui";

export function AuthGate() {
  const { setProfile, toast } = useApp();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);

  useEffect(() => {
    api.listProfiles().then((p) => {
      setProfiles(p);
      if (p.filter((x) => !x.localOnly).length === 0) setMode("register");
    });
  }, []);

  const submit = async () => {
    setError(null);
    if (mode === "register" && password !== confirm) {
      setError("Passwords don't match");
      play("error");
      return;
    }
    setBusy(true);
    try {
      const p = mode === "login" ? await api.login(username, password) : await api.register(username, password);
      play("online");
      toast(`Welcome${mode === "register" ? "" : " back"}, ${p.username}!`, "success");
      setProfile(p);
    } catch (e) {
      setError(errMsg(e));
      play("error");
    } finally {
      setBusy(false);
    }
  };

  const local = async () => {
    try {
      const p = await api.continueLocal();
      play("online");
      setProfile(p);
    } catch (e) {
      setError(errMsg(e));
    }
  };

  return (
    <motion.div
      className="flex flex-1 items-center justify-center p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.98, filter: "blur(8px)" }}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96, filter: "blur(10px)" }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
        transition={{ ...spring, delay: 0.05 }}
        className="relative w-full max-w-[420px]"
      >
        <div className="absolute -inset-px rounded-[28px] bg-gradient-to-b from-neon-purple/50 via-white/5 to-neon-cyan/40 opacity-70 blur-[1px]" />
        <div className="relative overflow-hidden rounded-[28px] border border-white/10 bg-obsidian-900/85 p-8 shadow-[0_40px_120px_-30px_rgba(168,85,247,.55)] backdrop-blur-2xl">
          <div className="scanlines pointer-events-none absolute inset-0 opacity-40" />
          <div className="relative flex flex-col items-center text-center">
            <motion.div className="relative" whileHover={{ rotate: -4, scale: 1.04 }} transition={spring}>
              <motion.div className="absolute -inset-4 rounded-[32px] bg-gradient-to-tr from-neon-purple/60 to-neon-cyan/40 blur-2xl" animate={{ opacity: [0.35, 0.75, 0.35] }} transition={{ duration: 3, repeat: Infinity }} />
              <img src={logo} className="relative h-20 w-20 rounded-[22px]" draggable={false} />
            </motion.div>
            <h1 className="mt-5 font-display text-2xl font-bold tracking-[0.3em] text-gradient">FOCUS</h1>
            <p className="mt-1 text-sm text-slate-400">{mode === "login" ? "Sign in to your local profile" : "Create a local Focus account"}</p>
          </div>

          <div className="relative mt-6 grid grid-cols-2 rounded-xl border border-white/10 bg-black/30 p-1">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  play("click");
                  setMode(m);
                  setError(null);
                }}
                className={cx("relative h-9 rounded-lg text-sm font-medium transition-colors", mode === m ? "text-white" : "text-slate-400 hover:text-slate-200")}
              >
                {mode === m && <motion.div layoutId="authTab" transition={spring} className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-purple/40 to-neon-cyan/25 shadow-glow" />}
                <span className="relative">{m === "login" ? "Log in" : "Register"}</span>
              </button>
            ))}
          </div>

          <form
            className="relative mt-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <Input autoFocus placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} className="h-11 pl-10" />
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <Input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 pl-10" />
            </div>
            <AnimatePresence initial={false}>
              {mode === "register" && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
                  <div className="relative pt-0">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <Input type="password" placeholder="Confirm password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-11 pl-10" />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <AnimatePresence>
              {error && (
                <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0, x: [0, -6, 6, -3, 3, 0] }} exit={{ opacity: 0 }} className="text-[13px] text-rose-300">
                  {error}
                </motion.p>
              )}
            </AnimatePresence>
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy} icon={!busy && <ArrowRight className="h-4 w-4" />}>
              {mode === "login" ? "Log in" : "Create account"}
            </Button>
          </form>

          <div className="relative my-5 flex items-center gap-3 text-[11px] uppercase tracking-[0.2em] text-slate-600">
            <div className="h-px flex-1 bg-white/10" /> or <div className="h-px flex-1 bg-white/10" />
          </div>
          <Button variant="ghost" size="lg" className="relative w-full" icon={<Laptop className="h-4 w-4 text-neon-cyan" />} onClick={local}>
            Continue with Local Profile
          </Button>
          {profiles.filter((p) => !p.localOnly).length > 0 && mode === "login" && (
            <div className="relative mt-4 flex flex-wrap justify-center gap-1.5">
              {profiles
                .filter((p) => !p.localOnly)
                .map((p) => (
                  <button key={p.id} onClick={() => setUsername(p.username)} className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 hover:border-neon-purple/50">
                    {p.username}
                  </button>
                ))}
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-[11px] tracking-[0.2em] text-slate-600">CREATED BY TONYCERTIFIED</p>
      </motion.div>
    </motion.div>
  );
}
