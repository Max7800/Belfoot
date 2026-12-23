import Link from "next/link";

export const metadata = { title: "Page introuvable", robots: { index: false, follow: false } };

const DESTINATIONS = [["Accueil", "/"], ["Actualités", "/actus"], ["Compétitions", "/competitions"], ["Belges à l’étranger", "/belges-a-l-etranger"], ["Espoirs belges", "/espoirs-belges"], ["Tous les joueurs", "/joueurs"]];

export default function NotFound() {
  return <section className="mx-auto max-w-2xl py-8">
    <h1 className="text-3xl font-black">Page introuvable</h1>
    <p className="mt-2 text-sm leading-6 text-muted">Cette adresse ne mène à rien. La page a peut-être changé de place.</p>
    <ul className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">{DESTINATIONS.map(([label, href]) => <li key={href}><Link href={href} prefetch={false} className="flex min-h-12 items-center rounded-2xl border border-line/10 bg-surface px-4 text-sm font-bold transition hover:border-accent/40">{label}</Link></li>)}</ul>
  </section>;
}
