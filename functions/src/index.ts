import { setGlobalOptions } from 'firebase-functions/v2';
import { onRequest, type Request } from 'firebase-functions/v2/https';
import type { Response } from 'express';
import { BREVO_API_KEY, TOKEN_SECRET, WEBHOOK_SECRET } from './config.js';
import { brevoWebhook, confirm, forwardToPage, subscribe, unsubscribe } from './routes.js';

// Mumbai: closest to the audience and to the author. The Hosting rewrites in firebase.json name the same region.
setGlobalOptions({ region: 'asia-south1', maxInstances: 5 });

type Handler = (req: Request, res: Response) => void | Promise<void>;

const routes: Record<string, Partial<Record<'GET' | 'POST', Handler>>> = {
  '/health': { GET: (_req, res) => void res.json({ ok: true }) },
  '/subscribe': { POST: subscribe },
  '/confirm': { GET: forwardToPage('/newsletter/confirm/'), POST: confirm },
  '/unsubscribe': { GET: forwardToPage('/newsletter/unsubscribe/'), POST: unsubscribe },
  '/brevo-webhook': { POST: brevoWebhook },
};

/**
 * One HTTPS function behind Firebase Hosting, reached at https://blog.saranmahadev.in/api/*.
 * Same origin as the site, so the strict CSP (`connect-src 'self'`, `form-action 'self'`) needs no change.
 */
export const api = onRequest({ cors: false, secrets: [BREVO_API_KEY, TOKEN_SECRET, WEBHOOK_SECRET] }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const route = routes[req.path.replace(/^\/api(?=\/)/, '')];
  const handler = route?.[req.method as 'GET' | 'POST'];
  if (!handler) {
    res.status(route ? 405 : 404).json({ error: route ? 'method_not_allowed' : 'not_found' });
    return;
  }
  try {
    await handler(req, res);
  } catch (error) {
    console.error('unhandled error', (error as Error).message);
    if (!res.headersSent) res.status(500).json({ error: 'server_error' });
  }
});
