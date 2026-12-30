import { createHash, timingSafeEqual } from "node:crypto";

/** Checks an HTTP Basic header against APP_PASSWORD. Any user name is accepted. */
export function hasPassword(authorization: string | null): boolean {
  const expected = process.env.APP_PASSWORD;
  // Without a password set, refuse everyone instead of accepting an empty one.
  if (!expected) return false;

  const given = passwordFrom(authorization);
  if (!given) return false;

  // A normal === stops at the first difference, and that timing could help someone guess.
  // timingSafeEqual needs equal lengths, and SHA-256 hashes always have the same length.
  return timingSafeEqual(sha256(given), sha256(Buffer.from(expected)));
}

/** Reads the password bytes from "Basic <base64 of user:password>". null if malformed. */
function passwordFrom(authorization: string | null): Buffer | null {
  const match = /^Basic +([A-Za-z0-9+/]+={0,2})$/i.exec(authorization ?? "");
  if (!match?.[1]) return null;

  const userAndPassword = Buffer.from(match[1], "base64");
  // The first colon ends the user name. Any later one belongs to the password.
  const colon = userAndPassword.indexOf(":");
  return colon === -1 ? null : userAndPassword.subarray(colon + 1);
}

function sha256(value: Buffer): Buffer {
  return createHash("sha256").update(value).digest();
}
