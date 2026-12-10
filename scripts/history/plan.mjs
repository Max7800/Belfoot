#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { planPlayerHistory, planCompetitionArchives } from "../../lib/historyRefreshPlan.js";
export function createReport(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) throw new Error("Instantané invalide");
  if (!Array.isArray(snapshot.players) || !Array.isArray(snapshot.competitions)) throw new Error("Listes players et competitions requises");
  const players = planPlayerHistory(snapshot.players, snapshot.currentStartYear), competitions = planCompetitionArchives(snapshot.competitions, snapshot.currentStartYear);
  const count = (rows) => rows.reduce((totals, row) => ({ ...totals, [row.action]: (totals[row.action] || 0) + 1 }), {});
  return { snapshotAt: snapshot.snapshotAt || null, currentStartYear: snapshot.currentStartYear, warning: "Simulation hors ligne : couverture non vérifiée, aucun import effectué, coûts API et CPU inconnus.", players: { count: players.players, alreadyProcessed: players.completed, actions: count(players.work), issues: players.issues, work: players.work }, competitions: { count: snapshot.competitions.length, alreadyVerified: competitions.verified, actions: count(competitions.work), work: competitions.work } };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { if (process.argv.length !== 3) throw new Error("Usage : node scripts/history/plan.mjs instantane.json"); process.stdout.write(`${JSON.stringify(createReport(JSON.parse(await readFile(process.argv[2], "utf8"))), null, 2)}\n`); }
  catch (error) { process.stderr.write(`Impossible de produire le plan : ${error.message}\n`); process.exitCode = 1; }
}
