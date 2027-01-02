import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { SUBSCRIBE_PER_HOUR } from './config.js';

if (!getApps().length) initializeApp();
export const db = getFirestore();

/**
 * subscribers/{sha256(email)}
 *   status: pending | active | unsubscribed | suppressed
 *   suppressed means Brevo reported a hard bounce or spam complaint: never email them again.
 */
export type Status = 'pending' | 'active' | 'unsubscribed' | 'suppressed';

export const subscribers = () => db.collection('subscribers');

/** Counts a subscribe attempt for this IP hash in the current hour. False once over the limit. */
export async function allowSubscribe(ipHash: string): Promise<boolean> {
  const hour = Math.floor(Date.now() / 3_600_000);
  const ref = db.collection('ratelimits').doc(`${ipHash}-${hour}`);
  return db.runTransaction(async (tx) => {
    const count = ((await tx.get(ref)).data()?.count as number | undefined) ?? 0;
    if (count >= SUBSCRIBE_PER_HOUR) return false;
    // Add a TTL policy on `expiresAt` (ratelimits collection) and Firestore removes these by itself.
    tx.set(ref, { count: count + 1, expiresAt: Timestamp.fromMillis((hour + 2) * 3_600_000) });
    return true;
  });
}

export { FieldValue, Timestamp };
