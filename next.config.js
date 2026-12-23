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
    ];
  },
  // Ancienne adresse vers le domaine. Pas l'API : les tâches planifiées de Supabase
  // appellent encore l'ancienne adresse et ne suivent pas une redirection.
  async redirects() {
    return [{ source: "/:path((?!api/).*)", has: [{ type: "host", value: "belfoot.vercel.app" }], destination: "https://belfoot.com/:path", permanent: true }];
  },
  async rewrites() {
    return [{ source: "/sitemap-:section([a-z]+).xml", destination: "/sitemaps/:section.xml" }];
  },
};
module.exports = nextConfig;
