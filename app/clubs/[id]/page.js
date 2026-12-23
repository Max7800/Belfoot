"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Building2, ExternalLink, MapPin, RefreshCw, Shield, Trophy } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { confirmationText, launchJob } from "@/lib/adminJobs";
import FirstPaint from "@/components/FirstPaint";
import MatchRow from "@/components/football/MatchRow";
import CollapsibleSection from "@/components/CollapsibleSection";
import { useClubSections } from "@/lib/clubSections";
import { computeStandings } from "@/lib/standings";
import { rankBelgianStandings } from "@/lib/belgianStandings";
import { competitionPhases, getCompetitionType } from "@/lib/competitionType";
import { competitionPath } from "@/lib/competitionRoutes";
import DiscussButton from "@/components/forum/DiscussButton";
import { playerAge } from "@/lib/playerAge";
import { useAuth } from "@/lib/auth";
import AdminHint from "@/components/AdminHint";
import { readAll } from "@/lib/readAll";
import { positionLabel } from "@/lib/positions";
import { phaseLabel } from "@/lib/phaseLabels";
import ClubSeasonWidget from "@/components/football/ClubSeasonWidget";
import { summarizeClubSeason } from "@/lib/clubSeasonWidget";
import { nationalTeamPagePath } from "@/lib/nationalCategories";
import { nextClubFixture, selectClubSeasonMatches } from "@/lib/clubOverview";
import { loadClubsForMatches } from "@/lib/publicFootballData";
import { loadClubRosterData, selectClubRoster } from "@/lib/clubRoster";
import { clubCompetitionHonours, mergeClubHonours } from "@/lib/competitionHonours";

const POS = { Goalkeeper: 0, Defender: 1, Midfielder: 2, Attacker: 3 };
const ROLE_LABELS = { first_team: "Équipe première", reserve: "Réserve", u23: "U23", youth: "Jeunes", women: "Équipe féminine", unknown: "Groupe à préciser" };
const safeColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || "") ? value : fallback;
const safeWebsite = (value) => /^https?:\/\//i.test(value || "") ? value : null;
const seasonYear = (value) => Number((String(value || "").match(/\d{4}/) || [0])[0]);

