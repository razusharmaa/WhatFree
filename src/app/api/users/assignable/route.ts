import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// The assignment pool: every enabled user, minimal fields only. Unlike
// /api/users (management, role-gated) this is readable by ANY authed agent —
// you need to see teammates to assign a chat, but nothing sensitive is exposed.
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  const users = await db
    .collection("wa_users")
    .find({ disabled: { $ne: true } }, { projection: { username: 1, email: 1, name: 1, role: 1 } })
    .limit(200)
    .toArray();
  return NextResponse.json({
    users: users
      .map((u) => {
        // Same identity rule as the session: password accounts use username,
        // Google accounts use their email.
        const id = (u.username as string) || (u.email as string) || "";
        return {
          username: id,
          name: (u.name as string) || id,
          role: (u.role as string) || "agent",
        };
      })
      .filter((u) => u.username)
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
}
