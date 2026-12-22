import { sectionMetadata } from "@/lib/seo";

// Les sous-pages ont leur propre layout : elles ne reprennent pas cette adresse canonique.

export const metadata = sectionMetadata({ title: "Compétitions", description: "Pro League, Challenger, Croky Cup, coupes d’Europe et sélections : classements, calendriers et résultats.", path: "/competitions" });

export default function Layout({ children }) {
  return children;
}
