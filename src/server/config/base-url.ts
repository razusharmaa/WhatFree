import { headers } from "next/headers";

// The app's public origin — needed anywhere we build an absolute link that
// leaves the app (product share links in WhatsApp messages, OpenGraph tags).
//
// Order of trust:
//   1. NEXT_PUBLIC_APP_URL — set it when you have a custom domain
//   2. Vercel's deployment URL (production alias first)
//   3. the incoming request's own Host header
//   4. localhost, for `next dev`
export function envBaseUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercel) return `https://${vercel.replace(/\/+$/, "")}`;
  return "";
}

/** Absolute origin, falling back to the current request's Host header. */
export async function getBaseUrl(): Promise<string> {
  const fromEnv = envBaseUrl();
  if (fromEnv) return fromEnv;
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    if (host) {
      const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {
    /* called outside a request scope — fall through */
  }
  return "http://localhost:3000";
}
