import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { listLabels, createLabel, LABEL_COLORS, PRIVATE_LABEL_LIMIT } from "@/server/inbox/labels";

export const dynamic = "force-dynamic";

// Labels (#11): list everything this user can see; create a new label.
// Permission rules (public = editor+, private ≤5 per user) live in the server module.
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({
    labels: await listLabels(user),
    colors: LABEL_COLORS,
    privateLimit: PRIVATE_LABEL_LIMIT,
    canPublic: user.role === "editor" || user.role === "admin",
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    color?: string;
    scope?: string;
  };
  const result = await createLabel(user, body);
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, label: result });
}
