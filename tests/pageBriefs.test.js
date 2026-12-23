import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("next/cache", () => ({ unstable_cache: (load) => load }));
import InBrief from "@/components/InBrief";
import Breadcrumbs from "@/components/Breadcrumbs";
import { buildPlayerBrief, loadPlayerBrief } from "@/lib/playerBrief";
import { playersOfClub } from "@/lib/clubLinks";
import { GET as llms } from "@/app/llms.txt/route";
import { createFakeSupabase } from "./helpers/fakeSupabase";

// Joueur fictif.
const NOW = new Date("2026-12-23T12:00:00Z");
const player = { id: "p", name: "J. Exemple", first_name: "Jules", position: "Attacker", nationality: "Belgium, Morocco", birth_date: "2006-02-06", club_id: "b", active: true, tracked: true, ext: {} };
const clubs = [{ id: "a", name: "Ancien Club", team_type: "first_team", ext: { country: "Belgium" } }, { id: "b", name: "Nouveau Club", team_type: "first_team", ext: { country: "England" } }, { id: "n", name: "Belgique U21", team_type: "national", ext: {} }];
const stat = (id, club_id, competition_id, extra) => ({ id, player_id: "p", club_id, competition_id, season: "2026-2027", appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, source: "apifootball", ...extra });
const seed = () => ({
  players: [player], clubs,
  competitions: [{ id: "l", name: "Championship", competition_type: "league", ext: {} }, { id: "c", name: "FA Cup", competition_type: "cup", ext: {} }, { id: "u", name: "Euro U21", competition_type: "cup", ext: {} }],
  player_team_seasons: [{ id: "1", player_id: "p", club_id: "a", season: "2025-2026", season_start_year: 2025, active: false }, { id: "2", player_id: "p", club_id: "b", season: "2026-2027", season_start_year: 2026, active: true, is_primary: true, joined_at: "2026-08-01" }],
  match_player_stats: [],
  public_reconciled_player_season_stats: [stat("s1", "b", "l", { appearances: 12, minutes: 840, goals: 3, assists: 1 }), stat("s2", "b", "c", { appearances: 1, minutes: 20 }), stat("s3", "n", "u", { appearances: 4, minutes: 300, goals: 2 })],
});

describe("en bref d'un joueur", () => {
  it("identité, club, saison en club sans la sélection, parcours en liens", async () => {
    const brief = await loadPlayerBrief(createFakeSupabase(seed()), "p", NOW);
    expect(brief.sentences).toEqual([
      "Jules Exemple est un attaquant belge de 20 ans, né le 6 février 2006 (autre nationalité : Maroc).",
      "Club actuel : Nouveau Club (Angleterre).",
      "Saison 2026-2027 en club : 13 matchs joués, 860 minutes, 3 buts et 1 passe décisive.",
      "Par compétition : Championship (12 matchs, 3 buts) et FA Cup (1 match, 0 but).",
    ]);
    expect(brief.previous).toEqual([{ href: "/clubs/a", label: "Ancien Club" }]);
  });
  it("rien d'inventé : sans date, sans saison ni preuve de club", () => {
    expect(buildPlayerBrief({ player: { ...player, birth_date: null, position: null, nationality: "Belgium" }, club: clubs[0], confirmed: false, rows: [], competitions: {}, clubs: {}, stints: [] }, NOW).sentences)
      .toEqual(["Jules Exemple est un footballeur belge.", "Dernier club connu : Ancien Club (Belgique)."]);
  });
  it("étranger ou joueuse : pas de phrase", async () => {
    const foreign = seed(); foreign.players = [{ ...player, nationality: "France" }];
    expect(await loadPlayerBrief(createFakeSupabase(foreign), "p", NOW)).toBeNull();
    const women = seed(); women.clubs = clubs.map((club) => club.id === "b" ? { ...club, team_type: "women" } : club);
    expect(await loadPlayerBrief(createFakeSupabase(women), "p", NOW)).toBeNull();
    const alone = seed(); alone.players = [{ ...player, club_id: null }]; alone.player_team_seasons = [];
    expect(await loadPlayerBrief(createFakeSupabase(alone), "p", NOW)).toBeNull();
  });
});

it("maillage : coéquipiers de l'annuaire, sans le joueur lui-même ; bloc vide absent", () => {
  const directory = { players: [{ id: "p", name: "Jules Exemple", club: { id: "b" } }, { id: "q", name: "Ali Autre", club: { id: "b" } }, { id: "r", name: "Un Ailleurs", club: { id: "a" } }] };
  expect(playersOfClub(directory, "b", { except: "p" })).toEqual([{ href: "/players/q", label: "Ali Autre" }]);
  expect(playersOfClub(null, "b")).toEqual([]);
  expect(renderToStaticMarkup(h(InBrief, { title: "Vide", groups: [{ label: "Rien", links: [] }] }))).toBe("");
  expect(renderToStaticMarkup(h(InBrief, { title: "Jules en bref", sentences: ["Une phrase."], groups: [{ label: "Aussi à Club", links: playersOfClub(directory, "b") }] }))).toContain('href="/players/q"');
});

it("fil d'Ariane invisible : seules les données structurées restent", () => {
  const html = renderToStaticMarkup(h(Breadcrumbs, { visible: false, trail: [{ name: "Le Noyau", href: "/forum" }] }));
  expect(html).toContain("BreadcrumbList");
  expect(html).not.toContain("<nav");
});

it("llms.txt : pages principales en adresses complètes", async () => {
  const text = await llms().text();
  expect(text).toMatch(/^# Belfoot\n/);
  for (const path of ["/competitions/pro-league", "/belges-a-l-etranger", "/espoirs-belges", "/sitemap.xml"]) expect(text).toMatch(new RegExp(`\\(https?://[^)]+${path}\\)`));
});
