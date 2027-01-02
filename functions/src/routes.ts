import type { Request, Response } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { confirmationEmail, sendEmail } from './brevo.js';
import {
  BREVO_API_KEY,
  CONFIRM_TTL_MS,
  CONSENT_TEXT,
  RESEND_AFTER_MS,
  SITE_URL,
  TOKEN_SECRET,
  WEBHOOK_SECRET,
} from './config.js';
import { FieldValue, Timestamp, allowSubscribe, subscribers } from './subscribers.js';
import { hashIp, normalizeEmail, safeEqual, signToken, subscriberId, verifyToken } from './tokens.js';

/** A value from the JSON/form body, falling back to the query string. */
const param = (req: Request, name: string): unknown => req.body?.[name] ?? req.query[name];

const wantsJson = (req: Request) => (req.get('accept') ?? '').includes('application/json');

/** JSON for the enhanced form, a redirect to a static page for the plain HTML form. */
function respond(req: Request, res: Response, ok: boolean, code: string, page: string): void {
  if (wantsJson(req)) {
    res.status(ok ? 200 : code === 'busy' ? 429 : 400).json({ ok, code });
    return;
  }
  res.redirect(303, page);
}

/** POST /api/subscribe: start a double opt-in subscription. Answers the same whether or not the address is known. */
export async function subscribe(req: Request, res: Response): Promise<void> {
  const origin = req.get('origin');
  if (origin && origin !== SITE_URL) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  // A hidden field real readers never fill in: bots do. Pretend it worked.
  if (param(req, 'website')) {
    respond(req, res, true, 'sent', '/newsletter/check-email/');
    return;
  }
  const email = normalizeEmail(param(req, 'email'));
  if (!email) {
    respond(req, res, false, 'invalid', '/newsletter/?error=invalid');
    return;
  }

  const secret = TOKEN_SECRET.value();
  const ip = (req.get('x-forwarded-for') ?? req.ip ?? '').split(',')[0]!.trim();
  const ipHash = hashIp(secret, ip);
  if (!(await allowSubscribe(ipHash))) {
    respond(req, res, false, 'busy', '/newsletter/?error=busy');
    return;
  }

  const id = subscriberId(email);
  const ref = subscribers().doc(id);
  const existing = (await ref.get()).data();
  const now = Date.now();
  const sentAt = (existing?.confirmationSentAt as Timestamp | undefined)?.toMillis() ?? 0;
  const alreadyHandled =
    existing?.status === 'active' ||
    existing?.status === 'suppressed' ||
    (existing?.status === 'pending' && now - sentAt < RESEND_AFTER_MS);
  if (alreadyHandled) {
    respond(req, res, true, 'sent', '/newsletter/check-email/');
    return;
  }

  await ref.set(
    {
      email,
      status: 'pending',
      createdAt: existing?.createdAt ?? Timestamp.fromMillis(now),
      confirmationSentAt: Timestamp.fromMillis(now),
      unsubscribedAt: FieldValue.delete(),
      consent: { text: CONSENT_TEXT, at: Timestamp.fromMillis(now), ipHash, source: 'website' },
    },
    { merge: true },
  );

  try {
    const token = signToken(secret, 'confirm', id, CONFIRM_TTL_MS);
    const link = `${SITE_URL}/newsletter/confirm/?t=${encodeURIComponent(token)}`;
    await sendEmail(BREVO_API_KEY.value(), { to: email, ...confirmationEmail(link) });
  } catch (error) {
    logger.error('confirmation email failed', { message: (error as Error).message });
    // Let the reader try again straight away instead of waiting out the resend window.
    await ref.update({ confirmationSentAt: FieldValue.delete() });
    respond(req, res, false, 'send_failed', '/newsletter/?error=send');
    return;
  }
  respond(req, res, true, 'sent', '/newsletter/check-email/');
}

