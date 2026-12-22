import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";
import { awaitingNextKnockoutRound, refreshSeasonFor, refreshTargets } from "@/lib/competitionRefresh";

describe("surveillance des prochains tours", () => {
  const now = Date.parse("2026-12-05T12:00:00Z");
  const finished = [{ competition_id: "cup", phase: "Round of 16", kickoff: "2026-12-04T20:00:00Z" }];
  it("surveille une coupe ou un tournoi dont le prochain tour manque", () => {
    expect(awaitingNextKnockoutRound("cup", finished, [], now)).toBe(true);
    expect(awaitingNextKnockoutRound("other", finished, [], now)).toBe(false);
    expect(awaitingNextKnockoutRound("cup", [{ ...finished[0], phase: "Regular Season" }], [], now)).toBe(false);
  });
  it("revient à la cadence normale si le tour est encore en cours ou si le suivant est connu", () => {
    const fixture = { competition_id: "cup", phase: "Round of 16", status: "scheduled", kickoff: "2026-12-06T18:00:00Z" };
    expect(awaitingNextKnockoutRound("cup", finished, [fixture], now)).toBe(false);
    expect(awaitingNextKnockoutRound("cup", finished, [{ ...fixture, status: "live", kickoff: "2026-12-05T11:00:00Z" }], now)).toBe(false);
    expect(awaitingNextKnockoutRound("cup", finished, [{ ...fixture, phase: "Quarter-finals" }], now)).toBe(false);
    expect(awaitingNextKnockoutRound("cup", finished, [{ ...fixture, competition_id: "other" }], now)).toBe(true);
  });
  it("limite la surveillance à 48 h et n'attend pas de tour après une finale", () => {
    expect(awaitingNextKnockoutRound("cup", finished, [], now + 49 * 3600000)).toBe(false);
    expect(awaitingNextKnockoutRound("cup", [{ ...finished[0], phase: "Final" }], [], now)).toBe(false);
  });
  it("continue la recherche lorsque le tour suivant est partiellement publié", () => {
    const round = Array.from({ length: 8 }, (_, i) => ({ ...finished[0], home_club_id: `h${i}`, away_club_id: `a${i}` }));
    const future = Array.from({ length: 4 }, (_, i) => ({ competition_id: "cup", phase: "Quarter-finals", status: "scheduled", kickoff: "2026-12-07T18:00:00Z", home_club_id: `q${i}`, away_club_id: `r${i}` }));
    expect(awaitingNextKnockoutRound("cup", round, future.slice(0, 2), now)).toBe(true);
    expect(awaitingNextKnockoutRound("cup", round, future, now)).toBe(false);
  });
});
import { coachRefreshCandidate } from "@/lib/campaignRollover";

// La vraie route du cron competition-refresh, sur un faux Supabase. runJob est
// remplacé : on vérifie QUELS jobs seraient lancés, avec quelle saison.
const state = vi.hoisted(() => ({ db: null, runs: [], coachResult: null, detailResults: {}, advanceKey: null, lateKeys: [] }));
vi.mock("@/lib/supabaseAdmin", () => ({ getAdmin: () => state.db }));
vi.mock("@/lib/jobs", () => ({ runJob: async (key, ctx) => { state.runs.push({ key, competitionId: ctx.competitionId, season: ctx.season, resumeState: ctx.resumeState, globalScope: ctx.globalScope, requestLimit: ctx.requestLimit, clubBatchSize: ctx.clubBatchSize, optimizeEuropeanSquads: ctx.optimizeEuropeanSquads, europeBaselineAt: ctx.europeBaselineAt, incrementalEuropeanMain: ctx.incrementalEuropeanMain, europeChangedClubIds: ctx.europeChangedClubIds, deadline: ctx.deadline, startBefore: ctx.startBefore }); if (state.lateKeys.includes(key)) throw Object.assign(new Error("trop tard"), { code: "JOB_TOO_LATE" }); if (state.advanceKey === key) vi.setSystemTime(Date.now() + 36000); if (state.detailResults[key]) return state.detailResults[key]; return key === "football.squads" ? { complete: true } : key === "football.coaches" && state.coachResult ? state.coachResult : "ok"; } }));
const { GET } = await import("@/app/api/cron/competition-refresh/route");

const SECRET = "secret-de-test";
const NOW = new Date("2026-10-18T12:00:00Z").getTime();
const H = 3600000;
const comp = (id, name, scope, extra = {}) => ({ id, name, provider: "apifootball", external_id: id, public_visible: true, competition_scope: scope, ...extra });
const season = (id, competitionId, label, status = "active", extra = {}) => ({ id, competition_id: competitionId, label, import_status: status, public_active: status === "active", ...extra });
const planFor = (entries) => ({ version: 4, seasons: [{ label: "2024-2025", enabled: false }, { label: "2025-2026", enabled: true }, { label: "2026-2027", enabled: true }, { label: "2027-2028", role: "added", enabled: true }], competitions: entries });
const allow = (label, scope = "complete") => ({ enabled: true, seasons: { [label]: { enabled: true, scope } } });

function seed({ competitions, seasons, plan, matches = [], refreshState = {}, coachState, detailState, statsState, abroadLast }) {
  return createFakeSupabase({
    competitions, seasons, matches,
    site_settings: [{ id: 1, data: { football_import_plan: plan, football_competition_refresh_state: refreshState, ...(coachState ? { football_coach_refresh_state: coachState } : {}), ...(detailState ? { football_match_details_state: detailState } : {}), ...(statsState ? { football_competition_stats_state: statsState } : {}), ...(abroadLast ? { football_abroad_follow_last: abroadLast } : {}) } }],
  });
}
const PRO = comp("c-144", "Pro League", "belgique");
const U21 = comp("c-850", "UEFA U21 Qualification", "international");
const NL = comp("c-5", "UEFA Nations League", "international");
const baseSeasons = [season("s-pro", "c-144", "2026-2027"), season("s-u21-old", "c-850", "2025-2026", "ready"), season("s-u21", "c-850", "2027-2028"), season("s-nl", "c-5", "2026-2027")];
const basePlan = planFor({ "c-144": allow("2026-2027", "complete"), "c-850": { enabled: true, seasons: { "2025-2026": { enabled: true, scope: "base" }, "2027-2028": { enabled: true, scope: "base" } } }, "c-5": allow("2026-2027", "complete") });
const tick = async (dryRun = false) => (await GET(new Request(`http://localhost/api/cron/competition-refresh${dryRun ? "?dryRun=1" : ""}`, { headers: { authorization: `Bearer ${SECRET}` } }))).json();
const finished = (id, seasonId, competitionId, hoursAgo) => ({ id, season_id: seasonId, competition_id: competitionId, status: "finished", kickoff: new Date(NOW - hoursAgo * H).toISOString() });

