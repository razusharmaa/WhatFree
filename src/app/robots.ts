import type { MetadataRoute } from "next";

const BASE = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");

// This deployment is a private inbox with a small public documentation and
// legal surface. Allow that surface; disallow everything operational.
//
// Note this is discovery guidance, not access control — the real protection is
// that those routes require a session. Crawlers get told not to bother; anyone
// else gets a 401 regardless.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        // The storefront is a selling surface — those pages exist to be found.
        // (/products is the ADMIN catalogue editor; /p/<slug> is the public
        // product page. Similar names, opposite intent.)
        allow: ["/docs", "/terms", "/privacy", "/shop", "/p/"],
        disallow: [
          "/",           // the inbox itself
          "/admin",
          "/api/",
          "/contacts",
          "/media",
          "/orders",
          "/products",   // admin-only catalogue editor
          "/login",
        ],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
