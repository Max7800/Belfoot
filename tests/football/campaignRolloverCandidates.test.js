import { describe, expect, it } from "vitest";
import { planWithCampaign, rolloverCandidate, rolloverEligibleCompetitions } from "@/lib/campaignRollover";

describe("surveillance des campagnes", () => {
  const full = { full_competition_seasons: { "2027-2028": "2026-11-20" } };
  const visible = { id: "jeunes", name: "Qualifications jeunes", public_visible: true, provider: "apifootball", external_id: "850", ext: full };
  const hidden = { id: "euro", public_visible: false, provider: "apifootball", external_id: "4" };
  const now = Date.parse("2026-12-04T00:00:00Z");
  const plan = {
    seasons: [{ label: "2027-2028", enabled: false }],
    competitions: { jeunes: { enabled: true }, euro: { enabled: true, watch: true } },
  };
  it("surveille une compétition publique même si sa saison actuelle est désactivée", () => {
    expect(rolloverCandidate([visible], plan, {}, now)).toEqual(visible);
    expect(planWithCampaign(plan, "2027-2028", "jeunes").skip).toContain("désactivée");
  });
  it("inclut les compétitions masquées surveillées et respecte les exclusions", () => {
    const off = { ...visible, id: "off" };
    const planWithOff = { ...plan, competitions: { ...plan.competitions, off: { enabled: true, auto_rollover: false } } };
    expect(rolloverEligibleCompetitions([visible, hidden, off], planWithOff).map((c) => c.id)).toEqual(["jeunes", "euro"]);
    expect(rolloverEligibleCompetitions([hidden], { competitions: { euro: { enabled: true } } })).toEqual([]);
  });
  it("choisit la vérification la plus ancienne et respecte les délais d'attente", () => {
    const state = { jeunes: { checkedAt: "2026-12-03T23:00:00Z" }, euro: { checkedAt: "2026-12-01T12:00:00Z", status: "waiting" } };
    expect(rolloverCandidate([visible, hidden], plan, state, now)).toBeNull();
    expect(rolloverCandidate([visible, hidden], plan, state, now + 24 * 3600000)?.id).toBe("euro");
  });
});
