import { publicServerClient } from "@/lib/publicServerClient";
import { loadPlayerIdentity, loadPlayerMetadata } from "@/lib/pageMetadataLoaders";
import Breadcrumbs from "@/components/Breadcrumbs";

// Titre d'onglet et aperçu de partage de la page (la page elle-même est rendue côté navigateur).
export async function generateMetadata({ params }) {
  const { id } = await params;
  return loadPlayerMetadata(publicServerClient(), id);
}

export default async function Layout({ children, params }) {
  const { id } = await params;
  const player = await loadPlayerIdentity(publicServerClient(), id);
  return <div className="mx-auto max-w-5xl">
    {player && <Breadcrumbs trail={[{ name: "Tous les joueurs", href: "/joueurs" }, { name: player.name, href: `/players/${player.id}` }]} />}
    {children}
  </div>;
}
