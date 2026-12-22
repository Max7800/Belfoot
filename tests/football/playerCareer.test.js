import { describe, expect, it } from "vitest";
import { careerStints, lastClubMatch, resolveCurrentClubId } from "@/lib/playerCareer";

// Cas réels de l'audit du 26/10/2026 (fiches De Bruyne et Godts).
const clubsById = {
  belgium: { id: "belgium", name: "Belgium", team_type: "national" },
  belgiumU21: { id: "belgiumU21", name: "Belgium U21", team_type: "national", national_category: "U21" },
  city: { id: "city", name: "Manchester City", team_type: "first_team" },
  napoli: { id: "napoli", name: "Napoli", team_type: "first_team" },
  ajax: { id: "ajax", name: "Ajax", team_type: "first_team" },
  psg: { id: "psg", name: "Paris Saint Germain", team_type: "first_team" },
};
const membership = (club_id, season_start_year, extra = {}) => ({ id: `${club_id}-${season_start_year}`, club_id, season_start_year, season: `${season_start_year}-${season_start_year + 1}`, active: true, is_primary: false, ...extra });

describe("club actuel d'un joueur", () => {
  it("De Bruyne : Napoli, ni la sélection marquée principale ni l'ancien club resté actif", () => {
    const memberships = [membership("belgium", 2026, { is_primary: true }), membership("city", 2024), membership("napoli", 2026)];
    expect(resolveCurrentClubId({ player: { club_id: "belgium", nationality: "Belgium" }, memberships, clubsById })).toBe("napoli");
  });
  it("Godts : PSG (club_id correct) plutôt que la sélection ou Ajax", () => {
    const memberships = [membership("belgium", 2026, { is_primary: true }), membership("belgiumU21", 2025), membership("ajax", 2025, { active: false })];
    expect(resolveCurrentClubId({ player: { club_id: "psg", nationality: "Belgium" }, memberships, clubsById })).toBe("psg");
  });
  it("même saison : la principale d'abord, sinon la plus récemment rejointe", () => {
    const memberships = [membership("ajax", 2026, { joined_at: "2026-09-01" }), membership("psg", 2026, { is_primary: true, joined_at: "2026-07-01" })];
    expect(resolveCurrentClubId({ player: {}, memberships, clubsById })).toBe("psg");
    const unflagged = [membership("ajax", 2026, { joined_at: "2026-07-01" }), membership("psg", 2026, { joined_at: "2026-09-01" })];
    expect(resolveCurrentClubId({ player: {}, memberships: unflagged, clubsById })).toBe("psg");
  });
  it("aucune affectation active : club_id hors sélection, sinon la dernière affectation en club, sinon rien", () => {
    const old = [membership("ajax", 2023, { active: false }), membership("city", 2021, { active: false })];
    expect(resolveCurrentClubId({ player: { club_id: "psg" }, memberships: old, clubsById })).toBe("psg");
    expect(resolveCurrentClubId({ player: { club_id: "belgium", nationality: "Belgium" }, memberships: old, clubsById })).toBe("ajax");
    expect(resolveCurrentClubId({ player: { club_id: "belgium", nationality: "Belgium" }, memberships: [membership("belgium", 2026)], clubsById })).toBeNull();
  });
  describe("affectation restée active alors qu'une saison plus récente existe (L. Noubi, 22/12/2026)", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const clubs = { ...clubsById, standard: { id: "standard", name: "Standard de Liège", team_type: "first_team" }, depor: { id: "depor", name: "Deportivo La Coruna", team_type: "first_team" }, indo: { id: "indo", name: "Indonesia", team_type: "first_team" } };
    const off = { active: false };
    const noubi = [membership("standard", 2021, off), membership("standard", 2024), membership("standard", 2024, off), membership("depor", 2025, off), membership("depor", 2026, off)];
    it("La Corogne, pas le Standard de 2024", () => {
      expect(resolveCurrentClubId({ player: { club_id: "depor", nationality: "Belgium" }, memberships: noubi, clubsById: clubs, now })).toBe("depor");
      // Même sans fiche à jour : un seul club dans la dernière saison.
      expect(resolveCurrentClubId({ player: { club_id: "standard" }, memberships: noubi, clubsById: clubs, now })).toBe("depor");
      const stints = careerStints(noubi, "depor");
      expect(stints[0]).toMatchObject({ club_id: "depor", is_current: true, range: "2025 — 2027" });
      expect(stints[1]).toMatchObject({ club_id: "standard", is_current: false });
    });
    it("deux clubs dans la dernière saison : celui de la fiche, sinon rien n'est deviné", () => {
      const rows = [membership("standard", 2024), membership("ajax", 2026, off), membership("psg", 2026, off)];
      expect(resolveCurrentClubId({ player: { club_id: "psg" }, memberships: rows, clubsById: clubs, now })).toBe("psg");
      expect(resolveCurrentClubId({ player: { club_id: "standard" }, memberships: rows, clubsById: clubs, now })).toBe("standard");
    });
    it("une sélection non marquée et une saison future ne prennent jamais la place d'un club", () => {
      const rows = [membership("standard", 2025), membership("indo", 2026, off), membership("depor", 2027, off)];
      expect(resolveCurrentClubId({ player: { club_id: "standard", nationality: "Netherlands" }, memberships: rows, clubsById: clubs, now })).toBe("standard");
    });
    it("Monaco reste un club", () => {
      expect(resolveCurrentClubId({ player: {}, memberships: [membership("asm", 2026)], clubsById: { asm: { id: "asm", name: "Monaco", team_type: "first_team" } }, now })).toBe("asm");
    });
  });
  it("saison lue depuis le libellé quand season_start_year manque", () => {
    const memberships = [{ club_id: "city", season: "2024-2025", active: true }, { club_id: "napoli", season: "2026-2027", active: true }];
    expect(resolveCurrentClubId({ player: {}, memberships, clubsById })).toBe("napoli");
  });
});

