import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";
import { checkClub, detectSeasonYear, matchClubRows, parseSeasonTables } from "@/lib/seasonTables";

const state = vi.hoisted(() => ({ db: null }));
vi.mock("@/lib/supabaseAdmin", () => ({ getAdmin: () => state.db }));
const { POST } = await import("@/app/api/admin/season-tables/route");

const HEADER = "nom;naissance;nationalite;club;matchs;titularisations;minutes;buts;passes;jaunes;rouges;statut;source1_url;source2_url;remarque";
// Onze titulaires sur deux matchs (22 titularisations, 1 980 minutes), plus les lignes données.
const squad = (club, prefix, count = 11) => Array.from({ length: count }, (_, i) => `Jean ${prefix}${"abcdefghijk"[i]}x;2000-01-${String(i + 10)};BEL;${club};2;2;180;0;0;0;0;OK;https://a.example/;;Phase classique 2 + play-offs 0.`);
const csv = (...lines) => [HEADER, ...lines].join("\n");
const weak = { substitutes: { in: 1, out: 0, bench: null } };
const full = { substitutes: { in: 0, out: 0, bench: 3 } };

function database({ role = "admin" } = {}) {
  const line = (id, player_id, club_id, appearances, lineups, minutes, extra = {}) => ({ id, player_id, club_id, competition_id: "league", season: "2024", season_id: "s24", source: "apifootball", external_id: id, appearances, lineups, minutes, goals: 0, assists: 0, yellow: 0, red: 0, rating: 7, locked: false, identity_superseded_by: null, ext: weak, ...extra });
  const db = createFakeSupabase({
    profiles: [{ id: "user", role }],
    clubs: [{ id: "c1", name: "Alpha" }, { id: "c2", name: "Beta" }],
    players: [
      { id: "p1", name: "J. Alphaax", birth_date: "2000-01-10", tracked: true }, { id: "p2", name: "J. Alphabx", birth_date: "2000-01-11", tracked: true },
      { id: "p3", name: "J. Alphacx", birth_date: "1999-01-12", tracked: true }, { id: "p4", name: "J. Alphadx", birth_date: "2000-01-13", tracked: true },
      { id: "p5", name: "P. Ailleurs", birth_date: "1995-05-05", tracked: true }, { id: "p6", name: "Q. Complet", birth_date: "1995-06-06", tracked: true },
      { id: "p7", name: "J. Betaax", birth_date: "2000-01-10", tracked: true },
    ],
    player_season_stats: [
      line("r1", "p1", "c1", 9, 5, 190), line("r2", "p2", "c1", 2, 2, 180, { ext: full }), line("r3", "p3", "c1", 5, 4, 100),
      line("r5", "p5", "c1", 30, 25, 2000), line("r6", "p6", "c1", 4, 4, 360, { ext: full }), line("r7", "p7", "c2", 9, 9, 500),
    ],
    matches: [{ id: "m1", competition_id: "league", season_id: "s24", home_club_id: "c1", away_club_id: "c2", home_score: 1, away_score: 0 }, { id: "m2", competition_id: "league", season_id: "s24", home_club_id: "c2", away_club_id: "c1", home_score: 0, away_score: 0 }],
  });
  db.auth = { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) };
  return db;
}
const call = (body, token = "t") => POST(new Request("http://localhost/api/admin/season-tables", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify({ competitionId: "league", year: 2024, ...body }) }));
// Beta n'a que dix joueurs : son compte est faux.
const files = [csv(...squad("Alpha", "Alpha"), ...squad("Beta", "Beta", 10))];

describe("lecture et contrôle d'un tableau", () => {
  it("refuse une colonne absente, un chiffre vide, des chiffres impossibles et un doublon", () => {
    expect(parseSeasonTables(["nom;club\nA;B"]).errors[0]).toContain("naissance");
    const { rows, errors } = parseSeasonTables([csv("A B;2000-01-01;BEL;Alpha;2;2;;0;0;0;0;OK;;;", "C D;2000-01-01;BEL;Alpha;2;3;180;0;0;0;0;OK;;;", "E F;2000-01-01;BEL;Alpha;2;2;180;0;0;0;0;OK;;;Phase classique 3 + play-offs 0.", "G H;2000-01-01;BEL;Alpha;2;2;180;0;0;0;0;OK;;;", "G H;2000-01-01;BEL;Alpha;1;1;90;0;0;0;0;OK;;;")]);
    expect(rows).toHaveLength(2);
    expect(errors).toHaveLength(4);
  });
  it("un joueur oublié ou trop de buts cassent le compte du club", () => {
    const rows = parseSeasonTables([csv(...squad("Alpha", "Alpha"))]).rows;
    expect(checkClub("Alpha", rows, { matches: 2, goals: 0 }).ok).toBe(true);
    expect(checkClub("Alpha", rows.slice(1)).ok).toBe(false);
    expect(checkClub("Alpha", rows.map((row) => ({ ...row, figures: { ...row.figures, goals: 1 } })), { matches: 2, goals: 3 }).ok).toBe(false);
  });
  it("deux joueurs nés le même jour dans le même club ne sont jamais confondus", () => {
    const table = [{ key: 0, name: "Matteo Durant", birth: "2005-01-15" }, { key: 1, name: "Lucas Nowak", birth: "2005-01-15" }];
    const one = [{ id: "a", name: "M. Durant", birth: "2005-01-15" }];
    expect([...matchClubRows(table, one).links.keys()]).toEqual([0]);
    expect(matchClubRows(table, [{ id: "b", name: "Surnom", birth: "2005-01-15" }]).links.size).toBe(0);
  });
});

