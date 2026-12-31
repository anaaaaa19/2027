import { DatabaseSync } from 'node:sqlite';
import { checkpointAndClose, dbPath, execute, initDb, isPostgres, queryOne, withTransaction } from './db.mjs';

/**
 * Safe one-time migration helper: copies local SQLite diary data into PostgreSQL (Neon)
 * without overwriting or deleting existing rows.
 *
 * Usage:
 *   $env:DATABASE_URL="postgres://..."
 *   node server/migrate-sqlite-to-pg.mjs
 */
if (!isPostgres) {
  console.error('Set DATABASE_URL to your target PostgreSQL (Neon) connection string first.');
  process.exit(1);
}

const sqlite = new DatabaseSync(dbPath, { readOnly: true });

try {
  await initDb();
  const userIdMap = new Map();
  const entryIdMap = new Map();

  await withTransaction(async () => {
    const users = sqlite.prepare('SELECT * FROM users ORDER BY id ASC').all();
    for (const u of users) {
      const existing = await queryOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [u.email]);
      if (existing) {
        userIdMap.set(u.id, Number(existing.id));
        continue;
      }
      const inserted = await queryOne(
        `INSERT INTO users (full_name, email, username, password_hash, terms_accepted_at, created_at, updated_at, password_changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id`,
        [u.full_name, u.email, u.username, u.password_hash, u.terms_accepted_at, u.created_at, u.updated_at || u.created_at, u.password_changed_at || null],
      );
      userIdMap.set(u.id, Number(inserted.id));
    }

    const years = sqlite.prepare('SELECT * FROM diary_years').all();
    for (const y of years) {
      const uid = userIdMap.get(y.user_id);
      if (!uid) continue;
      await execute(
        `INSERT INTO diary_years (user_id, diary_year, created_at, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, diary_year) DO NOTHING`,
        [uid, y.diary_year, y.created_at, y.updated_at],
      );
    }

    const entries = sqlite.prepare('SELECT * FROM diary_entries ORDER BY id ASC').all();
    for (const e of entries) {
      const uid = userIdMap.get(e.user_id);
      if (!uid) continue;
      const existing = await queryOne(
        'SELECT id FROM diary_entries WHERE user_id = ? AND entry_date = ? AND title = ? AND body = ?',
        [uid, e.entry_date, e.title, e.body],
      );
      if (existing) {
        entryIdMap.set(e.id, Number(existing.id));
        continue;
      }
      const inserted = await queryOne(
        `INSERT INTO diary_entries (user_id, entry_date, title, body, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         RETURNING id`,
        [uid, e.entry_date, e.title, e.body, e.created_at, e.updated_at],
      );
      entryIdMap.set(e.id, Number(inserted.id));
    }

    const chambers = sqlite.prepare('SELECT * FROM wish_chambers').all();
    for (const c of chambers) {
      const uid = userIdMap.get(c.user_id);
      if (!uid) continue;
      await execute(
        `INSERT INTO wish_chambers (user_id, diary_year, chamber_index, title, body, unlocked_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, diary_year, chamber_index) DO NOTHING`,
        [uid, c.diary_year, c.chamber_index, c.title, c.body, c.unlocked_at, c.created_at || c.updated_at, c.updated_at],
      );
    }

    const soundtracks = sqlite.prepare('SELECT * FROM diary_soundtracks').all();
    for (const s of soundtracks) {
      const uid = userIdMap.get(s.user_id);
      if (!uid) continue;
      const eid = s.diary_entry_id ? entryIdMap.get(s.diary_entry_id) || null : null;
      await execute(
        `INSERT INTO diary_soundtracks (user_id, diary_entry_id, entry_date, spotify_track_id, spotify_url, title, artist, album_name, artwork_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, entry_date) DO NOTHING`,
        [uid, eid, s.entry_date, s.spotify_track_id, s.spotify_url, s.title, s.artist, s.album_name, s.artwork_url, s.created_at || s.updated_at, s.updated_at],
      );
    }
  });

  console.log(JSON.stringify({ ok: true, migratedUsers: userIdMap.size, migratedEntries: entryIdMap.size }));
} finally {
  sqlite.close();
  await checkpointAndClose();
}
