import { notFound } from "next/navigation";
import { publicServerClient } from "@/lib/publicServerClient";
import { loadClubIdentity, loadClubMetadata } from "@/lib/pageMetadataLoaders";
import { frenchNationName } from "@/lib/frenchNations";
import { clubStructuredData } from "@/lib/structuredSport";
import Breadcrumbs from "@/components/Breadcrumbs";
import { FirstPaintProvider } from "@/components/FirstPaint";
import PageIntro from "@/components/PageIntro";
import StructuredData from "@/components/StructuredData";

// Titre d'onglet et aperçu de partage de la page (la page elle-même est rendue côté navigateur).
export async function generateMetadata({ params }) {
  const { id } = await params;
  return loadClubMetadata(publicServerClient(), id);
}

export default async function Layout({ children, params }) {
  const { id } = await params;
  const club = await loadClubIdentity(publicServerClient(), id);
  if (club === null) notFound();
  return <>
    {club && <>
      <Breadcrumbs trail={[{ name: "Clubs", href: "/clubs" }, { name: club.name, href: `/clubs/${club.id}` }]} />
      <StructuredData value={clubStructuredData(club)} />
    </>}
    <FirstPaintProvider content={club ? <PageIntro image={club.logo_url} title={club.name} facts={frenchNationName(club.ext?.country)} text={`Effectif, matchs, résultats et statistiques : ${club.name}.`} /> : null}>{children}</FirstPaintProvider>
  </>;
}
