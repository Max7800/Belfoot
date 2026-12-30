import { unstable_cache } from "next/cache";
import Link from "next/link";
import ProspectsExplorer from "@/components/football/ProspectsExplorer";
import StructuredData from "@/components/StructuredData";
import { absoluteUrl } from "@/lib/siteUrl";
import { readSharedProspects } from "@/lib/sharedProspects";

// Page servie toute faite, refaite chaque nuit (lib/nightlyRefresh.js) : 26 h, soit NIGHTLY_SECONDS.
export const revalidate = 93600;
export const maxDuration = 180;

// La base n'est jamais lue pendant la compilation (déploiement en échec le 22/12/2026).
// La page compilée est donc vide et périmée après une seconde : la première visite
// prépare la vraie. Ensuite, une lecture en échec garde la dernière bonne version.
const emptyBuild = unstable_cache(async () => null, ["espoirs-compilation"], { revalidate: 1 });
const loadProspects = () => process.env.NEXT_PHASE === "phase-production-build" ? emptyBuild() : readSharedProspects();

// Liste complète en liens simples : lisible sans JavaScript et par les moteurs.
function PlayerIndex({ prospects }) {
  const clubs = new Map();
  for (const { player, club } of prospects) clubs.set(club.name, [...(clubs.get(club.name) || []), player]);
  const groups = [...clubs].sort(([a], [b]) => a.localeCompare(b, "fr"));
  return <details className="rounded-2xl border border-line/10 bg-surface/60 text-content">
    <summary className="cursor-pointer px-5 py-4 text-base font-bold">Tous les joueurs, club par club</summary>
    <div className="gap-x-8 px-5 pb-6 sm:columns-2 lg:columns-3">{groups.map(([club, players]) => <p key={club} className="mb-3 break-inside-avoid text-sm leading-6 text-muted"><b className="block text-content">{club}</b>{players.map((player, index) => <span key={player.id}>{index > 0 && ", "}<Link href={`/players/${player.id}`} prefetch={false} className="underline decoration-line/30 underline-offset-4 hover:decoration-rose-400">{player.name}</Link></span>)}</p>)}</div>
  </details>;
}

export default async function BelgianProspectsPage() {
  const data = await loadProspects();
  const first = (data?.prospects || []).slice(0, 24);
  return <>
    {first.length > 0 && <StructuredData value={{
      "@context": "https://schema.org", "@type": "ItemList", name: "Espoirs et relève du football belge", numberOfItems: data.prospects.length,
      itemListElement: first.map((item, index) => ({ "@type": "ListItem", position: index + 1, url: absoluteUrl(`/players/${item.player.id}`), name: item.player.name })),
    }} />}
    <ProspectsExplorer initial={data}>{data ? <PlayerIndex prospects={data.prospects} /> : null}</ProspectsExplorer>
  </>;
}
