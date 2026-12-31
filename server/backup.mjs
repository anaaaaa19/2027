import { checkpointAndClose, createOnlineBackup, initDb } from './db.mjs';

const keepLast = Math.max(1, Number(process.env.DIARY_BACKUP_KEEP || 14));

try {
  await initDb();
  const result = await createOnlineBackup(undefined, keepLast);
  console.log(JSON.stringify({ ok: true, ...result }));
} catch (err) {
  console.error('[backup:failed]', err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
} finally {
  await checkpointAndClose();
}
