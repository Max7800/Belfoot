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
