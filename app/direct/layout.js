import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({ title: "Scores en direct", description: "Les scores en direct des matchs suivis par Belfoot.", path: "/direct" });

export default function Layout({ children }) {
  return children;
}
