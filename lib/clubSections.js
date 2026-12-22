"use client";
import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { readPublicSettings } from "./sharedPublicSettings";

export const CLUB_SECTIONS = [
  { key: "identity", label: "Identité" },
  { key: "ranking", label: "Classement du club" },
  { key: "stats", label: "Statistiques" },
  { key: "stadium", label: "Stade" },
  { key: "honours", label: "Palmarès" },
  { key: "squad", label: "Effectif" },
  { key: "linked", label: "Équipes liées" },
  { key: "last", label: "Derniers matchs" },
  { key: "next", label: "Prochains matchs" },
];
let _cache = null;
export function useClubSections() {
  const [cfg, setCfg] = useState(_cache);
  useEffect(() => {
    if (_cache) { setCfg(_cache); return; }
    readPublicSettings(supabase).then((data) => { _cache = data.club_sections || {}; setCfg(_cache); }).catch(() => {});
  }, []);
  const conf = cfg || {};
  return CLUB_SECTIONS.map((s, i) => ({ ...s, label: conf[s.key]?.label || s.label, enabled: conf[s.key]?.enabled !== false, order: conf[s.key]?.order ?? i }))
    .filter((s) => s.enabled).sort((a, b) => a.order - b.order);
}
