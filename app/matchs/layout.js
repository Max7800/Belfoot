import Breadcrumbs from "@/components/Breadcrumbs";
import OnlyAt from "@/components/OnlyAt";
import { sectionMetadata } from "@/lib/seo";

// Les sous-pages ont leur propre layout : elles ne reprennent pas cette adresse canonique.

export const metadata = sectionMetadata({ title: "Matchs de foot belge : calendrier et résultats", description: "Tous les matchs de Pro League, de Challenger Pro League, de Croky Cup, des Diables Rouges et des clubs belges en Europe : dates, heures, scores et compositions.", path: "/matchs" });

export default function Layout({ children }) {
  return <>
    <OnlyAt path="/matchs"><Breadcrumbs trail={[{ name: "Matchs", href: "/matchs" }]} /></OnlyAt>
    {children}
  </>;
}
