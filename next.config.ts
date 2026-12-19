import type { NextConfig } from "next";
import withBundleAnalyzer from "@next/bundle-analyzer";

// Defense-in-depth response headers applied to every route.
// CSP is intentionally pragmatic: Next.js injects inline bootstrap scripts, so
// 'unsafe-inline' is required for script/style; images allow Cloudinary + data/blob;
// connect allows the WhatsApp Graph API. In DEV, React/Turbopack need
// 'unsafe-eval' and websockets (HMR) — those are never applied in production.
const isDev = process.env.NODE_ENV !== "production";

const CSP = [
  "default-src 'self'",
  "img-src 'self' https://res.cloudinary.com data: blob:",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `connect-src 'self' https://graph.facebook.com${isDev ? " ws: wss:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // microphone=(self): the inbox records voice notes; camera/geolocation stay blocked.
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Service worker must never be stale-cached so push fixes roll out immediately.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  // pino loads its transport worker at runtime; leaving it unbundled avoids a
  // "worker thread not found" failure in the server build.
  serverExternalPackages: ["pino", "pino-pretty"],
};

// `npm run analyze` opens a treemap of what is actually in each bundle — the
// only reliable way to catch a heavy import sneaking into a client component.
// Off unless ANALYZE=true, so normal builds are unaffected.
export default withBundleAnalyzer({ enabled: process.env.ANALYZE === "true" })(nextConfig);
