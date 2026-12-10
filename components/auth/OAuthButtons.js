"use client";
import { supabase } from "@/lib/supabaseClient";
import siteConfig from "@/config/site";
import { useState } from "react";

// Métadonnées par provider (neutralisé : rien de spécifique à un site).
const PROVIDERS = {
  google:  { label: "Google",  scopes: undefined,         bg: "#ffffff", fg: "#1f2937", border: true },
  discord: { label: "Discord", scopes: "identify email",  bg: "#5865F2", fg: "#ffffff" },
  twitch:  { label: "Twitch",  scopes: "user:read:email", bg: "#9146FF", fg: "#ffffff" },
};

export default function OAuthButtons() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const providers = siteConfig.auth?.providers || [];
  if (!providers.length) return null;
  const signIn = async (p) => {
    setError(""); setBusy(true);
    try {
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: p,
        options: { scopes: PROVIDERS[p]?.scopes, redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (authError) throw authError;
    } catch {
      setError("La connexion avec ce service est momentanément indisponible. Réessaie ou utilise ton adresse e-mail.");
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      {providers.map((p) => {
        const m = PROVIDERS[p]; if (!m) return null;
        return (
          <button key={p} type="button" disabled={busy} onClick={() => signIn(p)}
            className="flex w-full items-center justify-center gap-2 rounded-md py-3 text-sm font-bold uppercase tracking-wider transition hover:opacity-90 disabled:opacity-50"
            style={{ background: m.bg, color: m.fg, border: m.border ? "1px solid rgb(var(--line) / .2)" : "none" }}>
            Continuer avec {m.label}
          </button>
        );
      })}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
