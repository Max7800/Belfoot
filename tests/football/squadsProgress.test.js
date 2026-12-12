import { expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";

vi.mock("@/modules/football/apifootball", () => ({}));
vi.mock("@/modules/football/syncSquads", () => ({ syncSquads: vi.fn() }));
import { syncSquads } from "@/modules/football/syncSquads";
import squads from "@/modules/football/jobs/squads";

it("transmet le compteur du dernier lot terminé au contrôleur", async () => {
  const db = createFakeSupabase({ competitions: [{ id: "comp", provider: "apifootball" }] });
  vi.mocked(syncSquads).mockResolvedValueOnce({ detail: "clubs 165/165", complete: true, progress: { current: 165, total: 165 } });
  const result = await squads.run({ db, competitionId: "comp" });
  expect(result).toMatchObject({ complete: true, progress: { current: 165, total: 165 } });
});
