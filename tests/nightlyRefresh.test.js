import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { isNightlyHour, NIGHTLY_SECONDS } from "@/lib/nightlyRefresh";
import { sharedJsonResponse } from "@/lib/sharedPublicJson";
import { homeProspectsPayload } from "@/lib/homeProspects";

it("5 h à Bruxelles, été comme hiver, une seule heure par jour", () => {
  expect(isNightlyHour(new Date("2026-12-24T04:00:02Z"))).toBe(true);
  expect(isNightlyHour(new Date("2026-07-24T03:00:02Z"))).toBe(true);
  for (const day of ["2026-12-24", "2026-07-24"]) {
    expect(Array.from({ length: 24 }, (_, hour) => isNightlyHour(new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`))).filter(Boolean)).toHaveLength(1);
  }
});

it("résultat de la nuit : encore bon en fin de journée, dépassé après 26 h", async () => {
  const header = async (hours) => (await sharedJsonResponse(async () => ({ generatedAt: new Date(Date.now() - hours * 3600000).toISOString(), freshSeconds: NIGHTLY_SECONDS }))).headers.get("cache-control");
  expect(await header(20)).toBe("public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
  expect(await header(27)).toBe("public, max-age=0, s-maxage=5");
});

it("l'accueil et la page Espoirs annoncent la même durée", () => {
  expect(homeProspectsPayload({ generatedAt: "2026-12-24T04:00:00Z", freshSeconds: NIGHTLY_SECONDS, prospects: [] }).freshSeconds).toBe(NIGHTLY_SECONDS);
  expect(readFileSync("app/espoirs-belges/page.js", "utf8")).toContain(`export const revalidate = ${NIGHTLY_SECONDS};`);
});
