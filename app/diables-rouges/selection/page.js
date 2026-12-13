import { Suspense } from "react";
import { buildMetadata } from "@/lib/seo";
import NationalTeamDirectory from "@/components/football/NationalTeamDirectory";

export const metadata = buildMetadata({ title: "Sélection des Diables Rouges", description: "Les joueurs convoqués en équipe nationale belge et dans les sélections de jeunes.", path: "/diables-rouges/selection" });

export default function NationalTeamSquadPage() {
  return <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-surface" />}><NationalTeamDirectory mode="squad" /></Suspense>;
}
