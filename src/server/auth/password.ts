import crypto from "crypto";

// Password hashing with Node's built-in scrypt (no external dependency).
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 32);
  return salt.toString("hex") + ":" + derived.toString("hex");
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [saltHex, keyHex] = stored.split(":");
    if (!saltHex || !keyHex) return false;
    const derived = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 32);
    return crypto.timingSafeEqual(derived, Buffer.from(keyHex, "hex"));
  } catch {
    return false;
  }
}
