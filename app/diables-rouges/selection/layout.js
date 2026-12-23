import Breadcrumbs from "@/components/Breadcrumbs";
import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({ title: "Joueurs des Diables et des sélections", description: "Les joueurs des Diables Rouges, des Red Flames et des sélections de jeunes.", path: "/diables-rouges/selection" });

export default function Layout({ children }) {
  return <>
    <Breadcrumbs trail={[{ name: "Diables Rouges", href: "/diables-rouges" }, { name: "Joueurs sélectionnés", href: "/diables-rouges/selection" }]} />
    {children}
  </>;
}
