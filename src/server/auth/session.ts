// Request-scoped session access + role gating. Thin wrapper over the NextAuth
// session so route handlers and pages can ask "who is this?" and "may they?"
// without touching NextAuth internals. See `requireRole` for the 401/403 pattern.
//
// The JWT is immutable for its 30-day life, so we re-validate the user against
// the DB here (briefly cached) — that makes disable / delete / role-change take
// effect within seconds instead of waiting for the token to expire.
import { auth } from "@/server/auth/nextauth";
import { hasRole, type Role } from "@/server/auth/roles";
import { getUserById } from "@/server/users/users";

export const AUTH_COOKIE = "inbox_auth"; // kept for compatibility (NextAuth manages its own cookies)

export type SessionUser = { userId: string; username: string; name: string; role: Role };

// Re-validate against the DB at most once per user per this window.
const REVALIDATE_MS = 15_000;
const cache = new Map<string, { at: number; user: SessionUser | null }>();

/** The logged-in user for this request, or null — backed by the NextAuth session + a live DB check. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth();
  const u = session?.user as
    { id?: string; name?: string; email?: string; role?: Role } | undefined;
  if (!u || !u.role) return null;
  const uid = u.id || "";
  if (!uid) return null;

  const cached = cache.get(uid);
  if (cached && Date.now() - cached.at < REVALIDATE_MS) return cached.user;

  let resolved: SessionUser | null;
  try {
    const db = await getUserById(uid);
    // Missing (deleted) or disabled → no session, regardless of the still-valid JWT.
    resolved =
      db && !db.disabled
        ? {
            userId: uid,
            username: db.username || db.email || "",
            name: db.name || db.email || "",
            role: db.role, // authoritative role from the DB, not the stale token
          }
        : null;
  } catch {
    // DB unreachable — fall back to the token so a transient blip doesn't lock everyone out.
    resolved = {
      userId: uid,
      username: u.email || u.name || "",
      name: u.name || u.email || "",
      role: u.role,
    };
  }
  cache.set(uid, { at: Date.now(), user: resolved });
  return resolved;
}

/** Backwards-compatible boolean check (any valid session). */
export async function isAuthed(): Promise<boolean> {
  return !!(await getSessionUser());
}

/** Returns the user if they meet the minimum role, else null (caller returns 401/403). */
export async function requireRole(min: Role): Promise<SessionUser | null> {
  const u = await getSessionUser();
  return u && hasRole(u.role, min) ? u : null;
}
