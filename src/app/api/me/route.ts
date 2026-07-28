import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// Who am I? (drives what the UI shows for each role)
export async function GET() {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ username: u.username, name: u.name, role: u.role });
}
