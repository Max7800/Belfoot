import { publicServerClient } from "@/lib/publicServerClient";
import { loadCompetitionIdentity, loadCompetitionMetadata, loadCompetitionSeason } from "@/lib/pageMetadataLoaders";
import { Suspense } from "react";
import CompetitionBannerPreload from "@/components/football/CompetitionBannerPreload";
import Breadcrumbs from "@/components/Breadcrumbs";
import { competitionPath } from "@/lib/competitionRoutes";
import { FirstPaintProvider } from "@/components/FirstPaint";
import InBrief from "@/components/InBrief";
import PageIntro from "@/components/PageIntro";
import { readCompetitionClubs } from "@/lib/competitionBrief";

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

async function Intro({ params }) {
  const { slug } = await params;
  const db = publicServerClient();
  const competition = await loadCompetitionIdentity(db, slug);
  if (!competition) return <p className="text-muted">Chargement…</p>;
  const name = competition.header_title?.trim() || competition.name;
  const season = await loadCompetitionSeason(db, competition.id);
  return <PageIntro image={competition.logo_url} title={name} facts={season && `Saison ${season}`} text={`Classement, calendrier, résultats, buteurs et statistiques : ${name}.`} />;
}

async function Clubs({ params }) {
  const { slug } = await params;
  const competition = await loadCompetitionIdentity(publicServerClient(), slug);
  if (!competition || competition.public_visible === false) return null;
  const known = await readCompetitionClubs(competition.id);
  const name = competition.header_title?.trim() || competition.name;
  return known?.clubs.length ? <InBrief title={`${name} ${known.season} en bref`} sentences={[`${known.clubs.length} équipes au programme de la saison ${known.season}.`]} groups={[{ label: "Les équipes", links: known.clubs }]} /> : null;
}

// Lecture en flux : la page n'attend pas la base pour s'ouvrir.
export default function Layout({ children, params }) {
  return <>
    <Suspense fallback={null}><BannerHint params={params} /></Suspense>
    <FirstPaintProvider content={<Suspense fallback={<div className="h-52 animate-pulse rounded-3xl bg-surface" />}><Intro params={params} /></Suspense>}>{children}</FirstPaintProvider>
    <Suspense fallback={null}><Clubs params={params} /></Suspense>
  </>;
}
