import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

export const SESSION_COOKIE_NAME = 'yd_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
export const RESET_TTL_MS = 1000 * 60 * 15; // 15 minutes

// Precomputed dummy hash to equalize timing when a login identifier doesn't exist
let DUMMY_HASH_PROMISE = null;
function getDummyHash() {
  if (!DUMMY_HASH_PROMISE) {
    DUMMY_HASH_PROMISE = hashPassword('dummy-timing-equalizer-never-valid-00');
  }
  return DUMMY_HASH_PROMISE;
}

/** Hash a plaintext password using scrypt with a unique random 16-byte salt. */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
  return `scrypt$${salt}$${Buffer.from(derived).toString('hex')}`;
}

/** Constant-time password verification against a stored scrypt hash. */
export async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expected = Buffer.from(expectedHex, 'hex');
  const derived = Buffer.from(await scryptAsync(password, salt, expected.length, SCRYPT_OPTIONS));
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/** Burn equivalent scrypt CPU time when a login account does not exist. */
export async function equalizeLoginTiming(password) {
  const dummy = await getDummyHash();
  await verifyPassword(typeof password === 'string' ? password : '', dummy);
}

/** Generate an opaque cryptographically random token and its SHA-256 digest. */
export function createOpaqueToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isRequestHttps(req) {
  const fwdProto = req.headers['x-forwarded-proto'];
  if (typeof fwdProto === 'string' && fwdProto.split(',')[0].trim() === 'https') {
    return true;
  }
  return Boolean(req.socket && req.socket.encrypted);
}

export function buildSessionCookie(token, maxAgeSeconds, req) {
  const secure =
    process.env.COOKIE_SECURE === 'true' ||
    (process.env.COOKIE_SECURE !== 'false' && isRequestHttps(req));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function clearSessionCookie(req) {
  return buildSessionCookie('', 0, req);
}

export function sanitizeUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    username: row.username,
    createdAt: row.created_at,
  };
}

export function validateEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function validateUsername(username) {
  if (typeof username !== 'string') return false;
  return /^[a-zA-Z0-9._-]{3,24}$/.test(username.trim());
}

export function validatePassword(password) {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 128) return 'Password must be 128 characters or fewer.';
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

/** Validate YYYY-MM-DD strictly including leap years and year range 1000..9999. */
export function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1000 || y > 9999 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(2000, mo - 1, d));
  dt.setUTCFullYear(y, mo - 1, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/**
 * Verify Origin/Referer on cookie-authenticated mutating requests to mitigate CSRF.
 * Supports explicit ALLOWED_ORIGINS comma-separated allowlist for production domains.
 */
export function isAllowedCsrfOrigin(req) {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;
  const candidate =
    typeof originHeader === 'string' && originHeader.length > 0
      ? originHeader
      : typeof refererHeader === 'string' && refererHeader.length > 0
        ? refererHeader
        : '';

  // Non-browser API clients (curl, server healthchecks) send no Origin/Referer
  if (!candidate) return true;

  let candidateOrigin;
  try {
    candidateOrigin = new URL(candidate).origin;
  } catch {
    return false;
  }

  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const cleanHost = String(host).split(',')[0].trim();
  const allowed = new Set();
  if (cleanHost) {
    allowed.add(`http://${cleanHost}`);
    allowed.add(`https://${cleanHost}`);
  }
  const envOrigins = [
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
    process.env.RENDER_EXTERNAL_URL || '',
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  for (const o of envOrigins) {
    try {
      allowed.add(new URL(o).origin);
    } catch {
      // ignore malformed env entry
    }
  }
  return allowed.has(candidateOrigin);
}
