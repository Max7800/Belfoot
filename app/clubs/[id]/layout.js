import { publicServerClient } from "@/lib/publicServerClient";
import { loadClubIdentity, loadClubMetadata } from "@/lib/pageMetadataLoaders";
import Breadcrumbs from "@/components/Breadcrumbs";

// Titre d'onglet et aperçu de partage de la page (la page elle-même est rendue côté navigateur).
export async function generateMetadata({ params }) {
  const { id } = await params;
  return loadClubMetadata(publicServerClient(), id);
}

export default async function Layout({ children, params }) {
  const { id } = await params;
  const club = await loadClubIdentity(publicServerClient(), id);
  return <>
    {club && <Breadcrumbs trail={[{ name: "Clubs", href: "/clubs" }, { name: club.name, href: `/clubs/${club.id}` }]} />}
    {children}
  </>;
}
