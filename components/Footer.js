import Link from "next/link";
import siteConfig from "@/config/site";
// Toutes les pages principales à un clic de n'importe où, pour les visiteurs et les moteurs.
const GROUPS = [
  { title: "Football belge", links: [["Pro League", "/competitions/pro-league"], ["Challenger Pro League", "/competitions/challenger-pro-league"], ["Croky Cup", "/competitions/croky-cup"], ["Matchs", "/matchs"], ["Classements", "/classement"], ["Coefficient UEFA", "/coefficient-uefa"]] },
  { title: "Nos Belges", links: [["Belges à l’étranger", "/belges-a-l-etranger"], ["Espoirs belges", "/espoirs-belges"], ["Diables Rouges", "/diables-rouges"], ["Matchs des sélections", "/diables-rouges/matchs"], ["Tous les joueurs", "/joueurs"], ["Clubs", "/clubs"]] },
  { title: "Belfoot", links: [["Actualités", "/actus"], ["Scores en direct", "/direct"], ["Toutes les compétitions", "/competitions"], ["Le Noyau, le forum", "/forum"], ["Proposer un sujet", "/proposer"]] },
];

export default function Footer() {
  const links = Object.entries(siteConfig.socials || {}).filter(([, v]) => v);
  return (
    <footer className="border-t border-line/10 py-8 text-center text-sm text-muted">
      <nav aria-label="Plan du site" className="mx-auto mb-8 grid max-w-6xl grid-cols-2 gap-x-4 gap-y-6 px-4 text-left sm:grid-cols-3">
        {GROUPS.map(({ title, links: entries }) => <div key={title} className="last:col-span-2 sm:last:col-span-1">
          <h2 className="text-sm font-bold text-content">{title}</h2>
          <ul className="mt-1 [div:last-child>&]:grid [div:last-child>&]:grid-cols-2 [div:last-child>&]:gap-x-4 sm:[div:last-child>&]:block">{entries.map(([label, href]) => <li key={href}><Link href={href} prefetch={false} className="block py-1.5 hover:text-content">{label}</Link></li>)}</ul>
        </div>)}
      </nav>
      <div>© {new Date().getFullYear()} {siteConfig.name}</div>
      {links.length > 0 && (
        <div className="mt-2 flex justify-center gap-4">
          {links.map(([k, v]) => <a key={k} href={v} className="capitalize hover:text-content">{k}</a>)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap justify-center gap-4 text-xs">
        <Link prefetch={false} href="/cgu" className="hover:text-content">Conditions d&apos;utilisation</Link>
        <Link prefetch={false} href="/confidentialite" className="hover:text-content">Confidentialité</Link>
        <Link prefetch={false} href="/confidentialite#medias-externes" className="hover:text-content">Préférences des médias</Link>
        <Link prefetch={false} href="/mentions-legales" className="hover:text-content">Mentions légales</Link>
      </div>
    </footer>
  );
}
