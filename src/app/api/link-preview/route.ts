import { NextResponse } from "next/server";
import dns from "dns/promises";
import net from "net";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { limitOr429 } from "@/server/security/rate-limit";

// OG metadata for links shown in chat (title / description / image), with a
// 7-day cache so each URL is fetched at most once a week.
const CACHE_MS = 7 * 24 * 3600 * 1000;

/** True for loopback / private / link-local / metadata addresses (SSRF targets). */
function isPrivateIp(ip: string): boolean {
  const v = ip.replace(/^::ffff:/i, ""); // unwrap IPv4-mapped IPv6
  if (net.isIPv4(v)) {
    const [a, b] = v.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) ||
      a >= 224
    );
  }
  const h = ip.toLowerCase();
  return (
    h === "::1" || h === "::" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")
  );
}

/** Reject internal hostnames and any non-standard IP literal (decimal/octal/hex encodings). */
function isBlockedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (net.isIP(h)) return isPrivateIp(h);
  // A bare number / hex host (e.g. http://2130706433 or http://0x7f000001) is an
  // obfuscated IP — never a legitimate preview target, so block it outright.
  if (/^(0x[0-9a-f]+|\d+)$/i.test(h)) return true;
  return false;
}

/** Resolve the hostname and block if ANY resolved address is private (DNS-rebinding guard). */
async function resolvesToPrivate(hostname: string): Promise<boolean> {
  try {
    const addrs = await dns.lookup(hostname, { all: true });
    return addrs.some((a) => isPrivateIp(a.address));
  } catch {
    return true; // can't resolve → treat as unsafe
  }
}

function pick(html: string, patterns: RegExp[]) {
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return "";
}

const esc = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'");

export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await limitOr429(req, "link-preview", 60, 60_000);
  if (limited) return limited;

  const raw = new URL(req.url).searchParams.get("url") || "";
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return NextResponse.json({ error: "bad url" }, { status: 400 });
  }
  if (!/^https?:$/.test(target.protocol) || isBlockedHost(target.hostname)) {
    return NextResponse.json({ error: "blocked" }, { status: 400 });
  }
  if (await resolvesToPrivate(target.hostname)) {
    return NextResponse.json({ error: "blocked" }, { status: 400 });
  }

  const db = await getDb();
  const cache = db.collection("wa_link_previews");
  const hit = await cache.findOne({ url: raw });
  if (hit && Date.now() - new Date(hit.fetchedAt).getTime() < CACHE_MS) {
    return NextResponse.json({
      title: hit.title,
      description: hit.description,
      image: hit.image,
      host: target.hostname,
    });
  }

  let title = "",
    description = "",
    image = "";
  try {
    const res = await fetch(raw, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; WhatsAppInbox/1.0)" },
      signal: AbortSignal.timeout(6000),
      redirect: "manual", // don't follow a public → internal redirect (SSRF bypass)
    });
    const type = res.headers.get("content-type") || "";
    if (res.ok && type.includes("text/html")) {
      const html = (await res.text()).slice(0, 300000);
      title = esc(
        pick(html, [
          /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
          /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
          /<title[^>]*>([^<]+)<\/title>/i,
        ]),
      ).slice(0, 120);
      description = esc(
        pick(html, [
          /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i,
          /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
        ]),
      ).slice(0, 200);
      image = esc(
        pick(html, [
          /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
          /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
        ]),
      ).slice(0, 500);
      if (image && !/^https?:\/\//.test(image)) {
        try {
          image = new URL(image, res.url || raw).href;
        } catch {
          image = "";
        }
      }
    }
  } catch {
    /* unreachable / slow site — cache the empty result too */
  }

  await cache.updateOne(
    { url: raw },
    { $set: { url: raw, title, description, image, fetchedAt: new Date().toISOString() } },
    { upsert: true },
  );
  return NextResponse.json({ title, description, image, host: target.hostname });
}
