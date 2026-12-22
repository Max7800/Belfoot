import { describe, expect, it } from "vitest";
import { clubNationalLeagues, isCurrentSeason, isNationalLeague, playerSnapshotPatch, resolvePlayerCountry, resolvePlayerLeague } from "@/lib/playerSnapshot";

// Compétitions telles qu'enregistrées en production (portée/type/pays relevés le 11/10).
const PRO_LEAGUE = { id: "c-jpl", name: "Pro League", competition_scope: "belgique", competition_type: "league", ext: { country: "Belgium" } };
const EREDIVISIE = { id: "c-ere", name: "Eredivisie", competition_scope: "etranger", competition_type: "league", ext: { country: "Netherlands" } };
const CONFERENCE = { id: "c-uecl", name: "Conférence League", competition_scope: "europe", competition_type: "hybrid", ext: { country: "World", providerType: "Cup" } };
const CROKY = { id: "c-croky", name: "Croky Cup", competition_scope: "belgique", competition_type: "cup", ext: { country: "Belgium" } };
// Compétition mondiale créée par les carrières avec une portée/type trompeurs.
const WORLD_CUP = { id: "c-wc", name: "World Cup", competition_scope: "etranger", competition_type: "league", ext: { country: "World" } };
const COMPETITIONS = Object.fromEntries([PRO_LEAGUE, EREDIVISIE, CONFERENCE, CROKY, WORLD_CUP].map((item) => [item.id, item]));

const AJAX = { id: "club-ajax", name: "Ajax", team_type: "first_team", ext: { country: "Netherlands" } };
const NOW = new Date("2026-10-11T12:00:00Z");
const CURRENT = "2026";
const ARCHIVE = "2025";

describe("isNationalLeague", () => {
  it("reconnaît les championnats nationaux", () => {
    expect(isNationalLeague(PRO_LEAGUE)).toBe(true);
    expect(isNationalLeague(EREDIVISIE)).toBe(true);
  });

  it("exclut coupes d'Europe, coupes nationales et compétitions mondiales mal typées", () => {
    expect(isNationalLeague(CONFERENCE)).toBe(false);
    expect(isNationalLeague(CROKY)).toBe(false);
    expect(isNationalLeague(WORLD_CUP)).toBe(false);
    expect(isNationalLeague({ name: "Sans pays", competition_type: "league", ext: {} })).toBe(false);
    expect(isNationalLeague({ name: "Coupe API", ext: { country: "France", providerType: "Cup" } })).toBe(false);
    expect(isNationalLeague(null)).toBe(false);
  });

  it("saison courante : bascule au 1er juillet", () => {
    expect(isCurrentSeason("2026", NOW)).toBe(true);
    expect(isCurrentSeason("2026-2027", NOW)).toBe(true);
    expect(isCurrentSeason("2025", NOW)).toBe(false);
    expect(isCurrentSeason("2025", new Date("2026-03-01T00:00:00Z"))).toBe(true);
    expect(isCurrentSeason(null, NOW)).toBe(false);
  });
});

describe("playerSnapshotPatch", () => {
  const patch = (existing, competition, extra = {}) => playerSnapshotPatch({ existing, club: AJAX, competition, season: CURRENT, now: NOW, ...extra });

  it("championnat national de la saison courante : fait autorité", () => {
    expect(patch({ club_id: "club-old", country: "Belgium", competition: "Pro League" }, EREDIVISIE))
      .toEqual({ club_id: "club-ajax", country: "Netherlands", competition: "Eredivisie" });
  });

  it("coupe d'Europe : n'écrase jamais des valeurs correctes (Bounida)", () => {
    expect(patch({ club_id: "club-ajax", country: "Netherlands", competition: "Eredivisie" }, CONFERENCE)).toEqual({});
  });

  it("coupe d'Europe : répare « World » par le pays du club et retire son propre nom (Mokio)", () => {
    expect(patch({ club_id: "club-ajax", country: "World", competition: "Conférence League" }, CONFERENCE))
      .toEqual({ country: "Netherlands", competition: null });
  });

  it("sans pays de club connu : ne fabrique aucun pays", () => {
    const club = { ...AJAX, ext: {} };
    expect(playerSnapshotPatch({ existing: { club_id: "club-ajax", country: "World", competition: "Conférence League" }, club, competition: CONFERENCE, season: CURRENT, now: NOW }))
      .toEqual({ competition: null });
  });

  it("coupe nationale, réserve ou saison d'archive : jamais d'écrasement du club actuel", () => {
    const existing = { club_id: "club-current", country: "Belgium", competition: "Pro League" };
    expect(patch(existing, CROKY)).toEqual({});
    expect(patch(existing, EREDIVISIE, { primaryClub: false })).toEqual({});
    expect(patch(existing, EREDIVISIE, { season: ARCHIVE })).toEqual({});
  });

  it("un autre club que le club actuel ne répare pas le pays", () => {
    expect(patch({ club_id: "club-autre", country: "World", competition: "X" }, CONFERENCE)).toEqual({});
  });

  it("nouveau joueur : remplit le club et le pays du club, championnat seulement s'il est national", () => {
    expect(patch(null, CONFERENCE)).toEqual({ club_id: "club-ajax", country: "Netherlands", competition: null });
    expect(patch(null, EREDIVISIE)).toEqual({ club_id: "club-ajax", country: "Netherlands", competition: "Eredivisie" });
  });

  it("répété : un second passage ne change plus rien", () => {
    const existing = { club_id: "club-ajax", country: "World", competition: "Conférence League" };
    const repaired = { ...existing, ...patch(existing, CONFERENCE) };
    expect(patch(repaired, CONFERENCE)).toEqual({});
  });
});

