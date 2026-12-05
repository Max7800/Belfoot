import { publicServerClient } from "@/lib/publicServerClient";
import { loadCompetitionIdentity, loadCompetitionMetadata } from "@/lib/pageMetadataLoaders";
import { Suspense } from "react";
import CompetitionBannerPreload from "@/components/football/CompetitionBannerPreload";

// Titre d'onglet et aperçu de partage de la page (la page elle-même est rendue côté navigateur).
export async function generateMetadata({ params }) {
  const { slug } = await params;
  return loadCompetitionMetadata(publicServerClient(), slug);
}

async function BannerHint({ params }) {
  const { slug } = await params;
  const competition = await loadCompetitionIdentity(publicServerClient(), slug);
  return competition ? <CompetitionBannerPreload href={competition.banner_url || "/competition-banner.webp"} /> : null;
}

export default function Layout({ children, params }) {
  return <><Suspense fallback={null}><BannerHint params={params} /></Suspense>{children}</>;
}
