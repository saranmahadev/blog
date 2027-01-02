import { defineSecret } from 'firebase-functions/params';

/** Public origin of the blog. Confirmation and unsubscribe links are built from it. */
export const SITE_URL = 'https://blog.saranmahadev.in';

export const SENDER = { name: 'Saran Mahadev', email: 'mail@saranmahadev.in' } as const;

// Set once with `firebase functions:secrets:set <NAME>`. Never committed, never in the client bundle.
export const BREVO_API_KEY = defineSecret('BREVO_API_KEY');
/** Signs confirmation and unsubscribe links and hashes IP addresses. Any long random string. */
export const TOKEN_SECRET = defineSecret('TOKEN_SECRET');
/** Shared secret in the Brevo webhook URL. Any long random string. */
export const WEBHOOK_SECRET = defineSecret('WEBHOOK_SECRET');

/** The wording the reader agreed to, stored with each subscription as the consent record. */
export const CONSENT_TEXT = 'Email me new posts from Drafted. I can unsubscribe at any time.';

export const CONFIRM_TTL_MS = 3 * 24 * 60 * 60 * 1000;
/** A pending subscriber can be sent another confirmation email at most this often. */
export const RESEND_AFTER_MS = 10 * 60 * 1000;
/** Subscribe requests allowed per IP address per hour. */
export const SUBSCRIBE_PER_HOUR = 10;
