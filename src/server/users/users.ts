// User store (`wa_users` collection). Owns everything about accounts: lookup,
// creation, the Google approved-email allowlist, role/password updates, and the
// invariants that protect the last admin. All auth flows read/write through here.
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { getAppConfig } from "@/server/config/app-config";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import type { Role } from "@/server/auth/roles";

export type User = {
  _id: ObjectId;
  username?: string; // for password login
  email?: string; // for Google login (approved-email allowlist)
  passwordHash?: string;
  role: Role;
  name: string;
  disabled?: boolean;
  createdAt: string;
};

const norm = (u: string) => u.trim().toLowerCase();

const COMMON_PASSWORDS = new Set([
  "password",
  "12345678",
  "123456789",
  "qwerty123",
  "password1",
  "11111111",
  "iloveyou",
  "abc12345",
  "welcome1",
  "admin123",
  "letmein1",
]);

/** Returns a user-facing problem string if the password is weak, else null. */
export function passwordProblem(password: string, username?: string): string | null {
  if (password.length < 8) return "Password must be at least 8 characters";
  if (/^(.)\1+$/.test(password)) return "Password is too simple — use a mix of characters";
  if (username && password.toLowerCase() === username.trim().toLowerCase())
    return "Password can't be the same as the username";
  if (COMMON_PASSWORDS.has(password.toLowerCase()))
    return "That password is too common — choose a stronger one";
  return null;
}

export async function findUserByEmail(email: string): Promise<User | null> {
  const db = await getDb();
  return db.collection<User>("wa_users").findOne({ email: norm(email) });
}

// Approve a Google email (no password — sign-in is via Google only).
export async function addApprovedEmail(email: string, role: Role, name?: string) {
  const em = norm(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw new Error("Enter a valid email address");
  const db = await getDb();
  const exists = await db.collection("wa_users").findOne({ email: em });
  if (exists) throw new Error("That email is already added");
  await db.collection("wa_users").insertOne({
    email: em,
    role,
    name: (name || em.split("@")[0]).trim().slice(0, 60),
    createdAt: new Date().toISOString(),
  });
}

export async function countUsers(): Promise<number> {
  const db = await getDb();
  return db.collection("wa_users").countDocuments();
}

// Migrate a legacy single-admin (adminPassword in app config) into a real
// admin user the first time, so existing deployments keep working.
export async function ensureSeedAdmin() {
  const db = await getDb();
  const count = await db.collection("wa_users").countDocuments();
  if (count > 0) return;
  const cfg = await getAppConfig();
  if (!cfg.adminPassword) return; // fresh install → handled by first-run login
  await db.collection("wa_users").insertOne({
    username: "admin",
    passwordHash: hashPassword(cfg.adminPassword),
    role: "admin",
    name: "Admin",
    createdAt: new Date().toISOString(),
  });
}

export async function findUser(username: string): Promise<User | null> {
  const db = await getDb();
  return db.collection<User>("wa_users").findOne({ username: norm(username) });
}

export async function getUserById(id: string): Promise<User | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  return db.collection<User>("wa_users").findOne({ _id: new ObjectId(id) });
}

// Enabled admins — the ones that can actually still log in and administer.
async function activeAdminCount(): Promise<number> {
  const db = await getDb();
  return db.collection("wa_users").countDocuments({ role: "admin", disabled: { $ne: true } });
}

export async function verifyLogin(username: string, password: string): Promise<User | null> {
  const u = await findUser(username);
  if (!u || u.disabled || !u.passwordHash) return null; // no password = Google-only account
  return verifyPassword(password, u.passwordHash) ? u : null;
}

export async function createUser(username: string, password: string, role: Role, name?: string) {
  const db = await getDb();
  const un = norm(username);
  if (!/^[a-z0-9._-]{3,30}$/.test(un))
    throw new Error("Username must be 3–30 chars: letters, numbers, . _ -");
  const prob = passwordProblem(password, un);
  if (prob) throw new Error(prob);
  const exists = await db.collection("wa_users").findOne({ username: un });
  if (exists) throw new Error("That username is already taken");
  await db.collection("wa_users").insertOne({
    username: un,
    passwordHash: hashPassword(password),
    role,
    name: (name || username).trim().slice(0, 60),
    createdAt: new Date().toISOString(),
  });
}

// Admins see everyone; editors (and below) never see admin accounts.
export async function listUsers(viewerRole: Role = "admin") {
  const db = await getDb();
  const filter = viewerRole === "admin" ? {} : { role: { $ne: "admin" as Role } };
  const users = await db.collection<User>("wa_users").find(filter).sort({ createdAt: 1 }).toArray();
  return users.map((u) => ({
    id: String(u._id),
    username: u.username || "",
    email: u.email || "",
    name: u.name,
    role: u.role,
    disabled: !!u.disabled,
    method: u.email ? "google" : "password",
  }));
}

export async function updateUser(
  id: string,
  patch: { role?: Role; password?: string; disabled?: boolean; name?: string },
) {
  if (!ObjectId.isValid(id)) throw new Error("invalid id");
  const db = await getDb();
  const target = await db.collection<User>("wa_users").findOne({ _id: new ObjectId(id) });
  if (!target) throw new Error("User not found");

  // Never let the last active admin be demoted or disabled — that locks everyone out.
  const demoting = patch.role && patch.role !== "admin" && target.role === "admin";
  const disablingAdmin = patch.disabled === true && target.role === "admin" && !target.disabled;
  if (demoting || disablingAdmin) {
    if ((await activeAdminCount()) <= 1) {
      throw new Error("This is the only admin — make someone else an admin first.");
    }
  }

  const set: Record<string, unknown> = {};
  if (patch.role) set.role = patch.role;
  if (patch.name) set.name = patch.name.trim().slice(0, 60);
  if (typeof patch.disabled === "boolean") set.disabled = patch.disabled;
  if (patch.password) {
    const prob = passwordProblem(patch.password);
    if (prob) throw new Error(prob);
    set.passwordHash = hashPassword(patch.password);
  }
  if (Object.keys(set).length === 0) return;
  await db.collection("wa_users").updateOne({ _id: new ObjectId(id) }, { $set: set });
  // Revoke push subscriptions immediately when an account is disabled so they
  // stop receiving customer messages on locked devices.
  if (patch.disabled === true) {
    await db
      .collection("wa_push_subs")
      .deleteMany({ userId: id })
      .catch(() => {});
  }
}

export async function deleteUser(id: string) {
  if (!ObjectId.isValid(id)) throw new Error("invalid id");
  const db = await getDb();
  // never remove the last admin
  const target = await db.collection<User>("wa_users").findOne({ _id: new ObjectId(id) });
  if (target?.role === "admin") {
    const admins = await db
      .collection("wa_users")
      .countDocuments({ role: "admin", disabled: { $ne: true } });
    if (admins <= 1) throw new Error("Can't remove the only admin");
  }
  await db.collection("wa_users").deleteOne({ _id: new ObjectId(id) });
  await db.collection("wa_sessions").deleteMany({ userId: id }); // log them out
  await db
    .collection("wa_push_subs")
    .deleteMany({ userId: id })
    .catch(() => {});
  await db
    .collection("wa_user_notify_prefs")
    .deleteOne({ userId: id })
    .catch(() => {});
}
