import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";

const state = vi.hoisted(() => ({ db: null }));
vi.mock("@/lib/supabaseAdmin", () => ({ getAdmin: () => state.db }));
vi.mock("@/config/collections", () => ({ getCollection: () => null }));
vi.mock("@/lib/sanitizeRichHtml", () => ({ sanitizeRichHtml: (value) => value }));
const routes = [
  ["data-maintenance", "POST", () => import("@/app/api/admin/data-maintenance/route")],
  ["job-preflight", "POST", () => import("@/app/api/admin/job-preflight/route")],
  ["newsroom-lab", "POST", () => import("@/app/api/admin/newsroom-lab/route")],
  ["pipeline-dismiss", "POST", () => import("@/app/api/admin/pipeline-dismiss/route")],
  ["rbfa-selection-preview", "GET", () => import("@/app/api/admin/rbfa-selection-preview/route")],
  ["run-job", "POST", () => import("@/app/api/admin/run-job/route")],
  ["run-pipeline", "POST", () => import("@/app/api/admin/run-pipeline/route")],
  ["season-readiness", "POST", () => import("@/app/api/admin/season-readiness/route")],
  ["site-settings", "POST", () => import("@/app/api/admin/site-settings/route")],
  ["system-status", "GET", () => import("@/app/api/admin/system-status/route")],
  ["contributions/review", "POST", () => import("@/app/api/admin/contributions/review/route")],
];

describe("accès aux routes d'administration", () => {
  it("couvre toutes les routes admin présentes dans le dépôt", () => {
    const root = "app/api/admin";
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? walk(path) : entry.name === "route.js" ? [relative(root, dir).replaceAll("\\", "/")] : [];
    });
    expect(routes.map(([path]) => path).sort()).toEqual(walk(root).sort());
  });
  it.each(routes)("%s refuse un visiteur et un membre", async (path, method, load) => {
    state.db = createFakeSupabase({ profiles: [{ id: "member", role: "member" }] });
    state.db.auth = { getUser: async (token) => token === "invalid-test"
      ? { data: { user: null }, error: new Error("Jeton invalide") }
      : { data: { user: { id: "member" } }, error: null } };
    const handler = (await load())[method];
    const request = (token) => new Request(`http://localhost/api/admin/${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect((await handler(request(null))).status).toBe(401);
    expect((await handler(request("invalid-test"))).status).toBe(401);
    expect((await handler(request("member-test"))).status).toBe(403);
  });
});
