import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { isAuthed } from "@/server/auth/session";
import { growthOffResponse } from "@/server/config/features";
import { getBaseUrl } from "@/server/config/base-url";
import { getLink, shortUrl } from "@/server/growth/links";

export const dynamic = "force-dynamic";

/**
 * QR for a tracked link (#51). Encodes the SHORT link, not wa.me directly, so
 * scans are counted and the prefilled message can be edited later without
 * reprinting anything.
 *
 * SVG by default (prints crisply at any size); PNG for tools that can't take
 * vector. Error correction is "M" — enough to survive a scuffed table tent.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await growthOffResponse();
  if (off) return off;

  const { id } = await ctx.params;
  const link = await getLink(id);
  if (!link) return NextResponse.json({ error: "Link not found" }, { status: 404 });

  const params = new URL(req.url).searchParams;
  const format = params.get("format") === "png" ? "png" : "svg";
  const download = params.get("download") === "1";
  const size = Math.min(Math.max(parseInt(params.get("size") || "512", 10) || 512, 128), 2048);

  const target = shortUrl(await getBaseUrl(), link);
  const opts = { errorCorrectionLevel: "M" as const, margin: 2, width: size };
  const filename = `qr-${link.code}.${format}`;
  const disposition = download ? `attachment; filename="${filename}"` : "inline";

  if (format === "png") {
    const png = await QRCode.toBuffer(target, { ...opts, type: "png" });
    return new NextResponse(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": disposition,
        "Cache-Control": "private, max-age=300",
      },
    });
  }

  const svg = await QRCode.toString(target, { ...opts, type: "svg" });
  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Disposition": disposition,
      "Cache-Control": "private, max-age=300",
    },
  });
}
