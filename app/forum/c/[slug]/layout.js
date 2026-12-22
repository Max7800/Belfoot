import { publicServerClient } from "@/lib/publicServerClient";
import { loadForumCategoryMetadata } from "@/lib/pageMetadataLoaders";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  return loadForumCategoryMetadata(publicServerClient(), slug);
}

export default function Layout({ children }) {
  return children;
}
