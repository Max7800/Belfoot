import Breadcrumbs from "@/components/Breadcrumbs";
import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({ title: "Matchs des Diables et des sélections", description: "Calendrier et résultats des Diables Rouges, des Red Flames et des sélections de jeunes.", path: "/diables-rouges/matchs" });

export default function Layout({ children }) {
  return <>
    <Breadcrumbs trail={[{ name: "Diables Rouges", href: "/diables-rouges" }, { name: "Matchs des sélections", href: "/diables-rouges/matchs" }]} />
    {children}
  </>;
}