beforeAll(() => { process.env.CRON_SECRET = SECRET; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterAll(() => { delete process.env.CRON_SECRET; vi.useRealTimers(); });
beforeEach(() => { vi.setSystemTime(NOW); state.runs = []; state.coachResult = null; state.detailResults = {}; state.advanceKey = null; state.lateKeys = []; });
// Imports et statistiques seulement (renouvellement et entraîneurs testés à part).
const PASS_KEYS = new Set(["football.campaign-rollover", "football.coaches", "football.lineups", "football.events", "football.abroad-follow"]);
const importRuns = () => state.runs.filter((r) => !PASS_KEYS.has(r.key));
const detailRuns = () => state.runs.filter((r) => r.key === "football.lineups" || r.key === "football.events").map((r) => [r.key, r.competitionId]);
const coachRuns = () => state.runs.filter((r) => r.key === "football.coaches");

describe("reprise européenne et preuve de passe complète", () => {
  const europa = comp("eu", "Europa League", "europe", { external_id: "3" });
  async function setup(detail) {
    state.db = seed({ competitions: [europa], seasons: [season("s-eu", "eu", "2026-2027")], plan: planFor({ eu: allow("2026-2027") }), matches: [finished("m1", "s-eu", "eu", 2)], statsState: { eu: { seasonId: "s-eu", clubIndex: 5, lastStatsAt: new Date(NOW - 10 * H).toISOString(), cycleStartedAt: new Date(NOW - 2 * H).toISOString(), seenFinishedIds: ["old"] } } });
    if (detail) await state.db.from("job_runs").insert({ job_key: "football.squads", status: "ok", target_key: "eu", params: { season: "2026-2027", clubId: null, pipelineRunId: null }, finished_at: new Date(NOW - 5 * H).toISOString(), detail });
    state.detailResults["football.squads"] = { complete: false, progress: { current: 8, total: 76 } };
    await tick();
    return state.runs.find((run) => run.key === "football.squads");
  }
  it("reprend la passe actuelle avec optimisation si une passe complète est prouvée", async () => {
    expect(await setup("Europa: clubs 76/76 · 9/12 appels")).toMatchObject({ optimizeEuropeanSquads: true, resumeState: { clubIndex: 5 } });
    expect(state.db.rows("site_settings")[0].data.football_competition_stats_state.eu).toMatchObject({ clubIndex: 8, scopeVersion: 1 });
  });
  it("garde la date de la passe exhaustive après une passe optimisée", async () => {
    await setup("Europa: clubs 76/76 · 9/12 appels");
    const baseline = new Date(NOW - 10 * H).toISOString();
    state.detailResults["football.squads"] = { complete: true, progress: { current: 76, total: 76 } };
    await tick();
    expect(state.db.rows("site_settings")[0].data.football_competition_stats_state.eu).toMatchObject({ baselineVersion: 1, europeBaselineAt: baseline });
    state.runs = [];
    await tick();
    expect(state.runs.find((run) => run.key === "football.squads")).toMatchObject({ optimizeEuropeanSquads: true, europeBaselineAt: baseline });
  });
  it("relance les deux clubs d'un score corrigé pendant un cycle sans retraiter un résultat identique", async () => {
    const m1 = { ...finished("m1", "s-eu", "eu", 96), home_club_id: "a", away_club_id: "b", home_score: 1, away_score: 0 };
    const m2 = { ...finished("m2", "s-eu", "eu", 72), home_club_id: "c", away_club_id: "d", home_score: 2, away_score: 1 };
    state.db = seed({ competitions: [europa], seasons: [season("s-eu", "eu", "2026-2027")],
      plan: planFor({ eu: allow("2026-2027") }), matches: [m1, m2] });
    state.detailResults["football.squads"] = { complete: false, progress: { current: 3, total: 76 } };
    await tick();
    await state.db.from("matches").update({ home_score: 3 }).eq("id", "m2");
    state.detailResults["football.squads"] = { complete: true, progress: { current: 76, total: 76 } };
    await tick();
    state.runs = [];
    vi.setSystemTime(NOW + 30 * 60000);
    await tick();
    expect(state.runs.find((run) => run.key === "football.squads")).toMatchObject({
      incrementalEuropeanMain: true, europeChangedClubIds: ["c", "d"],
    });
    state.runs = [];
    await tick();
    expect(state.runs.some((run) => run.key === "football.squads")).toBe(false);
  });
  it("garde la passe complète si la preuve est absente ou incomplète", async () => {
    expect((await setup("Europa: clubs 72/76")).optimizeEuropeanSquads).toBe(false);
    expect((await setup(null)).optimizeEuropeanSquads).toBe(false);
  });
});

describe("refreshTargets — règle pure", () => {
  it("statistiques internationales uniquement si la couverture joueurs est explicite", () => {
    const competitions = [
      comp("yes", "Qualifs U17", "international", { ext: { coverage: { players: true } } }),
      comp("no", "Sans couverture", "international", { ext: { coverage: { players: false } } }),
      comp("unknown", "Couverture inconnue", "international"),
    ];
    const seasons = competitions.map((item) => season(`s-${item.id}`, item.id, "2026-2027"));
    expect(refreshTargets(competitions, seasons).targets.map((item) => item.statsEligible)).toEqual([true, false, false]);
  });
  it("saison publique de chaque compétition (active, sinon la plus récente publiée)", () => {
    expect(refreshSeasonFor([season("a", "c", "2025-2026", "ready"), season("b", "c", "2027-2028", "ready")]).label).toBe("2027-2028");
    expect(refreshSeasonFor([season("a", "c", "2025-2026"), season("b", "c", "2027-2028", "ready")]).label).toBe("2025-2026");
    expect(refreshSeasonFor([season("a", "c", "2027-2028", "draft")])).toBeNull();
  });
  it("compétitions internationales incluses ; masquées, sans fournisseur ou sans saison publiée écartées", () => {
    const { targets, skipped } = refreshTargets([PRO, U21, comp("c-x", "Masquée", "europe", { public_visible: false }), comp("c-y", "Sans saison", "belgique"), { ...comp("c-z", "Manuelle", "belgique"), provider: null }], [...baseSeasons, season("s-x", "c-x", "2026-2027"), season("s-y", "c-y", "2026-2027", "draft")]);
    expect(targets.map((t) => [t.competition.id, t.season.label, t.statsEligible])).toEqual([["c-144", "2026-2027", true], ["c-850", "2027-2028", false]]);
    expect(skipped).toEqual([{ competition: "Sans saison", reason: "aucune saison publiée" }]);
  });
});

describe("cron competition-refresh — toutes les compétitions visibles", () => {
  it("ne resynchronise pas l'ancienne saison après une publication dans le même passage", async () => {
    state.db = seed({ competitions: [PRO], seasons: [baseSeasons[0]], plan: basePlan });
    state.detailResults["football.campaign-rollover"] = { meta: { status: "published", label: "2027-2028" }, detail: "publiée" };
    await tick();
    expect(state.runs.some((run) => run.key === "football.campaign-rollover")).toBe(true);
    expect(state.runs.some((run) => run.key === "football.sync" && run.competitionId === PRO.id)).toBe(false);
  });
  it("recherche le prochain tour après quatre heures pour les coupes belge, UEFA et FIFA", async () => {
    const cups = [comp("bel", "Coupe belge", "belgique"), comp("uefa", "Coupe UEFA", "europe"), comp("fifa", "Tournoi FIFA", "international")];
    const seasons = cups.map((c) => season(`s-${c.id}`, c.id, "2026-2027"));
    const plan = planFor(Object.fromEntries(cups.map((c) => [c.id, allow("2026-2027", "base")])));
    const matches = cups.map((c) => ({ ...finished(`m-${c.id}`, `s-${c.id}`, c.id, 12), phase: "Round of 16" }));
    const refreshState = Object.fromEntries(cups.map((c) => [c.id, new Date(NOW - 5 * H).toISOString()]));
    state.db = seed({ competitions: cups, seasons, plan, matches, refreshState });
    const picked = (await tick(true)).results.picked;
    expect(picked.map((item) => item.competition).sort()).toEqual(["Coupe UEFA", "Coupe belge", "Tournoi FIFA"].sort());
    expect(picked.every((item) => item.awaitingDraw)).toBe(true);
    expect(state.runs).toEqual([]);
  });
  it("rattrape les statistiques d'une sélection couverte après un match sans lancer ses entraîneurs", async () => {
    const covered = comp("c-u17", "Qualifs U17", "international", { ext: { coverage: { players: true } } });
    const seasons = [season("s-u17", "c-u17", "2026-2027")];
    const plan = planFor({ "c-u17": allow("2026-2027", "complete") });
    state.db = seed({ competitions: [covered], seasons, plan, matches: [finished("m-u17", "s-u17", "c-u17", 2)] });
    const body = await tick();
    expect(state.runs.filter((run) => run.key === "football.squads")).toEqual([expect.objectContaining({ competitionId: "c-u17", season: "2026-2027", requestLimit: 12, clubBatchSize: 1 })]);
    expect(state.runs.some((run) => run.key === "football.coaches")).toBe(false);
    expect(body.stats.advanced).toBe(1);
  });
  it("reprend la compétition internationale au participant enregistré", async () => {
    const covered = comp("c-u17", "Qualifs U17", "international", { ext: { coverage: { players: true } } });
    state.db = seed({ competitions: [covered], seasons: [season("s-u17", "c-u17", "2026-2027")], plan: planFor({ "c-u17": allow("2026-2027", "complete") }), matches: [finished("m-u17", "s-u17", "c-u17", 2)] });
    state.detailResults["football.squads"] = { complete: false, progress: { current: 1 } };
    await tick();
    state.runs = [];
    state.detailResults["football.squads"] = { complete: true };
    await tick();
    expect(state.runs.find((run) => run.key === "football.squads")).toMatchObject({ resumeState: { competitionIndex: 0, clubIndex: 1 }, clubBatchSize: 1 });
  });
  it("ne reprend pas le curseur d'une ancienne saison", async () => {
    const covered = comp("c-u17", "Qualifs U17", "international", { ext: { coverage: { players: true } } });
    state.db = seed({ competitions: [covered], seasons: [season("s-u17", "c-u17", "2026-2027")], plan: planFor({ "c-u17": allow("2026-2027") }), matches: [finished("m1", "s-u17", "c-u17", 2)], statsState: { "c-u17": { seasonId: "ancienne", clubIndex: 42, lastStatsAt: new Date(NOW).toISOString() } } });
    await tick();
    expect(state.runs.find((run) => run.key === "football.squads").resumeState.clubIndex).toBe(0);
    expect(state.db.rows("site_settings")[0].data.football_competition_stats_state["c-u17"].seasonId).toBe("s-u17");
  });
  it("un match ajouté pendant un cycle de plusieurs lots déclenche un nouveau cycle", async () => {
    const covered = comp("c-u17", "Qualifs U17", "international", { ext: { coverage: { players: true } } });
    state.db = seed({ competitions: [covered], seasons: [season("s-u17", "c-u17", "2026-2027")], plan: planFor({ "c-u17": allow("2026-2027") }), matches: [finished("m1", "s-u17", "c-u17", 2)], statsState: { "c-u17": { seasonId: "s-u17", clubIndex: 1, cycleStartedAt: new Date(NOW - 3 * H).toISOString() } } });
    await tick();
    expect(state.db.rows("site_settings")[0].data.football_competition_stats_state["c-u17"].lastStatsAt).toBe(new Date(NOW - 3 * H).toISOString());
    state.runs = [];
    await tick();
    expect(state.runs.find((run) => run.key === "football.squads").resumeState.clubIndex).toBe(0);
  });
  it("détecte une fin de match après son coup d'envoi et ne répète pas le cycle", async () => {
    const m = { ...finished("m1", "s-pro", "c-144", 2), status: "live" };
    state.db = seed({ competitions: [PRO], seasons: [baseSeasons[0]], plan: basePlan, matches: [m], statsState: { "c-144": { seasonId: "s-pro", clubIndex: 0, lastStatsAt: new Date(NOW - H).toISOString(), seenFinishedIds: [] } } });
    await tick();
    expect(state.runs.some((run) => run.key === "football.squads")).toBe(false);
    await state.db.from("matches").update({ status: "finished" }).eq("id", "m1");
    state.runs = [];
    await tick();
    expect(state.runs.filter((run) => run.key === "football.squads")).toHaveLength(1);
    expect(state.db.rows("site_settings")[0].data.football_competition_stats_state["c-144"].seenFinishedIds).toEqual(["m1"]);
    state.runs = [];
    await tick();
    expect(state.runs.some((run) => run.key === "football.squads")).toBe(false);
  });
  it("conserve le snapshot du premier lot si un match termine pendant le cycle", async () => {
    const matches = [finished("m1", "s-pro", "c-144", 5), { ...finished("m2", "s-pro", "c-144", 2), status: "live" }];
    state.db = seed({ competitions: [PRO], seasons: [baseSeasons[0]], plan: basePlan, matches });
    state.detailResults["football.squads"] = { complete: false, progress: { current: 1 } };
    await tick();
    await state.db.from("matches").update({ status: "finished" }).eq("id", "m2");
    state.detailResults["football.squads"] = { complete: true };
    await tick();
    expect(state.db.rows("site_settings")[0].data.football_competition_stats_state["c-144"].seenFinishedIds).toEqual(["m1"]);
    state.runs = [];
    await tick();
    expect(state.runs.find((run) => run.key === "football.squads").resumeState.clubIndex).toBe(0);
  });
  it("chaque compétition synchronisée sur SA saison publique, pas l'année du calendrier", async () => {
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan });
    const body = await tick();
    expect(body.ok).toBe(true);
    expect(state.runs.filter((r) => r.key === "football.sync").map((r) => [r.competitionId, r.season]).sort()).toEqual([["c-144", "2026-2027"], ["c-5", "2026-2027"], ["c-850", "2027-2028"]]);
  });

  it("compétition non autorisée par le plan pour sa saison : écartée avant tout lancement", async () => {
    const plan = planFor({ "c-144": allow("2026-2027"), "c-850": { enabled: true, seasons: { "2025-2026": { enabled: true, scope: "base" } } }, "c-5": { enabled: false, seasons: {} } });
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan });
    const body = await tick();
    expect(importRuns().map((r) => r.competitionId)).toEqual(["c-144"]);
    expect(body.excluded.map((e) => e.competition).sort()).toEqual(["UEFA Nations League", "UEFA U21 Qualification"]);
  });

  it("statistiques joueurs : compétitions de clubs seulement, et seulement si le plan l'autorise", async () => {
    const matches = [finished("m1", "s-pro", "c-144", 30), finished("m2", "s-u21", "c-850", 30), finished("m3", "s-nl", "c-5", 30)];
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan, matches });
    await tick();
    expect(state.runs.filter((r) => r.key === "football.squads").map((r) => [r.competitionId, r.season])).toEqual([["c-144", "2026-2027"]]);
  });

  it("statistiques : saison publique du club, même si elle diffère du calendrier", async () => {
    const plan = planFor({ "c-144": allow("2025-2026", "complete") });
    state.db = seed({ competitions: [PRO], seasons: [season("s-pro-old", "c-144", "2025-2026", "ready")], plan, matches: [finished("m1", "s-pro-old", "c-144", 30)] });
    await tick();
    expect(importRuns().map((r) => [r.key, r.season])).toEqual([["football.sync", "2025-2026"], ["football.squads", "2025-2026"]]);
  });

  it("club au niveau « Archive résultats » : pas de passage statistiques", async () => {
    const plan = planFor({ "c-144": allow("2026-2027", "base") });
    state.db = seed({ competitions: [PRO], seasons: [baseSeasons[0]], plan, matches: [finished("m1", "s-pro", "c-144", 30)] });
    await tick();
    expect(importRuns().map((r) => r.key)).toEqual(["football.sync"]);
  });

  it("fenêtre de match : seuls les matchs de la saison rafraîchie comptent", async () => {
    // Match imminent dans une ANCIENNE saison U21 : ne doit pas déclencher la fenêtre courte.
    const matches = [{ id: "old", season_id: "s-u21-old", competition_id: "c-850", status: "scheduled", kickoff: new Date(NOW + 2 * H).toISOString() }];
    const refreshState = { "c-850": new Date(NOW - 8 * H).toISOString(), "c-144": new Date(NOW - 1 * H).toISOString(), "c-5": new Date(NOW - 1 * H).toISOString() };
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan, matches, refreshState });
    const body = await tick(true);
    expect(body.results.picked).toEqual([]); // 8 h < repos de 20 h, et pas de fenêtre active pour 2027-2028
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan, matches: [{ ...matches[0], season_id: "s-u21" }], refreshState });
    expect((await tick(true)).results.picked.map((p) => [p.competition, p.season, p.windowActive])).toEqual([["UEFA U21 Qualification", "2027-2028", true]]);
  });

  it("sans saison publiée, la surveillance des nouvelles campagnes reste active", async () => {
    state.db = seed({ competitions: [U21], seasons: [season("s-u21", "c-850", "2027-2028", "draft")], plan: basePlan });
    const body = await tick();
    expect(body.ok).toBe(true);
    expect(state.runs.some((run) => run.key === "football.campaign-rollover" && run.competitionId === "c-850")).toBe(true);
    expect(state.runs.some((run) => run.key === "football.sync")).toBe(false);
  });

  it("mode simulation : saisons retenues exposées, aucun job lancé", async () => {
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan });
    const body = await tick(true);
    expect(body.seasons).toEqual({ "Pro League": "2026-2027", "UEFA U21 Qualification": "2027-2028", "UEFA Nations League": "2026-2027" });
    expect(state.runs).toEqual([]);
  });

  it("état de rafraîchissement enregistré après un passage réussi", async () => {
    state.db = seed({ competitions: [U21], seasons: baseSeasons.filter((s) => s.competition_id === "c-850"), plan: basePlan });
    await tick();
    expect(state.db.rows("site_settings")[0].data.football_competition_refresh_state["c-850"]).toBe(new Date(NOW).toISOString());
    expect(state.db.rows("site_settings")[0].data.football_import_plan).toEqual(basePlan); // le reste des réglages est conservé
  });
});

