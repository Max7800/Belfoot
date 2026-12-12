import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./helpers/fakeSupabase";

const state = vi.hoisted(() => ({ db: null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabaseAdmin", () => ({ getAdmin: () => state.db }));
const { POST } = await import("@/app/api/admin/article-preview/route");
const request = (html, token = "test") => new Request("http://localhost/api/admin/article-preview", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify({ html }) });
afterEach(() => vi.unstubAllGlobals());

describe("aperçu sécurisé d'article", () => {
  it("refuse les visiteurs et les membres", async () => {
    expect((await POST(request("Texte", ""))).status).toBe(401);
    state.db = createFakeSupabase({ profiles: [{ id: "user", role: "member" }] });
    state.db.auth = { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) };
    expect((await POST(request("Texte"))).status).toBe(403);
  });
  it.each(["admin", "writer", "reviewer"])("permet l'aperçu au grade %s et nettoie le HTML", async (role) => {
    state.db = createFakeSupabase({ profiles: [{ id: "user", role }] });
    state.db.auth = { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) };
    const response = await POST(request('<h2>Intertitre</h2><p><a href="javascript:alert(1)">lien</a><img src="https://example.com/image.jpg" onerror="alert(1)" alt="Photo"></p><script>alert(1)</script>'));
    expect(response.status).toBe(200);
    const { html } = await response.json();
    expect(html).toContain("<h2>Intertitre</h2>");
    expect(html).toContain('src="https://example.com/image.jpg"');
    expect(html).not.toMatch(/script|onerror|javascript:/i);
  });
});
