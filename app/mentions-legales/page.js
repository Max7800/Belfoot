import { buildMetadata } from "@/lib/seo";
import { readLegalIdentity } from "@/lib/readLegalIdentity";
import LegalDate from "@/components/LegalDate";

export const dynamic = "force-dynamic";
const UNKNOWN = "information bientôt disponible";

// Base rédigée à faire relire (je ne suis pas juriste). Éditeur, contact et adresse se
// saisissent dans l'administration (Apparence du site, Mentions légales).
export const metadata = buildMetadata({ title: "Mentions légales", description: "Mentions légales du site Belfoot.", path: "/mentions-legales" });

export default async function MentionsLegalesPage() {
  const legal = await readLegalIdentity();
  return (
    <div className="mx-auto max-w-2xl space-y-5 py-4 text-sm leading-6 text-muted">
      <div>
        <h1 className="text-2xl font-black text-content">Mentions légales</h1>
        <LegalDate legal={legal} />
      </div>

      <section>
        <h2 className="mb-1 font-bold text-content">Éditeur du site</h2>
        <p>
          {legal.publisher
            ? <>Belfoot est édité par {[legal.publisher, legal.status.toLowerCase(), legal.address].filter(Boolean).join(", ")}.</>
            : <>Éditeur : {UNKNOWN}.</>}<br />
          {legal.number && <>Numéro d&apos;entreprise : {legal.number}.<br /></>}
          Contact : {legal.email ? <a href={`mailto:${legal.email}`} className="underline">{legal.email}</a> : UNKNOWN}.<br />
          Responsable de la publication : {legal.publisher || UNKNOWN}.
        </p>
      </section>

      <section>
        <h2 className="mb-1 font-bold text-content">Hébergement</h2>
        <p>
          Le site est hébergé par <strong>Vercel Inc.</strong>, 340 S Lemon Ave #4133, Walnut, CA 91789, États-Unis
          (vercel.com). La base de données et l&apos;authentification sont fournies par <strong>Supabase</strong> (supabase.com).
        </p>
      </section>

      <section>
        <h2 className="mb-1 font-bold text-content">Propriété intellectuelle</h2>
        <p>
          Le contenu éditorial de Belfoot (textes, analyses, mise en page) est protégé et ne peut être reproduit sans
          autorisation. Les données sportives (résultats, classements, effectifs, transferts) proviennent de fournisseurs
          tiers (dont API-Football / API-Sports) et de sources publiques ; elles sont fournies à titre informatif, sans
          garantie d&apos;exactitude. Les noms, logos et marques des clubs et compétitions restent la propriété de leurs
          titulaires respectifs.
        </p>
      </section>

      <section>
        <h2 className="mb-1 font-bold text-content">Indépendance</h2>
        <p>
          Belfoot est un site indépendant, créé par des passionnés. Il n&apos;est affilié ni à l&apos;Union royale belge des
          sociétés de football-association (URBSFA / RBFA), ni à la Pro League, ni à aucun club ou compétition.
        </p>
      </section>

      <section>
        <h2 className="mb-1 font-bold text-content">Contact</h2>
        <p>Pour toute question : {legal.email || UNKNOWN}.</p>
      </section>
    </div>
  );
}