describe("cron competition-refresh — entraîneurs chaque semaine", () => {
  it("échec : conserver le dernier lot, temporiser 24 h puis reprendre", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, coachState: { "c-144": { checkedAt: new Date(NOW - 8 * 24 * H).toISOString(), clubIndex: 4 } } });
    state.detailResults["football.coaches"] = Promise.reject(new Error("quota épuisé"));
    state.detailResults["football.coaches"].catch(() => {});
    await tick();
    const saved = state.db.rows("site_settings")[0].data.football_coach_refresh_state["c-144"];
    expect(saved).toMatchObject({ clubIndex: 4, failedAt: new Date(NOW).toISOString(), error: "quota épuisé" });
    expect(coachRefreshCandidate(["c-144"], { "c-144": saved }, NOW + 23 * H)).toBeNull();
    expect(coachRefreshCandidate(["c-144"], { "c-144": saved }, NOW + 24 * H)).toBe("c-144");
    state.detailResults = {}; state.runs = [];
    vi.setSystemTime(NOW + 24 * H);
    await tick();
    expect(coachRuns()[0].resumeState.clubIndex).toBe(4);
    expect(state.db.rows("site_settings")[0].data.football_coach_refresh_state["c-144"]).toMatchObject({ clubIndex: 0, checkedAt: new Date(NOW + 24 * H).toISOString() });
    vi.setSystemTime(NOW);
  });
  it("anciennes erreurs : retry après 24 h ; une compétition en attente ne bloque pas les autres", () => {
    const old = { error: "quota", checkedAt: new Date(NOW - 25 * H).toISOString(), clubIndex: 0 };
    const recent = { error: "quota", failedAt: new Date(NOW - H).toISOString(), clubIndex: 4 };
    expect(coachRefreshCandidate(["old"], { old }, NOW)).toBe("old");
    expect(coachRefreshCandidate(["recent", "other"], { recent }, NOW)).toBe("other");
  });
  // Constat du 27/10/2026 : « N. Hayen » restait l'entraîneur de Club Brugge,
  // les entraîneurs n'étant mis à jour que par un job manuel.
  it("compétition de clubs autorisée : entraîneurs vérifiés, date enregistrée ; sélections jamais", async () => {
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan });
    await tick();
    expect(coachRuns().map((r) => [r.competitionId, r.season, r.resumeState.clubIndex])).toEqual([["c-144", "2026-2027", 0]]);
    expect(state.db.rows("site_settings")[0].data.football_coach_refresh_state["c-144"]).toMatchObject({ checkedAt: new Date(NOW).toISOString(), clubIndex: 0 });
    // Pro League à jour : les compétitions de sélections ne prennent jamais le relais.
    state.runs = [];
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan, coachState: { "c-144": { checkedAt: new Date(NOW - H).toISOString(), clubIndex: 0 }, "c-850": { checkedAt: new Date(NOW - H).toISOString(), clubIndex: 0 } } });
    await tick();
    expect(coachRuns()).toEqual([]);
  });
  it("vérifiés il y a moins de 7 jours : pas de nouvel appel ; 7 jours passés : nouvelle vérification", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, coachState: { "c-144": { checkedAt: new Date(NOW - 6 * 24 * H).toISOString(), clubIndex: 0 } } });
    await tick();
    expect(coachRuns()).toEqual([]);
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, coachState: { "c-144": { checkedAt: new Date(NOW - 7 * 24 * H).toISOString(), clubIndex: 0 } } });
    await tick();
    expect(coachRuns()).toHaveLength(1);
  });
  it("lot partiel : reprise au club suivant au passage suivant, même avant la semaine", async () => {
    state.coachResult = { complete: false, progress: { current: 4, total: 16 }, detail: "4/16" };
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, coachState: { "c-144": { checkedAt: new Date(NOW - 2 * 24 * H).toISOString(), clubIndex: 0 } } });
    await tick();
    expect(coachRuns()).toEqual([]);
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, coachState: { "c-144": { checkedAt: new Date(NOW - 8 * 24 * H).toISOString(), clubIndex: 0 } } });
    await tick();
    const saved = state.db.rows("site_settings")[0].data.football_coach_refresh_state["c-144"];
    expect(saved.clubIndex).toBe(4);
    state.runs = []; state.coachResult = null;
    await tick();
    expect(coachRuns().map((r) => r.resumeState.clubIndex)).toEqual([4]);
    expect(state.db.rows("site_settings")[0].data.football_coach_refresh_state["c-144"]).toMatchObject({ clubIndex: 0, checkedAt: new Date(NOW).toISOString() });
  });
});

