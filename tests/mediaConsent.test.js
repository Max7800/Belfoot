import { describe, expect, it } from "vitest";
import { readMediaChoices } from "@/lib/mediaConsent";

describe("préférences de médias externes", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  it("n’autorise rien par défaut et ignore un stockage illisible", () => {
    expect(readMediaChoices(null, now)).toEqual({});
    expect(readMediaChoices("{", now)).toEqual({});
  });

  it("conserve le choix Getty indépendamment des autres fournisseurs", () => {
    expect(readMediaChoices(JSON.stringify({
      getty: now + 30_000, x: now - 1, youtube: true, instagram: now + 240 * 86_400_000, unknown: now + 30_000,
    }), now)).toEqual({ getty: now + 30_000 });
  });
});
