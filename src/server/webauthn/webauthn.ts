import { getDb } from "@/server/db/mongo";
import { getAppConfig } from "@/server/config/app-config";

export const CHALLENGE_COOKIE = "wa_challenge";

// Relying-party config, from the runtime config (DB or env fallback).
export async function getWebauthn() {
  const cfg = await getAppConfig();
  return {
    rpID: cfg.rpId || "localhost",
    origin: cfg.webauthnOrigin || "http://localhost:3900",
    rpName: cfg.appName || "WhatFree",
  };
}

// A single admin identity; one or more registered fingerprints/passkeys.
export const ADMIN_USER = "admin";

export type StoredCred = {
  credId: string; // base64url
  publicKey: string; // base64
  counter: number;
  user: string;
};

export async function getCreds(): Promise<StoredCred[]> {
  const db = await getDb();
  return db.collection<StoredCred>("webauthn_creds").find({ user: ADMIN_USER }).toArray();
}

export async function saveCred(c: StoredCred) {
  const db = await getDb();
  await db.collection<StoredCred>("webauthn_creds").updateOne(
    { credId: c.credId },
    { $set: c },
    { upsert: true }
  );
}

export async function bumpCounter(credId: string, counter: number) {
  const db = await getDb();
  await db.collection("webauthn_creds").updateOne({ credId }, { $set: { counter } });
}

export const b64 = {
  toBuf: (s: string) => Buffer.from(s, "base64"),
  fromBuf: (b: Uint8Array) => Buffer.from(b).toString("base64"),
};