describe("cron competition-refresh — détails après match", () => {
  // Constat du 27/10/2026 : aucun match d'octobre n'avait ses compositions,
  // statistiques ni notes — ces jobs n'étaient lancés qu'à la main.
  it("compétitions autorisées au niveau « Saison complète » seulement ; compositions puis faits", async () => {
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan });
    await tick();
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"], ["football.lineups", "c-5"], ["football.events", "c-5"]]);
    const saved = state.db.rows("site_settings")[0].data.football_match_details_state;
    expect(saved["c-144"]).toMatchObject({ doneAt: new Date(NOW).toISOString() });
    expect(saved["c-850"]).toBeUndefined(); // U21 en « Archive résultats » : jamais de détails
  });
  it("à jour : pas de nouvel appel tant qu'aucun nouveau match n'est terminé", async () => {
    const detailState = { "c-144": { seasonId: "s-pro", relinkVersion: 2, seenFinishedIds: ["m1"], doneAt: new Date(NOW - 2 * H).toISOString() }, "c-5": { seasonId: "s-nl", relinkVersion: 2, seenFinishedIds: [], doneAt: new Date(NOW - 2 * H).toISOString() } };
    state.db = seed({ competitions: [PRO, NL], seasons: baseSeasons, plan: basePlan, detailState, matches: [finished("m1", "s-pro", "c-144", 5)] });
    await tick();
    expect(detailRuns()).toEqual([]);
    state.db = seed({ competitions: [PRO, NL], seasons: baseSeasons, plan: basePlan, detailState, matches: [finished("m2", "s-pro", "c-144", 1)] });
    await tick();
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"]]);
  });
  it("réexamine une fois les liens des matchs déjà marqués complets", async () => {
    const detailState = { "c-144": { seasonId: "s-pro", doneAt: new Date(NOW - 2 * H).toISOString() } };
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, detailState, matches: [finished("m1", "s-pro", "c-144", 5)] });
    await tick();
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"]]);
    expect(state.db.rows("site_settings")[0].data.football_match_details_state["c-144"].relinkVersion).toBe(2);
    state.runs = [];
    await tick();
    expect(detailRuns()).toEqual([]);
  });
  it("rattrape les détails d'un match terminé après le dernier passage", async () => {
    const detailState = { "c-144": { seasonId: "s-pro", relinkVersion: 2, seenFinishedIds: [], doneAt: new Date(NOW - H).toISOString() } };
    const match = { ...finished("m1", "s-pro", "c-144", 2), status: "live" };
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, detailState, matches: [match] });
    await tick();
    expect(detailRuns()).toEqual([]);
    await state.db.from("matches").update({ status: "finished" }).eq("id", "m1");
    state.runs = [];
    await tick();
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"]]);
    expect(state.db.rows("site_settings")[0].data.football_match_details_state["c-144"].seenFinishedIds).toEqual(["m1"]);
  });
  it("un ancien checkpoint ne bloque pas les détails de la nouvelle saison", async () => {
    const detailState = { "c-144": { seasonId: "ancienne-saison", doneAt: new Date(NOW - H).toISOString() } };
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, detailState, matches: [finished("m1", "s-pro", "c-144", 5)] });
    await tick();
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"]]);
    expect(state.db.rows("site_settings")[0].data.football_match_details_state["c-144"].seasonId).toBe("s-pro");
  });
  it("matchs restants : la compétition repasse en fin de file, au plus 6 lots par passage", async () => {
    state.detailResults["football.lineups"] = { complete: false, detail: "1 match(s) restant(s)" };
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan });
    await tick();
    expect(detailRuns().filter(([key]) => key === "football.lineups")).toHaveLength(6);
    const saved = state.db.rows("site_settings")[0].data.football_match_details_state["c-144"];
    expect(saved).toMatchObject({ attemptAt: new Date(NOW).toISOString(), doneAt: null });
  });
  it("diffère une feuille fournisseur sans retarder les nouveaux matchs terminés", async () => {
    const retryAfter = new Date(NOW + 24 * H).toISOString();
    state.detailResults["football.lineups"] = { complete: false, meta: { retryAfter } };
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, matches: [finished("m1", "s-pro", "c-144", 5)] });
    await tick();
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"]]);
    expect(state.db.rows("site_settings")[0].data.football_match_details_state["c-144"]).toMatchObject({ retryAfter, cycleFinishedIds: ["m1"] });
    state.runs = [];
    await tick();
    expect(detailRuns()).toEqual([]);
    await state.db.from("matches").insert(finished("m2", "s-pro", "c-144", 1));
    await tick();
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"]]);
  });
  it("erreur : notée, pas de boucle sur la même compétition dans le passage", async () => {
    vi.stubEnv("APIFOOTBALL_KEY", "secret-fictif-api");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    state.detailResults["football.lineups"] = Promise.reject(new Error('API indisponible : secret-fictif-api {"token":"autre-secret"} https://utilisateur:motdepasse@exemple.test'));
    state.detailResults["football.lineups"].catch(() => {});
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan });
    try {
      const body = await tick();
      expect(detailRuns().filter(([key]) => key === "football.lineups")).toHaveLength(1);
      const safe = 'API indisponible : [masqué] {"token":"[masqué]"} https://[masqué]@exemple.test';
      expect(body.details).toEqual([{ competition: "Pro League", ok: false, error: safe }]);
      expect(logged).toHaveBeenCalledWith("[competition-refresh] détails en échec", { competition: "Pro League", stage: "compositions", error: safe });
    } finally { logged.mockRestore(); vi.unstubAllEnvs(); }
  });
});

