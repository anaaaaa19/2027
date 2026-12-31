import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const dataDir = process.env.DIARY_DATA_DIR || path.join(__dirname, 'data');
export const dbPath = process.env.DIARY_DB_PATH || path.join(dataDir, 'diary.sqlite');

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
export const isPostgres = /^postgres(ql)?:\/\//i.test(DATABASE_URL);
export const dbEngine = isPostgres ? 'postgres' : 'sqlite';

// Ensures nested db calls inside withTransaction() reuse the same connection/transaction
const txStorage = new AsyncLocalStorage();

let pgPool = null;
let sqliteDb = null;

/** Convert positional `?` placeholders to PostgreSQL `$1, $2, ...` safely. */
function toPgPlaceholders(sql) {
  let idx = 0;
  let inSingle = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingle && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }
    if (ch === '?' && !inSingle) {
      idx++;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function shouldUsePgSsl(urlStr) {
  if (process.env.DATABASE_SSL === 'false') return false;
  if (process.env.DATABASE_SSL === 'true') return { rejectUnauthorized: true };
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
    return { rejectUnauthorized: true };
  } catch {
    return { rejectUnauthorized: true };
  }
}

export async function initDb() {
  if (isPostgres) {
    const { Pool } = await import('pg');
    // Strip sslmode query param if conflicting with explicit ssl config check? Keep pg defaults safe:
    pgPool = new Pool({
      connectionString: DATABASE_URL,
      ssl: shouldUsePgSsl(DATABASE_URL),
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    await runPostgresMigrations();
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    fs.mkdirSync(dataDir, { recursive: true });
    sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
    sqliteDb.exec('PRAGMA synchronous = NORMAL;');
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
    sqliteDb.exec('PRAGMA busy_timeout = 5000;');
    sqliteDb.exec('PRAGMA temp_store = MEMORY;');
    runSqliteMigrations();
  }
  await cleanupExpiredTokens();
}

export async function queryAll(sql, params = []) {
  if (isPostgres) {
    const client = txStorage.getStore() || pgPool;
    const res = await client.query(toPgPlaceholders(sql), params);
    return res.rows;
  }
  return sqliteDb.prepare(sql).all(...params);
}

export async function queryOne(sql, params = []) {
  if (isPostgres) {
    const client = txStorage.getStore() || pgPool;
    const res = await client.query(toPgPlaceholders(sql), params);
    return res.rows[0] ?? undefined;
  }
  return sqliteDb.prepare(sql).get(...params);
}

export async function execute(sql, params = []) {
  if (isPostgres) {
    const client = txStorage.getStore() || pgPool;
    const res = await client.query(toPgPlaceholders(sql), params);
    return { changes: Number(res.rowCount || 0) };
  }
  const info = sqliteDb.prepare(sql).run(...params);
  return { changes: Number(info.changes || 0) };
}

export async function withTransaction(fn) {
  if (isPostgres) {
    // Support re-entrant calls inside an already active transaction
    if (txStorage.getStore()) {
      return fn();
    }
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await txStorage.run(client, fn);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error after broken connection
      }
      throw err;
    } finally {
      client.release();
    }
  }

  sqliteDb.exec('BEGIN IMMEDIATE;');
  try {
    const result = await fn();
    sqliteDb.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK;');
    } catch {
      // ignore nested rollback errors
    }
    throw err;
  }
}

