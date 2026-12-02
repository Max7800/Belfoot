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
});
