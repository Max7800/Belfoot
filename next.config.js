/** @type {import('next').NextConfig} */
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "frame-src https://www.youtube-nocookie.com https://platform.twitter.com https://www.instagram.com https://embed.gettyimages.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // « upgrade-insecure-requests » est ignorée (et signalée en erreur dans la
  // console de chaque page) en mode Report-Only ; HSTS impose déjà le HTTPS.
  // À rajouter le jour où la politique passe en mode bloquant.
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "X-Frame-Options", value: "DENY" },
];

// Pages identiques pour tout le monde, gardées par le réseau de Vercel : le 23/12/2026, des
// robots ouvraient 600 fiches par heure et chacune était recalculée (9 min de calcul par
// jour pour un objectif de 5). Passé `fresh`, la version gardée est servie et la suivante se
// prépare derrière. Une mise en ligne vide tout. Le contenu vivant (scores, chiffres) est lu
// par le navigateur : ce cache ne le retarde pas.
const HOUR = 3600;
const cached = (source, fresh, stale) => ({ source, headers: [{ key: "Vercel-CDN-Cache-Control", value: `max-age=${fresh}, stale-while-revalidate=${stale}` }] });
const CACHED_PAGES = [
  cached("/players/:id", 6 * HOUR, 7 * 24 * HOUR),
  cached("/clubs/:id", 6 * HOUR, 7 * 24 * HOUR),
  cached("/competitions/:slug", 6 * HOUR, 7 * 24 * HOUR),
  cached("/competitions/:slug/transferts", 6 * HOUR, 7 * 24 * HOUR),
  // Le titre d'un match donne le score final.
  cached("/matchs/:id", HOUR / 4, 6 * HOUR),
  cached("/joueurs", HOUR, 24 * HOUR),
  cached("/clubs", HOUR, 24 * HOUR),
];

const imageHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;

const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: imageHost ? [
      { protocol: "https", hostname: imageHost, port: "", pathname: "/storage/v1/object/public/**", search: "" },
    ] : [],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Données lues par les pages, jamais des résultats de recherche.
      { source: "/api/public/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      ...CACHED_PAGES,
    ];
  },
  // Ancienne adresse vers le domaine. Pas l'API : les tâches planifiées de Supabase
  // appellent encore l'ancienne adresse et ne suivent pas une redirection. 301 et non 308 :
  // compris de tous les robots d'aperçu (liens déjà partagés sur X, Facebook, WhatsApp).
  async redirects() {
    return [{ source: "/:path((?!api/).*)", has: [{ type: "host", value: "belfoot.vercel.app" }], destination: "https://belfoot.com/:path", statusCode: 301 }];
  },
  async rewrites() {
    return [{ source: "/sitemap-:section([a-z]+).xml", destination: "/sitemaps/:section.xml" }];
  },
};
module.exports = nextConfig;
