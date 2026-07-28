// Create or reset an ADMIN user in the new user system (wa_users).
// Usage:  node scripts/set-admin-password.mjs <username> <password>
//   e.g.  node scripts/set-admin-password.mjs admin MyPass123
// Reads MONGODB_URI + DB_NAME from .env.local.
import crypto from "crypto";
import fs from "fs";
import { MongoClient } from "mongodb";

for (const line of fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const username = (process.argv[2] || "").trim().toLowerCase();
const password = process.argv[3] || "";
if (!username || password.length < 6) {
  console.error('Usage:  node scripts/set-admin-password.mjs <username> <password (min 6)>');
  process.exit(1);
}

// scrypt hash, identical to src/lib/password.ts
const salt = crypto.randomBytes(16);
const passwordHash = salt.toString("hex") + ":" + crypto.scryptSync(password, salt, 32).toString("hex");

const client = await new MongoClient(process.env.MONGODB_URI).connect();
const users = client.db(process.env.DB_NAME || "whatsapp_inbox").collection("wa_users");
const r = await users.updateOne(
  { username },
  { $set: { username, passwordHash, role: "admin", disabled: false }, $setOnInsert: { name: username, createdAt: new Date().toISOString() } },
  { upsert: true }
);
// invalidate any brute-force lock on this account too
await client.db(process.env.DB_NAME || "whatsapp_inbox").collection("wa_login_guard").deleteOne({ _id: `user:${username}` });
await client.close();
console.log(`✅ Admin "${username}" ${r.upsertedCount ? "created" : "updated"}. Log in with that username + password.`);
