import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";
const state = vi.hoisted(() => ({ db: null }));
vi.mock("@/lib/supabaseAdmin", () => ({ getAdmin: () => state.db }));
const { GET } = await import("@/app/api/cron/live-window/route");
beforeAll(() => { process.env.CRON_SECRET = "secret-test"; vi.useFakeTimers({ toFake: ["Date"] }); });
afterAll(() => { delete process.env.CRON_SECRET; vi.useRealTimers(); });
it("inclut la finale U17 activée dans la fenêtre sans appel fournisseur en simulation", async () => {
  state.db = createFakeSupabase({ site_settings: [{ id: 1, data: {} }], competitions: [{ id: "wc", name: "Coupe du monde U17", provider: "apifootball", live_enabled: true }], seasons: [{ id: "season", label: "2026-2027" }], matches: [{ id: "final", competition_id: "wc", season_id: "season", kickoff: "2026-12-13T16:00:00Z", status: "scheduled" }] });
  vi.setSystemTime(new Date("2026-12-13T15:50:00Z"));
  const response = await GET(new Request("http://localhost/api/cron/live-window?dryRun=1", { headers: { authorization: "Bearer secret-test" } }));
  const result = await response.json();
  expect(result).toMatchObject({ ok: true, dryRun: true, estimatedCalls: 2 });
  expect(result.plan).toEqual([expect.objectContaining({ competitionId: "wc", season: "2026-2027", matches: ["final"] })]);
  expect(state.db.rows("job_runs")).toHaveLength(0);
});

it("prépare un onze 45 min avant le match sans appel de score, et respecte la temporisation", async () => {
  vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  const fixtures = [
    { id: "due", external_id: "10", kickoff: "2026-12-20T12:45:00Z", lineups_synced_at: null },
    { id: "recently-tried", external_id: "11", kickoff: "2026-12-20T12:35:00Z", lineups_synced_at: null },
    { id: "already-confirmed", external_id: "12", kickoff: "2026-12-20T12:40:00Z", lineups_synced_at: "2026-12-20T11:55:00Z" },
    { id: "too-early", external_id: "13", kickoff: "2026-12-20T13:30:00Z", lineups_synced_at: null },
  ].map((match) => ({ ...match, competition_id: "c", season_id: "s", status: "scheduled" }));
  state.db = createFakeSupabase({
    site_settings: [{ id: 1, data: {} }],
    competitions: [{ id: "c", name: "Pro League", provider: "apifootball", live_enabled: true }],
    seasons: [{ id: "s", label: "2026-2027" }], matches: fixtures,
    job_runs: [{ job_key: "football.live-sync", started_at: "2026-12-20T11:54:00Z", params: { lineupMatchIds: ["recently-tried"] } }],
  });
  const result = await (await GET(new Request("http://localhost/api/cron/live-window?dryRun=1", { headers: { authorization: "Bearer secret-test" } }))).json();
  expect(result).toMatchObject({ ok: true, estimatedCalls: 1 });
  expect(result.plan).toEqual([expect.objectContaining({ matches: [], lineupMatchIds: ["due"], lineupsOnlyTick: true, estimatedCalls: 1 })]);
  expect(state.db.rows("job_runs")).toHaveLength(1);
});
