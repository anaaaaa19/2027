import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkpointAndClose,
  cleanupExpiredTokens,
  createOnlineBackup,
  db,
  ensureDiaryYear,
  getSchemaVersion,
  withTransaction,
} from './db.mjs';
import {
  RESET_TTL_MS,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  buildSessionCookie,
  clearSessionCookie,
  createOpaqueToken,
  equalizeLoginTiming,
  hashPassword,
  hashToken,
  isAllowedCsrfOrigin,
  isRequestHttps,
  isValidCalendarDate,
  parseCookies,
  sanitizeUser,
  validateEmail,
  validatePassword,
  validateUsername,
  verifyPassword,
} from './auth.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const IS_PROD = process.env.NODE_ENV === 'production';

// Validate startup configuration without leaking secret values
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error('[config:error] Invalid PORT environment variable.');
  process.exit(1);
}
if (IS_PROD) {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    console.warn('[config:warn] Email delivery not configured (RESEND_API_KEY / EMAIL_FROM missing). Password reset emails will be skipped until configured.');
  }
  if (!process.env.ALLOWED_ORIGINS) {
    console.warn('[config:warn] ALLOWED_ORIGINS not set; CSRF checks will match the request Host header only.');
  }
}

// Per-IP sliding-window rate limiter with automatic pruning to avoid memory leaks
const rateBuckets = new Map();
function isRateLimited(key, limit = 25, windowMs = 60_000) {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || [];
  const active = bucket.filter((ts) => now - ts < windowMs);
  if (active.length >= limit) {
    rateBuckets.set(key, active);
    return true;
  }
  active.push(now);
  rateBuckets.set(key, active);
  return false;
}

const pruneTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, timestamps] of rateBuckets.entries()) {
    const active = timestamps.filter((ts) => now - ts < 120_000);
    if (active.length === 0) rateBuckets.delete(key);
    else rateBuckets.set(key, active);
  }
  cleanupExpiredTokens();
}, 5 * 60_000);
pruneTimer.unref();

function getClientIp(req) {
  const trustProxy = process.env.TRUST_PROXY === 'true' || IS_PROD;
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.length > 0) {
      return fwd.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

const CSP_HEADER = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' https://open.spotify.com https://sdk.scdn.co",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://i.scdn.co https://*.scdn.co https://*.spotifycdn.com",
  "media-src 'self' data: blob:",
  "frame-src https://open.spotify.com",
  "connect-src 'self' https://open.spotify.com",
].join('; ');

function setSecurityHeaders(req, res, isApi = true) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  if (isRequestHttps(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (isApi) {
    res.setHeader('Cache-Control', 'no-store');
  } else {
    res.setHeader('Content-Security-Policy', CSP_HEADER);
  }
}

function sendJson(req, res, status, payload, extraHeaders = {}) {
  setSecurityHeaders(req, res, true);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('INVALID_JSON'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken || rawToken.length > 256) return null;

  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.username, u.created_at, s.id AS session_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(tokenHash, nowIso);

  if (!row) return null;
  try {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(nowIso, row.session_id);
  } catch {
    // non-fatal telemetry update
  }
  return { user: sanitizeUser(row), sessionId: row.session_id, tokenHash };
}

function createSessionForUser(userId, req) {
  const { token, hash } = createOpaqueToken();
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare(
    'INSERT INTO sessions (user_id, token_hash, expires_at, last_seen_at) VALUES (?, ?, ?, ?)',
  ).run(userId, hash, expiresAt, nowIso);
  return buildSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000), req);
}

