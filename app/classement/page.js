"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { computeStandings } from "@/lib/standings";
import { rankBelgianStandings } from "@/lib/belgianStandings";
import { competitionPhases, getCompetitionType, isKnockoutPhase } from "@/lib/competitionType";
import { isMatchOver } from "@/lib/matchStatus";
import { mergeGroupStagePhases, phaseGroups } from "@/lib/groupedStandings";
import { useCompetitionMatchUpdates } from "@/lib/useCompetitionMatchUpdates";
import GroupStandings from "@/components/football/GroupStandings";
import SeasonNotice from "@/components/football/SeasonNotice";
import StandingsTable from "@/components/football/StandingsTable";
import CupRounds from "@/components/football/CupRounds";
import { useLabels } from "@/lib/labels";
import { competitionPath } from "@/lib/competitionRoutes";
import { zonesForPhase } from "@/lib/standingsZones";
import { loadClubsForMatches, loadPublicSeasonState, loadSeasonMatches } from "@/lib/publicFootballData";
import { phaseLabel } from "@/lib/phaseLabels";
import { publicPageStatus } from "@/lib/publicPageStatus";
import { standingsMovement } from "@/lib/standingsMovement";

export default function ClassementPage() {
  const L = useLabels();
  const [comps, setComps] = useState([]); const [cid, setCid] = useState("");
  const [matches, setMatches] = useState([]); const [clubs, setClubs] = useState({}); const [phase, setPhase] = useState(null);
  const [seasons, setSeasons] = useState([]); const [seasonLabel, setSeasonLabel] = useState("");
  const [unpublished, setUnpublished] = useState(false);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(false);
  const [competitionsLoading, setCompetitionsLoading] = useState(true);
  const [seasonOwner, setSeasonOwner] = useState("");
  const [seasonReady, setSeasonReady] = useState(false);
  const pageStatus = publicPageStatus({ competitionsLoading, loading, cid, seasonOwner, error, unpublished, competitionCount: comps.length });
  const activeSeason = seasons.find((season) => season.label === seasonLabel) || null;
  useEffect(() => { let alive = true; supabase.from("competitions").select("id,name,logo_url,public_visible,position,competition_type,provider,external_id,ext,zones").order("name").then(({ data, error: loadError }) => {
    if (!alive) return;
    if (loadError) setError(loadError.message || String(loadError));
    else { const arr = (data || []).filter((c) => c.public_visible !== false).sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || (a.name || "").localeCompare(b.name || "")); setComps(arr); if (arr[0]) setCid(arr[0].id); }
    setCompetitionsLoading(false);
  }).catch((loadError) => { if (alive) { setError(loadError.message || String(loadError)); setCompetitionsLoading(false); } }); return () => { alive = false; }; }, []);
  useEffect(() => { if (!cid) return; let alive = true; (async () => {
    setLoading(true); setSeasonReady(false); setError(""); setClubs({}); setMatches([]);
    const { seasons: orderedSeasons, unpublished: noPublishedSeason } = await loadPublicSeasonState(supabase, cid);
    if (!alive) return;
    setSeasons(orderedSeasons); setSeasonLabel(orderedSeasons[0]?.label || ""); setUnpublished(noPublishedSeason); setSeasonOwner(cid); setSeasonReady(true);
    if (noPublishedSeason) setLoading(false);
  })().catch((e) => { if (alive) { setSeasonOwner(cid); setLoading(false); setError(e.message || String(e)); } }); return () => { alive = false; }; }, [cid]);
  useEffect(() => { if (!cid || !seasonReady || seasonOwner !== cid || unpublished || (seasons.length && !activeSeason)) return; let alive = true; (async () => {
    setLoading(true); setError(""); setPhase(null);
    const rows = await loadSeasonMatches(supabase, cid, activeSeason?.id);
    const clubMap = await loadClubsForMatches(supabase, rows);
    if (!alive) return;
    setMatches(rows); setClubs(clubMap); setLoading(false);
  })().catch((loadError) => { if (alive) { setMatches([]); setClubs({}); setLoading(false); setError(loadError.message || String(loadError)); } }); return () => { alive = false; }; }, [cid, activeSeason, seasons.length, seasonOwner, seasonReady, unpublished]);
  useCompetitionMatchUpdates(cid, activeSeason?.id || null, setMatches);
  const comp = comps.find((c) => c.id === cid) || null;
  const seasonMatches = useMemo(() => mergeGroupStagePhases(comp, activeSeason?.label, matches, { isKnockout: isKnockoutPhase }), [comp, activeSeason?.label, matches]);
  const type = getCompetitionType(comp, seasonMatches);
  const isCup = type === "cup";
  const phases = useMemo(() => competitionPhases(seasonMatches, type), [seasonMatches, type]);
  const primaryPhase = (isCup ? phases[phases.length - 1] : phases[0]) || null;
  const cur = phase && phases.includes(phase) ? phase : primaryPhase;
  const phaseMatches = useMemo(() => seasonMatches.filter((m) => (m.phase || "—") === cur), [seasonMatches, cur]);
  const phaseIsKnockout = isCup || (type === "hybrid" && isKnockoutPhase(cur));
  const standings = useMemo(() => phaseIsKnockout ? [] : rankBelgianStandings(computeStandings(phaseMatches.filter((m) => isMatchOver(m))), phaseMatches.filter((m) => isMatchOver(m)), comp, activeSeason?.label, cur), [phaseMatches, phaseIsKnockout, comp, activeSeason?.label, cur]);
  const movement = useMemo(() => standingsMovement(phaseMatches.filter((m) => isMatchOver(m)), standings, comp, activeSeason?.label, cur), [phaseMatches, standings, comp, activeSeason?.label, cur]);
  const groups = useMemo(() => phaseIsKnockout ? [] : phaseGroups(comp, activeSeason?.label, phaseMatches, clubs), [phaseIsKnockout, comp, activeSeason?.label, phaseMatches, clubs]);
  const zones = zonesForPhase(comp, activeSeason, cur, primaryPhase);
  return (
    <div>
      <h1 className="mb-4 text-3xl font-black">{L("nav.classement", "Classement")}</h1>
      <div className="mb-4 flex flex-wrap gap-2">
        {comps.map((c) => (
          <button key={c.id} onClick={() => { if (c.id !== cid) { setLoading(true); setCid(c.id); } }} className={`flex items-center gap-2 rounded-xl border p-2 pr-3 text-sm transition ${cid === c.id ? "border-accent bg-accent/10" : "border-line/10 bg-surface hover:border-accent/40"}`}>
            {c.logo_url && <img src={c.logo_url} className="h-7 w-7 object-contain" alt="" />}<span className="font-semibold">{c.name}</span>
            {getCompetitionType(c) === "cup" && <span className="rounded-full bg-accent/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">Coupe</span>}
          </button>
        ))}
      </div>
      {seasonOwner === cid && seasons.length > 0 && <div className="mb-4 flex justify-end"><select value={seasonLabel} onChange={(e) => { if (e.target.value !== seasonLabel) setLoading(true); setSeasonLabel(e.target.value); setPhase(null); }} className="rounded-xl border border-line/10 bg-surface px-3 py-2 text-sm">{seasons.map((season) => <option key={season.id}>{season.label}</option>)}</select></div>}
      <SeasonNotice unpublished={unpublished} season={activeSeason} matchCount={matches.length} loading={pageStatus === "loading"} error={error} />
      {error && <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {pageStatus === "loading" ? <div role="status" aria-label="Chargement du classement" className="h-56 animate-pulse rounded-2xl bg-surface" /> : pageStatus === "error" || pageStatus === "unpublished" ? null : pageStatus === "empty" ? <p className="text-muted">Aucune compétition publiée.</p> : isCup ? (
        <div>
          <CupRounds matches={seasonMatches} clubs={clubs} phases={phases} activePhase={cur} onPhaseChange={setPhase} L={L} />
          {comp && <Link prefetch={false} href={competitionPath(comp)} className="mt-4 inline-flex rounded-xl border border-accent/30 px-3 py-2 text-sm font-semibold text-accent hover:bg-accent/10">Voir la page complète de la coupe →</Link>}
        </div>
      ) : (
        <>
          {phases.length > 1 && <div className="mb-4 flex flex-wrap gap-1">{phases.map((p) => <button key={p} onClick={() => setPhase(p)} className={`rounded-full border px-3 py-1 text-xs ${cur === p ? "border-accent bg-accent/10 text-accent" : "border-line/20 text-muted"}`}>{phaseLabel(p)}</button>)}</div>}
          {type === "hybrid" && phaseIsKnockout
            ? <CupRounds matches={seasonMatches} clubs={clubs} phases={phases.filter(isKnockoutPhase)} activePhase={cur} onPhaseChange={setPhase} showPhaseSelector={false} L={L} />
            : groups.length ? <GroupStandings groups={groups} clubs={clubs} entityLabel={comp?.competition_scope === "international" ? "Sélection" : null} L={L} /> : <StandingsTable standings={standings} clubs={clubs} zones={zones} L={L} movement={movement} />}
        </>
      )}
    </div>
  );
}