async function runPostgresMigrations() {
  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const { rows: appliedRows } = await pgPool.query('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRows.map((r) => Number(r.version)));

  const migrations = [
    {
      version: 1,
      name: 'initial_core_schema_pg',
      sql: `
        CREATE TABLE IF NOT EXISTS users (
          id BIGSERIAL PRIMARY KEY,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL,
          username TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          terms_accepted_at TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
          updated_at TEXT,
          password_changed_at TEXT
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));

        CREATE TABLE IF NOT EXISTS sessions (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TEXT NOT NULL,
          last_seen_at TEXT,
          created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
        );

        CREATE TABLE IF NOT EXISTS password_resets (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TEXT NOT NULL,
          used_at TEXT,
          created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
        );

        CREATE TABLE IF NOT EXISTS diary_entries (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          entry_date TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
          updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
        );

        CREATE TABLE IF NOT EXISTS wish_chambers (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          diary_year INTEGER NOT NULL,
          chamber_index INTEGER NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          body TEXT NOT NULL DEFAULT '',
          unlocked_at TEXT,
          created_at TEXT,
          updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
          UNIQUE(user_id, diary_year, chamber_index)
        );

        CREATE TABLE IF NOT EXISTS diary_soundtracks (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          diary_entry_id BIGINT REFERENCES diary_entries(id) ON DELETE SET NULL,
          entry_date TEXT NOT NULL,
          spotify_track_id TEXT NOT NULL,
          spotify_url TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT 'Untitled Track',
          artist TEXT NOT NULL DEFAULT 'Spotify Track',
          album_name TEXT,
          artwork_url TEXT,
          created_at TEXT,
          updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
          UNIQUE(user_id, entry_date)
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
        CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_resets_token_hash ON password_resets(token_hash);
        CREATE INDEX IF NOT EXISTS idx_resets_user_id ON password_resets(user_id);
        CREATE INDEX IF NOT EXISTS idx_entries_user_date ON diary_entries(user_id, entry_date DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_chambers_user_year ON wish_chambers(user_id, diary_year, chamber_index);
        CREATE INDEX IF NOT EXISTS idx_soundtracks_user_date ON diary_soundtracks(user_id, entry_date);
        CREATE INDEX IF NOT EXISTS idx_soundtracks_entry_id ON diary_soundtracks(diary_entry_id);
      `,
    },
    {
      version: 2,
      name: 'diary_years_and_preferences_pg',
      sql: `
        CREATE TABLE IF NOT EXISTS diary_years (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          diary_year INTEGER NOT NULL,
          created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
          updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
          UNIQUE(user_id, diary_year)
        );

        CREATE TABLE IF NOT EXISTS user_preferences (
          user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          reduced_motion INTEGER NOT NULL DEFAULT 0,
          sound_enabled INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
        );

        CREATE INDEX IF NOT EXISTS idx_diary_years_user ON diary_years(user_id, diary_year DESC);
      `,
    },
  ];

  for (const m of migrations) {
    if (applied.has(m.version)) continue;
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(m.sql);
      await client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [
        m.version,
        m.name,
      ]);
      await client.query('COMMIT');
      console.log(`[db:pg:migrate] applied v${m.version} (${m.name})`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

function hasSqliteColumn(tableName, colName) {
  const cols = sqliteDb.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === colName);
}

function runSqliteMigrations() {
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set(
    sqliteDb.prepare('SELECT version FROM schema_migrations').all().map((r) => Number(r.version)),
  );

  const migrations = [
    {
      version: 1,
      name: 'initial_core_schema',
      up() {
        sqliteDb.exec(`
          CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            terms_accepted_at TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS password_resets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            expires_at TEXT NOT NULL,
            used_at TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS diary_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            entry_date TEXT NOT NULL,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS wish_chambers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            diary_year INTEGER NOT NULL,
            chamber_index INTEGER NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            body TEXT NOT NULL DEFAULT '',
            unlocked_at TEXT,
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(user_id, diary_year, chamber_index),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS diary_soundtracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            diary_entry_id INTEGER,
            entry_date TEXT NOT NULL,
            spotify_track_id TEXT NOT NULL,
            spotify_url TEXT NOT NULL,
            title TEXT NOT NULL DEFAULT 'Untitled Track',
            artist TEXT NOT NULL DEFAULT 'Spotify Track',
            album_name TEXT,
            artwork_url TEXT,
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(user_id, entry_date),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (diary_entry_id) REFERENCES diary_entries(id) ON DELETE SET NULL
          );

          CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
          CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
          CREATE INDEX IF NOT EXISTS idx_resets_token_hash ON password_resets(token_hash);
          CREATE INDEX IF NOT EXISTS idx_entries_user_date ON diary_entries(user_id, entry_date DESC, id DESC);
          CREATE INDEX IF NOT EXISTS idx_chambers_user_year ON wish_chambers(user_id, diary_year, chamber_index);
          CREATE INDEX IF NOT EXISTS idx_soundtracks_user_date ON diary_soundtracks(user_id, entry_date);
        `);
      },
    },
    {
      version: 2,
      name: 'diary_years_preferences_and_account_metadata',
      up() {
        sqliteDb.exec(`
          CREATE TABLE IF NOT EXISTS diary_years (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            diary_year INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(user_id, diary_year),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS user_preferences (
            user_id INTEGER PRIMARY KEY,
            reduced_motion INTEGER NOT NULL DEFAULT 0,
            sound_enabled INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );

          CREATE INDEX IF NOT EXISTS idx_diary_years_user ON diary_years(user_id, diary_year DESC);
          CREATE INDEX IF NOT EXISTS idx_soundtracks_entry_id ON diary_soundtracks(diary_entry_id);
          CREATE INDEX IF NOT EXISTS idx_resets_user_id ON password_resets(user_id);
        `);

        if (!hasSqliteColumn('users', 'updated_at')) {
          sqliteDb.exec('ALTER TABLE users ADD COLUMN updated_at TEXT;');
          sqliteDb.exec("UPDATE users SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;");
        }
        if (!hasSqliteColumn('users', 'password_changed_at')) {
          sqliteDb.exec('ALTER TABLE users ADD COLUMN password_changed_at TEXT;');
        }
        if (!hasSqliteColumn('sessions', 'last_seen_at')) {
          sqliteDb.exec('ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;');
        }
        if (!hasSqliteColumn('diary_soundtracks', 'created_at')) {
          sqliteDb.exec('ALTER TABLE diary_soundtracks ADD COLUMN created_at TEXT;');
          sqliteDb.exec("UPDATE diary_soundtracks SET created_at = COALESCE(updated_at, datetime('now')) WHERE created_at IS NULL;");
        }
        if (!hasSqliteColumn('wish_chambers', 'created_at')) {
          sqliteDb.exec('ALTER TABLE wish_chambers ADD COLUMN created_at TEXT;');
          sqliteDb.exec("UPDATE wish_chambers SET created_at = COALESCE(updated_at, datetime('now')) WHERE created_at IS NULL;");
        }

        sqliteDb.exec(`
          INSERT OR IGNORE INTO diary_years (user_id, diary_year)
          SELECT DISTINCT user_id, CAST(substr(entry_date, 1, 4) AS INTEGER)
          FROM diary_entries
          WHERE length(entry_date) >= 4
            AND CAST(substr(entry_date, 1, 4) AS INTEGER) BETWEEN 1000 AND 9999;

          INSERT OR IGNORE INTO diary_years (user_id, diary_year)
          SELECT DISTINCT user_id, diary_year
          FROM wish_chambers
          WHERE diary_year BETWEEN 1000 AND 9999;

          INSERT OR IGNORE INTO diary_years (user_id, diary_year)
          SELECT DISTINCT user_id, CAST(substr(entry_date, 1, 4) AS INTEGER)
          FROM diary_soundtracks
          WHERE length(entry_date) >= 4
            AND CAST(substr(entry_date, 1, 4) AS INTEGER) BETWEEN 1000 AND 9999;
        `);
      },
    },
  ];

  for (const m of migrations) {
    if (applied.has(m.version)) continue;
    sqliteDb.exec('BEGIN IMMEDIATE;');
    try {
      m.up();
      sqliteDb.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
        m.version,
        m.name,
      );
      sqliteDb.exec('COMMIT;');
      console.log(`[db:sqlite:migrate] applied v${m.version} (${m.name})`);
    } catch (err) {
      sqliteDb.exec('ROLLBACK;');
      throw err;
    }
  }
}

export async function getSchemaVersion() {
  const row = await queryOne('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations');
  return Number(row?.version || 0);
}

export async function ensureDiaryYear(userId, diaryYear) {
  if (!Number.isInteger(diaryYear) || diaryYear < 1000 || diaryYear > 9999) return;
  const nowIso = new Date().toISOString();
  await execute(
    `INSERT INTO diary_years (user_id, diary_year, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, diary_year)
     DO UPDATE SET updated_at = excluded.updated_at`,
    [userId, diaryYear, nowIso, nowIso],
  );
}

export async function cleanupExpiredTokens() {
  const nowIso = new Date().toISOString();
  await execute('DELETE FROM sessions WHERE expires_at <= ?', [nowIso]);
  await execute('DELETE FROM password_resets WHERE expires_at <= ? OR used_at IS NOT NULL', [nowIso]);
}

export async function createOnlineBackup(
  backupDir = process.env.DIARY_BACKUP_DIR || path.join(dataDir, 'backups'),
  keepLast = 14,
) {
  if (isPostgres) {
    return {
      managed: true,
      engine: 'postgres',
      note: 'Managed PostgreSQL (Neon) handles automated backups and point-in-time recovery. Use pg_dump for off-site logical exports.',
    };
  }

  const { DatabaseSync } = await import('node:sqlite');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(backupDir, `diary-${stamp}.sqlite`);
  const escaped = outPath.replace(/'/g, "''");
  sqliteDb.exec(`VACUUM INTO '${escaped}';`);

  const verifyDb = new DatabaseSync(outPath, { readOnly: true });
  let integrity = 'unknown';
  let fkViolations = [];
  const tables = {};
  try {
    integrity = verifyDb.prepare('PRAGMA integrity_check;').get()?.integrity_check || 'unknown';
    fkViolations = verifyDb.prepare('PRAGMA foreign_key_check;').all();
    for (const t of ['users', 'diary_years', 'diary_entries', 'wish_chambers', 'diary_soundtracks']) {
      tables[t] = Number(verifyDb.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get()?.c || 0);
    }
  } finally {
    verifyDb.close();
  }

  if (integrity !== 'ok' || fkViolations.length > 0) {
    throw new Error(`Backup verification failed (integrity=${integrity}, fkViolations=${fkViolations.length})`);
  }

  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('diary-') && f.endsWith('.sqlite'))
    .sort();
  while (files.length > keepLast) {
    const oldest = files.shift();
    if (oldest) fs.rmSync(path.join(backupDir, oldest), { force: true });
  }

  return {
    backupPath: outPath,
    bytes: fs.statSync(outPath).size,
    integrity,
    fkViolations: fkViolations.length,
    tables,
  };
}

export async function checkpointAndClose() {
  if (isPostgres && pgPool) {
    try {
      await pgPool.end();
    } catch {
      // ignore
    }
    return;
  }
  if (sqliteDb) {
    try {
      sqliteDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      sqliteDb.exec('PRAGMA optimize;');
    } catch {
      // ignore
    }
    try {
      sqliteDb.close();
    } catch {
      // ignore
    }
  }
}
