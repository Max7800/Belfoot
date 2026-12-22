import { sectionMetadata } from "@/lib/seo";

// Les sous-pages ont leur propre layout : elles ne reprennent pas cette adresse canonique.

export const metadata = sectionMetadata({ title: "Diables Rouges", description: "Calendrier, résultats, sélection et classement FIFA des Diables Rouges et des sélections de jeunes.", path: "/diables-rouges" });

export default function Layout({ children }) {
  return children;
}
