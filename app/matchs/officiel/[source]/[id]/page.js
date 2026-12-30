"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { readPublicSettings } from "@/lib/sharedPublicSettings";
import { OFFICIAL_FIXTURE_KEYS } from "@/lib/officialSettingsKeys";
import { findLinkedMatch, findOfficialFixture } from "@/lib/officialFixtures";
import { loadClubsForMatches, PUBLIC_MATCH_FIELDS } from "@/lib/publicFootballData";
import { readAll } from "@/lib/readAll";
import { frenchNationName } from "@/lib/frenchNations";
import { isPublicOfficialSeason } from "@/lib/fifaOfficialCalendar";

const name = (value) => frenchNationName(({ "Côte d'Ivoire": "Ivory Coast", "Republic of Ireland": "Ireland", "Korea Republic": "South Korea" })[value] || value);

export default function OfficialFixturePage() {
  const { source, id } = useParams();
  const router = useRouter();
  const [official, setOfficial] = useState(undefined);
  const [link, setLink] = useState({ status: "loading" });

  useEffect(() => {
    let active = true;
    setOfficial(undefined); setLink({ status: "loading" });
    (async () => {
      const settings = await readPublicSettings(supabase, OFFICIAL_FIXTURE_KEYS);
      const found = findOfficialFixture(source, id, settings);
      if (!active) return;
      setOfficial(found);
      if (!found) return;
      try {
        let competitionId = found.competitionId;
        if (!competitionId && found.apiCompetition) {
          const result = await supabase.from("competitions").select("id").eq("provider", "apifootball").eq("external_id", found.apiCompetition).maybeSingle();
          if (result.error) throw result.error;
          competitionId = result.data?.id;
        }
        if (!competitionId) { if (active) setLink({ status: "missing" }); return; }
        let seasonId;
        if (!found.qualification) {
          const { data: season, error } = await supabase.from("seasons").select("id,import_status,public_active").eq("competition_id", competitionId).eq("label", found.season).maybeSingle();
          if (error) throw error;
          if (!isPublicOfficialSeason(season)) { if (active) setLink({ status: "missing" }); return; }
          seasonId = season.id;
        }
        const kickoff = Date.parse(found.fixture.kickoff);
        const from = new Date(kickoff - 48 * 3600000).toISOString();
        const to = new Date(kickoff + 48 * 3600000).toISOString();
        const result = await readAll(() => { let query = supabase.from("matches").select(PUBLIC_MATCH_FIELDS).eq("competition_id", competitionId).gte("kickoff", from).lte("kickoff", to); if (seasonId) query = query.eq("season_id", seasonId); return query; });
        if (result.error) throw result.error;
        let matches = result.data || [];
        if (found.qualification && matches.length) {
          const ids = [...new Set(matches.map((row) => row.season_id).filter(Boolean))];
          if (!ids.length) matches = [];
          else {
            const seasons = await supabase.from("seasons").select("id,import_status,public_active").eq("competition_id", competitionId).in("id", ids);
            if (seasons.error) throw seasons.error;
            const eligible = new Set((seasons.data || []).filter(isPublicOfficialSeason).map((season) => season.id));
            matches = matches.filter((row) => eligible.has(row.season_id));
          }
        }
        const clubs = await loadClubsForMatches(supabase, matches);
        if (!active) return;
        const linked = findLinkedMatch(found, matches, clubs);
        setLink(linked);
        if (linked.status === "linked") router.replace(`/matchs/${linked.id}`);
      } catch {
        if (active) setLink({ status: "error" });
      }
    })().catch(() => { if (active) { setOfficial(null); setLink({ status: "error" }); } });
    return () => { active = false; };
  }, [source, id, router]);

  if (official === undefined) return <p role="status" className="text-muted">Chargement du programme officiel…</p>;
  if (!official) return <div><p className="text-muted">{link.status === "error" ? "Programme officiel momentanément indisponible." : "Affiche officielle introuvable."}</p><Link className="mt-3 inline-block text-sm text-accent" href="/competitions">← Compétitions</Link></div>;
  const fixture = official.fixture;
  return <div className="mx-auto max-w-3xl space-y-5">
    <Link prefetch={false} href={official.competitionPath} className="text-sm font-bold text-muted hover:text-content">← {official.competitionName}</Link>
    <section className="rounded-3xl border border-line/10 bg-gradient-to-br from-surface to-bg/60 p-5 text-center sm:p-8">
      <div className="text-xs font-bold uppercase tracking-wider text-accent">{official.competitionName} · {official.stageLabel}</div>
      <h1 className="mt-5 text-2xl font-black sm:text-4xl">{name(fixture.home.name)} <span className="text-muted">–</span> {name(fixture.away.name)}</h1>
      <p className="mt-4 text-sm text-muted">{new Date(fixture.kickoff).toLocaleString("fr-BE", { dateStyle: "full", timeStyle: "short", timeZone: "Europe/Brussels" })}</p>
      <p className="mt-3 text-xs text-muted">Programme officiel · <a href={official.sourceUrl} target="_blank" rel="noreferrer" className="underline">source {official.sourceName}</a></p>
    </section>
    <div className="rounded-2xl border border-line/10 bg-surface p-4 text-sm text-muted">
      {link.status === "loading" ? "Recherche de la fiche du match…" : link.status === "time_conflict" ? <span>La fiche Belfoot existe mais indique un autre horaire. L’horaire ci-dessus provient de la source officielle. <Link prefetch={false} className="font-bold text-accent underline" href={`/matchs/${link.id}`}>Voir la fiche Belfoot</Link></span> : link.status === "ambiguous" ? "Plusieurs fiches correspondent : le raccordement automatique attend une identification certaine." : link.status === "error" ? "La vérification de la fiche Belfoot est momentanément indisponible." : "Les scores et les détails du match apparaîtront lorsque la fiche Belfoot sera disponible."}
    </div>
  </div>;
}
