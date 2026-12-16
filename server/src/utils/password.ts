import bcrypt from "bcryptjs";
import { createHash, timingSafeEqual } from "crypto";

const SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// Refresh tokens are high-entropy JWTs, so a fast SHA-256 digest is sufficient
// for at-rest hashing (bcrypt's cost is meant for low-entropy passwords).
// compareToken stays backward-compatible with previously stored bcrypt hashes.
export async function hashToken(token: string): Promise<string> {
  return sha256(token);
}

export async function compareToken(token: string, hash: string): Promise<boolean> {
  if (hash.startsWith("$2")) {
    return bcrypt.compare(token, hash);
  }
  const candidate = sha256(token);
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(hash, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
