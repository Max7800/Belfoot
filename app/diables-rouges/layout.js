import Breadcrumbs from "@/components/Breadcrumbs";
import OnlyAt from "@/components/OnlyAt";
import { sectionMetadata } from "@/lib/seo";

// Les sous-pages ont leur propre layout : elles ne reprennent pas cette adresse canonique.

export const metadata = sectionMetadata({ title: "Diables Rouges : matchs, sélection et résultats", description: "Les Diables Rouges et les sélections belges de jeunes : prochains matchs, résultats, joueurs sélectionnés et classement FIFA.", path: "/diables-rouges" });

export default function Layout({ children }) {
  return <>
    <OnlyAt path="/diables-rouges"><Breadcrumbs trail={[{ name: "Diables Rouges", href: "/diables-rouges" }]} /></OnlyAt>
    {children}
  </>;
}
