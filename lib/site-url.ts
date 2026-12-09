// Public origin for absolute URLs (Open Graph, sitemap). Set NEXT_PUBLIC_SITE_URL
// for a custom domain; on Vercel the production domain is used automatically.
export function siteUrl(): URL {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return new URL(explicit);
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return new URL(`https://${vercel}`);
  return new URL("http://localhost:3000");
}
