import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const state = vi.hoisted(() => ({ isAdmin: true, loading: false, session: { user: { id: "local" } } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/dashboard" }));
vi.mock("next/link", async () => { const { createElement } = await import("react"); return { default: ({ children, href, prefetch, ...props }) => createElement("a", { href, ...props }, children) }; });
vi.mock("@/lib/auth", () => ({ useAuth: () => state }));
const { default: AdminLayout } = await import("@/app/admin/layout");
describe("rendu initial du menu", () => {
  it("affiche le menu et son contenu pour un administrateur", () => {
    const html = renderToStaticMarkup(React.createElement(AdminLayout, null, "Contenu de test"));
    expect(html).toContain("Trouver un réglage");
    expect(html).toContain("Clubs &amp; effectifs");
    expect(html).toContain("Contenu de test");
  });
  it("ne montre pas le contenu aux visiteurs et aux membres", () => {
    state.session = null;
    expect(renderToStaticMarkup(React.createElement(AdminLayout, null, "Secret de test"))).not.toContain("Secret de test");
    state.session = { user: { id: "local" } }; state.isAdmin = false;
    expect(renderToStaticMarkup(React.createElement(AdminLayout, null, "Secret de test"))).not.toContain("Secret de test");
    state.isAdmin = true;
  });
});