describe("resolvePlayerLeague / resolvePlayerCountry (affichage)", () => {
  it("une coupe absente des compétitions connues ne devient pas le championnat du joueur", () => {
    for (const name of ["FA Cup", "Coppa Italia", "DFB Pokal", "Supercoupe (Pays-Bas)"]) {
      expect(resolvePlayerLeague({ player: { club_id: "c", competition: name } }).name).toBeNull();
    }
  });
  it("préserve les championnats non importés et donne priorité aux métadonnées fiables", () => {
    expect(resolvePlayerLeague({ player: { competition: "Eredivisie" } }).name).toBe("Eredivisie");
    // « league » seul ne suffit pas : 145 coupes le portent en base. Le type du fournisseur, si.
    const league = { name: "Cup League", competition_type: "league", competition_scope: "etranger", ext: { country: "England", providerType: "League" } };
    expect(resolvePlayerLeague({ player: { competition: "Cup League" }, competitionsById: { id: league } }).name).toBe("Cup League");
  });
  const MOKIO_ROWS = [
    { player_id: "mokio", club_id: "club-ajax", competition_id: "c-uecl", season: "2026", appearances: 6 },
    { player_id: "mokio", club_id: "club-ajax", competition_id: "c-ere", season: "2026", appearances: 7 },
    { player_id: "mokio", club_id: "club-gent", competition_id: "c-jpl", season: "2024", appearances: 0 },
  ];
  const clubLeagues = clubNationalLeagues(MOKIO_ROWS, COMPETITIONS);

  it("Mokio : championnat national du club actuel d'après ses statistiques", () => {
    const player = { club_id: "club-ajax", country: "World", competition: "Conférence League" };
    const league = resolvePlayerLeague({ player, statRows: MOKIO_ROWS, competitionsById: COMPETITIONS, clubLeagues });
    expect(league.name).toBe("Eredivisie");
    expect(resolvePlayerCountry({ player, club: AJAX, league: league.competition })).toBe("Netherlands");
  });

  it("Bounida : sans statistiques, championnat connu de son club", () => {
    const player = { club_id: "club-ajax", country: "World", competition: "Conférence League" };
    expect(resolvePlayerLeague({ player, statRows: [], competitionsById: COMPETITIONS, clubLeagues }).name).toBe("Eredivisie");
  });

  it("instantané désignant une compétition non nationale : ignoré, rien n'est inventé", () => {
    const player = { club_id: "club-x", country: "World", competition: "Conférence League" };
    expect(resolvePlayerLeague({ player, statRows: [], competitionsById: COMPETITIONS, clubLeagues }).name).toBeNull();
    expect(resolvePlayerCountry({ player, club: { id: "club-x", ext: {} }, league: null })).toBeNull();
  });

  it("instantané inconnu des compétitions chargées : conservé", () => {
    const player = { club_id: "club-x", competition: "Ligue 1" };
    expect(resolvePlayerLeague({ player, statRows: [], competitionsById: COMPETITIONS, clubLeagues }).name).toBe("Ligue 1");
  });
});

describe("coupes et doublons de championnats (22/12/2026)", () => {
  const premier = { id: "pl", external_id: "39", name: "Premier League (Angleterre)", competition_type: "league", competition_scope: "etranger", ext: { country: "England", providerType: "League" } };
  const serieA = { id: "sa", external_id: "135", name: "Serie A (Italie)", competition_type: "league", competition_scope: "etranger", ext: { country: "Italy", providerType: "League" } };
  const faCup = { id: "fa", external_id: "45", name: "FA Cup", competition_type: "league", competition_scope: "belgique", ext: { country: "England" } };
  it("une coupe importée comme championnat n'en devient pas un", () => {
    for (const name of ["FA Cup", "DFB Pokal", "Türkiye Kupası", "Supercoupe (Pays-Bas)", "Taça de Portugal", "Coppa Italia", "NM Cupen", "Copa Do Brasil", "Community Shield", "EFL Trophy"]) expect(isNationalLeague({ ...faCup, name }), name).toBe(false);
    for (const name of ["Premiership", "Eredivisie", "Super League 1", "Ligue 1", "Ekstraklasa"]) expect(isNationalLeague({ ...faCup, name }), name).toBe(true);
  });
  it("A. Onana : Premier League, même si sa seule ligne de l'année est en FA Cup", () => {
    const player = { club_id: "avl", competition: "Premier League", league_stats: { club_id: "avl", league_id: "39" } };
    const rows = [{ club_id: "avl", competition_id: "fa", season: "2026-2027", appearances: 1 }];
    expect(resolvePlayerLeague({ player, statRows: rows, competitionsById: { pl: premier, fa: faCup } }).name).toBe("Premier League (Angleterre)");
  });
  it("« Serie A » relevée par son identifiant : un seul groupe avec « Serie A (Italie) »", () => {
    const player = { club_id: "bol", competition: "Serie A", league_stats: { club_id: "bol", league_id: 135 } };
    expect(resolvePlayerLeague({ player, competitionsById: { sa: serieA } })).toEqual({ name: "Serie A (Italie)", competition: serieA });
    // Relevé d'un ancien club : pas utilisé.
    expect(resolvePlayerLeague({ player: { ...player, competition: null, league_stats: { club_id: "autre", league_id: 135 } }, competitionsById: { sa: serieA } }).name).toBeNull();
  });
});
