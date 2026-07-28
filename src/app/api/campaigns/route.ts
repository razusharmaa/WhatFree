// Broadcast campaigns API (editor+). List, create, and cancel campaigns.
// All business logic lives in @/server/campaigns/campaigns.
import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import {
  listCampaigns,
  createCampaign,
  cancelCampaign,
  startDueCampaigns,
  type NewCampaign,
} from "@/server/campaigns/campaigns";
import { logAudit } from "@/server/audit/audit";
import { parseBody } from "@/server/validation/http";
import { CreateCampaignBody } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  // Fire any scheduled campaign whose time has come before reporting the list.
  await startDueCampaigns(new URL(req.url).origin).catch(() => {});
  return NextResponse.json({ campaigns: await listCampaigns() });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const parsed = await parseBody(req, CreateCampaignBody);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data as NewCampaign;
  try {
    const { id, total } = await createCampaign(body, new URL(req.url).origin);
    // Messaging thousands of customers at once is the highest-blast-radius
    // action in the app — always attributable.
    const to = Array.isArray(body.recipients)
      ? "a pasted list"
      : typeof body.recipients === "string" && body.recipients.startsWith("label:")
        ? `label ${body.recipients.slice(6)}`
        : "everyone who has messaged";
    await logAudit("campaign.create", {
      target: `${total} recipients`,
      detail: `template "${body.templateName}" to ${to}${body.scheduledAt ? " (scheduled)" : ""}`,
    });
    return NextResponse.json({ ok: true, id, total });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  try {
    const id = new URL(req.url).searchParams.get("id") || "";
    await cancelCampaign(id);
    await logAudit("campaign.cancel", { target: id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
