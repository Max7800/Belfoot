"use client";
import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { readPublicSettings } from "./sharedPublicSettings";
import { nationalityBadges } from "./nationalities";
import { UEFA_RANKING_STATE, formatUefaPoints, uefaBelgiumEntry } from "./uefaCountryRanking";

const RANKING_KEYS = ["rankings", UEFA_RANKING_STATE, "football_fifa_rankings_auto", "football_fifa_rankings_enabled"];

// Les valeurs manuelles restent disponibles si aucun classement automatique n'a été reçu.
export function normalizeRankings(raw = {}) {
  const fifa = Array.isArray(raw?.fifa)
    ? raw.fifa.filter((r) => r && r.nation).map((r) => ({ rank: r.rank ?? "", nation: r.nation, points: r.points ?? "", isBelgium: !!r.isBelgium }))
    : [];
  const u = raw?.uefa && typeof raw.uefa === "object" ? raw.uefa : {};
  return { fifa, uefa: { rank: u.rank ?? "", points: u.points ?? "", trend: u.trend || "" } };
}

export function useRankings() {
  const [r, setR] = useState(() => normalizeRankings());
  useEffect(() => {
    readPublicSettings(supabase, RANKING_KEYS)
      .then((settings) => {
        const manual = normalizeRankings(settings.rankings);
        const uefaRanking = settings[UEFA_RANKING_STATE];
        const belgium = uefaBelgiumEntry(uefaRanking);
        const uefa = belgium
          ? { rank: belgium.rank, points: formatUefaPoints(belgium.total), trend: uefaRanking.trend }
          : manual.uefa;
        const snapshot = settings.football_fifa_rankings_auto;
        if (settings.football_fifa_rankings_enabled !== false && Array.isArray(snapshot?.entries) && snapshot.entries.length >= 150 && snapshot.entries.some((entry) => entry.code === "BEL")) {
          const entries = snapshot.entries.filter((entry) => entry.rank <= 10 || entry.code === "BEL");
          setR({ uefa, fifa: entries.map((entry) => ({ ...entry, nation: nationalityBadges(entry.nation)[0]?.label || entry.nation, isBelgium: entry.code === "BEL" })), fifaCheckedAt: snapshot.checkedAt, fifaPublishedAt: snapshot.publishedAt, fifaSource: snapshot.source });
        } else setR({ ...manual, uefa });
      })
      .catch(() => {});
  }, []);
  return r;
}
