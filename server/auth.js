import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { getStorageMode } from './db.js';
import { isEncryptionEnabled } from './crypto.js';

export const SESSION_COOKIE_NAME = 'altcld_session';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function sha256(value) {
  return createHash('sha256').update(String(value), 'utf8').digest();
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  return timingSafeEqual(sha256(a), sha256(b));
}

// The address other machines could reach. Containers always listen on 0.0.0.0, so
// Compose passes the host-side bind address separately as ALTCLD_BIND_HOST.
function isReachableFromNetwork(env) {
  const host = (env?.ALTCLD_BIND_HOST || env?.LISTEN_HOST || '127.0.0.1').trim().toLowerCase();
  return !LOOPBACK_HOSTS.has(host);
}

export function getAuthConfig(env = process.env) {
  const password = typeof env?.ALTCLD_AUTH_PASSWORD === 'string' ? env.ALTCLD_AUTH_PASSWORD : '';
  const apiToken = typeof env?.ALTCLD_API_TOKEN === 'string' ? env.ALTCLD_API_TOKEN : '';
  const isVercel = env?.VERCEL === '1';
  const requireAuth = isVercel || env?.ALTCLD_REQUIRE_AUTH === 'true' || isReachableFromNetwork(env);
  const trustProxyAuth = env?.ALTCLD_TRUST_PROXY_AUTH === 'true';
  const authEnabled = Boolean(password);
  const missingEnv = [];
  if (isVercel && !env?.DATABASE_URL) missingEnv.push('DATABASE_URL');
  if (requireAuth && !authEnabled && !trustProxyAuth) missingEnv.push('ALTCLD_AUTH_PASSWORD');

  return {
    password,
    apiToken,
    isVercel,
    requireAuth,
    trustProxyAuth,
    authEnabled,
    misconfigured: missingEnv.length > 0,
    missingEnv,
    encryptionEnabled: isEncryptionEnabled(env),
    storage: getStorageMode(),
  };
}

function sessionSigningKey(config, env = process.env) {
  const explicit = typeof env?.ALTCLD_SESSION_SECRET === 'string' ? env.ALTCLD_SESSION_SECRET.trim() : '';
  if (explicit) return createHash('sha256').update(`altcld-session:${explicit}`, 'utf8').digest();
  return createHash('sha256').update(`altcld-session:${config.password}`, 'utf8').digest();
}

export function createSessionToken(env = process.env, nowMs = Date.now()) {
  const config = getAuthConfig(env);
  if (!config.authEnabled) throw new Error('Cannot create session when authentication is disabled.');
  const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  const payload = `v1.${exp}`;
  const sig = createHmac('sha256', sessionSigningKey(config, env)).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token, env = process.env, nowMs = Date.now()) {
  if (typeof token !== 'string' || !token) return false;
  const config = getAuthConfig(env);
  if (!config.authEnabled) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isInteger(exp) || exp <= Math.floor(nowMs / 1000)) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = createHmac('sha256', sessionSigningKey(config, env)).update(payload).digest('base64url');
  return safeEqual(parts[2], expected);
}

export function parseCookies(cookieHeader) {
  const cookies = Object.create(null);
  if (typeof cookieHeader !== 'string' || !cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export function extractBearerToken(authHeader) {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function isRequestAuthenticated(request, env = process.env) {
  const config = getAuthConfig(env);
  if (!config.authEnabled) return !config.misconfigured;

  const bearer = extractBearerToken(request.headers?.authorization);
  if (bearer) {
    if (config.apiToken && safeEqual(bearer, config.apiToken)) return true;
    if (safeEqual(bearer, config.password)) return true;
  }

  const cookies = parseCookies(request.headers?.cookie);
  const session = cookies[SESSION_COOKIE_NAME];
  return verifySessionToken(session, env);
}

function hostNameOnly(hostHeader) {
  if (typeof hostHeader !== 'string' || !hostHeader.trim()) return '';
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    return end > 0 ? trimmed.slice(0, end + 1) : trimmed;
  }
  return trimmed.split(':')[0];
}

function originHostName(originHeader) {
  if (typeof originHeader !== 'string' || !originHeader.trim()) return null;
  try {
    return new URL(originHeader).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isSameHostOrigin(request) {
  const origin = request.headers?.origin;
  if (!origin) return true;
  const originHost = originHostName(origin);
  if (!originHost) return false;
  const reqHost = hostNameOnly(request.headers?.['x-forwarded-host'] || request.headers?.host);
  const normalizedReq = reqHost.replace(/^\[|\]$/g, '');
  const normalizedOrigin = originHost.replace(/^\[|\]$/g, '');
  if (normalizedReq === normalizedOrigin) return true;
  // Allow localhost <-> 127.0.0.1 in loopback dev.
  return LOOPBACK_HOSTS.has(normalizedReq) && LOOPBACK_HOSTS.has(normalizedOrigin);
}

export function buildSessionCookie(token, request, { clear = false } = {}) {
  const isHttps = request?.secure
    || request?.headers?.['x-forwarded-proto'] === 'https'
    || process.env.VERCEL === '1';
  const parts = [
    `${SESSION_COOKIE_NAME}=${clear ? '' : encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    clear ? 'Max-Age=0' : `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function authMiddleware(request, response, next) {
  // Always allow health & auth status/login/logout endpoints.
  if (request.path === '/api/health' || request.path.startsWith('/api/auth/')) {
    next();
    return;
  }
  if (!request.path.startsWith('/api/')) {
    next();
    return;
  }

  const config = getAuthConfig();
  if (config.misconfigured) {
    response.status(503).json({
      error: `alt.cld is not configured for public deployment. Set ${config.missingEnv.join(', ')} in your environment.`,
      missingEnv: config.missingEnv,
    });
    return;
  }

  if (config.authEnabled) {
    const bearer = extractBearerToken(request.headers?.authorization);
    if (!isRequestAuthenticated(request)) {
      response.status(401).json({ error: 'Authentication required.' });
      return;
    }
    // Enforce Origin match on cookie-authenticated mutations to mitigate CSRF.
    if (!bearer && MUTATING_METHODS.has(request.method) && !isSameHostOrigin(request)) {
      response.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }
    next();
    return;
  }

  // Loopback-only mode (no password configured, not behind trusted proxy auth):
  // block DNS-rebinding Host headers and cross-origin browser mutations.
  if (!config.trustProxyAuth) {
    const host = hostNameOnly(request.headers?.host);
    if (host && !LOOPBACK_HOSTS.has(host)) {
      response.status(403).json({
        error: 'Loopback-only access: set ALTCLD_AUTH_PASSWORD (or ALTCLD_TRUST_PROXY_AUTH=true) to access alt.cld over a non-loopback host.',
      });
      return;
    }
    if (MUTATING_METHODS.has(request.method) && !isSameHostOrigin(request)) {
      response.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }
  }

  next();
}
