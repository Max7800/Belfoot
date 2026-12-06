import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const state = vi.hoisted(() => ({ db: null }));
vi.mock("@/lib/supabaseAdmin", () => ({ getAdmin: () => state.db }));
const { POST } = await import("@/app/api/admin/newsroom-lab/route");
const request = (authorized = true) => new Request("http://localhost/api/admin/newsroom-lab", { method: "POST", headers: authorized ? { authorization: "Bearer test" } : {}, body: "{}" });
afterEach(() => vi.unstubAllGlobals());

describe("accès au laboratoire de rédaction", () => {
  it("refuse l'absence de session sans requête externe", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect((await POST(request(false))).status).toBe(401);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("refuse un compte non administrateur sans requête externe", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    state.db = createFakeSupabase({ profiles: [{ id: "user", role: "member" }] });
    state.db.auth = { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) };
    expect((await POST(request())).status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
