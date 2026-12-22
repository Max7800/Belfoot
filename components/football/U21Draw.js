"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { readPublicSettings } from "@/lib/sharedPublicSettings";
import { INTERNATIONAL_DRAW_EVENTS, UEFA_DRAW_SNAPSHOTS_KEY, validStoredUefaDraw } from "@/lib/internationalDrawWatch";
import { UEFA_U21_DRAW_KEY, UEFA_U21_DRAW_SOURCE, UEFA_U21_FLAG_CODES, UEFA_U21_NAMES, UEFA_U21_START, validU21Draw } from "@/lib/uefaDraw";
export default function U21Draw({ team }) {
  const [snapshot, setSnapshot] = useState(null);
  const isU21 = team?.source === "apifootball" && String(team?.external_id) === "8183";
  useEffect(() => {
    let active = true;
    setSnapshot(null);
    if (isU21) readPublicSettings(supabase, [UEFA_DRAW_SNAPSHOTS_KEY, UEFA_U21_DRAW_KEY]).then((settings) => {
      const event = INTERNATIONAL_DRAW_EVENTS.find((item) => item.id === "euro-u21-2027-finals");
      if (validStoredUefaDraw(event, settings[UEFA_DRAW_SNAPSHOTS_KEY]?.[event.id]?.groups)) return;
      const draw = settings[UEFA_U21_DRAW_KEY];
      if (active && validU21Draw(draw?.groups)) setSnapshot(draw);
    }).catch(() => { if (active) setSnapshot(null); });
    return () => { active = false; };
  }, [isU21]);
  if (!isU21 || !snapshot || Date.now() >= UEFA_U21_START) return null;
  const group = snapshot.groups.find((item) => item.teams.includes("Belgium"));
  if (!group) return null;
  return <section className="rounded-2xl border border-amber-400/20 bg-surface/60 p-4"><h2 className="text-xs font-black uppercase tracking-wider text-amber-300">Euro U21 2027 · Groupe {group.label.slice(-1)}</h2><p className="mt-2 text-xs text-muted">Tirage officiel · <a href={UEFA_U21_DRAW_SOURCE} target="_blank" rel="noreferrer" className="underline">Source UEFA</a> · équipes du groupe, sans classement</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{group.teams.map((name) => <div key={name} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm ${name === "Belgium" ? "border-red-400/40 bg-red-500/15 font-bold text-amber-100" : "border-line/10 bg-white/[0.025]"}`}><img src={`https://flagcdn.com/${UEFA_U21_FLAG_CODES[name]}.svg`} alt="" className="h-5 w-7 rounded-sm object-cover" /><span>{UEFA_U21_NAMES[name]}</span></div>)}</div></section>;
}
