import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runExtraDivisionHistory } from "@/lib/extraDivisionHistory";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const NOW = Date.parse("2026-12-02T08:00:00Z");
const setup = (quota = 7000) => createFakeSupabase({
  site_settings: [{ id: 1, data: {} }],
  competitions: [
    { id: "cl", name: "Ligue des champions", provider: "apifootball", external_id: "2", public_visible: true },
    { id: "d2", name: "Challenger Pro League", provider: "apifootball", external_id: "145", public_visible: true },
  ],
  seasons: [
    { id: "s1", competition_id: "cl", label: "2026-2027", public_active: true, import_status: "active" },
    { id: "s2", competition_id: "d2", label: "2026-2027", public_active: true, import_status: "active" },
  ],
  job_runs: [{ id: "q", quota_remaining: quota, finished_at: new Date(NOW).toISOString() }],
});

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); });

describe("historiques automatiques des deux compétitions", () => {
  it("termine le cycle C1 avant de relancer un effectif déjà relevé", async () => {
    const db = setup(), data = db.rows("site_settings")[0].data;
    data.football_challenger_history_enabled = false;
    data.football_champions_history_last = { season: "2026-2027", at: new Date(NOW - 120000).toISOString(), lastAction: "history", historyDone: false, roster: { completedAt: new Date(NOW - 8 * 86400000).toISOString() }, historyPage: { after: "p-099", checked: 100 } };
    const job = vi.fn(async () => ({ complete: false, progress: { current: 101, total: 500 }, meta: {}, requests: 1 }));
    await runExtraDivisionHistory(db, job, NOW);
    expect(job).toHaveBeenCalledWith("football.division-history", expect.objectContaining({ competitionId: "cl", deadline: NOW + 40000, historyPage: { after: "p-099", checked: 100 } }));
    expect(data.football_champions_history_last.roster.completedAt).toBeTruthy();
  });
  it("alterne les compétitions et garde un état d'effectif distinct", async () => {
    const db = setup();
    const job = vi.fn(async () => ({ complete: false, progress: { current: 1, total: 36 }, detail: "1/36 clubs", requests: 4 }));
    await runExtraDivisionHistory(db, job, NOW);
    await runExtraDivisionHistory(db, job, NOW + 1000);
    expect(job.mock.calls.map(([key, ctx]) => [key, ctx.competitionId])).toEqual([["football.squads", "cl"], ["football.squads", "d2"]]);
    const state = db.rows("site_settings")[0].data;
    expect(state.football_champions_history_last.roster.clubIndex).toBe(1);
    expect(state.football_challenger_history_last.roster.clubIndex).toBe(1);
  });
  it("ne lance pas de lot si la dernière mesure de quota est basse", async () => {
    const db = setup(1200);
    const job = vi.fn();
    const result = await runExtraDivisionHistory(db, job, NOW);
    expect(result).toMatchObject({ deferred: true, complete: false });
    expect(job).not.toHaveBeenCalled();
  });
  it("reporte les historiques dans la fenêtre du direct sans perdre leur progression", async () => {
    const db = setup();
    db.rows("competitions")[0].live_enabled = true;
    db.rows("matches").push({ id: "live", competition_id: "cl", status: "scheduled", kickoff: new Date(NOW + 10 * 60000).toISOString() });
    db.rows("site_settings")[0].data.football_champions_history_last = { season: "2026-2027", historyPage: { after: "p-099", checked: 100 } };
    const job = vi.fn();
    const result = await runExtraDivisionHistory(db, job, NOW);
    expect(result).toMatchObject({ deferred: true, ok: true, historyPage: { after: "p-099", checked: 100 } });
    expect(result.detail).toContain("priorité aux matchs");
    expect(job).not.toHaveBeenCalled();
    expect(db.rows("site_settings")[0].data.football_history_scheduler_lock).toBeNull();
  });
  it("ne bloque pas les historiques pour un match terminé ou une compétition sans direct", async () => {
    const db = setup();
    db.rows("competitions")[0].live_enabled = true;
    db.rows("matches").push({ id: "ended", competition_id: "cl", status: "finished", kickoff: new Date(NOW).toISOString() }, { id: "other", competition_id: "d2", status: "live", kickoff: new Date(NOW).toISOString() });
    const job = vi.fn(async () => ({ complete: false, progress: { current: 1, total: 36 }, detail: "1/36 clubs", requests: 4 }));
    await runExtraDivisionHistory(db, job, NOW);
    expect(job).toHaveBeenCalledOnce();
  });
  it("respecte la fenêtre personnalisée du direct", async () => {
    const db = setup();
    db.rows("competitions")[0].live_enabled = true;
    db.rows("site_settings")[0].data.football_live_strategy = { window_before_minutes: 30, window_after_minutes: 180 };
    db.rows("matches").push({ id: "soon", competition_id: "cl", status: "scheduled", kickoff: new Date(NOW + 25 * 60000).toISOString() });
    const job = vi.fn();
    expect(await runExtraDivisionHistory(db, job, NOW)).toMatchObject({ deferred: true });
    expect(job).not.toHaveBeenCalled();
  });
  it("reporte aussi pendant un match en direct déjà commencé", async () => {
    const db = setup();
    db.rows("competitions")[1].live_enabled = true;
    db.rows("matches").push({ id: "live", competition_id: "d2", status: "live", kickoff: new Date(NOW - 90 * 60000).toISOString() });
    const job = vi.fn();
    expect(await runExtraDivisionHistory(db, job, NOW)).toMatchObject({ deferred: true });
    expect(job).not.toHaveBeenCalled();
  });
  it("reprend la page d'historique et préserve le curseur", async () => {
    const db = setup();
    db.rows("site_settings")[0].data.football_champions_history_last = { season: "2026-2027", at: new Date(NOW - 30 * 60000).toISOString(), lastAction: "squads", roster: { clubIndex: 1 }, historyPage: { after: "p-099", checked: 100 } };
    db.rows("site_settings")[0].data.football_challenger_history_enabled = false;
    const job = vi.fn(async () => ({ complete: false, progress: { current: 200, total: 500 }, meta: { historyPage: { after: "p-199", checked: 200 } }, detail: "200/500", requests: 2 }));
    await runExtraDivisionHistory(db, job, NOW);
    expect(job.mock.calls[0][1].historyPage).toEqual({ after: "p-099", checked: 100 });
    expect(db.rows("site_settings")[0].data.football_champions_history_last.historyPage).toEqual({ after: "p-199", checked: 200 });
  });
  it("limite à un appel quand le quota est ancien et ignore une cible désactivée", async () => {
    const db = setup();
    db.rows("job_runs")[0].finished_at = new Date(NOW - 31 * 60000).toISOString();
    db.rows("site_settings")[0].data.football_champions_history_enabled = false;
    const job = vi.fn(async () => ({ complete: false, progress: { current: 1, total: 100 }, detail: "1/100", requests: 1 }));
    await runExtraDivisionHistory(db, job, NOW);
    expect(job).toHaveBeenCalledWith("football.division-history", expect.objectContaining({ competitionId: "d2", requestLimit: 1 }));
  });
  it("respecte un passage déjà en cours", async () => {
    const db = setup();
    db.rows("site_settings")[0].data.football_champions_history_last = { running: { token: "autre", at: new Date(NOW).toISOString() } };
    db.rows("site_settings")[0].data.football_challenger_history_enabled = false;
    const job = vi.fn();
    expect(await runExtraDivisionHistory(db, job, NOW)).toBeNull();
    expect(job).not.toHaveBeenCalled();
  });
  it("accélère le rattrapage puis revient à une heure après un cycle complet", async () => {
    const db = setup();
    const data = db.rows("site_settings")[0].data;
    data.football_challenger_history_enabled = false;
    data.football_champions_history_last = { season: "2026-2027", at: new Date(NOW - 120000).toISOString(), lastAction: "squads", roster: { completedAt: new Date(NOW).toISOString() } };
    const job = vi.fn(async () => ({ complete: true, progress: { current: 100, total: 100 }, requests: 1 }));
    expect(await runExtraDivisionHistory(db, job, NOW)).toMatchObject({ complete: true });
    expect(db.rows("site_settings")[0].data.football_champions_history_last.caughtUpAt).toBeTruthy();
    expect(await runExtraDivisionHistory(db, job, NOW + 59 * 60000)).toBeNull();
    vi.setSystemTime(NOW + 60 * 60000);
    expect(await runExtraDivisionHistory(db, job, NOW + 60 * 60000)).toMatchObject({ complete: true });
  });
  it("ne reprend pas immédiatement après une erreur ou une attente de bail", async () => {
    const db = setup();
    const data = db.rows("site_settings")[0].data;
    data.football_challenger_history_enabled = false;
    data.football_champions_history_last = { at: new Date(NOW - 120000).toISOString(), ok: false };
    expect(await runExtraDivisionHistory(db, vi.fn(), NOW)).toBeNull();
    data.football_champions_history_last = { at: new Date(NOW - 120000).toISOString(), waitForLease: true };
    expect(await runExtraDivisionHistory(db, vi.fn(), NOW)).toBeNull();
  });
  it("reprend rapidement un nouveau cycle incomplet même après un rattrapage précédent", async () => {
    const db = setup();
    const data = db.rows("site_settings")[0].data;
    data.football_champions_history_enabled = false;
    data.football_challenger_history_last = { season: "2026-2027", at: new Date(NOW - 120000).toISOString(), caughtUpAt: new Date(NOW - 86400000).toISOString(), complete: false, lastAction: "history", roster: { completedAt: new Date(NOW).toISOString() }, historyPage: { after: "p-099", checked: 100 } };
    const job = vi.fn(async () => ({ complete: false, progress: { current: 200, total: 490 }, meta: { historyPage: { after: "p-199", checked: 200 } }, requests: 0 }));
    await runExtraDivisionHistory(db, job, NOW);
    expect(job).toHaveBeenCalledWith("football.division-history", expect.objectContaining({ historyPage: { after: "p-099", checked: 100 } }));
    expect(db.rows("site_settings")[0].data.football_challenger_history_last.historyPage).toEqual({ after: "p-199", checked: 200 });
  });
  it("partage le verrou entre les compétitions et les deux planificateurs", async () => {
    const db = setup();
    db.rows("site_settings")[0].data.football_history_scheduler_lock = { token: "autre", at: new Date(NOW).toISOString() };
    const job = vi.fn();
    expect(await runExtraDivisionHistory(db, job, NOW)).toBeNull();
    expect(job).not.toHaveBeenCalled();
  });
  it("reprend la découverte Pro League déjà enregistrée", async () => {
    const db = setup();
    db.rows("competitions").push({ id: "jpl", provider: "apifootball", external_id: "144", public_visible: true });
    db.rows("seasons").push({ id: "s3", competition_id: "jpl", label: "2026-2027", public_active: true, import_status: "active" });
    Object.assign(db.rows("site_settings")[0].data, { football_jpl_history_enabled: true, football_jpl_roster_state: { season: "2026-2027", clubIndex: 5 } });
    const job = vi.fn(async () => ({ complete: false, progress: { current: 6, total: 18 } }));
    await runExtraDivisionHistory(db, job, NOW, "144");
    expect(job).toHaveBeenCalledWith("football.squads", expect.objectContaining({ resumeState: { competitionIndex: 0, clubIndex: 5 } }));
  });
});
