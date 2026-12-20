import { publicServerClient } from "@/lib/publicServerClient";
import { loadMatchIdentity, loadMatchMetadata } from "@/lib/pageMetadataLoaders";
import { competitionPath } from "@/lib/competitionRoutes";
import Breadcrumbs from "@/components/Breadcrumbs";

// Titre d'onglet et aperçu de partage de la page (la page elle-même est rendue côté navigateur).
export async function generateMetadata({ params }) {
  const { id } = await params;
  return loadMatchMetadata(publicServerClient(), id);
}

export default async function Layout({ children, params }) {
  const { id } = await params;
  const identity = await loadMatchIdentity(publicServerClient(), id);
  const { home, away, competition } = identity || {};
  const trail = [competition?.public_visible ? { name: "Compétitions", href: "/competitions" } : { name: "Matchs", href: "/matchs" }];
  if (competition?.public_visible) trail.push({ name: competition.name, href: competitionPath(competition) });
  if (home?.name && away?.name) trail.push({ name: `${home.name} – ${away.name}`, href: `/matchs/${id}` });
  return <div className="mx-auto max-w-5xl">
    {home?.name && away?.name && <Breadcrumbs trail={trail} />}
    {children}
  </div>;
}