/** Optional transactional email sender via Resend API when configured in production. */
async function sendPasswordResetEmail(toEmail, resetToken) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [toEmail],
        subject: 'Your Year Diary password reset code',
        text: `Use this single-use code within 15 minutes to reset your Year Diary password:\n\n${resetToken}\n\nIf you did not request this, you can safely ignore this email.`,
      }),
    });
    clearTimeout(timer);
    return r.ok;
  } catch {
    return false;
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(distDir)) {
    setSecurityHeaders(req, res, true);
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    setSecurityHeaders(req, res, true);
    res.writeHead(400);
    res.end('Bad request');
    return;
  }

  const safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.resolve(distDir, `.${safePath === '/' ? '/index.html' : safePath}`);

  // Strict directory boundary check (blocks /dist-other prefix tricks)
  if (filePath !== distDir && !filePath.startsWith(distDir + path.sep)) {
    setSecurityHeaders(req, res, true);
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const isHashedBundle = /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(js|css)$/.test(pathname);
  setSecurityHeaders(req, res, false);
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control':
      ext === '.html'
        ? 'no-cache'
        : isHashedBundle
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=86400',
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;
  const method = (req.method || 'GET').toUpperCase();

  try {
    // Reject cross-origin state-changing API requests (CSRF defense-in-depth)
    if (pathname.startsWith('/api/') && !isAllowedCsrfOrigin(req)) {
      return sendJson(req, res, 403, { error: 'Cross-origin request denied.' });
    }

    // ------------------------------------------------------------------
    // HEALTH CHECK (verifies live DB connectivity without leaking paths)
    // ------------------------------------------------------------------
    if (pathname === '/api/health' && method === 'GET') {
      db.prepare('SELECT 1 AS ok').get();
      return sendJson(req, res, 200, {
        ok: true,
        schemaVersion: getSchemaVersion(),
      });
    }

    // ------------------------------------------------------------------
    // AUTH: REGISTER
    // ------------------------------------------------------------------
    if (pathname === '/api/auth/register' && method === 'POST') {
      if (isRateLimited(`reg:${getClientIp(req)}`, 15)) {
        return sendJson(req, res, 429, {
          error: 'Too many attempts. Please wait a moment and try again.',
        });
      }
      const body = await readJsonBody(req);
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
      const acceptTerms = body.acceptTerms === true;

      const fieldErrors = {};
      if (fullName.length < 2 || fullName.length > 80) {
        fieldErrors.fullName = 'Enter your full name (2–80 characters).';
      }
      if (!validateEmail(email)) {
        fieldErrors.email = 'Enter a valid email address.';
      }
      if (!validateUsername(username)) {
        fieldErrors.username = 'Username must be 3–24 characters (letters, numbers, ., _, -).';
      }
      const pwdErr = validatePassword(password);
      if (pwdErr) {
        fieldErrors.password = pwdErr;
      }
      if (password !== confirmPassword) {
        fieldErrors.confirmPassword = 'Passwords do not match.';
      }
      if (!acceptTerms) {
        fieldErrors.acceptTerms = 'Please accept the Terms and Conditions to continue.';
      }

      if (Object.keys(fieldErrors).length > 0) {
        return sendJson(req, res, 400, {
          error: Object.values(fieldErrors)[0],
          fieldErrors,
        });
      }

      const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existingEmail) {
        return sendJson(req, res, 409, {
          error: 'An account with that email address already exists.',
          fieldErrors: { email: 'An account with that email address already exists.' },
        });
      }

      const existingUsername = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
      if (existingUsername) {
        return sendJson(req, res, 409, {
          error: 'That username is already taken.',
          fieldErrors: { username: 'That username is already taken.' },
        });
      }

      const passwordHash = await hashPassword(password);
      const nowIso = new Date().toISOString();

      const result = db
        .prepare(
          `INSERT INTO users (full_name, email, username, password_hash, terms_accepted_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(fullName, email, username, passwordHash, nowIso, nowIso);

      const newUser = db
        .prepare('SELECT id, full_name, email, username, created_at FROM users WHERE id = ?')
        .get(result.lastInsertRowid);

      return sendJson(req, res, 201, {
        message: 'Account created successfully. Please sign in to open your diary.',
        user: sanitizeUser(newUser),
      });
    }

    // ------------------------------------------------------------------
    // AUTH: LOGIN (email OR username, timing-equalized)
    // ------------------------------------------------------------------
    if (pathname === '/api/auth/login' && method === 'POST') {
      if (isRateLimited(`login:${getClientIp(req)}`, 25)) {
        return sendJson(req, res, 429, {
          error: 'Too many sign-in attempts. Please wait a minute.',
        });
      }
      const body = await readJsonBody(req);
      const identifier =
        typeof body.identifier === 'string'
          ? body.identifier.trim().toLowerCase()
          : typeof body.email === 'string'
            ? body.email.trim().toLowerCase()
            : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!identifier || !password) {
        return sendJson(req, res, 400, { error: 'Enter your email or username and password.' });
      }

      const userRow = db
        .prepare(
          `SELECT id, full_name, email, username, password_hash, created_at
           FROM users
           WHERE email = ? OR username = ?`,
        )
        .get(identifier, identifier);

      if (!userRow) {
        await equalizeLoginTiming(password);
        return sendJson(req, res, 401, { error: 'Invalid email/username or password.' });
      }

      const valid = await verifyPassword(password, userRow.password_hash);
      if (!valid) {
        return sendJson(req, res, 401, { error: 'Invalid email/username or password.' });
      }

      const cookie = createSessionForUser(userRow.id, req);
      return sendJson(
        req,
        res,
        200,
        { user: sanitizeUser(userRow) },
        { 'Set-Cookie': cookie },
      );
    }

    // ------------------------------------------------------------------
    // AUTH: CURRENT SESSION (/me)
    // ------------------------------------------------------------------
    if (pathname === '/api/auth/me' && method === 'GET') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Authentication required.' });
      }
      return sendJson(req, res, 200, { user: auth.user });
    }

    // ------------------------------------------------------------------
    // AUTH: LOGOUT
    // ------------------------------------------------------------------
    if (pathname === '/api/auth/logout' && method === 'POST') {
      const auth = getAuthenticatedUser(req);
      if (auth) {
        db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(
          auth.sessionId,
          auth.user.id,
        );
      }
      return sendJson(
        req,
        res,
        200,
        { ok: true },
        { 'Set-Cookie': clearSessionCookie(req) },
      );
    }

    // ------------------------------------------------------------------
    // AUTH: FORGOT PASSWORD
    // ------------------------------------------------------------------
    if (pathname === '/api/auth/forgot-password' && method === 'POST') {
      if (isRateLimited(`forgot:${getClientIp(req)}`, 10)) {
        return sendJson(req, res, 429, {
          error: 'Too many requests. Please wait before trying again.',
        });
      }
      const body = await readJsonBody(req);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!validateEmail(email)) {
        return sendJson(req, res, 400, { error: 'Enter a valid email address.' });
      }

      const userRow = db.prepare('SELECT id, email FROM users WHERE email = ?').get(email);
      let devResetToken = null;

      if (userRow) {
        db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userRow.id);
        const { token, hash } = createOpaqueToken();
        const expiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();
        db.prepare(
          'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        ).run(userRow.id, hash, expiresAt);

        const emailed = await sendPasswordResetEmail(userRow.email, token);
        if (!IS_PROD && !emailed) {
          devResetToken = token;
          console.log('[auth:reset] Local preview reset code generated (dev only).');
        }
      }

      return sendJson(req, res, 200, {
        message: 'If an account matches that email, a password reset code has been issued.',
        ...(devResetToken ? { devResetToken } : {}),
      });
    }

    // ------------------------------------------------------------------
    // AUTH: RESET PASSWORD
    // ------------------------------------------------------------------
    if (pathname === '/api/auth/reset-password' && method === 'POST') {
      if (isRateLimited(`reset:${getClientIp(req)}`, 15)) {
        return sendJson(req, res, 429, { error: 'Too many attempts. Please try again later.' });
      }
      const body = await readJsonBody(req);
      const token = typeof body.token === 'string' ? body.token.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!token) {
        return sendJson(req, res, 400, { error: 'Enter the reset code.' });
      }
      const pwdErr = validatePassword(password);
      if (pwdErr) {
        return sendJson(req, res, 400, { error: pwdErr });
      }
      if (password !== confirmPassword) {
        return sendJson(req, res, 400, { error: 'Passwords do not match.' });
      }

      const tokenHash = hashToken(token);
      const nowIso = new Date().toISOString();
      const resetRow = db
        .prepare(
          `SELECT id, user_id
           FROM password_resets
           WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`,
        )
        .get(tokenHash, nowIso);

      if (!resetRow) {
        return sendJson(req, res, 400, { error: 'Reset code is invalid or has expired.' });
      }

      const newHash = await hashPassword(password);
      withTransaction(() => {
        db.prepare(
          'UPDATE users SET password_hash = ?, password_changed_at = ?, updated_at = ? WHERE id = ?',
        ).run(newHash, nowIso, nowIso, resetRow.user_id);
        db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(nowIso, resetRow.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(resetRow.user_id);
      });

      return sendJson(
        req,
        res,
        200,
        { message: 'Your password has been updated. Please sign in with your new password.' },
        { 'Set-Cookie': clearSessionCookie(req) },
      );
    }

    // ------------------------------------------------------------------
    // ACCOUNT & PRIVACY CONTROLS (strictly scoped to authenticated user)
    // ------------------------------------------------------------------
    if (pathname === '/api/account/change-password' && method === 'POST') {
      const auth = getAuthenticatedUser(req);
      if (!auth) return sendJson(req, res, 401, { error: 'Authentication required.' });
      if (isRateLimited(`cpw:${auth.user.id}`, 10)) {
        return sendJson(req, res, 429, { error: 'Too many attempts. Please wait a moment.' });
      }

      const body = await readJsonBody(req);
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      const userRow = db
        .prepare('SELECT id, password_hash FROM users WHERE id = ?')
        .get(auth.user.id);
      if (!userRow || !(await verifyPassword(currentPassword, userRow.password_hash))) {
        return sendJson(req, res, 401, { error: 'Current password is incorrect.' });
      }
      const pwdErr = validatePassword(newPassword);
      if (pwdErr) return sendJson(req, res, 400, { error: pwdErr });
      if (newPassword !== confirmPassword) {
        return sendJson(req, res, 400, { error: 'New passwords do not match.' });
      }

      const newHash = await hashPassword(newPassword);
      const nowIso = new Date().toISOString();
      let freshCookie = '';
      withTransaction(() => {
        db.prepare(
          'UPDATE users SET password_hash = ?, password_changed_at = ?, updated_at = ? WHERE id = ?',
        ).run(newHash, nowIso, nowIso, auth.user.id);
        // Revoke ALL existing sessions, then rotate a brand new session for this browser
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(auth.user.id);
        freshCookie = createSessionForUser(auth.user.id, req);
      });

      return sendJson(
        req,
        res,
        200,
        { message: 'Password updated and other sessions signed out.' },
        { 'Set-Cookie': freshCookie },
      );
    }

    if (pathname === '/api/account/export' && method === 'GET') {
      const auth = getAuthenticatedUser(req);
      if (!auth) return sendJson(req, res, 401, { error: 'Authentication required.' });

      const years = db
        .prepare('SELECT diary_year, created_at, updated_at FROM diary_years WHERE user_id = ? ORDER BY diary_year DESC')
        .all(auth.user.id);
      const entries = db
        .prepare(
          `SELECT id, entry_date, title, body, created_at, updated_at
           FROM diary_entries WHERE user_id = ? ORDER BY entry_date DESC, id DESC`,
        )
        .all(auth.user.id);
      const chambers = db
        .prepare(
          `SELECT diary_year, chamber_index, title, body, unlocked_at, created_at, updated_at
           FROM wish_chambers WHERE user_id = ? ORDER BY diary_year DESC, chamber_index ASC`,
        )
        .all(auth.user.id);
      const soundtracks = db
        .prepare(
          `SELECT entry_date, spotify_track_id, spotify_url, title, artist, album_name, artwork_url, updated_at
           FROM diary_soundtracks WHERE user_id = ? ORDER BY entry_date DESC`,
        )
        .all(auth.user.id);

      const payload = {
        exportedAt: new Date().toISOString(),
        account: auth.user,
        years,
        entries,
        chambers,
        soundtracks,
      };
      return sendJson(req, res, 200, payload, {
        'Content-Disposition': `attachment; filename="year-diary-export-${auth.user.username}.json"`,
      });
    }

    if (pathname === '/api/account' && method === 'DELETE') {
      const auth = getAuthenticatedUser(req);
      if (!auth) return sendJson(req, res, 401, { error: 'Authentication required.' });
      if (isRateLimited(`delacct:${auth.user.id}`, 8)) {
        return sendJson(req, res, 429, { error: 'Too many attempts. Please wait a moment.' });
      }

      const body = await readJsonBody(req);
      const password = typeof body.password === 'string' ? body.password : '';
      const confirm = typeof body.confirm === 'string' ? body.confirm.trim() : '';

      if (confirm !== 'DELETE') {
        return sendJson(req, res, 400, { error: 'Type DELETE to confirm permanent account deletion.' });
      }
      const userRow = db
        .prepare('SELECT id, password_hash FROM users WHERE id = ?')
        .get(auth.user.id);
      if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
        return sendJson(req, res, 401, { error: 'Password is incorrect.' });
      }

      withTransaction(() => {
        db.prepare('DELETE FROM diary_soundtracks WHERE user_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM diary_entries WHERE user_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM wish_chambers WHERE user_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM diary_years WHERE user_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM user_preferences WHERE user_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM users WHERE id = ?').run(auth.user.id);
      });

      return sendJson(
        req,
        res,
        200,
        { ok: true, message: 'Account and all associated diary data permanently deleted.' },
        { 'Set-Cookie': clearSessionCookie(req) },
      );
    }

    // ------------------------------------------------------------------
    // PROTECTED DIARY YEARS LIST & DELETE YEAR
    // ------------------------------------------------------------------
    if (pathname === '/api/diary/years' && method === 'GET') {
      const auth = getAuthenticatedUser(req);
      if (!auth) return sendJson(req, res, 401, { error: 'Authentication required.' });

      const rows = db
        .prepare(
          `SELECT y.diary_year,
                  (SELECT COUNT(*) FROM diary_entries e WHERE e.user_id = y.user_id AND substr(e.entry_date, 1, 4) = CAST(y.diary_year AS TEXT)) AS entry_count,
                  (SELECT COUNT(*) FROM wish_chambers c WHERE c.user_id = y.user_id AND c.diary_year = y.diary_year) AS chamber_count,
                  (SELECT COUNT(*) FROM diary_soundtracks s WHERE s.user_id = y.user_id AND substr(s.entry_date, 1, 4) = CAST(y.diary_year AS TEXT)) AS soundtrack_count
           FROM diary_years y
           WHERE y.user_id = ?
           ORDER BY y.diary_year DESC`,
        )
        .all(auth.user.id);

      return sendJson(req, res, 200, {
        years: rows.map((r) => ({
          year: r.diary_year,
          entryCount: Number(r.entry_count),
          chamberCount: Number(r.chamber_count),
          soundtrackCount: Number(r.soundtrack_count),
        })),
      });
    }

    const deleteYearMatch = pathname.match(/^\/api\/diary\/year\/(\d{4})$/);
    if (deleteYearMatch && method === 'DELETE') {
      const auth = getAuthenticatedUser(req);
      if (!auth) return sendJson(req, res, 401, { error: 'Authentication required.' });
      const targetYear = Number(deleteYearMatch[1]);
      if (targetYear < 1000 || targetYear > 9999) {
        return sendJson(req, res, 400, { error: 'Invalid year.' });
      }
      const prefix = `${targetYear}-%`;
      withTransaction(() => {
        db.prepare('DELETE FROM diary_soundtracks WHERE user_id = ? AND entry_date LIKE ?').run(
          auth.user.id,
          prefix,
        );
        db.prepare('DELETE FROM diary_entries WHERE user_id = ? AND entry_date LIKE ?').run(
          auth.user.id,
          prefix,
        );
        db.prepare('DELETE FROM wish_chambers WHERE user_id = ? AND diary_year = ?').run(
          auth.user.id,
          targetYear,
        );
        db.prepare('DELETE FROM diary_years WHERE user_id = ? AND diary_year = ?').run(
          auth.user.id,
          targetYear,
        );
      });
      return sendJson(req, res, 200, { ok: true, year: targetYear });
    }

    // ------------------------------------------------------------------
    // PROTECTED DIARY ROUTES (strictly scoped to authenticated user)
    // ------------------------------------------------------------------
    if (pathname === '/api/diary' && method === 'GET') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Please sign in to access your diary.' });
      }

      const yearParam = url.searchParams.get('year');
      const dateParam = url.searchParams.get('date');

      const baseSelect = `
        SELECT e.id, e.entry_date, e.title, e.body, e.created_at, e.updated_at,
               s.spotify_track_id, s.spotify_url, s.title AS track_title,
               s.artist AS track_artist, s.album_name AS track_album,
               s.artwork_url AS track_artwork, s.updated_at AS track_updated_at
        FROM diary_entries e
        LEFT JOIN diary_soundtracks s
          ON s.user_id = e.user_id AND s.entry_date = e.entry_date`;

      let rows;
      if (dateParam && isValidCalendarDate(dateParam)) {
        rows = db
          .prepare(`${baseSelect} WHERE e.user_id = ? AND e.entry_date = ? ORDER BY e.id DESC`)
          .all(auth.user.id, dateParam);
      } else if (yearParam && /^\d{4}$/.test(yearParam)) {
        rows = db
          .prepare(
            `${baseSelect} WHERE e.user_id = ? AND e.entry_date LIKE ? ORDER BY e.entry_date DESC, e.id DESC`,
          )
          .all(auth.user.id, `${yearParam}-%`);
      } else {
        rows = db
          .prepare(`${baseSelect} WHERE e.user_id = ? ORDER BY e.entry_date DESC, e.id DESC`)
          .all(auth.user.id);
      }

      return sendJson(req, res, 200, {
        entries: rows.map((r) => ({
          id: r.id,
          entryDate: r.entry_date,
          title: r.title,
          body: r.body,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          soundtrack: r.spotify_track_id
            ? {
                entryDate: r.entry_date,
                spotifyTrackId: r.spotify_track_id,
                spotifyUrl: r.spotify_url,
                title: r.track_title,
                artist: r.track_artist,
                albumName: r.track_album,
                artworkUrl: r.track_artwork,
                updatedAt: r.track_updated_at,
              }
            : null,
        })),
      });
    }

    if (pathname === '/api/diary' && method === 'POST') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Please sign in to write in your diary.' });
      }
      const body = await readJsonBody(req);
      const rawDate = typeof body.entryDate === 'string' ? body.entryDate.trim() : '';
      let entryDate = new Date().toISOString().slice(0, 10);
      if (rawDate) {
        if (!isValidCalendarDate(rawDate)) {
          return sendJson(req, res, 400, { error: 'That calendar date does not exist.' });
        }
        entryDate = rawDate;
      }
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const content = typeof body.body === 'string' ? body.body.trim() : '';

      if (!title || title.length > 140) {
        return sendJson(req, res, 400, { error: 'Enter a title (1–140 characters).' });
      }
      if (!content || content.length > 10000) {
        return sendJson(req, res, 400, { error: 'Write your diary entry before saving.' });
      }

      const nowIso = new Date().toISOString();
      const created = withTransaction(() => {
        ensureDiaryYear(auth.user.id, Number(entryDate.slice(0, 4)));
        const result = db
          .prepare(
            `INSERT INTO diary_entries (user_id, entry_date, title, body, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(auth.user.id, entryDate, title, content, nowIso, nowIso);

        return db
          .prepare(
            `SELECT id, entry_date, title, body, created_at, updated_at
             FROM diary_entries
             WHERE id = ? AND user_id = ?`,
          )
          .get(result.lastInsertRowid, auth.user.id);
      });

      return sendJson(req, res, 201, {
        entry: {
          id: created.id,
          entryDate: created.entry_date,
          title: created.title,
          body: created.body,
          createdAt: created.created_at,
          updatedAt: created.updated_at,
        },
      });
    }

    const entryIdMatch = pathname.match(/^\/api\/diary\/(\d+)$/);
    if (entryIdMatch && method === 'PUT') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Authentication required.' });
      }
      const entryId = Number(entryIdMatch[1]);
      const body = await readJsonBody(req);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const content = typeof body.body === 'string' ? body.body.trim() : '';

      if (!title || title.length > 140) {
        return sendJson(req, res, 400, { error: 'Enter a title (1–140 characters).' });
      }
      if (!content || content.length > 10000) {
        return sendJson(req, res, 400, { error: 'Write your diary entry before saving.' });
      }

      const nowIso = new Date().toISOString();
      const result = db
        .prepare(
          `UPDATE diary_entries
           SET title = ?, body = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`,
        )
        .run(title, content, nowIso, entryId, auth.user.id);

      if (result.changes === 0) {
        return sendJson(req, res, 404, { error: 'Entry not found.' });
      }

      const updated = db
        .prepare(
          `SELECT id, entry_date, title, body, created_at, updated_at
           FROM diary_entries
           WHERE id = ? AND user_id = ?`,
        )
        .get(entryId, auth.user.id);

      return sendJson(req, res, 200, {
        entry: {
          id: updated.id,
          entryDate: updated.entry_date,
          title: updated.title,
          body: updated.body,
          createdAt: updated.created_at,
          updatedAt: updated.updated_at,
        },
      });
    }

    if (entryIdMatch && method === 'DELETE') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Authentication required.' });
      }
      const entryId = Number(entryIdMatch[1]);
      const result = db
        .prepare('DELETE FROM diary_entries WHERE id = ? AND user_id = ?')
        .run(entryId, auth.user.id);

      if (result.changes === 0) {
        return sendJson(req, res, 404, { error: 'Entry not found.' });
      }
      return sendJson(req, res, 200, { ok: true });
    }

    // ------------------------------------------------------------------
    // PROTECTED WISH CHAMBERS ROUTES (independent persistent compartments)
    // ------------------------------------------------------------------
    if (pathname === '/api/chambers' && method === 'GET') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Please sign in to open your memory vault.' });
      }
      const yearParam = Number(url.searchParams.get('year'));
      if (!Number.isInteger(yearParam) || yearParam < 1000 || yearParam > 9999) {
        return sendJson(req, res, 400, { error: 'Valid 4-digit year query parameter required.' });
      }
      const rows = db
        .prepare(
          `SELECT chamber_index, title, body, unlocked_at, updated_at
           FROM wish_chambers
           WHERE user_id = ? AND diary_year = ?
           ORDER BY chamber_index ASC`,
        )
        .all(auth.user.id, yearParam);

      return sendJson(req, res, 200, {
        chambers: rows.map((r) => ({
          chamberIndex: r.chamber_index,
          title: r.title,
          body: r.body,
          unlockedAt: r.unlocked_at,
          updatedAt: r.updated_at,
        })),
      });
    }

    const chamberMatch = pathname.match(/^\/api\/chambers\/(\d{4})\/(\d+)$/);
    if (chamberMatch && method === 'PUT') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Authentication required.' });
      }
      const diaryYear = Number(chamberMatch[1]);
      const chamberIndex = Number(chamberMatch[2]);
      if (diaryYear < 1000 || diaryYear > 9999 || chamberIndex < 1 || chamberIndex > 12) {
        return sendJson(req, res, 400, { error: 'Invalid chamber year or index.' });
      }
      const body = await readJsonBody(req);
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
      const content = typeof body.body === 'string' ? body.body.trim().slice(0, 12000) : '';
      const nowIso = new Date().toISOString();

      withTransaction(() => {
        ensureDiaryYear(auth.user.id, diaryYear);
        db.prepare(
          `INSERT INTO wish_chambers (user_id, diary_year, chamber_index, title, body, unlocked_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, diary_year, chamber_index)
           DO UPDATE SET title = excluded.title,
                         body = excluded.body,
                         unlocked_at = COALESCE(wish_chambers.unlocked_at, excluded.unlocked_at),
                         updated_at = excluded.updated_at`,
        ).run(auth.user.id, diaryYear, chamberIndex, title, content, nowIso, nowIso, nowIso);
      });

      return sendJson(req, res, 200, {
        chamber: {
          chamberIndex,
          title,
          body: content,
          unlockedAt: nowIso,
          updatedAt: nowIso,
        },
      });
    }

    // ------------------------------------------------------------------
    // SPOTIFY PUBLIC oEMBED METADATA LOOKUP (strictly allowlisted track ID)
    // ------------------------------------------------------------------
    if (pathname === '/api/spotify/oembed' && method === 'GET') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Authentication required.' });
      }
      if (isRateLimited(`spotify:${auth.user.id}`, 30)) {
        return sendJson(req, res, 429, { error: 'Too many lookups. Please wait a moment.' });
      }
      const rawUrl = (url.searchParams.get('url') || '').trim();
      const uriMatch = rawUrl.match(/^spotify:track:([A-Za-z0-9]{22})$/i);
      let trackId = uriMatch ? uriMatch[1] : null;
      if (!trackId) {
        try {
          const parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
          if (/(^|\.)spotify\.com$/i.test(parsed.hostname)) {
            const m = parsed.pathname.match(
              /^(?:\/intl-[a-z-]+)?\/track\/([A-Za-z0-9]{22})(?:\/)?$/i,
            );
            if (m) trackId = m[1];
          }
        } catch {
          trackId = null;
        }
      }
      if (!trackId) {
        return sendJson(req, res, 400, {
          error: 'Enter a valid Spotify track link (open.spotify.com/track/…).',
        });
      }

      const canonicalUrl = `https://open.spotify.com/track/${trackId}`;
      let title = 'Spotify Track';
      let artist = 'Spotify';
      let artworkUrl = null;

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const oeRes = await fetch(
          `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`,
          { signal: controller.signal },
        );
        clearTimeout(timer);
        if (!oeRes.ok) {
          return sendJson(req, res, 404, { error: 'Track could not be found on Spotify.' });
        }
        const oe = await oeRes.json();
        if (typeof oe.title === 'string' && oe.title.trim()) {
          const rawTitle = oe.title.trim();
          if (rawTitle.includes(' - ')) {
            const parts = rawTitle.split(' - ');
            title = parts[0].trim();
            artist = parts.slice(1).join(' - ').trim() || 'Spotify';
          } else {
            title = rawTitle;
          }
        }
        if (typeof oe.thumbnail_url === 'string' && oe.thumbnail_url.startsWith('https://')) {
          artworkUrl = oe.thumbnail_url;
        }
      } catch {
        // Fallback gracefully if offline/timeout so embed playback still works
      }

      if (artist === 'Spotify') {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          const pageRes = await fetch(canonicalUrl, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0' },
          });
          clearTimeout(timer);
          if (pageRes.ok) {
            const html = await pageRes.text();
            const m =
              html.match(
                /<meta[^>]+name=["']music:musician_description["'][^>]+content=["']([^"']+)["']/i,
              ) ||
              html.match(
                /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"·"]+?)\s*[·•]/i,
              );
            if (m && m[1]) {
              artist = m[1]
                .replace(/&amp;/g, '&')
                .replace(/&#x27;/g, "'")
                .replace(/&quot;/g, '"')
                .trim();
            }
          }
        } catch {
          // Keep clean fallback
        }
      }

      return sendJson(req, res, 200, {
        track: {
          spotifyTrackId: trackId,
          spotifyUrl: canonicalUrl,
          title,
          artist,
          albumName: null,
          artworkUrl,
        },
      });
    }

    // ------------------------------------------------------------------
    // PROTECTED DIARY SOUNDTRACKS (strictly verified ownership incl. FK!)
    // ------------------------------------------------------------------
    if (pathname === '/api/soundtracks' && method === 'GET') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Authentication required.' });
      }
      const yearParam = url.searchParams.get('year');
      const rows =
        yearParam && /^\d{4}$/.test(yearParam)
          ? db
              .prepare(
                `SELECT entry_date, spotify_track_id, spotify_url, title, artist, album_name, artwork_url, updated_at
                 FROM diary_soundtracks
                 WHERE user_id = ? AND entry_date LIKE ?
                 ORDER BY entry_date DESC`,
              )
              .all(auth.user.id, `${yearParam}-%`)
          : db
              .prepare(
                `SELECT entry_date, spotify_track_id, spotify_url, title, artist, album_name, artwork_url, updated_at
                 FROM diary_soundtracks
                 WHERE user_id = ?
                 ORDER BY entry_date DESC`,
              )
              .all(auth.user.id);

      return sendJson(req, res, 200, {
        soundtracks: rows.map((r) => ({
          entryDate: r.entry_date,
          spotifyTrackId: r.spotify_track_id,
          spotifyUrl: r.spotify_url,
          title: r.title,
          artist: r.artist,
          albumName: r.album_name,
          artworkUrl: r.artwork_url,
          updatedAt: r.updated_at,
        })),
      });
    }

    const soundtrackMatch = pathname.match(/^\/api\/soundtracks\/(\d{4}-\d{2}-\d{2})$/);
    if (soundtrackMatch && method === 'PUT') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Authentication required.' });
      }
      const entryDate = soundtrackMatch[1];
      if (!isValidCalendarDate(entryDate)) {
        return sendJson(req, res, 400, { error: 'Invalid calendar date.' });
      }

      const body = await readJsonBody(req);
      const trackId = typeof body.spotifyTrackId === 'string' ? body.spotifyTrackId.trim() : '';
      if (!/^[A-Za-z0-9]{22}$/.test(trackId)) {
        return sendJson(req, res, 400, { error: 'Invalid Spotify track ID.' });
      }
      const spotifyUrl = `https://open.spotify.com/track/${trackId}`;
      const title =
        typeof body.title === 'string'
          ? body.title.trim().slice(0, 160) || 'Spotify Track'
          : 'Spotify Track';
      const artist =
        typeof body.artist === 'string' ? body.artist.trim().slice(0, 160) || 'Spotify' : 'Spotify';
      const albumName =
        typeof body.albumName === 'string' ? body.albumName.trim().slice(0, 160) || null : null;
      const artworkUrl =
        typeof body.artworkUrl === 'string' && body.artworkUrl.startsWith('https://')
          ? body.artworkUrl.slice(0, 500)
          : null;

      // Verify ownership of any supplied diaryEntryId (prevents cross-user FK IDOR!)
      let verifiedDiaryEntryId = null;
      if (body.diaryEntryId !== undefined && body.diaryEntryId !== null) {
        if (!Number.isInteger(body.diaryEntryId) || body.diaryEntryId < 1) {
          return sendJson(req, res, 400, { error: 'Invalid diary entry reference.' });
        }
        const ownedEntry = db
          .prepare('SELECT id FROM diary_entries WHERE id = ? AND user_id = ?')
          .get(body.diaryEntryId, auth.user.id);
        if (!ownedEntry) {
          return sendJson(req, res, 404, { error: 'Diary entry not found.' });
        }
        verifiedDiaryEntryId = ownedEntry.id;
      }

      const nowIso = new Date().toISOString();
      withTransaction(() => {
        ensureDiaryYear(auth.user.id, Number(entryDate.slice(0, 4)));
        db.prepare(
          `INSERT INTO diary_soundtracks
             (user_id, diary_entry_id, entry_date, spotify_track_id, spotify_url, title, artist, album_name, artwork_url, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, entry_date)
           DO UPDATE SET diary_entry_id = COALESCE(excluded.diary_entry_id, diary_soundtracks.diary_entry_id),
                         spotify_track_id = excluded.spotify_track_id,
                         spotify_url = excluded.spotify_url,
                         title = excluded.title,
                         artist = excluded.artist,
                         album_name = excluded.album_name,
                         artwork_url = excluded.artwork_url,
                         updated_at = excluded.updated_at`,
        ).run(
          auth.user.id,
          verifiedDiaryEntryId,
          entryDate,
          trackId,
          spotifyUrl,
          title,
          artist,
          albumName,
          artworkUrl,
          nowIso,
          nowIso,
        );
      });

      return sendJson(req, res, 200, {
        soundtrack: {
          entryDate,
          spotifyTrackId: trackId,
          spotifyUrl,
          title,
          artist,
          albumName,
          artworkUrl,
          updatedAt: nowIso,
        },
      });
    }

    if (soundtrackMatch && method === 'DELETE') {
      const auth = getAuthenticatedUser(req);
      if (!auth) {
        return sendJson(req, res, 401, { error: 'Authentication required.' });
      }
      const entryDate = soundtrackMatch[1];
      db.prepare('DELETE FROM diary_soundtracks WHERE user_id = ? AND entry_date = ?').run(
        auth.user.id,
        entryDate,
      );
      return sendJson(req, res, 200, { ok: true });
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(req, res, 404, { error: 'API route not found.' });
    }

    return serveStatic(req, res, pathname);
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_JSON') {
      return sendJson(req, res, 400, { error: 'Invalid JSON request body.' });
    }
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(req, res, 413, { error: 'Request payload is too large.' });
    }
    // Never log diary content, cookies, or request bodies
    console.error('[server:error]', {
      method,
      pathname,
      name: err instanceof Error ? err.name : 'Error',
      code: err && typeof err === 'object' && 'code' in err ? err.code : undefined,
    });
    return sendJson(req, res, 500, { error: 'An unexpected server error occurred.' });
  }
});

