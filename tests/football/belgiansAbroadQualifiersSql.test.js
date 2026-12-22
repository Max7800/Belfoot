import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProjectionDb, readMigration } from "../helpers/finalProjectionDb";

const sql = await readMigration("20261222121751_complete_belgians_abroad_european_qualifiers");
const sheet = [...sql.matchAll(/^ {2}\('(\d+)','(\d+)','(\d+)',(\d+),(\d+),(\d+),(\d+),(\d+)\)/gm)]
  .map(([, fixture, club, player, ...stats]) => ({ fixture, club, player, stats: stats.map(Number) }));
const id = (prefix, n) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RAEMAEKERS = "153287", LUKEBAKIO = "25458", VAN_HOORENBEECK = "8935";
let db;
const rows = async (query, params = []) => (await db.query(query, params)).rows;
const apply = () => db.exec(`begin; ${sql} commit;`).catch(async (error) => { await db.exec("rollback"); throw error; });

describe("qualifications des Belges suivis à l'étranger", () => {
  beforeEach(async () => {
    db = await createProjectionDb();
    const competition = id("d", 3), season = id("e", 3), opponent = id("b", 0);
    await db.query("insert into competitions values($1,'apifootball','3','Ligue Europa','hybrid','europe',true)", [competition]);
    await db.query("insert into seasons values($1,$2)", [season, competition]);
    for (const club of new Set(["0", ...sheet.map((row) => row.club)])) await db.query("insert into clubs values($1,'apifootball',$2)", [id("b", club), club]);
    for (const player of new Set(sheet.map((row) => row.player))) await db.query("insert into players values($1,'apifootball',$2,true,true,'Belgium','X')", [id("c", player), player]);
    for (const { fixture, club } of sheet) await db.query("insert into matches(id,competition_id,season_id,status,external_id,home_club_id,away_club_id,home_score,away_score) values($1,$2,$3,'finished',$4,$5,$6,1,1) on conflict do nothing",
      [id("a", fixture), competition, season, fixture, id("b", club), opponent]);
    // Trabzonspor – Ferencváros oppose deux clubs de la liste.
    for (const fixture of ["1623439", "1623445"]) await db.query("update matches set home_club_id=$2,away_club_id=$3 where external_id=$1", [fixture, id("b", 998), id("b", 651)]);
    for (const { fixture, club, player } of sheet) await db.query("insert into match_player_stats(match_id,competition_id,club_id,player_id,player_external_id,starter,position) values($1,$2,$3,$4,$5,true,'D')",
      [id("a", fixture), competition, id("b", club), id("c", player), player]);
    // Le fournisseur compte déjà une partie de la campagne de Van Hoorenbeeck.
    await db.query("insert into player_season_stats(id,player_id,club_id,competition_id,season_id,season,locked,appearances,lineups,minutes,goals,assists,yellow,red) values($1,$2,$3,$4,$5,'2026',false,4,4,180,1,0,1,0)",
      [id("f", 1), id("c", VAN_HOORENBEECK), id("b", 608), competition, season]);
  });
  afterEach(() => db.close());

  it("cible 40 feuilles distinctes et trois buts sourcés", () => {
    expect(sheet).toHaveLength(40);
    expect(new Set(sheet.map(({ fixture, player }) => fixture + player)).size).toBe(40);
    expect(sheet.reduce((sum, { stats }) => sum + stats[1], 0)).toBe(3);
    expect(sheet.every(({ stats }) => stats[0] > 0 && stats[0] <= 120)).toBe(true);
  });

  it("complète les cumuls sans recompter ce que le fournisseur connaît déjà", async () => {
    await apply();
    const publicTotals = async (player) => (await rows("select minutes,goals,assists from public_reconciled_player_season_stats where player_id=$1", [id("c", player)]));
    expect(await publicTotals(RAEMAEKERS)).toEqual([{ minutes: 720, goals: 1, assists: 0 }]);
    expect(await publicTotals(LUKEBAKIO)).toEqual([{ minutes: 110, goals: 1, assists: 1 }]);
    const [vanHoorenbeeck] = await publicTotals(VAN_HOORENBEECK);
    expect(vanHoorenbeeck).toMatchObject({ goals: 1, minutes: 452 });
    expect(await rows("select 1 from match_player_stats where goals>0 and verified_goal_source is null or assists>0 and verified_assist_source is null")).toEqual([]);
  });

  it("n'applique rien si une minute a été fournie entre-temps, ni deux fois", async () => {
    await db.query("update match_player_stats set minutes=71 where match_id=$1 and player_external_id=$2", [id("a", sheet[0].fixture), sheet[0].player]);
    await expect(apply()).rejects.toThrow("39 lignes trouvées au lieu de 40");
    expect(await rows("select minutes from match_player_stats where minutes is not null")).toEqual([{ minutes: 71 }]);
    await db.query("update match_player_stats set minutes=null");
    await apply();
    await expect(apply()).rejects.toThrow("0 lignes trouvées");
  });
});
