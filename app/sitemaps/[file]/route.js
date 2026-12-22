import { publicServerClient } from "@/lib/publicServerClient";
import { loadPublicDirectory } from "@/lib/publicDirectory";
import { SITEMAP_SECTIONS, readSitemapSection, sitemapUrlsetXml, xmlResponse } from "@/lib/sitemaps";

export const dynamic = "force-static";
export const revalidate = 3600;

// Rien n'est lu à la compilation : le 22/12/2026, une base lente à ce moment-là a
// annulé une mise en ligne. Chaque plan est préparé à sa première demande, puis gardé.
export function generateStaticParams() { return []; }

export async function GET(_request, { params }) {
  const { file } = await params;
  const section = SITEMAP_SECTIONS.find((candidate) => file === `${candidate}.xml`);
  if (!section) return new Response("Sitemap introuvable", { status: 404 });
  const rows = await readSitemapSection(section, { db: publicServerClient(), loadDirectory: loadPublicDirectory });
  return xmlResponse(sitemapUrlsetXml(rows));
}
