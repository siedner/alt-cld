import { Router } from 'express';
import {
  buildSessionCookie,
  createSessionToken,
  getAuthConfig,
  isRequestAuthenticated,
  safeEqual,
} from '../auth.js';

const router = Router();

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map();

function clientIp(request) {
  // Express only honours X-Forwarded-For when `trust proxy` is set, so a direct
  // client cannot dodge the rate limit by inventing a new address per attempt.
  return request.ip || 'unknown';
}

function isRateLimited(ip, now = Date.now()) {
  const entry = attempts.get(ip);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    attempts.delete(ip);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function recordFailure(ip, now = Date.now()) {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

router.get('/status', (request, response) => {
  const config = getAuthConfig();
  response.json({
    authRequired: config.authEnabled,
    authenticated: isRequestAuthenticated(request),
    misconfigured: config.misconfigured,
    missingEnv: config.missingEnv,
    encryptionEnabled: config.encryptionEnabled,
    storage: config.storage,
  });
});

router.post('/login', (request, response) => {
  const config = getAuthConfig();
  if (config.misconfigured) {
    response.status(503).json({
      error: `Set ${config.missingEnv.join(', ')} before signing in.`,
      missingEnv: config.missingEnv,
    });
    return;
  }
  if (!config.authEnabled) {
    response.json({ ok: true, authRequired: false });
    return;
  }

  const ip = clientIp(request);
  if (isRateLimited(ip)) {
    response.status(429).json({ error: 'Too many failed login attempts. Try again in 15 minutes.' });
    return;
  }

  const password = typeof request.body?.password === 'string' ? request.body.password : '';
  if (!safeEqual(password, config.password)) {
    recordFailure(ip);
    response.status(401).json({ error: 'Invalid password.' });
    return;
  }

  attempts.delete(ip);
  const token = createSessionToken();
  response.setHeader('Set-Cookie', buildSessionCookie(token, request));
  response.json({ ok: true, authenticated: true });
});

router.post('/logout', (request, response) => {
  response.setHeader('Set-Cookie', buildSessionCookie('', request, { clear: true }));
  response.json({ ok: true });
});

export function resetLoginRateLimit() {
  attempts.clear();
}

export default router;
