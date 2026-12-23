import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { publicServerClient } from "@/lib/publicServerClient";
import { loadPlayerIdentity, loadPlayerMetadata } from "@/lib/pageMetadataLoaders";
import { positionLabel } from "@/lib/positions";
import { nationalityList } from "@/lib/playerIdentity";
import { frenchNationName } from "@/lib/frenchNations";
import { playerStructuredData } from "@/lib/structuredSport";
import Breadcrumbs from "@/components/Breadcrumbs";
import { FirstPaintProvider } from "@/components/FirstPaint";
import InBrief from "@/components/InBrief";
import PageIntro from "@/components/PageIntro";
import { playersOfClub } from "@/lib/clubLinks";
import { readPlayerBrief } from "@/lib/playerBrief";
import { loadPublicDirectory } from "@/lib/publicDirectory";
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

// Lu en flux après la fiche : jamais une seconde d'attente de plus pour l'ouvrir.
async function Brief({ player }) {
  const [brief, directory] = await Promise.all([/belg/i.test(player.nationality || "") ? readPlayerBrief(player.id) : null, loadPublicDirectory().catch(() => null)]);
  return <InBrief title={`${player.name} en bref`} sentences={brief?.sentences} groups={[
    { label: "Passé par", links: brief?.previous },
    { label: `Aussi à ${player.club?.name}`, links: playersOfClub(directory, player.club?.id, { except: player.id, limit: 16 }) },
  ]} />;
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
    {player && <Suspense fallback={null}><Brief player={player} /></Suspense>}
  </div>;
}
