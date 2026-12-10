import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const state = vi.hoisted(() => ({ db: null }));
vi.mock("@/lib/supabaseAdmin", () => ({ getAdmin: () => state.db }));
const { POST } = await import("@/app/api/admin/data-maintenance/route");
const request = (body, token = "local-admin") => new Request("http://localhost/api/admin/data-maintenance", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  state.db = createFakeSupabase({ profiles: [{ id: "admin", role: "admin" }, { id: "member", role: "member" }], players: [{ id: "p", source: "api", external_id: "42" }], match_player_stats: [{ id: "m", source: "api", player_external_id: "42", player_id: null, locked: false }], audit_log: [] });
  state.db.auth = { getUser: async (token) => ({ data: { user: token === "local-admin" ? { id: "admin" } : { id: "member" } }, error: null }) };
});

describe("route de reliaison administrative isolée", () => {
  it("analyse sans écrire puis journalise le plan et le résultat réellement appliqué", async () => {
    const preview = await POST(request({ action: "relink-preview", target: "performances" }));
    expect(await preview.json()).toMatchObject({ mode: "read-only", linkable: 1 });
    expect(state.db.rows("audit_log")).toHaveLength(0);
    expect(state.db.rows("match_player_stats")[0].player_id).toBeNull();
    const response = await POST(request({ action: "relink-apply", target: "performances", confirmation: "RELIER" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ mode: "applied", linked: 1, auditWarning: null });
    expect(state.db.rows("match_player_stats")[0].player_id).toBe("p");
    const [plan, result] = state.db.rows("audit_log");
    expect(result.meta.operation_id).toBe(plan.meta.operation_id);
    expect(result.meta.applied_links).toEqual([{ id: "m", player_id: "p" }]);
  });
  it("refuse l'application sans confirmation et les membres non administrateurs", async () => {
    expect((await POST(request({ action: "relink-apply", target: "performances" }))).status).toBe(400);
    expect((await POST(request({ action: "relink-preview", target: "performances" }, "local-member"))).status).toBe(403);
    expect(state.db.rows("audit_log")).toHaveLength(0);
    expect(state.db.rows("match_player_stats")[0].player_id).toBeNull();
  });
});
