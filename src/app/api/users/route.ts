import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import {
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  addApprovedEmail,
  getUserById,
} from "@/server/users/users";
import type { Role } from "@/server/auth/roles";
import { logAudit } from "@/server/audit/audit";
import { parseBody } from "@/server/validation/http";
import { CreateUserBody, UpdateUserBody } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

const FORBID_ADMIN = "Only an admin can manage admin accounts.";

export async function GET() {
  const me = await requireRole("editor");
  if (!me) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  // Editors get a filtered list (no admins); admins see everyone.
  return NextResponse.json({ users: await listUsers(me.role) });
}

export async function POST(req: Request) {
  const me = await requireRole("editor");
  if (!me) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = await parseBody(req, CreateUserBody);
  if (!parsed.ok) return parsed.response;
  const b = parsed.data;

  // Only admins may create/approve admin accounts.
  if (b.role === "admin" && me.role !== "admin")
    return NextResponse.json({ error: FORBID_ADMIN }, { status: 403 });
  try {
    if (b.email) {
      await addApprovedEmail(b.email, b.role, b.name); // Google login (no password)
    } else {
      // The schema guarantees username+password when email is absent.
      await createUser(b.username!, b.password!, b.role, b.name);
    }
    // Audited after success only — never record an attempt that was rejected.
    await logAudit("user.create", { target: b.email || b.username || "", detail: `as ${b.role}` });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const me = await requireRole("editor");
  if (!me) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = await parseBody(req, UpdateUserBody);
  if (!parsed.ok) return parsed.response;
  const b = parsed.data;
  // Non-admins can neither modify an admin nor promote anyone to admin.
  if (me.role !== "admin") {
    const target = await getUserById(b.id);
    if (target?.role === "admin" || b.role === "admin")
      return NextResponse.json({ error: FORBID_ADMIN }, { status: 403 });
  }
  // Read the "before" state first — after the update the old role is gone.
  const before = await getUserById(b.id).catch(() => null);
  try {
    await updateUser(b.id, {
      role: b.role as Role,
      password: b.password,
      disabled: b.disabled,
      name: b.name,
    });
    const who = before?.username || before?.email || b.id;
    if (b.role && before?.role && b.role !== before.role) {
      await logAudit("user.role", { target: who, detail: `${before.role} → ${b.role}` });
    }
    if (b.disabled !== undefined && b.disabled !== !!before?.disabled) {
      await logAudit("user.disable", {
        target: who,
        detail: b.disabled ? "disabled" : "re-enabled",
      });
    }
    // A password reset by someone else is a security event in its own right.
    if (b.password)
      await logAudit("session.revoke", { target: who, detail: "password reset by an admin" });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const me = await requireRole("editor");
  if (!me) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  // Non-admins can't remove admin accounts.
  if (me.role !== "admin") {
    const target = await getUserById(id);
    if (target?.role === "admin")
      return NextResponse.json({ error: FORBID_ADMIN }, { status: 403 });
  }
  // Identify them before the row disappears.
  const doomed = await getUserById(id).catch(() => null);
  try {
    await deleteUser(id);
    await logAudit("user.delete", {
      target: doomed?.username || doomed?.email || id,
      detail: doomed?.role ? `was ${doomed.role}` : "",
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
