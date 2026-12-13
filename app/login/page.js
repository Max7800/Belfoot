"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import OAuthButtons from "@/components/auth/OAuthButtons";
import siteConfig from "@/config/site";
import { registerWithEmail, signupPasswordError } from "@/lib/accountForms";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState("login");   // login | signup | forgot
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const emailOn = siteConfig.auth?.email !== false;

  const submit = async (e) => {
    e.preventDefault(); setMsg("");
    if (mode === "signup") {
      const error = signupPasswordError(pw, pwConfirm);
      if (error) { setMsg(error); return; }
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const result = await registerWithEmail(supabase.auth, email, pw, window.location.origin);
        if (result.signedIn) { router.push("/auth/callback"); return; }
        setMsg(result.message); setMode("login");
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset` }); if (error) throw error;
        setMsg("Si un compte existe, un email de réinitialisation vient d'être envoyé.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw }); if (error) throw error;
        router.push("/auth/callback");
      }
    } catch (err) { setMsg(err.message); }
    setBusy(false);
  };

  const box = "w-full rounded border border-line/10 bg-surface px-3 py-2 outline-none focus:border-accent";
  const changeMode = (next) => { setMsg(""); setPwConfirm(""); setMode(next); };
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-2 text-xl font-black">{mode === "signup" ? "Créer un compte" : mode === "forgot" ? "Mot de passe oublié" : "Connexion"}</h1>
      <p className="mb-4 text-sm text-muted">{mode === "signup" ? "Rejoins Belfoot et confirme ton adresse e-mail." : mode === "forgot" ? "Reçois un lien pour choisir un nouveau mot de passe." : "Connecte-toi à ton compte Belfoot."}</p>
      <OAuthButtons />
      {emailOn && (
        <>
          <div className="my-4 text-center text-xs uppercase tracking-wider text-muted">ou par email</div>
          <form onSubmit={submit} className="space-y-3">
            <input type="email" aria-label="Adresse e-mail" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required className={box} />
            {mode !== "forgot" && <input type="password" aria-label="Mot de passe" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Mot de passe" required className={box} />}
            {mode === "signup" && <input type="password" aria-label="Confirmer le mot de passe" autoComplete="new-password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} placeholder="Confirmer le mot de passe" required className={box} />}
            <button disabled={busy} className="w-full rounded bg-accent px-4 py-2 font-bold text-white">{mode === "signup" ? "Créer le compte" : mode === "forgot" ? "Envoyer le lien" : "Se connecter"}</button>
          </form>
          <div className="mt-3 flex justify-between text-xs text-muted">
            <button onClick={() => changeMode(mode === "login" ? "signup" : "login")} className="hover:text-content">{mode === "signup" ? "J'ai déjà un compte" : mode === "forgot" ? "Retour à la connexion" : "Créer un compte"}</button>
            {mode !== "forgot" && <button onClick={() => changeMode("forgot")} className="hover:text-content">Mot de passe oublié ?</button>}
          </div>
        </>
      )}
      {msg && <p role="status" className="mt-3 text-sm text-muted">{msg}</p>}
    </div>
  );
}
