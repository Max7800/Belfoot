"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import MatchRow from "@/components/football/MatchRow";
import { competitionMatchPath } from "@/lib/competitionRoutes";
import { computeStandings } from "@/lib/standings";
import { isKnockoutPhase } from "@/lib/competitionType";
import { selectionGroupStanding } from "@/lib/selectionGroup";
import { groupDisplayLabel } from "@/lib/groupedStandings";
import { nationalFeaturedKnockoutStage, nationalStageFixtures, nationalStandingSeason, orderNationalStandings } from "@/lib/nationalCompetitionOrder";

// Classement du GROUPE de la sélection, par compétition (Nations League, qualif CDM…).
// IMPORTANT : tout est scopé sur la SAISON EN COURS (l'édition du match le plus récent),
// sinon on mélange les éditions (ex. NL 2024 + NL 2026 = groupe incohérent).
// Le groupe = la sélection + ses adversaires de cette édition ; le classement est calculé
// sur tous les matchs intra-groupe de cette saison. Les amicaux sont ignorés.
export default function NationalGroupStandings({ teamId, matches, competitions, featuredMatch, stageMatch = featuredMatch }) {
  const [tables, setTables] = useState([]);
  const [matchesFeatured, setMatchesFeatured] = useState(false);
  const [showOlder, setShowOlder] = useState(false);
  const [showPreviousGroup, setShowPreviousGroup] = useState(false);
  const [stageData, setStageData] = useState({ matches: [], clubs: {} });
  const knockoutStage = nationalFeaturedKnockoutStage(stageMatch);
  const featuredCompetitionId = featuredMatch?.competition_id;
  const featuredSeasonId = featuredMatch?.season_id;

  useEffect(() => {
    let active = true;
    setStageData({ matches: [], clubs: {} });
    const field = isKnockoutPhase(stageMatch?.phase) ? "phase" : isKnockoutPhase(stageMatch?.round_raw) ? "round_raw" : null;
    if (!field || !stageMatch?.competition_id || !stageMatch?.season_id) return () => { active = false; };
    (async () => {
      const { data, error } = await supabase.from("matches").select("id,competition_id,season_id,home_club_id,away_club_id,home_score,away_score,status,kickoff,phase,round_raw,ext")
        .eq("competition_id", stageMatch.competition_id).eq("season_id", stageMatch.season_id).eq(field, stageMatch[field]).order("kickoff", { ascending: true }).limit(200);
      if (error) throw error;
      const fixtures = nationalStageFixtures(stageMatch, data || [], teamId);
      const ids = [...new Set(fixtures.flatMap((m) => [m.home_club_id, m.away_club_id]).filter(Boolean))];
      const { data: clubs, error: clubsError } = ids.length ? await supabase.from("clubs").select("id,name,logo_url").in("id", ids) : { data: [], error: null };
      if (clubsError) throw clubsError;
      if (active) setStageData({ matches: fixtures, clubs: Object.fromEntries((clubs || []).map((club) => [club.id, club])) });
    })().catch(() => { if (active) setStageData({ matches: [], clubs: {} }); });
    return () => { active = false; };
  }, [teamId, stageMatch?.id, stageMatch?.competition_id, stageMatch?.season_id, stageMatch?.phase, stageMatch?.round_raw]);

  useEffect(() => {
    if (!teamId || !matches?.length) { setTables([]); return; }
    let active = true;
    setTables([]);
    setShowOlder(false);
    setShowPreviousGroup(false);
    (async () => {
      const featured = { competition_id: featuredCompetitionId, season_id: featuredSeasonId };
      const byComp = {};
      for (const m of matches) { if (m.competition_id) (byComp[m.competition_id] ||= []).push(m); }
      const out = [];
      const clubIds = new Set();
      for (const [compId, allCompMatches] of Object.entries(byComp)) {
        // Saison en cours = celle du match le plus récent de la sélection dans cette compétition.
        const seasonId = nationalStandingSeason(allCompMatches, featured);
        if (!seasonId) continue;
        const compMatches = allCompMatches.filter((m) => m.season_id === seasonId);
        const opponents = new Set();
        for (const m of compMatches) { const opp = m.home_club_id === teamId ? m.away_club_id : m.home_club_id; if (opp) opponents.add(opp); }
        if (!opponents.size) continue;
        // Compétition importée en entier (qualifications U21…) : groupe de la
        // même règle que la page compétition (officiel de CETTE saison, sinon
        // recalculé ou détecté). Sinon : calcul historique ci-dessous.
        const [{ data: competition }, { data: season }, { data: seasonMatches }] = await Promise.all([
          supabase.from("competitions").select("id,name,external_id,ext").eq("id", compId).maybeSingle(),
          supabase.from("seasons").select("id,label").eq("id", seasonId).maybeSingle(),
          supabase.from("matches").select("id,home_club_id,away_club_id,home_score,away_score,status,kickoff,phase,round_raw,season_id,ext").eq("competition_id", compId).eq("season_id", seasonId).limit(1000),
        ]);
        const official = selectionGroupStanding({ competition, seasonLabel: season?.label, matches: seasonMatches || [], teamId, isKnockout: isKnockoutPhase });
        if (official) {
          official.rows.forEach((r) => clubIds.add(r.club));
          out.push({ compId, seasonId, seasonLabel: season?.label, standings: official.rows, label: official.label, source: official.source, matches: compMatches });
          continue;
        }
        const group = [teamId, ...opponents];
        const { data: gm } = await supabase.from("matches")
          .select("home_club_id,away_club_id,home_score,away_score,status")
          .eq("competition_id", compId).eq("season_id", seasonId)
          .in("home_club_id", group).in("away_club_id", group);
        const groupMatches = gm || [];
        // Vrai groupe = des matchs existent entre adversaires (pas uniquement ceux de la sélection).
        const hasOpponentMatches = groupMatches.some((m) => m.home_club_id !== teamId && m.away_club_id !== teamId);
        if (!hasOpponentMatches) continue;
        const standings = computeStandings(groupMatches);
        if (standings.length < 3) continue;
        standings.forEach((r) => clubIds.add(r.club));
        out.push({ compId, seasonId, seasonLabel: season?.label, standings, matches: compMatches });
      }
      if (!out.length) { if (active) setTables([]); return; }
      const { data: clubs } = await supabase.from("clubs").select("id,name,logo_url").in("id", [...clubIds]);
      const clubMap = Object.fromEntries((clubs || []).map((c) => [c.id, c]));
      if (active) {
        const ordered = orderNationalStandings(out, featured);
        setMatchesFeatured(ordered.matchesFeatured);
        setTables(ordered.tables.map((t) => ({ ...t, clubMap })));
      }
    })().catch(() => { if (active) setTables([]); });
    return () => { active = false; };
  }, [teamId, matches, featuredCompetitionId, featuredSeasonId]);

  if (!tables.length && !knockoutStage) return null;

  return (
    <div className="space-y-3">
      {knockoutStage && <section className="rounded-2xl border border-red-400/20 bg-gradient-to-r from-red-950/40 to-surface/60 p-4"><h2 className="text-xs font-black uppercase tracking-wider text-amber-300">{stageMatch?.status === "scheduled" ? "Prochain tour" : "Phase du match affiché"}</h2><p className="mt-1 text-lg font-black">{knockoutStage}</p><p className="mt-1 text-xs text-muted">{competitions?.[stageMatch?.competition_id]?.name || "Compétition internationale"} · élimination directe</p>{stageData.matches.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-2">{stageData.matches.map((match) => <div key={match.id}><MatchRow m={match} clubs={stageData.clubs} href={`/matchs/${match.id}`} compact />{match.kickoff && <p className="mt-1 text-center text-[10px] text-muted">{new Date(match.kickoff).toLocaleString("fr-BE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}</div>)}</div>}<Link prefetch={false} className="mt-3 inline-block text-xs font-bold text-amber-300 hover:underline" href={competitionMatchPath({ id: stageMatch.competition_id }, isKnockoutPhase(stageMatch.phase) ? stageMatch : null)}>Voir les matchs de la compétition →</Link></section>}
      {knockoutStage && tables.length > 0 && <button type="button" onClick={() => setShowPreviousGroup((value) => !value)} aria-expanded={showPreviousGroup} className="w-full rounded-xl border border-line/15 px-3 py-2 text-xs font-bold text-muted hover:text-white">{showPreviousGroup ? "Masquer les classements de groupes" : "Voir les classements de groupes précédents"}</button>}
      {(!knockoutStage || showPreviousGroup) && <>
      {!matchesFeatured && featuredMatch && <p className="text-xs text-muted">Classement d'une autre compétition ou édition.</p>}
      {(showOlder ? tables : tables.slice(0, 1)).map((t) => (
        <div key={t.compId} className="rounded-2xl border border-line/10 bg-surface/60 p-4">
          <div className="mb-2 text-xs font-black uppercase tracking-wider text-amber-300">{competitions?.[t.compId]?.name || "Classement"}{t.seasonLabel ? ` · ${t.seasonLabel}` : ""} — {t.label ? groupDisplayLabel(t.label, "groupe") : "groupe"}{t.source === "detected" && <span className="ml-2 text-[9px] text-amber-200/70">détecté</span>}</div>
          <div className="divide-y divide-line/10">
            {t.standings.map((r, i) => {
              const bel = r.club === teamId;
              const c = t.clubMap[r.club] || {};
              return (
                <div key={r.club} className={`flex items-center gap-2 px-1 py-1.5 text-sm ${bel ? "bg-gradient-to-r from-red-500/15 to-transparent shadow-[inset_3px_0_0_rgba(252,211,77,.9)]" : ""}`}>
                  <span className="w-5 flex-shrink-0 text-center text-xs tabular-nums text-muted">{i + 1}</span>
                  {c.logo_url ? <img src={c.logo_url} className="h-5 w-5 flex-shrink-0 object-contain" alt="" /> : <span className="h-5 w-5 flex-shrink-0" />}
                  <span className={`min-w-0 flex-1 truncate ${bel ? "font-black text-amber-100" : "font-semibold"}`}>{c.name || "?"}</span>
                  <span className="flex-shrink-0 text-[11px] text-muted">{r.played} J</span>
                  <span className="hidden flex-shrink-0 text-[11px] text-muted sm:inline">{r.gd > 0 ? "+" : ""}{r.gd}</span>
                  <b className="w-6 flex-shrink-0 text-right tabular-nums">{r.pts}</b>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {tables.length > 1 && <button type="button" onClick={() => setShowOlder((value) => !value)} aria-expanded={showOlder} className="w-full rounded-xl border border-line/15 px-3 py-2 text-xs font-bold text-muted hover:text-white">{showOlder ? "Masquer les autres compétitions" : `Voir les autres compétitions (${tables.length - 1})`}</button>}
      </>}
    </div>
  );
}
