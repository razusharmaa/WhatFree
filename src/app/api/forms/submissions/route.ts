import { NextResponse } from "next/server";
import { isAuthed } from "@/server/auth/session";
import { formsOffResponse } from "@/server/config/features";
import { listSubmissions } from "@/server/forms/forms";

export const dynamic = "force-dynamic";

// Collected answers (#49). Readable by the whole team — this is CRM data they
// work from; only editing the forms themselves is restricted.
export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await formsOffResponse();
  if (off) return off;
  const sp = new URL(req.url).searchParams;
  return NextResponse.json({
    submissions: await listSubmissions(
      sp.get("formId") || "",
      parseInt(sp.get("limit") || "100", 10) || 100,
    ),
  });
}
