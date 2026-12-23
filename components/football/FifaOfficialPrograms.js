"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { readPublicSettings } from "@/lib/sharedPublicSettings";
import { FIFA_PROGRAM_KEYS } from "@/lib/officialSettingsKeys";
import { FIFA_EDITION_DISCOVERY_KEY, FIFA_EDITION_TARGETS } from "@/lib/fifaEditionDiscovery";
import { FIFA_CALENDARS_KEY, fifaCalendarKey, fifaCalendarSource, validFifaCalendarFixture, fifaQualificationCompetition } from "@/lib/fifaOfficialCalendar";
import { officialFixturePath, findOfficialFixture, findLinkedMatch } from "@/lib/officialFixtures";
import { teamCategory, teamGender } from "@/lib/nationalCategories";
import { frenchNationName } from "@/lib/frenchNations";
export default function FifaOfficialPrograms({ team = null, competition = null, season = null, matches = [], clubs = {} }) {
  const [settings, setSettings] = useState(null);
  useEffect(() => { let active = true; readPublicSettings(supabase, FIFA_PROGRAM_KEYS).then((value) => { if (active) setSettings(value); }).catch(() => { if (active) setSettings(null); }); return () => { active = false; }; }, []);
  const category = team && teamGender(team) === "men" ? teamCategory(team) : null;
  const categoryTarget = { senior: "17", u17: "102", u20: "104" }[category];
  const targets = FIFA_EDITION_TARGETS.filter((target) => team ? (target.id === categoryTarget || (category === "senior" && target.id === "520")) : competition?.provider === "apifootball" && (String(competition.external_id) === target.apiFootballId || target.id === "520"));
  const programs = targets.flatMap((target) => (settings?.[FIFA_EDITION_DISCOVERY_KEY]?.[target.id]?.editions || []).flatMap((edition) => {
    const year = new Date(edition.start).getUTCFullYear();
    if ((!team && target.id !== "520" && season !== `${year}-${year + 1}`) || (target.id === "102" && edition.id === "292937")) return [];
    const state = settings?.[FIFA_CALENDARS_KEY]?.[fifaCalendarKey(target.id, edition.id)];
    if (!team && target.id === "520") {
      if (fifaQualificationCompetition(edition.name)?.apiCompetition !== String(competition.external_id)) return [];
      const verified = (state?.fixtures || []).some((fixture) => {
        const found = findOfficialFixture(fifaCalendarSource(target.id, edition.id), fixture.id, settings);
        return found?.qualification && findLinkedMatch(found, matches, clubs).status === "linked";
      });
      if (!verified) return [];
    }
    const fixtures = (state?.fixtures || []).filter((fixture) => validFifaCalendarFixture(fixture) && Date.parse(fixture.kickoff) > Date.now() && (!team || [fixture.home.name, fixture.away.name].includes("Belgium"))).slice(0, 12);
    return state?.observedAt && fixtures.length ? [{ target, edition, fixtures }] : [];
  }));
  if (!programs.length) return null;
  return <section className="rounded-2xl border border-amber-400/20 bg-surface/60 p-4"><h2 className="text-sm font-black uppercase tracking-wider text-amber-300">Programme officiel FIFA</h2><p className="mt-2 text-xs text-muted">Affiches confirmées par la FIFA. Les détails apparaissent lorsque la fiche Belfoot est disponible.</p>{programs.map(({ target, edition, fixtures }) => <div key={edition.id} className="mt-3"><h3 className="text-xs font-bold text-muted">{edition.name}</h3><div className="mt-2 grid gap-2 sm:grid-cols-2">{fixtures.map((fixture) => <Link prefetch={false} key={fixture.id} href={officialFixturePath(fifaCalendarSource(target.id, edition.id), fixture.id)} className="rounded-xl border border-line/10 p-3 hover:border-accent/40"><div className="text-xs text-muted">{fixture.stageLabel} · {new Date(fixture.kickoff).toLocaleString("fr-BE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Brussels" })}</div><div className="mt-1 text-sm font-bold">{frenchNationName(fixture.home.name)} – {frenchNationName(fixture.away.name)}</div></Link>)}</div></div>)}</section>;
}