describe("cron competition-refresh — passage dédié aux détails (?pass=details)", () => {
  // Constat du 28/10/2026 : un match détaillé par passage, ≈ 3 par heure, retard jamais résorbé.
  const detailsTick = async () => (await GET(new Request("http://localhost/api/cron/competition-refresh?pass=details", { headers: { authorization: `Bearer ${SECRET}` } }))).json();
  const settingsData = () => state.db.rows("site_settings")[0].data;
  it("détails seulement : ni résultats, ni statistiques, ni renouvellement, ni Belges à l'étranger, ni entraîneurs", async () => {
    state.db = seed({ competitions: [PRO, U21, NL], seasons: baseSeasons, plan: basePlan, matches: [finished("m1", "s-pro", "c-144", 3)] }); // statistiques dues
    const body = await detailsTick();
    expect(new Set(state.runs.map((run) => run.key))).toEqual(new Set(["football.lineups", "football.events"]));
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"], ["football.lineups", "c-5"], ["football.events", "c-5"]]);
    expect(body).toMatchObject({ ok: true, pass: "details", steps: 2, failed: 0 });
    expect(settingsData().football_match_details_last).toMatchObject({ at: new Date(NOW).toISOString(), steps: 2, failed: 0 });
    expect(settingsData().football_competition_refresh_state).toEqual({}); // résultats non touchés
    // Durées par lot dans la trace : compositions et faits séparés.
    expect(settingsData().football_match_details_last.timings).toEqual([
      { competition: "Pro League", lineupsMs: expect.any(Number), eventsMs: expect.any(Number) },
      { competition: "UEFA Nations League", lineupsMs: expect.any(Number), eventsMs: expect.any(Number) },
    ]);
    expect(settingsData().football_match_details_last.startMs).toEqual(expect.any(Number));
  });
  it("pilote activé : réservation privée puis un calcul dans le passage dédié, jamais dans le principal ni dry-run", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan });
    settingsData().football_final_match_queue_enabled = true;
    settingsData().football_final_match_queue_pilot_until = new Date(NOW + 24 * H).toISOString();
    const original = state.db.rpc.bind(state.db);
    const reserve = vi.fn(() => ({ abortSignal: async () => ({ data: { status: "reserved", ticket: "private", remaining: 3 } }) }));
    const queue = vi.fn(() => ({ abortSignal: async () => ({ data: { status: "processed", changed: 4 } }) }));
    state.db.rpc = (name, ...args) => name === "reserve_final_match_season_pilot" ? reserve() : name === "drain_final_match_season_pilot" ? queue() : original(name, ...args);
    await tick(true);
    await tick();
    expect(queue).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
    const body = await detailsTick();
    expect(queue).toHaveBeenCalledTimes(1);
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(body.projection).toEqual({ status: "processed", changed: 4, remaining: 3 });
    expect(settingsData().football_match_details_last.projection).toEqual(body.projection);
    expect(settingsData().football_match_details_last.projectionPilot.outcomes).toEqual([expect.objectContaining({ status: "processed", remaining: 3, changed: 4, elapsedMs: expect.any(Number) })]);
  });
  it("échec de la projection : les détails continuent", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan });
    settingsData().football_final_match_queue_enabled = true;
    settingsData().football_final_match_queue_pilot_until = new Date(NOW + 24 * H).toISOString();
    const original = state.db.rpc.bind(state.db);
    state.db.rpc = (name, ...args) => name === "reserve_final_match_season_pilot" ? { abortSignal: async () => { throw new Error("indisponible"); } } : original(name, ...args);
    const body = await detailsTick();
    expect(body).toMatchObject({ ok: true, failed: 0, projection: { status: "error" } });
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"]]);
    const next = await detailsTick();
    expect(next.projection).toBeUndefined();
    expect(settingsData().football_match_details_last.projectionPilot.status).toBe("error");
    expect(settingsData().football_match_details_last.projectionPilot.outcomes).toEqual([expect.objectContaining({ status: "error", elapsedMs: expect.any(Number) })]);
  });
  it("jusqu'à 12 lots par passage dédié (6 au passage principal)", async () => {
    state.detailResults["football.lineups"] = { complete: false, detail: "1 match(s) restant(s)" };
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan });
    await detailsTick();
    expect(detailRuns().filter(([key]) => key === "football.lineups")).toHaveLength(12);
  });
  it("passage dédié récent (< 45 min) : le passage principal lui laisse les détails ; sinon il les reprend", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan });
    settingsData().football_match_details_last = { at: new Date(NOW - 30 * 60000).toISOString() };
    const body = await tick();
    expect(detailRuns()).toEqual([]);
    expect(state.runs.map((run) => run.key)).toContain("football.abroad-follow");
    expect(body.details).toEqual([]);
    state.runs = [];
    settingsData().football_match_details_last = { at: new Date(NOW - 50 * 60000).toISOString() };
    await tick();
    expect(detailRuns()).toEqual([["football.lineups", "c-144"], ["football.events", "c-144"]]);
  });
  it("échec de tous les lots : 500, trace enregistrée", async () => {
    state.detailResults["football.lineups"] = Promise.reject(new Error("API indisponible"));
    state.detailResults["football.lineups"].catch(() => {});
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan });
    const response = await GET(new Request("http://localhost/api/cron/competition-refresh?pass=details", { headers: { authorization: `Bearer ${SECRET}` } }));
    expect(response.status).toBe(500);
    expect(settingsData().football_match_details_last).toMatchObject({ steps: 1, failed: 1 });
  });
});

