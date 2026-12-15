import express from 'express';
import { handle } from './api/ravy.mjs';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

app.use(express.static('public-build', { index: false }));
app.use(express.raw({ type: '*/*', limit: '64kb' }));

app.use(async (req, res, next) => {
  try {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
    const url = `${proto}://${host}${req.originalUrl}`;

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else {
        headers.set(key, value);
      }
    }

    const hasBody = !['GET', 'HEAD'].includes(req.method) && Buffer.isBuffer(req.body) && req.body.length > 0;
    if (!hasBody) headers.delete('content-length');

    const webRequest = new Request(url, {
      method: req.method,
      headers,
      ...(hasBody ? { body: req.body } : {}),
    });

    const runtimeEnv = {
      ...process.env,
      RAVY_OWNER_PORTAL_ENABLED: 'true',
      FIREBASE_PUBLIC_API_KEY: process.env.FIREBASE_PUBLIC_API_KEY || 'AIzaSyDMH8VODQJSOg69ngqPaKluoA3UYSNsQ1Y',
      FIREBASE_PUBLIC_AUTH_DOMAIN: process.env.FIREBASE_PUBLIC_AUTH_DOMAIN || 'ravytest.firebaseapp.com',
      FIREBASE_PUBLIC_PROJECT_ID: process.env.FIREBASE_PUBLIC_PROJECT_ID || 'ravytest',
      FIREBASE_PUBLIC_APP_ID: process.env.FIREBASE_PUBLIC_APP_ID || '1:973270127391:web:138b6c09c1e546fc19162a',
    };

    const webResponse = await handle(webRequest, runtimeEnv);
    res.status(webResponse.status);
    for (const [key, value] of webResponse.headers.entries()) {
      const lower = key.toLowerCase();
      if (lower === 'x-frame-options') continue;
      if (lower === 'content-security-policy') {
        res.setHeader(key, value.replace(/frame-ancestors\s+'none';?\s*/i, ''));
        continue;
      }
      res.setHeader(key, value);
    }

    if (req.method === 'HEAD' || !webResponse.body) {
      return res.end();
    }
    const body = Buffer.from(await webResponse.arrayBuffer());
    return res.send(body);
  } catch (error) {
    return next(error);
  }
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`RAVY server listening on http://0.0.0.0:${port}`);
});
