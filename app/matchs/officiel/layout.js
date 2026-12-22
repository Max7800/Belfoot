import { buildMetadata } from "@/lib/seo";

// Page de passage vers la fiche du match : jamais indexée, sans adresse canonique.
export const metadata = { ...buildMetadata({ title: "Match officiel", description: "Rencontre annoncée au calendrier officiel." }), robots: { index: false, follow: false } };

export default function Layout({ children }) {
  return children;
}
