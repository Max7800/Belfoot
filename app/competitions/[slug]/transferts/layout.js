import { publicServerClient } from "@/lib/publicServerClient";
import { loadCompetitionIdentity, loadCompetitionTransfersMetadata } from "@/lib/pageMetadataLoaders";
import { competitionPath } from "@/lib/competitionRoutes";
import Breadcrumbs from "@/components/Breadcrumbs";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  return loadCompetitionTransfersMetadata(publicServerClient(), slug);
}

// Le layout de la compétition affiche déjà son chemin ; celui-ci le complète pour les moteurs.
export default async function Layout({ children, params }) {
  const competition = await loadCompetitionIdentity(publicServerClient(), (await params).slug);
  const path = competition && competitionPath(competition);
  return <>
    {competition && <Breadcrumbs visible={false} trail={[{ name: "Compétitions", href: "/competitions" }, { name: competition.header_title?.trim() || competition.name, href: path }, { name: "Transferts", href: `${path}/transferts` }]} />}
    {children}
  </>;
}
