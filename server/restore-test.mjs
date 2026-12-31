import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { checkpointAndClose, createOnlineBackup, initDb, isPostgres } from './db.mjs';

if (isPostgres) {
  console.log(
    JSON.stringify({
      ok: true,
      engine: 'postgres',
      note: 'DATABASE_URL is PostgreSQL (Neon). Use Neon restore/branching or pg_dump + pg_restore into a test database to verify backups.',
    }),
  );
  process.exit(0);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'year-diary-restore-test-'));

try {
  await initDb();
  const snap = await createOnlineBackup(tmpDir, 2);
  const restoredPath = path.join(tmpDir, 'restored.sqlite');
  fs.copyFileSync(snap.backupPath, restoredPath);

  const restored = new DatabaseSync(restoredPath);
  const integrity = restored.prepare('PRAGMA integrity_check;').get()?.integrity_check;
  const fkViolations = restored.prepare('PRAGMA foreign_key_check;').all();
  const schemaVersion = restored
    .prepare('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations')
    .get()?.v;

  const counts = {};
  for (const t of ['users', 'diary_years', 'diary_entries', 'wish_chambers', 'diary_soundtracks']) {
    counts[t] = Number(restored.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get()?.c || 0);
  }
  restored.close();

  const matches = JSON.stringify(counts) === JSON.stringify(snap.tables);
  if (integrity !== 'ok' || fkViolations.length > 0 || !matches) {
    throw new Error(
      `Restore verification failed: integrity=${integrity}, fkViolations=${fkViolations.length}, countsMatch=${matches}`,
    );
  }

  console.log(
    JSON.stringify({
      ok: true,
      engine: 'sqlite',
      integrity,
      fkViolations: fkViolations.length,
      schemaVersion: Number(schemaVersion),
      snapshotBytes: snap.bytes,
      counts,
      countsMatched: matches,
    }),
  );
} catch (err) {
  console.error('[restore-test:failed]', err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  await checkpointAndClose();
}
