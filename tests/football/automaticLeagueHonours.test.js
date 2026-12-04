import { describe, it, expect, vi } from "vitest";
import { confirmedLeagueWinner, saveConfirmedLeagueWinner } from "@/lib/automaticLeagueHonours";

const PRO = "72bd27e6-04d2-4aa9-b6d7-622efbdb611f";
const CHALLENGER = "74eb8198-be11-443a-a09e-44d47233c841";

function fullSeason(n, competitionId) {
  const teams = Array.from({ length: n }, (_, i) => String(i + 1));
  const rotation = [...teams, ...(n % 2 ? [null] : [])];
  const perLeg = rotation.length - 1;
  const matches = []; const stats = Object.fromEntries(teams.map((id) => [id, { club: `club-${id}`, rank: 0, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, pts: 0 }]));
  const record = (home, away, round) => {
    const hs = home === "1" ? 1 : 0; const as = away === "1" ? 1 : 0;
    matches.push({ external_id: String(matches.length + 1), round: `Regular Season - ${round}`, status: "finished", status_short: "FT", kickoff: "2027-05-01T12:00:00Z", home_ext: home, away_ext: away, home_name: `Club ${home}`, away_name: `Club ${away}`, home_score: hs, away_score: as });
    for (const [id, gf, ga] of [[home, hs, as], [away, as, hs]]) {
      const s = stats[id]; s.played++; s.gf += gf; s.ga += ga;
      if (gf > ga) { s.won++; s.pts += 3; } else if (gf === ga) { s.drawn++; s.pts++; } else s.lost++;
    }
  };
  for (let round = 1; round <= perLeg; round++) {
    for (let i = 0; i < rotation.length / 2; i++) {
      const a = rotation[i], b = rotation[rotation.length - 1 - i];
      if (a && b) { record(a, b, round); record(b, a, round + perLeg); }
    }
    rotation.splice(1, 0, rotation.pop());
  }
  const rows = Object.values(stats).sort((a, b) => b.pts - a.pts).map((row, i) => ({ ...row, rank: i + 1 }));
  return { competition: { id: competitionId, provider: "apifootball", public_visible: true }, season: { id: "season", label: "2026-2027" }, matches, standings: [{ rows }], clubMap: Object.fromEntries(teams.map((id) => [id, `club-${id}`])), now: Date.parse("2027-06-01T00:00:00Z") };
}

describe("champions belges 2026-2027", () => {
  it.each([[18, PRO, 306], [15, CHALLENGER, 210]])("identifie le premier après %i équipes et %i matchs", (n, id, count) => {
    const args = fullSeason(n, id);
    expect(args.matches).toHaveLength(count);
    expect(confirmedLeagueWinner(args)).toMatchObject({ club_id: "club-1", final_external_id: null, evidence_type: "league_table", evidence: { teams: n, fixtures: count } });
  });
  it("ne prend pas une finale de playoffs de promotion pour le champion", () => {
    const args = fullSeason(15, CHALLENGER);
    args.matches.push({ ...args.matches[1], external_id: "playoff", round: "Promotion Play-offs - Final", home_name: "Autre vainqueur" });
    expect(confirmedLeagueWinner(args).club_id).toBe("club-1");
  });
  it("attend tous les matchs, un classement frais cohérent et une première place sans égalité de points", () => {
    const a = fullSeason(18, PRO);
    expect(confirmedLeagueWinner({ ...a, matches: a.matches.slice(1) })).toBeNull();
    expect(confirmedLeagueWinner({ ...a, matches: [...a.matches.slice(1), a.matches[1]] })).toBeNull();
    expect(confirmedLeagueWinner({ ...a, matches: a.matches.map((m, i) => i ? m : { ...m, status: "live" }) })).toBeNull();
    expect(confirmedLeagueWinner({ ...a, standings: [{ rows: a.standings[0].rows.map((r, i) => i ? r : { ...r, played: r.played - 1 }) }] })).toBeNull();
    expect(confirmedLeagueWinner({ ...a, standings: null })).toBeNull();
    expect(confirmedLeagueWinner({ ...a, season: { id: "s", label: "2027-2028" } })).toBeNull();
    const tied = fullSeason(18, PRO);
    for (const match of tied.matches) { match.home_score = 0; match.away_score = 0; }
    for (const row of tied.standings[0].rows) Object.assign(row, { played: 34, won: 0, drawn: 34, lost: 0, gf: 0, ga: 0, pts: 34 });
    expect(confirmedLeagueWinner(tied)).toBeNull();
  });
  it("n'écrase aucun titre existant et renonce si un match est verrouillé", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const eq = vi.fn(); eq.mockReturnValueOnce({ eq }).mockReturnValueOnce({ eq }).mockResolvedValueOnce({ count: 0, error: null });
    const db = { from: (table) => table === "matches" ? { select: () => ({ eq }) } : { upsert } };
    expect(await saveConfirmedLeagueWinner(db, fullSeason(18, PRO))).toBe(true);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ evidence_type: "league_table" }), { onConflict: "competition_id,season_label", ignoreDuplicates: true });
    const blockedEq = vi.fn(); blockedEq.mockReturnValueOnce({ eq: blockedEq }).mockReturnValueOnce({ eq: blockedEq }).mockResolvedValueOnce({ count: 1, error: null });
    const blocked = { from: (table) => table === "matches" ? { select: () => ({ eq: blockedEq }) } : { upsert } };
    expect(await saveConfirmedLeagueWinner(blocked, fullSeason(18, PRO))).toBe(false);
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});
