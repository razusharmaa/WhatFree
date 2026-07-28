// Campaign send-worker endpoint. Sends one batch and self-chains until the
// campaign is complete. Auth: a logged-in session OR the internal worker key
// (so the worker can re-invoke itself). Logic lives in @/server/campaigns/campaigns.
import { NextResponse } from "next/server";
import { isAuthed } from "@/server/auth/session";
import { processCampaignBatch, isWorkerKey } from "@/server/campaigns/campaigns";

export const maxDuration = 60;

export async function POST(req: Request) {
  const internal = await isWorkerKey(req.headers.get("x-worker-key"));
  if (!internal && !(await isAuthed()))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { campaignId } = (await req.json().catch(() => ({}))) as { campaignId?: string };
  try {
    const result = await processCampaignBatch(campaignId || "", new URL(req.url).origin);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
