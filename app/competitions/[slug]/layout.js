import { publicServerClient } from "@/lib/publicServerClient";
import { loadCompetitionIdentity, loadCompetitionMetadata } from "@/lib/pageMetadataLoaders";
import { Suspense } from "react";
import CompetitionBannerPreload from "@/components/football/CompetitionBannerPreload";
import Breadcrumbs from "@/components/Breadcrumbs";
import { competitionPath } from "@/lib/competitionRoutes";

// Titre d'onglet et aperçu de partage de la page (la page elle-même est rendue côté navigateur).
export async function generateMetadata({ params }) {
  const { slug } = await params;
  return loadCompetitionMetadata(publicServerClient(), slug);
}

async function BannerHint({ params }) {
  const { slug } = await params;
  const competition = await loadCompetitionIdentity(publicServerClient(), slug);
  if (!competition) return null;
  return <>
    <CompetitionBannerPreload href={competition.banner_url || "/competition-banner.webp"} />
    <Breadcrumbs trail={[
      { name: "Compétitions", href: "/competitions" },
      { name: competition.header_title?.trim() || competition.name, href: competitionPath(competition) },
    ]} />
  </>;
}

export default function Layout({ children, params }) {
  return <><Suspense fallback={null}><BannerHint params={params} /></Suspense>{children}</>;
}
