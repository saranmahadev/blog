import { setGlobalOptions } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';

// Mumbai: closest to the audience and to the author. The Hosting rewrites in firebase.json name the same region.
setGlobalOptions({ region: 'asia-south1', maxInstances: 5 });

/**
 * One HTTPS function behind Firebase Hosting, reached at https://blog.saranmahadev.in/api/*.
 * Same origin as the site, so the strict CSP (`connect-src 'self'`, `form-action 'self'`) needs no change.
 * Routes are added per phase; anything unknown is a 404.
 */
export const api = onRequest({ cors: false }, (req, res) => {
  res.set('Cache-Control', 'no-store');

  if (req.path === '/api/health') {
    res.status(200).json({ ok: true });
    return;
  }

  res.status(404).json({ error: 'not_found' });
});
