import { notFound } from "next/navigation";
import { publicServerClient } from "@/lib/publicServerClient";
import { loadMatchIdentity, loadMatchMetadata } from "@/lib/pageMetadataLoaders";
import { competitionPath } from "@/lib/competitionRoutes";
import { matchStructuredData } from "@/lib/structuredSport";
import Breadcrumbs from "@/components/Breadcrumbs";
import { FirstPaintProvider } from "@/components/FirstPaint";
import PageIntro from "@/components/PageIntro";
import StructuredData from "@/components/StructuredData";

// Titre d'onglet et aperçu de partage de la page (la page elle-même est rendue côté navigateur).
export async function generateMetadata({ params }) {
  const { id } = await params;
  return loadMatchMetadata(publicServerClient(), id);
}

function Intro({ match, home, away, competition }) {
  const finished = match.status === "finished" && match.home_score != null && match.away_score != null;
  const date = match.kickoff ? new Date(match.kickoff).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" }) : null;
  return <PageIntro title={finished ? `${home.name} ${match.home_score}-${match.away_score} ${away.name}` : `${home.name} – ${away.name}`}
    facts={[competition?.name, date].filter(Boolean).join(", ")} links={[home, away].map((club) => ({ href: `/clubs/${club.id}`, label: club.name }))}
    text="Score, compositions, buteurs et notes des joueurs." />;
}

export default async function Layout({ children, params }) {
  const { id } = await params;
  const identity = await loadMatchIdentity(publicServerClient(), id);
  if (identity === null) notFound();
  const { match, home, away, competition } = identity || {};
  const named = Boolean(home?.name && away?.name);
  const structured = named ? matchStructuredData(identity) : null;
  const trail = [competition?.public_visible ? { name: "Compétitions", href: "/competitions" } : { name: "Matchs", href: "/matchs" }];
  if (competition?.public_visible) trail.push({ name: competition.name, href: competitionPath(competition) });
  if (named) trail.push({ name: `${home.name} – ${away.name}`, href: `/matchs/${id}` });
  return <div className="mx-auto max-w-5xl">
    {named && <Breadcrumbs trail={trail} />}
    {structured && <StructuredData value={structured} />}
    <FirstPaintProvider content={named ? <Intro match={match} home={home} away={away} competition={competition} /> : null}>{children}</FirstPaintProvider>
  </div>;
}
