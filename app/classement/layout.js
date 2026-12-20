import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({ title: "Classements", description: "Les classements des compétitions suivies par Belfoot.", path: "/classement" });

export default function Layout({ children }) {
  return children;
}
