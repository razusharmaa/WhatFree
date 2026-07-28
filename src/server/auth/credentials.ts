import type { Role } from "@/server/auth/roles";
import {
  countUsers,
  verifyLogin,
  findUser,
  createUser,
  findUserByEmail,
  addApprovedEmail,
} from "@/server/users/users";
import { isLocked, recordFailure, clearGuard } from "@/server/auth/login-guard";

export type AuthedUser = { id: string; name: string; email?: string; role: Role };

// Username/password sign-in with brute-force + spam protection, plus first-run
// bootstrap (the very first account created becomes the admin).
export async function authenticateCredentials(
  username: string,
  password: string,
  ip: string,
): Promise<AuthedUser | null> {
  const un = username.trim().toLowerCase();
  if (!un || !password) return null;

  const uKey = { kind: "user" as const, id: un };
  const ipKey = { kind: "ip" as const, id: ip };
  // locked → deny silently (NextAuth surfaces a generic error; no info leak)
  if ((await isLocked(uKey)).locked || (await isLocked(ipKey)).locked) return null;

  // First-run: no accounts yet → this login creates the first admin.
  if ((await countUsers()) === 0) {
    if (password.length < 8) return null; // createUser enforces the full policy
    try {
      await createUser(un, password, "admin", username);
    } catch {
      return null;
    }
    const u = await findUser(un);
    return u ? { id: String(u._id), name: u.name, email: u.email, role: u.role } : null;
  }

  const u = await verifyLogin(un, password);
  if (!u) {
    await recordFailure(uKey);
    await recordFailure(ipKey);
    return null;
  }
  await clearGuard(uKey);
  await clearGuard(ipKey);
  return { id: String(u._id), name: u.name, email: u.email, role: u.role };
}

// Google sign-in: only approved emails may enter. The first-ever login (no
// accounts) bootstraps that Google email as admin.
export async function resolveOAuthUser(
  email: string,
  name: string,
): Promise<{ id: string; role: Role } | null> {
  const existing = await findUserByEmail(email);
  if (existing) return existing.disabled ? null : { id: String(existing._id), role: existing.role };

  if ((await countUsers()) === 0) {
    try {
      await addApprovedEmail(email, "admin", name);
    } catch {
      return null;
    }
    const u = await findUserByEmail(email);
    return u ? { id: String(u._id), role: u.role } : null;
  }
  return null; // not on the approved list → "not authorized"
}
