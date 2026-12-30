"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { readPublicSettings } from "@/lib/sharedPublicSettings";
import { UEFA_DRAW_KEYS } from "@/lib/officialSettingsKeys";
import { allUefaDrawEvents, selectYouthDrawEvent } from "@/lib/internationalDrawWatch";
import { teamCategory, teamGender } from "@/lib/nationalCategories";
import { UEFA_CALENDARS_KEY, UEFA_KNOCKOUT_STAGES, uefaCalendarStatus, uefaOfficialSource, validUefaCalendarFixture } from "@/lib/uefaOfficialCalendar";
import { officialFixturePath } from "@/lib/officialFixtures";
import { UEFA_EURO_2028_DRAW_URL } from "@/lib/uefaProvisionalDraw";
import { selectUefaDrawState } from "@/lib/uefaDrawSelection";
import { frenchNationName } from "@/lib/frenchNations";
import { NATIONAL_TEAM_CATALOG } from "@/lib/nationalities";
import Link from "next/link";

// Présentation du tirage : aucun rang ni point n'est inventé avant les matchs.
const normalizedTeamName = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function DrawGroupCards({ groups, provisional = false }) {
  const teamLabel = (entry) => provisional
    ? entry.kind === "confirmed" ? frenchNationName(entry.name) : `${entry.outcome === "winner" ? "Vainqueur" : "Perdant"} ${entry.candidates.map(frenchNationName).join(" / ")}`
    : entry.name;
  return <div className="grid gap-4 lg:grid-cols-2">{groups.map((group) => <section key={group.id || group.label} className="rounded-2xl border border-line/10 bg-surface/40 p-3">
    <h3 className="mb-2 font-black">{group.label}</h3>
    <div className="overflow-hidden rounded-xl border border-line/10">
      <div className="bg-black/30 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-muted">Sélections du tirage</div>
      <ul className="divide-y divide-line/10">{group.teams.map((entry, index) => {
        const name = teamLabel(entry);
        const country = NATIONAL_TEAM_CATALOG.find((item) => normalizedTeamName(item.name) === normalizedTeamName(name));
        const flag = country?.flagUrl || (country?.code?.startsWith("GB-") ? `https://flagcdn.com/24x18/${country.code.toLowerCase()}.png` : null);
        const belgium = entry.code === "BEL" || normalizedTeamName(name) === "belgique";
        return <li key={entry.id || `${group.label}-${index}`} className={`flex min-w-0 items-center gap-2 px-3 py-2.5 text-sm ${belgium ? "bg-amber-400/10 font-black text-amber-100" : "font-semibold"}`}>
          {flag && <img src={flag} alt="" className="h-[18px] w-6 shrink-0 object-contain" />}
          <span className="min-w-0">{name}</span>
        </li>;
      })}</ul>
    </div>
  </section>)}</div>;
}

export default function UefaYouthDraw({ team = null, competition = null, season = null }) {
  const category = team && teamGender(team) === "men" ? teamCategory(team) : null;
  const enabled = team ? ["senior", "u17", "u19", "u21"].includes(category) : competition?.provider === "apifootball" && ["4", "960", "38", "850", "493", "893", "921", "886"].includes(String(competition.external_id));
  const [settings, setSettings] = useState(null);
  useEffect(() => {
    let active = true;
    if (!enabled) { setSettings(null); return () => { active = false; }; }
    readPublicSettings(supabase, UEFA_DRAW_KEYS).then((value) => {
      if (active) setSettings(value);
    }).catch(() => { if (active) setSettings(null); });
    return () => { active = false; };
  }, [enabled]);
  const event = selectYouthDrawEvent({ ...(team ? { category } : { competition, season }), events: allUefaDrawEvents(settings) });
  const selected = selectUefaDrawState(event, settings, { belgiumOnly: Boolean(team) });
  if (!selected) return null;
  if (selected.type === "provisional") {
    return <section className="rounded-2xl border border-amber-400/20 bg-surface/60 p-4"><h2 className="text-sm font-black uppercase tracking-wider text-amber-300">Qualifications Euro 2028 · tirage officiel</h2><p className="mt-2 text-xs text-muted">Places conditionnelles au tirage : leur issue peut avoir évolué. Aucun classement ni match n'est déduit. <a href={UEFA_EURO_2028_DRAW_URL} target="_blank" rel="noreferrer" className="underline">Source UEFA</a> · relevé du {new Date(selected.observedAt).toLocaleString("fr-BE", { timeZone: "Europe/Brussels" })}.{selected.error ? " Dernière vérification en erreur ; dernier relevé valide conservé." : ""}</p><div className="mt-3"><DrawGroupCards groups={selected.groups} provisional /></div></section>;
  }
  const groups = selected.groups;
  const calendar = settings?.[UEFA_CALENDARS_KEY]?.[event.id];
  const calendarStatus = uefaCalendarStatus(calendar);
  const fixtures = (calendar?.fixtures || []).filter((fixture) => validUefaCalendarFixture(event, fixture, selected.allGroups) && Date.parse(fixture.kickoff) > Date.now() && (!team || [fixture.home.code, fixture.away.code].includes("BEL"))).slice(0, team ? 8 : 12);
  return <section className="rounded-2xl border border-amber-400/20 bg-surface/60 p-4">
    <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">{event.title} · tirage officiel</h2>
    <p className="mt-2 text-xs text-muted"><a href={["senior", "u21"].includes(event.category) ? event.source : `https://www.uefa.com/under${event.category === "u17" ? "17" : "19"}/standings/`} target="_blank" rel="noreferrer" className="underline">Source UEFA</a> · relevé du {new Date(selected.observedAt).toLocaleString("fr-BE", { timeZone: "Europe/Brussels" })}. Groupes du tirage ; le classement n'est pas déduit.{selected.error ? " Dernière vérification en erreur ; dernier relevé valide conservé." : selected.pending ? " Dernière réponse incomplète ; dernier relevé valide conservé." : ""}</p>
    <div className="mt-3"><DrawGroupCards groups={groups} /></div>
    {fixtures.length > 0 && <div className="mt-4"><h3 className="text-xs font-black uppercase text-muted">Prochains matchs officiels</h3><p className="mt-1 text-xs text-muted">{calendarStatus.observedAt ? `Calendrier relevé le ${new Date(calendarStatus.observedAt).toLocaleString("fr-BE", { timeZone: "Europe/Brussels" })}. ` : ""}{calendarStatus.warning}</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{fixtures.map((fixture) => <Link prefetch={false} key={fixture.id} href={officialFixturePath(uefaOfficialSource(event), fixture.id)} className="rounded-xl border border-line/10 p-3 hover:border-accent/40"><div className="text-xs text-muted">{fixture.stage ? `${UEFA_KNOCKOUT_STAGES[fixture.stage]} · ` : ""}{new Date(fixture.kickoff).toLocaleString("fr-BE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Brussels" })}</div><div className="mt-1 text-sm font-bold">{fixture.home.name} – {fixture.away.name}</div></Link>)}</div></div>}
  </section>;
}