/** POST /api/confirm: the reader pressed the button on the confirmation page. */
export async function confirm(req: Request, res: Response): Promise<void> {
  const id = verifyToken(TOKEN_SECRET.value(), 'confirm', param(req, 't'));
  const ref = id ? subscribers().doc(id) : null;
  const data = ref ? (await ref.get()).data() : undefined;
  if (!ref || !data || data.status === 'suppressed') {
    res.redirect(303, '/newsletter/confirm/?error=invalid');
    return;
  }
  if (data.status !== 'active') {
    await ref.update({ status: 'active', confirmedAt: Timestamp.now() });
  }
  res.redirect(303, '/newsletter/confirmed/');
}

/** POST /api/unsubscribe: the button on the unsubscribe page, or a mail client's one-click unsubscribe (RFC 8058). */
export async function unsubscribe(req: Request, res: Response): Promise<void> {
  const oneClick = param(req, 'List-Unsubscribe') === 'One-Click';
  const id = verifyToken(TOKEN_SECRET.value(), 'unsubscribe', param(req, 't'));
  const ref = id ? subscribers().doc(id) : null;
  const data = ref ? (await ref.get()).data() : undefined;
  if (!ref || !data) {
    if (oneClick) res.status(400).send('Invalid unsubscribe link');
    else res.redirect(303, '/newsletter/unsubscribe/?error=invalid');
    return;
  }
  // A suppressed address stays suppressed: it must never be mailed again, whatever the reader does.
  if (data.status !== 'unsubscribed' && data.status !== 'suppressed') {
    await ref.update({ status: 'unsubscribed', unsubscribedAt: Timestamp.now() });
  }
  if (oneClick) res.status(200).send('Unsubscribed');
  else res.redirect(303, '/newsletter/unsubscribed/');
}

/** Brevo event names, lower-cased with punctuation removed, mapped to what happens to the subscriber. */
const WEBHOOK_EVENTS: Record<string, { status: 'suppressed' | 'unsubscribed'; reason: string }> = {
  hardbounce: { status: 'suppressed', reason: 'hard_bounce' },
  blocked: { status: 'suppressed', reason: 'blocked' },
  invalid: { status: 'suppressed', reason: 'invalid_email' },
  invalidemail: { status: 'suppressed', reason: 'invalid_email' },
  spam: { status: 'suppressed', reason: 'spam_complaint' },
  complaint: { status: 'suppressed', reason: 'spam_complaint' },
  unsubscribed: { status: 'unsubscribed', reason: 'unsubscribed_via_brevo' },
  unsubscribe: { status: 'unsubscribed', reason: 'unsubscribed_via_brevo' },
};

/** POST /api/brevo-webhook: bounces, complaints and unsubscribes reported by Brevo. Unknown addresses are ignored. */
export async function brevoWebhook(req: Request, res: Response): Promise<void> {
  const bearer = (req.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const given = bearer || (typeof req.query.s === 'string' ? req.query.s : '');
  if (!given || !safeEqual(given, WEBHOOK_SECRET.value())) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const events = Array.isArray(req.body) ? req.body : [req.body];
  for (const event of events) {
    const action = WEBHOOK_EVENTS[String(event?.event ?? '').toLowerCase().replace(/[^a-z]/g, '')];
    const email = normalizeEmail(event?.email);
    if (!action || !email) continue;
    const ref = subscribers().doc(subscriberId(email));
    const data = (await ref.get()).data();
    if (!data || data.status === 'suppressed') continue;
    await ref.update({ status: action.status, statusReason: action.reason, statusChangedAt: Timestamp.now() });
    logger.info('subscriber status changed', { status: action.status, reason: action.reason });
  }
  res.status(200).json({ ok: true });
}

/** GET links that land on the static pages, so a mail scanner that opens the link changes nothing. */
export function forwardToPage(page: string) {
  return (req: Request, res: Response): void => {
    const token = typeof req.query.t === 'string' ? `?t=${encodeURIComponent(req.query.t)}` : '';
    res.redirect(303, `${page}${token}`);
  };
}

export { BREVO_API_KEY, TOKEN_SECRET, WEBHOOK_SECRET };
