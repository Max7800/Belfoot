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
    const body = await preview.json();
    expect(body).toMatchObject({ mode: "read-only", linkable: 1 });
    expect(body.previewDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(state.db.rows("audit_log")).toHaveLength(0);
    expect(state.db.rows("match_player_stats")[0].player_id).toBeNull();
    const response = await POST(request({ action: "relink-apply", target: "performances", confirmation: "RELIER", previewDigest: body.previewDigest }));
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
  it("refuse un aperçu absent ou modifié avant toute écriture du lot", async () => {
    const preview = await (await POST(request({ action: "relink-preview", target: "performances" }))).json();
    expect((await POST(request({ action: "relink-apply", target: "performances", confirmation: "RELIER" }))).status).toBe(409);
    // Une seconde fiche avec le même identifiant rend la correspondance ambiguë.
    state.db.rows("players").push({ id: "p2", source: "api", external_id: "42" });
    const response = await POST(request({ action: "relink-apply", target: "performances", confirmation: "RELIER", previewDigest: preview.previewDigest }));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/relance l’analyse/);
    expect(state.db.rows("match_player_stats")[0].player_id).toBeNull();
    expect(state.db.rows("audit_log")).toHaveLength(0);
  });
  it("conserve les curseurs d'un aperçu multi-lots après application du premier", async () => {
    state.db.rows("players").push({ id: "p2", source: "api", external_id: "43" });
    state.db.rows("match_player_stats").push({ id: "m2", source: "api", player_external_id: "43", player_id: null, locked: false });
    const first = await (await POST(request({ action: "relink-preview", target: "performances", limit: 1 }))).json();
    const second = await (await POST(request({ action: "relink-preview", target: "performances", limit: 1, afterId: first.nextAfterId }))).json();
    const end = await (await POST(request({ action: "relink-preview", target: "performances", limit: 1, afterId: second.nextAfterId }))).json();
    expect([first.done, second.done, end.done]).toEqual([false, false, true]);
    const apply = async (afterId, previewDigest) => POST(request({ action: "relink-apply", target: "performances", confirmation: "RELIER", limit: 1, afterId, previewDigest }));
    expect((await apply(null, first.previewDigest)).status).toBe(200);
    expect((await apply(first.nextAfterId, second.previewDigest)).status).toBe(200);
    expect((await apply(second.nextAfterId, end.previewDigest)).status).toBe(200);
    expect(state.db.rows("match_player_stats").map((row) => row.player_id)).toEqual(["p", "p2"]);
  });
});

describe("analyse de conservation", () => {
  it("analyse tous les matchs et joueurs même si le serveur limite les pages", async () => {
    state.db = createFakeSupabase({
      profiles: [{ id: "admin", role: "admin" }],
      seasons: [{ id: "s", label: "2026-2027", competition_id: "c", competitions: { id: "c", name: "Coupe", competition_scope: "europe", competition_type: "cup" } }],
      matches: [1, 2, 3, 4, 5].map((n) => ({ id: `m${n}`, season_id: "s", home_club_id: `c${n}`, away_club_id: "c0", phase: "qualifying" })),
      clubs: [0, 1, 2, 3, 4, 5].map((n) => ({ id: `c${n}`, name: `Club ${n}` })),
      player_team_seasons: [1, 2, 3, 4, 5].map((n) => ({ id: `ps${n}`, season: "2026-2027", club_id: `c${n}`, player_id: `p${n}`, locked: n === 5 })),
      players: [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, club_id: `c${n}`, tracked: n === 5 })),
      club_season_coverage: [],
    }, { maxRows: 2 });
    state.db.auth = { getUser: async () => ({ data: { user: { id: "admin" } }, error: null }) };
    const response = await POST(request({ action: "analyze", seasonId: "s" }));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.counts).toMatchObject({ matches: 5, clubs: 6, memberships: 5, protectedRows: 1 });
    expect(result.clubs).toHaveLength(6);
    expect(result.clubs.find((club) => club.id === "c5")).toMatchObject({ trackedPlayers: 1, suggested: "full" });
  });
});
