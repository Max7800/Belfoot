import { publicServerClient } from "@/lib/publicServerClient";
import { loadTopicMetadata } from "@/lib/pageMetadataLoaders";

export async function generateMetadata({ params }) {
  const { id } = await params;
  return loadTopicMetadata(publicServerClient(), id);
}

export default function Layout({ children }) {
  return children;
}
