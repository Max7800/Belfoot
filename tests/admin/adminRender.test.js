import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({ isAdmin: true, loading: false, session: { user: { id: "local" } } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/dashboard" }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ children, href, prefetch, ...props }) => createElement("a", { href, ...props }, children) };
});
vi.mock("@/lib/auth", () => ({ useAuth: () => state }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));
const { default: AdminLayout } = await import("@/app/admin/layout");
const { default: LiveStrategyPanel } = await import("@/components/admin/LiveStrategyPanel");
const { default: OfficialSourcesPanel } = await import("@/components/admin/OfficialSourcesPanel");

describe("rendu initial de l'administration sans navigateur", () => {
  it("affiche le menu et son contenu pour un administrateur", () => {
    state.isAdmin = true; state.session = { user: { id: "local" } }; state.loading = false;
    const html = renderToStaticMarkup(React.createElement(AdminLayout, null, React.createElement("p", null, "Contenu de test")));
    expect(html).toContain("Trouver un réglage");
    expect(html).toContain("Clubs &amp; effectifs");
    expect(html).toContain("Contenu de test");
  });
  it("ne montre pas le contenu aux personnes non connectées ou non administratrices", () => {
    state.session = null;
    expect(renderToStaticMarkup(React.createElement(AdminLayout, null, "Secret de test"))).not.toContain("Secret de test");
    state.session = { user: { id: "local" } }; state.isAdmin = false;
    expect(renderToStaticMarkup(React.createElement(AdminLayout, null, "Secret de test"))).not.toContain("Secret de test");
    state.isAdmin = true;
  });
  it("présente un maintien borné et ne promet pas une fréquence non contrôlée", () => {
    const html = renderToStaticMarkup(React.createElement(LiveStrategyPanel));
    expect(html).toContain("Maintenir une compétition internationale");
    expect(html).toContain("maximum 31 jours");
    expect(html).toContain("CPU");
    expect(html).not.toContain("Pendant le direct");
    expect(html).toContain("disabled");
  });
  it("présente la surveillance UEFA et son coût sans supposer qu'elle est activée", () => {
    const html = renderToStaticMarkup(React.createElement(OfficialSourcesPanel));
    expect(html).toContain("places conditionnelles Euro 2028");
    expect(html).toContain("CPU Vercel");
    expect(html).toContain("inconnu");
    expect(html).toContain("disabled");
  });
});
