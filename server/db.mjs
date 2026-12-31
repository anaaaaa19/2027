import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const dataDir = process.env.DIARY_DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const dbPath = process.env.DIARY_DB_PATH || path.join(dataDir, 'diary.sqlite');
export const db = new DatabaseSync(dbPath);

// Pragmas for durability, concurrency, and relational integrity
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA temp_store = MEMORY;');

function hasColumn(tableName, colName) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === colName);
}

/**
 * Idempotent, additive, transactional schema migrations.
 * Existing user data is NEVER dropped or overwritten.
 */
const MIGRATIONS = [
  {
    version: 1,
    name: 'initial_core_schema',
    up() {
      db.exec(`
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
      db.exec(`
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

      if (!hasColumn('users', 'updated_at')) {
        db.exec('ALTER TABLE users ADD COLUMN updated_at TEXT;');
        db.exec("UPDATE users SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at IS NULL;");
      }
      if (!hasColumn('users', 'password_changed_at')) {
        db.exec('ALTER TABLE users ADD COLUMN password_changed_at TEXT;');
      }
      if (!hasColumn('sessions', 'last_seen_at')) {
        db.exec('ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;');
      }
      if (!hasColumn('diary_soundtracks', 'created_at')) {
        db.exec('ALTER TABLE diary_soundtracks ADD COLUMN created_at TEXT;');
        db.exec("UPDATE diary_soundtracks SET created_at = COALESCE(updated_at, datetime('now')) WHERE created_at IS NULL;");
      }
      if (!hasColumn('wish_chambers', 'created_at')) {
        db.exec('ALTER TABLE wish_chambers ADD COLUMN created_at TEXT;');
        db.exec("UPDATE wish_chambers SET created_at = COALESCE(updated_at, datetime('now')) WHERE created_at IS NULL;");
      }

      // Backfill diary_years cleanly from existing entries, chambers, and soundtracks
      db.exec(`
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

export function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    db.exec('BEGIN IMMEDIATE;');
    try {
      m.up();
      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
        m.version,
        m.name,
      );
      db.exec('COMMIT;');
      console.log(`[db:migrate] applied v${m.version} (${m.name})`);
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}

export function getSchemaVersion() {
  const row = db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations').get();
  return Number(row?.version || 0);
}

export function ensureDiaryYear(userId, diaryYear) {
  if (!Number.isInteger(diaryYear) || diaryYear < 1000 || diaryYear > 9999) return;
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO diary_years (user_id, diary_year, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, diary_year)
     DO UPDATE SET updated_at = excluded.updated_at`,
  ).run(userId, diaryYear, nowIso, nowIso);
}

export function withTransaction(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore nested rollback errors
    }
    throw err;
  }
}

export function cleanupExpiredTokens() {
  const nowIso = new Date().toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso);
  db.prepare('DELETE FROM password_resets WHERE expires_at <= ? OR used_at IS NOT NULL').run(nowIso);
}

export function createOnlineBackup(backupDir = process.env.DIARY_BACKUP_DIR || path.join(dataDir, 'backups'), keepLast = 14) {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(backupDir, `diary-${stamp}.sqlite`);
  const escaped = outPath.replace(/'/g, "''");
  // VACUUM INTO creates a consistent, defragmented snapshot safely even under active WAL
  db.exec(`VACUUM INTO '${escaped}';`);

  // Verify the newly created snapshot
  const verifyDb = new DatabaseSync(outPath, { readOnly: true });
  let integrity = 'unknown';
  let fkViolations = [];
  let tables = {};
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

  // Enforce retention policy
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('diary-') && f.endsWith('.sqlite'))
    .sort();
  while (files.length > keepLast) {
    const oldest = files.shift();
    if (oldest) {
      fs.rmSync(path.join(backupDir, oldest), { force: true });
    }
  }

  return {
    backupPath: outPath,
    bytes: fs.statSync(outPath).size,
    integrity,
    fkViolations: fkViolations.length,
    tables,
  };
}

export function checkpointAndClose() {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    db.exec('PRAGMA optimize;');
  } catch {
    // ignore during shutdown if already closed
  }
  try {
    db.close();
  } catch {
    // ignore
  }
}

runMigrations();
cleanupExpiredTokens();