describe("route des tableaux de saison", () => {
  it("refuse sans jeton et sans rôle administrateur", async () => {
    state.db = database();
    expect((await call({ files }, null)).status).toBe(401);
    state.db = database({ role: "member" });
    expect((await call({ files })).status).toBe(403);
  });
  it("le contrôle n'écrit rien et classe chaque ligne", async () => {
    state.db = database();
    const before = JSON.stringify(state.db.rows("player_season_stats"));
    const { report } = await (await call({ action: "preview", files })).json();
    expect(JSON.stringify(state.db.rows("player_season_stats"))).toBe(before);
    expect(report.clubs.map(({ club, ok }) => [club, ok])).toEqual([["Alpha", true], ["Beta", false]]);
    expect(report.rewritten.map(({ name }) => name)).toEqual(["Jean Alphaax", "Jean Alphacx"]);
    expect(report.rewritten[1].link).toContain("1999-01-12");
    expect(report.confirmed).toBe(1);
    expect(report.created.map(({ name }) => name)).toEqual(["Jean Alphadx"]);
    expect(report.emptied.map(({ name }) => name)).toEqual(["P. Ailleurs"]);
    expect(report.toReview.map(({ name }) => name)).toEqual(["Q. Complet"]);
    expect(report.unknown).toHaveLength(7);
    expect(report.total).toBe(4);
  });
  it("écrit, verrouille, refuse une empreinte périmée, puis annule", async () => {
    state.db = database();
    const stat = (id) => state.db.rows("player_season_stats").find((row) => row.id === id);
    const { report } = await (await call({ action: "preview", files })).json();
    stat("r1").minutes = 191;
    expect((await call({ action: "apply", files, fingerprint: report.fingerprint })).status).toBe(409);
    expect(stat("r5").minutes).toBe(2000);
    stat("r1").minutes = 190;
    expect(await (await call({ action: "apply", files, fingerprint: report.fingerprint })).json()).toMatchObject({ ok: true, written: 4 });
    expect(stat("r1")).toMatchObject({ appearances: 2, lineups: 2, minutes: 180, rating: null, locked: true, ext: { manual_check: { before: { appearances: 9, minutes: 190 } } } });
    expect(stat("r5")).toMatchObject({ appearances: 0, minutes: 0, locked: true });
    expect(stat("r7")).toMatchObject({ appearances: 9, locked: false });
    expect(stat("r6")).toMatchObject({ appearances: 4, locked: false });
    expect(state.db.rows("player_season_stats")).toHaveLength(7);
    const again = (await (await call({ action: "preview", files })).json()).report;
    expect(again).toMatchObject({ total: 0, undoable: 4, confirmed: 4 });
    expect(await (await call({ action: "undo", batch: again.batch })).json()).toEqual({ ok: true, restored: 3, removed: 1 });
    expect(stat("r1")).toMatchObject({ appearances: 9, lineups: 5, minutes: 190, rating: 7, locked: false, ext: weak });
    expect(state.db.rows("player_season_stats")).toHaveLength(6);
  });
  it("reconnaît la saison des fichiers et bloque une autre saison", async () => {
    expect(detectSeasonYear(["/2024-2025/ 2024/25 2023-2024 2001-02-20"])).toBe(2024);
    expect(detectSeasonYear(["2000-01-10"])).toBeNull();
    state.db = database();
    const other = [files[0].replaceAll("https://a.example/", "https://a.example/2022-2023/")];
    const { report } = await (await call({ action: "preview", files: other })).json();
    expect(report.errors[0]).toContain("2022-2023");
    expect((await call({ action: "apply", files: other, fingerprint: report.fingerprint })).status).toBe(409);
    expect(state.db.rows("player_season_stats")[0].locked).toBe(false);
  });
  it("n'écrit rien si un fichier contient une erreur", async () => {
    state.db = database();
    const bad = [csv(...squad("Alpha", "Alpha"), "X Y;2000-01-01;BEL;Alpha;;;;0;0;0;0;OK;;;")];
    expect((await call({ action: "apply", files: bad, fingerprint: "x" })).status).toBe(409);
    expect(state.db.rows("player_season_stats")[0].minutes).toBe(190);
  });
});
