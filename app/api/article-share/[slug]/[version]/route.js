import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { ImageResponse } from "next/og";
import { createElement as h } from "react";
import { getEntry } from "@/lib/entries";
import { movedNewsSlug } from "@/lib/movedNewsSlugs";
import { shareImageSource, shareImagePath, SHARE_WIDTH, SHARE_HEIGHT, SHARE_SAFE_HEIGHT, SHARE_BACKGROUND } from "@/lib/articleShareImage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 5 * 1024 * 1024;
const CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

async function imageBytes(source) {
  if (source.local) {
    const bytes = await readFile(path.join(process.cwd(), "public", source.local.slice(1)));
    if (bytes.length > MAX_BYTES) throw new Error("Image trop lourde");
    return bytes;
  }
  const response = await fetch(source.remote, { redirect: "error", signal: AbortSignal.timeout(6000), cache: "no-store" });
  if (!response.ok || !/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(response.headers.get("content-type") || "") || Number(response.headers.get("content-length")) > MAX_BYTES || !response.body) throw new Error("Image indisponible");
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > MAX_BYTES) throw new Error("Image trop lourde");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function GET(_request, { params }) {
  const { slug, version } = await params;
  if (!slug || slug.length > 240 || !/^(?:\d{1,15}|v\d{1,2}-\d{1,15}\.jpg)$/.test(version)) return new Response(null, { status: 404 });
  // Aperçus déjà partagés avec une ancienne adresse : renvoyés vers l'image actuelle.
  const moved = movedNewsSlug(slug);
  const entry = await getEntry("news", slug) || (moved ? await getEntry("news", moved) : null);
  if (!entry?.published) return new Response(null, { status: 404 });
  const expected = shareImagePath(entry).split("/").at(-1);
  if (version !== expected || entry.slug !== slug) return new Response(null, { status: 307, headers: { Location: shareImagePath(entry), "Cache-Control": "no-store" } });
  const headers = { "Cache-Control": CACHE };
  const sources = [entry.data?.shareImageUrl, entry.cover_url].flatMap((value, index) => {
    const source = shareImageSource(value);
    return source ? [{ ...source, dedicated: index === 0 }] : [];
  });
  const tried = new Set();
  for (const source of sources) {
    const key = source.local || source.remote;
    if (tried.has(key)) continue;
    tried.add(key);
    try {
      const contentHeight = source.dedicated ? SHARE_HEIGHT : SHARE_SAFE_HEIGHT;
      const pipeline = sharp(await imageBytes(source), { limitInputPixels: 24_000_000, animated: false })
        .rotate().resize(SHARE_WIDTH, contentHeight, { fit: "contain", background: SHARE_BACKGROUND });
      const verticalPadding = (SHARE_HEIGHT - contentHeight) / 2;
      if (verticalPadding) pipeline.extend({ top: verticalPadding, bottom: verticalPadding, background: SHARE_BACKGROUND });
      const image = await pipeline.flatten({ background: SHARE_BACKGROUND }).jpeg({ quality: 90 }).toBuffer();
      return new Response(image, { headers: { ...headers, "Content-Type": "image/jpeg" } });
    } catch { /* une illustration défectueuse ne doit pas casser la carte */ }
  }
  // Repli sans lecture d'un site externe et sans exposer de brouillon.
  const title = String(entry.title || "Belfoot");
  const headline = title.length > 220 ? `${title.slice(0, 217)}…` : title;
  const fallback = new ImageResponse(h("div", { style: { width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", background: "#10151d", color: "#f5f2eb", padding: 70 } },
    h("div", { style: { display: "flex", alignItems: "center", fontSize: 28, fontWeight: 700, marginBottom: 32 } },
      h("div", { style: { width: 10, height: 32, background: "#f5ca45", marginRight: 7 } }),
      h("div", { style: { width: 10, height: 32, background: "#e30613", marginRight: 18 } }), "BELFOOT"),
    h("div", { style: { display: "flex", fontSize: headline.length > 140 ? 42 : headline.length > 85 ? 54 : 67, fontWeight: 700, lineHeight: 1.14, overflowWrap: "break-word" } }, headline)),
  { width: SHARE_WIDTH, height: SHARE_HEIGHT });
  const image = await sharp(Buffer.from(await fallback.arrayBuffer())).jpeg({ quality: 90 }).toBuffer();
  return new Response(image, { headers: {
    ...(sources.length ? { "Cache-Control": "public, max-age=60, s-maxage=300" } : headers),
    "Content-Type": "image/jpeg",
  } });
}
