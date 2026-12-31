# Year Diary — Final Production Readiness, Security & Deployment Report

**Date:** 2026-12-31  
**Project root:** `C:/Users/patha/.gemini/antigravity/scratch/year-diary`  
**Runtime:** Node `v24.15.0` · React 18 · Vite 6 · TypeScript 5.7 · `node:sqlite` (WAL)

> [!IMPORTANT]
> Nothing was deployed to paid hosting or pushed publicly without your approval. All results below come from real commands executed in this session. Unverified items are explicitly marked **NOT TESTED**.

---

## 1. Acceptance Matrix (`PASS` / `FAIL` / `NOT TESTED`)

| Area | Criterion | Status | Evidence / Notes |
| --- | --- | --- | --- |
| Build | TypeScript check (`tsc -b --noEmit`) & Vite production build | **PASS** | `dist/index.html`, `index-B7g4l7jQ.css`, `index-Ba5qgbzQ.js` built cleanly in 3.77s. |
| Dependencies | `npm audit --omit=dev` vulnerability scan | **PASS** | `found 0 vulnerabilities`. |
| Database | Persistent server-side DB (no `localStorage` primary storage) | **PASS** | All user accounts, sessions, years, entries, wishes/chambers, and soundtracks live in SQLite (`WAL`, `foreign_keys = ON`). Zero `localStorage` / `sessionStorage` calls in `src/`. |
| Migrations | Versioned additive migrations without deleting existing data | **PASS** | Applied `v1` (`initial_core_schema`) and `v2` (`diary_years_preferences_and_account_metadata`). All pre-existing rows intact: 2 users, 2 years, 6 entries, 2 chambers, 3 soundtracks. |
| Backups | Online snapshot (`npm run backup`) + isolated restore (`npm run restore:test`) | **PASS** | `VACUUM INTO` snapshot created (`122880` bytes), restored into isolated temp dir: `integrity=ok`, `fkViolations=0`, `countsMatched=true`. |
| Auth & Passwords | Strong password policy, `scrypt` hashing, random per-user salt, timing equalization | **PASS** | Weak passwords rejected (`400`), wrong passwords rejected (`401`), timing equalizer runs when account does not exist. |
| Auth & Sessions | `HttpOnly`, `SameSite=Lax` cookie; `Secure` on HTTPS; logout revokes session | **PASS** | Verified in QA suite (`Set-Cookie` attributes + `/api/auth/me` returns `401` after logout). |
| Password Reset | Single-use 15-min hashed token; no token leak in production | **PASS** | `NODE_ENV=production` withholds `devResetToken` from JSON response. |
| Reset Email Delivery | Real outbound SMTP / Resend email sending | **NOT TESTED** | Plug-in Resend hook added in `server/index.mjs`; requires `RESEND_API_KEY` and `EMAIL_FROM` credentials. |
| Data Isolation | Two-account read/write/delete isolation & FK IDOR fix | **PASS** | Fixed cross-user `diaryEntryId` IDOR in `PUT /api/soundtracks/:date`. Verified Alice & Bob cannot read, edit, link, or delete each other's entries, chambers, soundtracks, or exports (`404`/filtered). |
| Account Controls | Change password (revokes other sessions), export JSON, delete year, delete account | **PASS** | Backend + `AccountPrivacyModal.tsx` implemented and verified via QA suite (15/15). Export contains zero password hashes. |
| Security Headers | `CSP`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Robots-Tag: noindex`, `no-store` on API | **PASS** | Verified via live response headers + `<meta name="robots" content="noindex, nofollow, noarchive" />` in `index.html`. |
| CSRF Protection | Cross-origin `Origin`/`Referer` blocked on mutating API calls | **PASS** | Forged `Origin: https://evil-attacker.example` `POST` returned `403`. |
| Path Traversal | Static handler directory boundary check | **PASS** | Fixed prefix-bypass bug; `/%2e%2e/server/index.mjs` does not expose source. |
| SSRF / Spotify | Track ID allowlist + invalid non-Spotify URL rejection | **PASS** | `https://127.0.0.1:3001/api/health` rejected with `400`. |
| Date Integrity | Leap-year calendar validation (`2026-02-29` vs `2024-02-29`) | **PASS** | Invalid date rejected (`400`), valid leap date accepted (`201`). |
| Rate Limiting | Sliding-window per-IP/user limit with memory pruning | **PASS** | Added 5-minute pruning timer so `rateBuckets` does not leak memory. |
| User File Uploads | Managed object storage for user uploads | **N/A** | App accepts no user-uploaded files; `public/assets/` holds static artwork only (14.58 MB across 50 files). |
| Live Browser Visual QA (New Modal) | Desktop + mobile interactive click-through of new `AccountPrivacyModal` | **NOT TESTED** | Built and type-checked; full visual browser click-through after this change is pending. |
| Live Cloud Deployment | Hosting, HTTPS, custom domain, DNS, persistent volume, scheduled cron backup | **NOT TESTED** | Blueprints created (`Dockerfile`, `render.yaml`, `.env.example`), awaiting hosting provider choice & credentials. |
| Git Secret History | Check Git commit history for leaked credentials | **NOT TESTED** | No `.git` repository exists in the project folder yet. |
| Multi-Instance Scaling / Managed Postgres | PostgreSQL migration & RLS | **NOT TESTED** | Currently single-node SQLite (`node:sqlite`). Fine with a persistent volume; PostgreSQL recommended if scaling horizontally. |

