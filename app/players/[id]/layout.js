import { notFound, redirect } from "next/navigation";
import { publicServerClient } from "@/lib/publicServerClient";
import { loadPlayerIdentity, loadPlayerMetadata } from "@/lib/pageMetadataLoaders";
import { positionLabel } from "@/lib/positions";
import { nationalityList } from "@/lib/playerIdentity";
import { frenchNationName } from "@/lib/frenchNations";
import { playerStructuredData } from "@/lib/structuredSport";
import Breadcrumbs from "@/components/Breadcrumbs";
import { FirstPaintProvider } from "@/components/FirstPaint";
import PageIntro from "@/components/PageIntro";
import StructuredData from "@/components/StructuredData";

// Titre d'onglet et aperçu de partage de la page (la page elle-même est rendue côté navigateur).
export async function generateMetadata({ params }) {
  const { id } = await params;
  return loadPlayerMetadata(publicServerClient(), id);
}

function Intro({ player }) {
  const facts = [positionLabel(player.position), ...nationalityList(player.nationality).map(frenchNationName)].filter(Boolean).join(", ");
  return <PageIntro image={player.photo_url} round title={player.name} facts={facts}
    links={player.club ? [{ href: `/clubs/${player.club.id}`, label: player.club.name }] : []}
    text={`Saison en cours, derniers matchs, statistiques et parcours de ${player.name}.`} />;
}

export default async function Layout({ children, params }) {
  const { id } = await params;
  const player = await loadPlayerIdentity(publicServerClient(), id);
  if (player === null) notFound();
  // Deux identifiants chez le fournisseur : une seule fiche, la bonne.
  if (player?.duplicate_of) redirect(`/players/${player.duplicate_of}`);
  return <div className="mx-auto max-w-5xl">
    {player && <>
      <Breadcrumbs trail={[{ name: "Tous les joueurs", href: "/joueurs" }, { name: player.name, href: `/players/${player.id}` }]} />
      <StructuredData value={playerStructuredData(player)} />
    </>}
    <FirstPaintProvider content={player ? <Intro player={player} /> : null}>{children}</FirstPaintProvider>
  </div>;
}