describe("cron competition-refresh — suivi des Belges à l'étranger", () => {
  it("réserve un lot aux statistiques repoussées sans perdre le suivi étranger", async () => {
    state.db = seed({ competitions: [PRO], seasons: [baseSeasons[0]], plan: basePlan, matches: [finished("m1", "s-pro", PRO.id, 1)], abroadLast: { skipped: "temps du passage épuisé" } });
    state.advanceKey = "football.abroad-follow";
    await tick();
    expect(state.db.rows("site_settings")[0].data.football_competition_stats_last).toMatchObject({ due: 1, attempted: 0 });
    state.runs = []; state.advanceKey = null; vi.setSystemTime(NOW + 30 * 60000);
    await tick();
    const keys = state.runs.map((run) => run.key);
    expect(keys).toContain("football.squads");
    expect(keys.indexOf("football.squads")).toBeLessThan(keys.indexOf("football.abroad-follow"));
    expect(state.db.rows("site_settings")[0].data.football_competition_stats_last).toMatchObject({ attempted: 1, advanced: 1 });
  });
  it("ne donne pas la priorité aux statistiques sur un match en direct", async () => {
    const live = { ...finished("live", "s-pro", PRO.id, 1), status: "live" };
    state.db = seed({ competitions: [PRO], seasons: [baseSeasons[0]], plan: basePlan, matches: [finished("m1", "s-pro", PRO.id, 2), live] });
    state.db.rows("site_settings")[0].data.football_competition_stats_last = { due: 1, attempted: 0 };
    await tick();
    const keys = state.runs.map((run) => run.key);
    expect(keys.indexOf("football.sync")).toBeLessThan(keys.indexOf("football.squads"));
  });
  it("après deux reports, avance un lot de statistiques entre le direct et les tâches de fond", async () => {
    const settingsData = () => state.db.rows("site_settings")[0].data;
    const europa = comp("eu", "Europa League", "europe", { external_id: "3" });
    const live = { ...finished("live", "s-pro", PRO.id, 1), status: "live" };
    state.db = seed({
      competitions: [PRO, europa],
      seasons: [baseSeasons[0], season("s-eu", europa.id, "2026-2027")],
      plan: planFor({ [PRO.id]: allow("2026-2027"), eu: allow("2026-2027") }),
      matches: [live, finished("m1", "s-pro", PRO.id, 2), finished("m2", "s-eu", "eu", 2)],
      abroadLast: { skipped: "temps du passage épuisé" },
    });
    settingsData().football_competition_stats_last = { due: 2, attempted: 0 };
    state.advanceKey = "football.abroad-follow";
    await tick();
    expect(settingsData().football_competition_stats_last).toMatchObject({ attempted: 0, deferredStreak: 2 });
    state.runs = [];
    state.advanceKey = null;
    vi.setSystemTime(NOW + 30 * 60000);
    settingsData().football_competition_refresh_state = {};
    settingsData().football_abroad_follow_last = { skipped: "temps du passage épuisé" };
    await tick();
    expect(importRuns().map((run) => [run.key, run.competitionId])).toEqual([
      ["football.sync", PRO.id],
      ["football.squads", PRO.id],
      ["football.sync", europa.id],
    ]);
    expect(state.runs.findIndex((run) => run.key === "football.squads")).toBeLessThan(state.runs.findIndex((run) => run.key === "football.abroad-follow"));
    expect(settingsData().football_competition_stats_last).toMatchObject({ attempted: 1, advanced: 1, deferredStreak: 0 });
  });
  it("lancé après les détails et avant les entraîneurs, périmètre global, 20 appels, échéance à 48 s", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan });
    await tick();
    const abroad = state.runs.filter((run) => run.key === "football.abroad-follow");
    expect(abroad).toEqual([expect.objectContaining({ globalScope: true, requestLimit: 20, deadline: NOW + 48000 })]);
    const keys = state.runs.map((run) => run.key);
    expect(keys.indexOf("football.abroad-follow")).toBeGreaterThan(keys.lastIndexOf("football.events"));
    expect(keys.indexOf("football.abroad-follow")).toBeLessThan(keys.indexOf("football.coaches"));
    expect(state.db.rows("site_settings")[0].data.football_abroad_follow_last).toMatchObject({ ok: true });
  });
  it("contrôles trop lents : rien n'est marqué en échec, tout est repris au passage suivant", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, matches: [finished("m1", "s-pro", PRO.id, 1)] });
    state.lateKeys = ["football.sync", "football.squads", "football.abroad-follow", "football.coaches", "football.campaign-rollover"];
    const response = await tick();
    expect(response).toMatchObject({ ok: true, log: [], abroad: { ok: false, skipped: "temps du passage épuisé" } });
    const saved = state.db.rows("site_settings")[0].data;
    expect(saved.football_coach_refresh_state?.[PRO.id]?.failedAt).toBeUndefined();
    expect(saved.football_campaign_rollover_state?.[PRO.id]).toBeUndefined();
    expect(saved.football_competition_refresh_state?.[PRO.id]).toBeUndefined();
    expect(saved.football_competition_stats_last).toMatchObject({ due: 1, attempted: 0, deferredStreak: 1 });
    const limits = Object.fromEntries(state.runs.map((run) => [run.key, run.startBefore - NOW]));
    expect(limits).toMatchObject({ "football.sync": 40000, "football.squads": 40000, "football.abroad-follow": 36000 });
    state.lateKeys = []; state.runs = []; vi.setSystemTime(NOW + 30 * 60000);
    await tick();
    expect(state.runs.map((run) => run.key)).toEqual(expect.arrayContaining(["football.squads", "football.abroad-follow", "football.sync"]));
  });
  it("après un saut par manque de temps, le suivi passe avant les résultats et n'est lancé qu'une fois", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, abroadLast: { skipped: "temps du passage épuisé" } });
    await tick();
    const keys = state.runs.map((run) => run.key);
    expect(keys.filter((key) => key === "football.abroad-follow")).toHaveLength(1);
    expect(keys).toContain("football.sync");
    expect(keys.indexOf("football.abroad-follow")).toBeLessThan(keys.indexOf("football.sync"));
    expect(state.db.rows("site_settings")[0].data.football_abroad_follow_last).toMatchObject({ ok: true });
  });
  it("un match en direct conserve la priorité même après un saut", async () => {
    const liveMatch = { ...finished("live", "s-pro", "c-144", 1), status: "live" };
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, matches: [liveMatch], abroadLast: { skipped: "temps du passage épuisé" } });
    await tick();
    const keys = state.runs.map((run) => run.key);
    expect(keys).toEqual(expect.arrayContaining(["football.sync", "football.abroad-follow"]));
    expect(keys.indexOf("football.sync")).toBeLessThan(keys.indexOf("football.abroad-follow"));
  });
  it("si le suivi consomme le temps du passage prioritaire, les résultats reprennent au suivant", async () => {
    state.db = seed({ competitions: [PRO], seasons: baseSeasons, plan: basePlan, abroadLast: { skipped: "temps du passage épuisé" } });
    state.advanceKey = "football.abroad-follow";
    await tick();
    expect(state.runs.some((run) => run.key === "football.sync")).toBe(false);
    expect(state.db.rows("site_settings")[0].data.football_abroad_follow_last.ok).toBe(true);
    state.advanceKey = null; state.runs = [];
    await tick();
    expect(state.runs.some((run) => run.key === "football.sync")).toBe(true);
  });
});

