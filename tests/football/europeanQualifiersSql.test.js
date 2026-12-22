import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProjectionDb, readMigration } from "../helpers/finalProjectionDb";

const sql = await readMigration("20261222115430_complete_belgian_european_qualifiers");
const sheet = [...sql.matchAll(/^ {2}\('(\d+)','(\d+)','(\d+)','((?:[^']|'')+)',(\d+),(\d+),(\d+),(\d+),(\d+)\)/gm)]
  .map(([, fixture, club, ext, name, ...stats]) => ({ fixture, club, ext, name: name.replaceAll("''", "'"), stats: stats.map(Number) }));

// Compétition, score (équipe belge - adversaire), durée, buts contre son camp.
const matches = {
  1556544: ["3", 1, 1], 1556547: ["3", 3, 1], 1607565: ["3", 1, 0], 1607566: ["3", 3, 2], 1623435: ["3", 3, 0, 90, 1], 1623442: ["3", 3, 0],
  1556515: ["848", 0, 0], 1556533: ["848", 0, 0, 120], 1607583: ["848", 1, 0], 1607608: ["848", 1, 1], 1623390: ["848", 0, 0],
  1598825: ["2", 3, 3],
};
const id = (prefix, n) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const matchId = (fixture) => id("a", fixture), clubId = (ext) => id("b", ext), playerId = (ext) => id("c", ext);
const competitionId = (ext) => id("d", ext), seasonId = (ext) => id("e", ext);
let db;
const rows = async (query, params = []) => (await db.query(query, params)).rows;
const apply = () => db.exec(`begin; ${sql} commit;`).catch(async (error) => { await db.exec("rollback"); throw error; });
const total = async (ext, competition) => (await rows("select appearances,lineups,minutes,goals,assists,yellow,red,clean_sheets from public.final_player_season_floors where player_id=$1 and competition_id=$2", [playerId(ext), competitionId(competition)]))[0];

describe("contenu de la correction", () => {
  it("retrouve 11 joueurs sur le terrain à chaque minute et tous les buts belges", () => {
    expect(sheet).toHaveLength(185);
    expect(new Set(sheet.map(({ fixture, ext }) => fixture + ext)).size).toBe(185);
    for (const [fixture, [, goals, , duration = 90, ownGoals = 0]] of Object.entries(matches)) {
      const team = sheet.filter((row) => row.fixture === fixture);
      expect(new Set(team.map(({ club }) => club)).size).toBe(1);
      const sum = (index) => team.reduce((value, { stats }) => value + stats[index], 0);
      // Saliba, exclu à la 78e à Hammarby, retire 12 minutes à son équipe.
      expect(sum(0)).toBe(11 * duration - (fixture === "1556544" ? 12 : 0));
      expect(sum(1)).toBe(goals - ownGoals);
      expect(team.every(({ stats }) => stats[0] > 0 && stats[0] <= duration)).toBe(true);
    }
  });
});

describe("application sur une base isolée", () => {
  beforeEach(async () => {
    db = await createProjectionDb();
    const opponent = clubId("9999");
    for (const ext of ["554", "631", "1393", "9999"]) await db.query("insert into clubs values($1,'apifootball',$2)", [clubId(ext), ext]);
    for (const ext of ["2", "3", "848"]) {
      await db.query("insert into competitions values($1,'apifootball',$2,'Europe','hybrid','europe',true)", [competitionId(ext), ext]);
      await db.query("insert into seasons values($1,$2)", [seasonId(ext), competitionId(ext)]);
    }
    for (const ext of new Set(sheet.map((row) => row.ext))) await db.query("insert into players values($1,'apifootball',$2,false,true,'Belgium','Belgium')", [playerId(ext), ext]);
    for (const [fixture, [competition, scored, conceded, duration = 90, ownGoals = 0]] of Object.entries(matches)) {
      const club = clubId(sheet.find((row) => row.fixture === fixture).club);
      await db.query("insert into matches(id,competition_id,season_id,status,external_id,home_club_id,away_club_id,home_score,away_score,ext) values($1,$2,$3,'finished',$4,$5,$6,$7,$8,$9)",
        [matchId(fixture), competitionId(competition), seasonId(competition), fixture, club, opponent, scored, conceded, { status_short: duration === 120 ? "PEN" : "FT" }]);
      for (let index = 0; index < ownGoals; index++) await db.query("insert into match_events(match_id,club_id,type,detail) values($1,$2,'goal','Own Goal')", [matchId(fixture), club]);
    }
    for (const row of sheet) await db.query("insert into match_player_stats(match_id,competition_id,club_id,player_id,player_external_id,starter,position,ext) values($1,$2,$3,$4,$5,$6,$7,'{\"brut\":1}')",
      [matchId(row.fixture), competitionId(matches[row.fixture][0]), clubId(row.club), playerId(row.ext), row.ext, row.stats[0] > 45, row.name === "D. Roef" ? "G" : "M"]);
  });
  afterEach(() => db.close());

  it("complète les feuilles et les cumuls, avec la provenance", async () => {
    await apply();
    const player = (name) => sheet.find((row) => row.name === name).ext;
    expect(await total(player("D. Sikan"), "3")).toMatchObject({ appearances: 6, minutes: 473, goals: 5 });
    expect(await total(player("M. Cvetkovic"), "3")).toMatchObject({ appearances: 6, minutes: 340, goals: 3, assists: 1 });
    expect(await total(player("H. Goore"), "848")).toMatchObject({ goals: 1 });
    expect(await total(player("R. Florucz"), "2")).toMatchObject({ appearances: 1, minutes: 56, goals: 2 });
    // Deux matchs sans but encaissé contre Cherkasy, un à Göteborg et un contre Hibernian.
    expect(await total(player("D. Roef"), "848")).toMatchObject({ appearances: 5, minutes: 480, clean_sheets: 4 });
    const [sikan] = await rows("select ext,verified_goals,verified_goal_source from match_player_stats where player_external_id=$1 and match_id=$2", [player("D. Sikan"), matchId("1556544")]);
    expect(sikan).toMatchObject({ ext: { brut: 1, minutes_source: "composition-et-remplacements" }, verified_goals: 1 });
    expect(sikan.verified_goal_source).toMatch(/^https:/);
    expect(await rows("select 1 from match_player_stats where goals>0 and verified_goal_source is null or assists>0 and verified_assist_source is null")).toEqual([]);
  });

  it("n'applique rien si une minute a été fournie entre-temps, ni deux fois", async () => {
    const { fixture, ext } = sheet[0];
    await db.query("update match_player_stats set minutes=71 where match_id=$1 and player_external_id=$2", [matchId(fixture), ext]);
    await expect(apply()).rejects.toThrow("184 lignes trouvées au lieu de 185");
    expect(await rows("select minutes from match_player_stats where minutes is not null")).toEqual([{ minutes: 71 }]);
    await db.query("update match_player_stats set minutes=null");
    await apply();
    await expect(apply()).rejects.toThrow("0 lignes trouvées");
  });

  it("s'arrête si le score ne correspond plus aux buts attribués", async () => {
    await db.query("update matches set home_score=home_score+1 where external_id='1607565'");
    await expect(apply()).rejects.toThrow("buts et score ne correspondent pas");
    expect(await rows("select 1 from match_player_stats where minutes is not null")).toEqual([]);
  });
});