export default function ClubPage() {
  const { id } = useParams();
  const searchParams = useSearchParams();
  const requestedSeason = searchParams.get("season") || "";
  const sections = useClubSections();
  const { isAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [club, setClub] = useState(undefined);
  const [matches, setMatches] = useState([]);
  const [matchSeasons, setMatchSeasons] = useState([]);
  const [clubsMap, setClubsMap] = useState({});
  const [matchClubsError, setMatchClubsError] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [players, setPlayers] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [coach, setCoach] = useState(null);
  const [linked, setLinked] = useState([]);
  const [sport, setSport] = useState(null);
  const [mobileSection, setMobileSection] = useState(null);
  const [clubTab, setClubTab] = useState("overview");
  const [automaticHonours, setAutomaticHonours] = useState({ clubId: null, rows: [] });
  const [careerBusy, setCareerBusy] = useState(false);
  const [careerStatus, setCareerStatus] = useState("");
  const [careerCompleted, setCareerCompleted] = useState(() => new Set());

  useEffect(() => {
    if (clubTab !== "club" || !id) return undefined;
    let active = true;
    supabase.from("competition_auto_honours").select("competition_id,season_label,club_id,winner_name").eq("club_id", id)
      .then(({ data, error }) => { if (active && !error) setAutomaticHonours({ clubId: id, rows: data || [] }); });
    return () => { active = false; };
  }, [id, clubTab]);

  useEffect(() => {
    const available = sections.filter((section) => section.key !== "linked" || linked.length > 0);
    if (!available.some((section) => section.key === mobileSection)) setMobileSection(available[0]?.key || null);
  }, [sections, linked, mobileSection]);

  // Sélection belge : le visiteur est renvoyé vers la page Diables ; un admin
  // garde la fiche (actions de synchronisation).
  const nationalPath = nationalTeamPagePath(club);
  useEffect(() => {
    if (nationalPath && !authLoading && !isAdmin) router.replace(nationalPath);
  }, [nationalPath, authLoading, isAdmin, router]);

  useEffect(() => { setDetailsLoading(true); setSport(null); (async () => {
    const [clubResult, matchesResult] = await Promise.all([
      supabase.from("clubs").select("*").eq("id", id).maybeSingle(),
      supabase.from("matches").select("*").or(`home_club_id.eq.${id},away_club_id.eq.${id}`).order("kickoff", { ascending: false }).limit(250),
    ]);
    const { data: c } = clubResult;
    if (!c) { setClub(null); setDetailsLoading(false); return; }
    setClub(c);
    const { data: m } = matchesResult;
    const clubMatches = m || []; setMatches(clubMatches);
    const contexts = new Map();
    clubMatches.filter((match) => match.competition_id && match.season_id).forEach((match) => {
      const key = `${match.competition_id}:${match.season_id}`; const current = contexts.get(key) || { count: 0, latest: 0, match };
      current.count += 1; current.latest = Math.max(current.latest, new Date(match.kickoff || 0).getTime() || 0); current.match = match; contexts.set(key, current);
    });
    const competitionIds = [...new Set(clubMatches.map((match) => match.competition_id).filter(Boolean))];
    const { data: seasonRows } = competitionIds.length
      ? await supabase.from("seasons").select("id,competition_id,label").in("competition_id", competitionIds)
      : { data: [] };
    setMatchSeasons(seasonRows || []);
    const seasonById = new Map((seasonRows || []).map((row) => [row.id, row]));
    const requestedYear = seasonYear(requestedSeason);
    const requestedContext = requestedYear
      ? [...contexts.values()].find((entry) => seasonYear(seasonById.get(entry.match.season_id)?.label) === requestedYear)
      : null;
    // Par défaut, une fiche club doit refléter la saison la plus récente, pas
    // l'archive qui contient le plus de rencontres. Sinon un 2024/25 complet
    // masque durablement l'effectif 2026/27 encore en cours et ses transferts.
    const contextMatch = requestedYear ? requestedContext?.match : [...contexts.values()].sort((a, b) => b.latest - a.latest || b.count - a.count)[0]?.match;
    const [matchClubs, roster, coachResult, linkedResult] = await Promise.all([
      loadClubsForMatches(supabase, clubMatches).then((data) => ({ data, error: false })).catch(() => ({ data: {}, error: true })),
      loadClubRosterData(supabase, id),
      supabase.from("coaches").select("*").eq("club_id", id),
      supabase.from("clubs").select("id,name,logo_url,team_type,parent_club_id").or(`parent_club_id.eq.${id},id.eq.${c.parent_club_id || "00000000-0000-0000-0000-000000000000"}${c.parent_club_id ? `,parent_club_id.eq.${c.parent_club_id}` : ""}`),
    ]);
    setClubsMap({ ...matchClubs.data, [c.id]: c });
    setMatchClubsError(matchClubs.error);
    const coaches = coachResult.data || [];
    setMemberships(roster.memberships);
    setPlayers(roster.players); setCoach([...coaches].sort((a, b) => Number(!!b.locked) - Number(!!a.locked) || Number(b.source === "manual") - Number(a.source === "manual"))[0] || null); setLinked((linkedResult.data || []).filter((item) => item.id !== id));

    if (contextMatch) {
      const [competitionResult, seasonResult, allMatchesResult] = await Promise.all([
        supabase.from("competitions").select("*").eq("id", contextMatch.competition_id).maybeSingle(),
        supabase.from("seasons").select("*").eq("id", contextMatch.season_id).maybeSingle(),
        readAll(() => supabase.from("matches").select("*").eq("competition_id", contextMatch.competition_id).eq("season_id", contextMatch.season_id)),
      ]);
      const competition = competitionResult.data; const allMatches = allMatchesResult.data || [];
      const type = getCompetitionType(competition, allMatches);
      const phases = competitionPhases(allMatches, type);
      const phase = phases.includes(contextMatch.phase) ? contextMatch.phase : phases[0];
      const phaseMatches = allMatches.filter((match) => (match.phase || "—") === phase);
      const finishedPhase = phaseMatches.filter((match) => match.status === "finished" && match.home_score != null && match.away_score != null);
      const standings = type === "cup" ? [] : rankBelgianStandings(computeStandings(finishedPhase), finishedPhase, competition, seasonResult.data?.label, phase);
      const teamMatches = finishedPhase.filter((match) => match.home_club_id === id || match.away_club_id === id);
      // Faits, compositions et statistiques collectives de ces matchs (widget de saison).
      const teamMatchIds = teamMatches.map((match) => match.id);
      const [eventResult, lineupResult, teamStatResult] = teamMatchIds.length ? await Promise.all([
        readAll(() => supabase.from("match_events").select("id,match_id,club_id,type,detail,minute").in("match_id", teamMatchIds)),
        supabase.from("match_lineups").select("id,match_id,club_id,formation").eq("club_id", id).in("match_id", teamMatchIds),
        supabase.from("match_team_stats").select("id,match_id,club_id,possession,shots_total,shots_on_goal").eq("club_id", id).in("match_id", teamMatchIds),
      ]) : [{ data: [] }, { data: [] }, { data: [] }];
      setSport({ competition, season: seasonResult.data, phase, standings, row: standings.find((row) => row.club === id), teamMatches, events: eventResult.data || [], lineups: lineupResult.data || [], teamStats: teamStatResult.data || [] });
    }
    setDetailsLoading(false);
  })().catch(() => { setClub(null); setDetailsLoading(false); }); }, [id, requestedSeason]);

  if (club === undefined) return <FirstPaint />;
  if (club === null) return <p className="text-muted">Club introuvable.</p>;

  const selectedSeasonId = sport?.season?.id;
  const requestedYear = seasonYear(requestedSeason);
  const seasonMatches = selectClubSeasonMatches(matches, matchSeasons, { requestedYear, contextYear: seasonYear(sport?.season?.label), selectedSeasonId });
  const finished = seasonMatches.filter((match) => match.status === "finished").sort((a, b) => Date.parse(b.kickoff || 0) - Date.parse(a.kickoff || 0));
  const upcoming = seasonMatches.filter((match) => match.status !== "finished").sort((a, b) => new Date(a.kickoff || 0) - new Date(b.kickoff || 0));
  const contextYear = seasonYear(sport?.season?.label);
  const now = new Date();
  const currentYear = now.getUTCFullYear() - (now.getUTCMonth() < 6 ? 1 : 0);
  const { rosterYear, membershipByPlayer, squad: squadSource } = selectClubRoster({ memberships, players, requestedYear, contextYear, currentYear });
  const squad = [...squadSource].map((player) => ({ ...player, membership: membershipByPlayer.get(player.id) || null })).sort((a, b) => (POS[a.membership?.position || a.position] ?? 9) - (POS[b.membership?.position || b.position] ?? 9) || (a.name || "").localeCompare(b.name || ""));
  const honours = mergeClubHonours(Array.isArray(club.honours) ? club.honours : [], clubCompetitionHonours(club.id, automaticHonours.clubId === club.id ? automaticHonours.rows : []));
  const website = safeWebsite(club.website_url);
  const primary = safeColor(club.primary_color, "#2563eb");
  const secondary = safeColor(club.secondary_color, "#ef4444");
  const seasonSummary = sport ? summarizeClubSeason({ clubId: id, matches: sport.teamMatches, events: sport.events, lineups: sport.lineups, teamStats: sport.teamStats }) : null;

  const Fact = ({ label, value }) => value !== null && value !== undefined && value !== "" ? <div className="rounded-xl border border-line/10 bg-bg/35 p-3"><div className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</div><div className="mt-1 font-semibold">{value}</div></div> : null;
  const content = {
    identity: <div><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><Fact label="Nom complet" value={club.name} /><Fact label="Surnom" value={club.nickname} /><Fact label="Fondation" value={club.founded_year} /><Fact label="Ville" value={club.city} /></div>{club.description && <p className="mt-4 whitespace-pre-line text-sm leading-7 text-content/85">{club.description}</p>}{website && <a href={website} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">Site officiel <ExternalLink className="h-3.5 w-3.5" /></a>}</div>,
    ranking: sport?.row ? <div className="grid gap-3 sm:grid-cols-[170px_1fr]"><div className="flex items-center justify-center rounded-2xl border p-5 text-center" style={{ borderColor: `${primary}70`, background: `${primary}12` }}><div><div className="text-5xl font-black" style={{ color: primary }}>{sport.standings.findIndex((row) => row.club === id) + 1}<sup className="text-base">e</sup></div><div className="mt-1 text-xs text-muted">sur {sport.standings.length}</div></div></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Fact label="Compétition" value={sport.competition?.name} /><Fact label="Saison" value={sport.season?.label} /><Fact label="Phase" value={phaseLabel(sport.phase)} /><Fact label="Points" value={sport.row.pts} /></div></div> : <p className="text-sm text-muted">Aucun classement disponible pour la saison active.</p>,
    stats: seasonSummary ? <ClubSeasonWidget summary={seasonSummary} clubs={clubsMap} clubId={id} competitionName={sport?.competition?.name} seasonLabel={sport?.season?.label} /> : <p className="text-sm text-muted">Aucune statistique disponible.</p>,
    stadium: (club.stadium_name || club.stadium_image_url || club.stadium_address) ? <div className="grid overflow-hidden rounded-2xl border border-line/10 bg-bg/35 sm:grid-cols-2">{club.stadium_image_url ? <img src={club.stadium_image_url} className="h-52 w-full object-cover" alt={club.stadium_name || "Stade"} /> : <div className="flex h-52 items-center justify-center bg-white/[0.025]"><Building2 className="h-12 w-12 text-muted/40" /></div>}<div className="flex flex-col justify-center p-5"><div className="text-xl font-black">{club.stadium_name || "Stade"}</div>{club.stadium_capacity && <div className="mt-2 text-sm text-muted">{Number(club.stadium_capacity).toLocaleString("fr-BE")} places</div>}{club.stadium_address && <div className="mt-3 flex items-start gap-2 text-sm text-muted"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{club.stadium_address}</div>}</div></div> : <p className="text-sm text-muted">Informations du stade pas encore renseignées.<AdminHint>à compléter dans l’administration (fiche club).</AdminHint></p>,
    honours: honours.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{honours.map((item, index) => <div key={`${item.title}-${index}`} className="flex items-center gap-3 rounded-2xl border border-line/10 bg-bg/35 p-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: `${secondary}18`, color: secondary }}><Trophy className="h-5 w-5" /></span><span className="min-w-0 flex-1"><b className="block">{item.title || "Trophée"}</b>{item.years && <span className="block truncate text-xs text-muted">{item.years}</span>}{item.heritageLabel && <span className="mt-1 block text-xs text-muted">Héritage : {item.heritageLabel}</span>}{item.competitionHref && <Link prefetch={false} href={item.competitionHref} className="mt-1 inline-block text-xs font-semibold text-accent hover:underline">Voir les saisons →</Link>}</span>{item.count && <b className="text-2xl" style={{ color: secondary }}>×{item.count}</b>}</div>)}</div> : <p className="text-sm text-muted">Palmarès pas encore renseigné.<AdminHint>à compléter dans l’administration (fiche club).</AdminHint></p>,
    squad: squad.length ? <div><div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted"><span>{rosterYear ? `Effectif ${rosterYear}/${String(rosterYear + 1).slice(-2)}` : "Effectif du club"}</span>{memberships.length > 0 && <span>Inclut les joueurs sans apparition</span>}</div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{squad.map((player) => { const role = player.membership?.squad_role; const position = positionLabel(player.membership?.position || player.position); const age = playerAge(player); return <Link prefetch={false} key={player.id} href={`/players/${player.id}`} className="rounded-2xl border border-line/10 bg-bg/40 p-3 text-center transition hover:border-accent/40"><img src={player.photo_url || ""} className="mx-auto h-14 w-14 rounded-full object-cover" alt="" /><div className="mt-1 truncate text-sm font-bold">{player.name}</div><div className="text-xs text-muted">{[position, age ? `${age} ans` : null].filter(Boolean).join(" · ")}</div>{role && role !== "first_team" && <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-accent">{ROLE_LABELS[role] || role}</div>}{player.membership?.membership_type === "loan" && <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-amber-300">Prêt</div>}</Link>; })}</div></div> : <p className="text-muted">Effectif indisponible pour cette saison.</p>,
    linked: linked.length ? <div className="flex flex-wrap gap-2">{linked.map((team) => <Link prefetch={false} key={team.id} href={`/clubs/${team.id}`} className="flex items-center gap-2 rounded-xl border border-line/10 bg-bg/40 p-2 pr-3 text-sm transition hover:border-accent/40">{team.logo_url && <img src={team.logo_url} className="h-6 w-6 object-contain" alt="" />}<span className="font-semibold">{team.name}</span>{team.team_type && team.team_type !== "first_team" && <span className="text-[10px] uppercase text-muted">{ROLE_LABELS[team.team_type] || team.team_type}</span>}</Link>)}</div> : <p className="text-muted">—</p>,
    last: finished.length ? <div className="space-y-2">{finished.slice(0, 10).map((match) => <MatchRow key={match.id} m={match} clubs={clubsMap} href={`/matchs/${match.id}`} />)}</div> : <p className="text-muted">—</p>,
    next: upcoming.length ? <div className="space-y-2">{upcoming.slice(0, 10).map((match) => <MatchRow key={match.id} m={match} clubs={clubsMap} href={`/matchs/${match.id}`} />)}</div> : <p className="text-muted">Aucun match à venir.</p>,
  };
  const counts = { honours: honours.length, squad: squad.length, linked: linked.length, last: finished.length, next: upcoming.length };
  const visibleSections = sections.filter((section) => section.key !== "linked" || linked.length > 0);
  const tabGroups = [
    { key: "squad", label: "Effectif", sections: ["squad", "linked"] },
    { key: "matches", label: "Matchs", sections: ["last", "next"] },
    { key: "stats", label: "Statistiques", sections: ["ranking", "stats"] },
    { key: "club", label: "Club", sections: ["identity", "stadium", "honours"] },
  ].filter((tab) => tab.sections.some((key) => visibleSections.some((section) => section.key === key)));
  const activeTab = tabGroups.find((tab) => tab.key === clubTab);
  const activeSections = activeTab ? visibleSections.filter((section) => activeTab.sections.includes(section.key)) : [];
  const sectionEnabled = (key) => visibleSections.some((section) => section.key === key);
  const nextFixture = sectionEnabled("next") ? nextClubFixture(seasonMatches) : null;
  const showRanking = sectionEnabled("ranking") && Boolean(sport?.row);
  const showSquad = sectionEnabled("squad") && squad.length > 0;
  const showOverview = showRanking || showSquad || nextFixture;
  const activeMobileSection = activeSections.find((section) => section.key === mobileSection) || activeSections[0];
  const clubsHref = sport?.competition ? `${competitionPath(sport.competition)}?tab=clubs` : "/competitions";

  // « Synchroniser ce club » : matchs de la compétition, effectif et entraîneur
  // du club pour la saison affichée (job football.club-sync), avec préflight
  // et confirmation comme les autres actions ciblées.
  const syncThisClub = async () => {
    const competition = sport?.competition;
    const season = sport?.season?.label;
    if (!competition?.provider || !season) { setCareerStatus("Impossible de déterminer la compétition et la saison de référence."); return; }
    const payload = { key: "football.club-sync", competitionId: competition.id, clubId: club.id, season, requestLimit: 10 };
    setCareerBusy(true);
    try {
      const outcome = await launchJob(payload, {
        onStatus: setCareerStatus,
        confirm: (preflight) => window.confirm(confirmationText(`Synchroniser ${club.name} pour ${season} ?`, preflight, `Matchs de ${competition.name}, effectif et entraîneur.`)),
      });
      if (!outcome.cancelled) setCareerStatus(`✓ ${outcome.result.detail || "Club synchronisé."}`);
    } catch (error) {
      setCareerStatus(`✗ ${error.message || String(error)}`);
    } finally {
      setCareerBusy(false);
    }
  };

  const refreshClubCareers = async () => {
    const provider = sport?.competition?.provider;
    const season = sport?.season?.label;
    const year = String(season || "").match(/\d{4}/)?.[0];
    if (!provider || !season || !year) { setCareerStatus("Impossible de déterminer la compétition et la saison de référence."); return; }
    const eligible = squad.filter((player) => player.external_id && player.source === provider && !careerCompleted.has(player.id) && !player.ext?.career_stats_seasons?.[year]);
    if (!eligible.length) { setCareerStatus(`Tous les joueurs compatibles sont déjà actualisés pour ${season}.`); return; }
    const estimatedCalls = eligible.length * 2;
    if (!window.confirm(`Actualiser la carrière et les statistiques de ${eligible.length} joueur(s) de ${club.name} pour ${season} ?\n\nCoût maximal estimé : ${estimatedCalls} appels API.\nLe traitement se fera joueur par joueur pour respecter Vercel Hobby.`)) return;
    setCareerBusy(true); setCareerStatus(`0/${eligible.length} joueur actualisé · 0/${estimatedCalls} appel estimé`);
    const completedNow = new Set(careerCompleted);
    const failures = [];
    try {
      for (let index = 0; index < eligible.length; index++) {
        const player = eligible[index];
        const payload = { key: "football.player-careers", competitionId: sport.competition.id, playerId: player.id, season, includeCareerStats: true, batchSize: 1, requestLimit: 2 };
        try {
          // Lot déjà confirmé ci-dessus : préflight par joueur, sans nouvelle confirmation.
          await launchJob(payload, { confirm: null });
          completedNow.add(player.id);
          setCareerCompleted(new Set(completedNow));
        } catch (error) {
          failures.push(`${player.name}: ${error.message || String(error)}`);
        }
        setCareerStatus(`${index + 1}/${eligible.length} joueur(s) traité(s) · jusqu’à ${(index + 1) * 2}/${estimatedCalls} appels${failures.length ? ` · ${failures.length} erreur(s)` : ""}`);
      }
      setCareerStatus(`${completedNow.size - careerCompleted.size}/${eligible.length} joueur(s) actualisé(s) pour ${season}${failures.length ? ` · ${failures.length} à reprendre` : " · terminé"}.`);
    } finally {
      setCareerBusy(false);
    }
  };

  return (
    <div>
      <Link prefetch={false} href={clubsHref} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-content"><ArrowLeft className="h-4 w-4" /> Clubs{sport?.competition?.name ? ` · ${sport.competition.name}` : ""}</Link>
      <div className="relative mb-5 overflow-hidden rounded-3xl border border-line/10 p-4 sm:mb-6 sm:p-7" style={{ background: `linear-gradient(120deg, ${primary}26, ${secondary}12 58%, rgba(15,23,42,0.2))` }}>
        {club.logo_url ? <img src={club.logo_url} alt="" aria-hidden="true" className="pointer-events-none absolute -bottom-12 -right-5 h-44 w-44 rotate-[-8deg] object-contain opacity-[0.09] sm:-bottom-16 sm:right-3 sm:h-60 sm:w-60" /> : <Shield className="pointer-events-none absolute -bottom-12 -right-8 h-44 w-44 opacity-[0.05]" aria-hidden="true" />}
        <div className="relative flex items-center gap-3 sm:gap-4">{club.logo_url && <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-black/15 p-2 sm:h-20 sm:w-20"><img src={club.logo_url} className="h-full w-full object-contain" alt="" /></div>}<div className="min-w-0"><div className="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">{club.nickname || club.city || "Club"}</div><h1 className="truncate text-2xl font-black sm:text-4xl">{club.name}</h1>{coach && <div className="mt-1.5 flex items-center gap-2 text-xs text-muted sm:mt-2 sm:text-sm">{coach.photo_url && <img src={coach.photo_url} className="h-6 w-6 rounded-full object-cover" alt="" />}<span className="truncate">Entraîneur : <b className="text-content">{coach.name}</b></span></div>}</div></div>
      </div>
      {detailsLoading ? <p role="status" className="py-6 text-sm text-muted">Chargement des informations du club…</p> : <>
      <nav aria-label="Sections de la fiche club" className="mb-5 flex flex-wrap gap-2 pb-1">
        {[{ key: "overview", label: "Aperçu" }, ...tabGroups].map((tab) => <button key={tab.key} type="button" aria-pressed={clubTab === tab.key} onClick={() => setClubTab(tab.key)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold transition ${clubTab === tab.key ? "border-accent bg-accent/15 text-accent" : "border-line/15 bg-surface text-muted hover:text-content"}`}>{tab.label}</button>)}
      </nav>
      {clubTab === "overview" && showOverview && <section aria-label="Aperçu de la saison" className="mb-5 rounded-3xl border border-line/10 bg-surface/70 p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-accent">En bref</p><h2 className="mt-1 text-lg font-black">La saison du club</h2></div>{sport?.competition?.name && <p className="text-xs text-muted">{sport.competition.name}{sport.season?.label ? ` · ${sport.season.label}` : ""}</p>}</div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {showRanking && <div className="rounded-2xl border border-line/10 bg-bg/35 p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Classement calculé</p><p className="mt-2 text-xl font-black">{sport.standings.findIndex((row) => row.club === id) + 1}<span className="text-xs">e</span> <span className="text-sm font-semibold text-muted">· {sport.row.pts} points</span></p><p className="mt-1 text-[11px] text-muted">{phaseLabel(sport.phase)}</p></div>}
          {showSquad && <div className="rounded-2xl border border-line/10 bg-bg/35 p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Effectif connu</p><p className="mt-2 text-xl font-black">{squad.length} <span className="text-sm font-semibold text-muted">joueurs</span></p><p className="mt-1 text-[11px] text-muted">{rosterYear ? `Effectif ${rosterYear}-${rosterYear + 1}` : "Saison non précisée"}{contextYear && rosterYear && contextYear !== rosterYear ? " · saison différente de l’aperçu" : ""}</p></div>}
          {nextFixture && <Link prefetch={false} href={`/matchs/${nextFixture.id}`} className="rounded-2xl border border-line/10 bg-bg/35 p-3 transition hover:border-accent/40"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Prochain match</p><p className="mt-2 truncate text-sm font-black">{clubsMap[nextFixture.home_club_id]?.name || "Équipe à préciser"} – {clubsMap[nextFixture.away_club_id]?.name || "Équipe à préciser"}</p><p className="mt-1 text-[11px] text-muted">{new Date(nextFixture.kickoff).toLocaleString("fr-BE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p></Link>}
          {matchClubsError && <p className="text-xs text-muted">Certains noms d’équipes n’ont pas pu être chargés. Réessaie en actualisant la page.</p>}
        </div>
      </section>}
      {clubTab === "overview" && sectionEnabled("last") && finished.length > 0 && <section className="mb-5 rounded-3xl border border-line/10 bg-surface/70 p-4 sm:p-5"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-black">Derniers matchs</h2><button type="button" onClick={() => setClubTab("matches")} className="text-sm font-bold text-accent">Voir les matchs</button></div><div className="space-y-2">{finished.slice(0, 3).map((match) => <MatchRow key={match.id} m={match} clubs={clubsMap} href={`/matchs/${match.id}`} />)}</div></section>}
      {clubTab === "overview" && showSquad && <section className="mb-5 rounded-3xl border border-line/10 bg-surface/70 p-4 sm:p-5"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-black">Aperçu de l’effectif</h2><button type="button" onClick={() => setClubTab("squad")} className="text-sm font-bold text-accent">Voir l’effectif</button></div><div className="grid gap-2 sm:grid-cols-3">{squad.slice(0, 3).map((player) => <Link prefetch={false} key={player.id} href={`/players/${player.id}`} className="flex items-center gap-3 rounded-xl border border-line/10 bg-bg/35 p-3 hover:border-accent/40">{player.photo_url && <img src={player.photo_url} alt="" className="h-10 w-10 rounded-full object-cover" />}<span className="min-w-0"><b className="block truncate text-sm">{player.name}</b><span className="text-xs text-muted">{positionLabel(player.membership?.position || player.position)}</span></span></Link>)}</div></section>}
      <div className="mb-5"><DiscussButton refType="club" refId={club.id} title={`Discussion : ${club.name}`} label={club.team_type === "national" ? "Discuter de cette sélection" : "Discuter de ce club"} categorySlug="football-belge" /></div>
      {isAdmin && <div className="mb-5 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] p-4"><div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><div className="text-[10px] font-black uppercase tracking-[.18em] text-amber-200">Outil administrateur</div><p className="mt-1 text-xs leading-5 text-muted">« Synchroniser ce club » : matchs, effectif et entraîneur de la saison. « Actualiser les joueurs » : carrière et statistiques de chaque joueur de l’effectif, par lots.</p></div><button type="button" onClick={syncThisClub} disabled={careerBusy || !sport?.competition?.provider} className="inline-flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs font-bold text-content disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${careerBusy ? "animate-spin" : ""}`} />Synchroniser ce club</button><button type="button" onClick={refreshClubCareers} disabled={careerBusy || !sport?.competition?.provider} className="inline-flex items-center gap-2 rounded-xl border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs font-bold text-amber-100 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${careerBusy ? "animate-spin" : ""}`} />Actualiser les joueurs du club</button></div>{careerStatus && <p className="mt-3 rounded-lg border border-line/10 bg-bg/35 px-3 py-2 text-xs text-muted">{careerStatus}</p>}</div>}
      {clubTab !== "overview" && <div className="sm:hidden">
        <div className="mb-3 flex flex-wrap gap-2 pb-1">
          {activeSections.map((section) => <button key={section.key} type="button" aria-pressed={activeMobileSection?.key === section.key} onClick={() => setMobileSection(section.key)} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${activeMobileSection?.key === section.key ? "border-accent bg-accent/15 text-accent" : "border-line/15 bg-surface text-muted"}`}>{section.label}{counts[section.key] != null ? ` · ${counts[section.key]}` : ""}</button>)}
        </div>
        {activeMobileSection && <section className="overflow-hidden rounded-2xl border border-line/10 bg-surface"><div className="border-b border-line/10 px-4 py-3"><h2 className="font-black">{activeMobileSection.label}{counts[activeMobileSection.key] != null && <span className="ml-2 text-xs font-normal text-muted">({counts[activeMobileSection.key]})</span>}</h2></div><div className="p-4">{content[activeMobileSection.key]}</div></section>}
      </div>}
      {clubTab !== "overview" && <div className="hidden sm:block">
        {activeSections.map((section) => <CollapsibleSection key={section.key} id={`club-${section.key}`} title={section.label} count={counts[section.key]}>{content[section.key]}</CollapsibleSection>)}
      </div>}
      </>}
    </div>
  );
}
