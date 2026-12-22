import { sectionMetadata } from "@/lib/seo";

// Les sous-pages ont leur propre layout : elles ne reprennent pas cette adresse canonique.

export const metadata = sectionMetadata({ title: "Matchs", description: "Calendrier et résultats des matchs suivis par Belfoot.", path: "/matchs" });

export default function Layout({ children }) {
  return children;
}