describe("dernier match joué (prêts et transferts récents)", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const clubs = { ...clubsById, rsca: { id: "rsca", name: "Anderlecht", team_type: "first_team" }, birm: { id: "birm", name: "Birmingham", team_type: "first_team" }, fut: { id: "fut", name: "RSCA Futures", team_type: "first_team" }, nxt: { id: "nxt", name: "Club NXT", team_type: "u23" } };
  const rows = [membership("rsca", 2025), membership("rsca", 2026, { active: false, joined_at: "2026-06-29" }), membership("birm", 2026, { active: false })];
  const at = (club_id, date) => ({ club_id, kickoff: Date.parse(date) });
  const club = (lastMatch, extra = {}) => resolveCurrentClubId({ player: { club_id: "rsca" }, memberships: rows, clubsById: clubs, lastMatch, now, ...extra });
  it("L. Vázquez : Birmingham, où il joue, pas Anderlecht, resté sur sa fiche", () => {
    expect(club(null)).toBe("rsca");
    expect(club(at("birm", "2026-12-19T15:00:00Z"))).toBe("birm");
  });
  it("ignoré en équipe réserve ou au-delà de 45 jours", () => {
    expect(club(at("fut", "2026-12-18T19:00:00Z"))).toBe("rsca");
    expect(club(at("nxt", "2026-12-18T19:00:00Z"))).toBe("rsca");
    expect(club(at("birm", "2026-11-01T15:00:00Z"))).toBe("rsca");
  });
  it("un transfert enregistré ou relevé après ce match l'emporte", () => {
    const moved = [membership("birm", 2026), membership("rsca", 2026, { is_primary: true, joined_at: "2026-12-21" })];
    expect(club(at("birm", "2026-12-19T15:00:00Z"), { memberships: moved })).toBe("rsca");
    const scanned = { club_id: "rsca", league_stats: { club_id: "rsca", scanned_at: "2026-12-21T10:00:00Z" } };
    expect(club(at("birm", "2026-12-19T15:00:00Z"), { player: scanned })).toBe("rsca");
  });
  it("dernier match : en club, joué, passé", () => {
    const matches = { a: { kickoff: "2026-12-10T19:00:00Z" }, b: { kickoff: "2026-12-19T15:00:00Z" }, c: { kickoff: "2026-12-20T15:00:00Z" }, d: { kickoff: "2026-12-30T15:00:00Z" }, e: { kickoff: "2026-12-21T15:00:00Z" } };
    const played = [{ match_id: "a", club_id: "rsca", minutes: 90 }, { match_id: "b", club_id: "birm", minutes: 12 }, { match_id: "c", club_id: "rsca", minutes: 0 }, { match_id: "d", club_id: "rsca", minutes: 90 }, { match_id: "e", club_id: "belgium", minutes: 90 }, { match_id: "absent", club_id: "rsca", minutes: 90 }];
    expect(lastClubMatch(played, matches, { clubsById: clubs, nationality: "Belgium", now })).toEqual({ club_id: "birm", kickoff: Date.parse("2026-12-19T15:00:00Z") });
    expect(lastClubMatch([], {}, { now })).toBeNull();
  });
});

describe("parcours en club", () => {
  it("un seul « actuel », placé en tête ; le reste du plus récent au plus ancien", () => {
    const stints = careerStints([membership("city", 2015), membership("city", 2024), membership("ajax", 2012, { active: false }), membership("napoli", 2026)], "napoli");
    expect(stints.map((stint) => [stint.club_id, stint.is_current])).toEqual([["napoli", true], ["city", false], ["ajax", false]]);
    expect(stints[1]).toMatchObject({ start: 2015, end: 2024 });
    expect(stints[1].seasons).toHaveLength(2);
  });
  it("club actuel en tête même si une autre ligne est plus récente (club_id de la fiche)", () => {
    expect(careerStints([membership("ajax", 2026), membership("psg", 2025)], "psg").map((stint) => stint.club_id)).toEqual(["psg", "ajax"]);
  });
  it("sans club actuel : aucun « actuel »", () => {
    expect(careerStints([membership("city", 2024)], null).some((stint) => stint.is_current)).toBe(false);
  });
});