---

## 2. Issues Found & Fixed During This Audit

1. **Cross-user FK IDOR fixed (`server/index.mjs`)**: `PUT /api/soundtracks/:date` previously stored a caller-supplied `diaryEntryId` without verifying that the referenced row belonged to `auth.user.id`. It now verifies ownership and returns `404` otherwise.
2. **CSRF defense added (`server/auth.mjs`, `server/index.mjs`)**: Added `isAllowedCsrfOrigin(req)` checking `Origin`/`Referer` against `Host` and `ALLOWED_ORIGINS` on all mutating `/api/*` requests.
3. **Security & privacy headers added (`server/index.mjs`, `index.html`)**: Added `Content-Security-Policy`, `Strict-Transport-Security` (when HTTPS), `Permissions-Policy`, `X-Robots-Tag: noindex, nofollow, noarchive`, and `<meta name="robots" ...>`.
4. **Static path-prefix check hardened (`server/index.mjs`)**: Updated boundary guard to `filePath !== distDir && !filePath.startsWith(distDir + path.sep)`.
5. **Rate-limiter memory leak fixed (`server/index.mjs`)**: Added periodic pruning of expired buckets + expired sessions/tokens.
6. **Login timing equalization added (`server/auth.mjs`, `server/index.mjs`)**: Runs dummy `scrypt` verification when a username/email does not exist.
7. **Privacy, export & deletion controls added**:
   - `GET /api/diary/years` & `DELETE /api/diary/year/:year`
   - `GET /api/account/export`
   - `POST /api/account/change-password` (revokes all other sessions & rotates cookie)
   - `DELETE /api/account` (requires password + typing `DELETE`, cascades all user data in a transaction)
   - `src/components/AccountPrivacyModal.tsx` wired into `YearSelectOverlay.tsx` (`account`) and authenticated scenes (`account & privacy`).
8. **Versioned DB migrations & graceful shutdown (`server/db.mjs`, `server/index.mjs`)**: Added `schema_migrations`, `diary_years`, `user_preferences`, `updated_at`/`password_changed_at` columns, and `SIGTERM`/`SIGINT` WAL checkpoint shutdown.
9. **Backup & restore scripts added (`server/backup.mjs`, `server/restore-test.mjs`)**: Exposed as `npm run backup` and `npm run restore:test`.
10. **Deployment & repo hygiene files added**: `.gitignore`, `.env.example`, `.dockerignore`, `Dockerfile`, `render.yaml`, and `npm start`.

---

## 3. Known Limitations & Remaining Blockers Before Public Launch

1. **Persistent disk requirement (SQLite)**: Do **not** deploy to ephemeral/serverless hosts (e.g., Vercel serverless, free Render tier without disk). Use a host with a persistent volume mounted at `/data` (e.g., Render Starter with disk, Railway Volume, Fly.io Volume, or a VPS) — or migrate `server/db.mjs` to managed PostgreSQL (Neon / Supabase / RDS) if you expect multi-instance horizontal scaling or managed PITR.
2. **Email delivery not yet connected**: Password reset codes work end-to-end internally, and production safely hides them from the API, but users will not receive emails until `RESEND_API_KEY` and `EMAIL_FROM` are configured with a verified sender domain.
3. **Automated backup scheduling**: `npm run backup` and `npm run restore:test` are ready and verified, but an external cron / platform scheduled job must run `npm run backup` daily and copy snapshots off-host (e.g., encrypted S3/R2/B2 bucket).
4. **Static artwork size**: `public/assets/` totals `14.58 MB` across 50 files (including high-res `-orig.jpg` / `-4k.webp` backups). Unused source-reference images can be archived out of `public/` later if you want faster deploys.
5. **No Git repo yet**: Initialize Git after confirming `.gitignore` is active so `server/data/` and `.env` are never committed.

---

## 4. Manual Actions Required From You

1. **Choose hosting & approve cost** (e.g., Render Starter Docker + 5 GB persistent disk via `render.yaml`, Railway with Volume, Fly.io with Volume, or a managed PostgreSQL migration).
2. **Configure secret environment variables** in the host dashboard (see `.env.example`): `ALLOWED_ORIGINS`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `RESEND_API_KEY`, and `EMAIL_FROM`.
3. **Configure domain & HTTPS** (auto-provisioned TLS on Render/Railway/Fly) and update `ALLOWED_ORIGINS` to the exact `https://` origin.
4. **Set up scheduled daily backups** running `npm run backup` plus off-site encrypted backup copy, and periodically run `npm run restore:test`.
5. **Initialize Git** (`git init`) and confirm `.env` and `server/data/` are ignored before pushing.
6. **Review Privacy Notice copy** in `src/components/AccountPrivacyModal.tsx` (this notice is informational and is not legal advice; consult counsel if targeting GDPR/CCPA/DPDP-regulated users).