// Optional in-process daily backup scheduler (ideal for single-disk hosts like Render,
// where a separate Cron Job cannot mount the web service's persistent disk).
const autoBackupHours = Number(
  process.env.DIARY_AUTO_BACKUP_HOURS ?? (IS_PROD ? 24 : 0),
);
let autoBackupTimer = null;
if (Number.isFinite(autoBackupHours) && autoBackupHours > 0) {
  const keepLast = Math.max(1, Number(process.env.DIARY_BACKUP_KEEP || 14));
  const runScheduledBackup = () => {
    try {
      const snap = createOnlineBackup(undefined, keepLast);
      console.log(`[backup:auto] ok bytes=${snap.bytes} integrity=${snap.integrity}`);
    } catch (err) {
      console.error('[backup:auto:error]', err instanceof Error ? err.name : 'Error');
    }
  };
  autoBackupTimer = setInterval(runScheduledBackup, autoBackupHours * 60 * 60_000);
  autoBackupTimer.unref();
}

// Safe shutdown handling so WAL checkpoints cleanly before container exit
let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal} received, closing cleanly...`);
  clearInterval(pruneTimer);
  if (autoBackupTimer) clearInterval(autoBackupTimer);
  server.close(() => {
    checkpointAndClose();
    process.exit(0);
  });
  setTimeout(() => {
    checkpointAndClose();
    process.exit(0);
  }, 5000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

server.listen(PORT, HOST, () => {
  console.log(`Year Diary server listening on http://${HOST}:${PORT} (mode=${IS_PROD ? 'production' : 'development'}, schema=v${getSchemaVersion()})`);
});
