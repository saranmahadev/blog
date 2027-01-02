import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type TokenPurpose = 'confirm' | 'unsubscribe';

const mac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('base64url');

/** Document id of a subscriber: the hash of the normalised address, so one address is one document. */
export const subscriberId = (email: string) => createHash('sha256').update(email).digest('hex');

/** IP addresses are stored only as a keyed hash: enough to spot abuse, useless as personal data. */
export const hashIp = (secret: string, ip: string) => mac(secret, `ip.${ip}`).slice(0, 32);

/**
 * Stateless link token: `<subscriberId>.<expiry>.<mac>`. An expiry of 0 never expires (unsubscribe links
 * must keep working in old emails). Nothing is stored, so there is nothing to leak or clean up.
 */
export function signToken(secret: string, purpose: TokenPurpose, id: string, ttlMs = 0): string {
  const expires = ttlMs ? Date.now() + ttlMs : 0;
  return `${id}.${expires}.${mac(secret, `${purpose}.${id}.${expires}`)}`;
}

/** Returns the subscriber id when the token is genuine and unexpired, otherwise null. */
export function verifyToken(secret: string, purpose: TokenPurpose, token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const [id, expires, signature, extra] = token.split('.');
  if (!id || !expires || !signature || extra !== undefined || !/^[0-9a-f]{64}$/.test(id) || !/^\d+$/.test(expires)) return null;
  const expected = Buffer.from(mac(secret, `${purpose}.${id}.${expires}`));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (Number(expires) !== 0 && Number(expires) < Date.now()) return null;
  return id;
}

/** Constant-time string comparison for shared secrets. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

/** Lower-cases and trims, then accepts only a plausible single address. Returns null otherwise. */
export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return null;
  if (email.split('@')[0]!.length > 64) return null;
  return email;
}
