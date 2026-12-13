import { Suspense } from "react";
import { buildMetadata } from "@/lib/seo";
import NationalTeamDirectory from "@/components/football/NationalTeamDirectory";

export const metadata = buildMetadata({ title: "Matchs des Diables Rouges", description: "Le calendrier et les résultats des Diables Rouges et des sélections belges.", path: "/diables-rouges/matchs" });

export default function NationalTeamMatchesPage() {
  return <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-surface" />}><NationalTeamDirectory mode="matches" /></Suspense>;
}
