import { checkpointAndClose, createOnlineBackup } from './db.mjs';

const keepLast = Math.max(1, Number(process.env.DIARY_BACKUP_KEEP || 14));

try {
  const result = createOnlineBackup(undefined, keepLast);
  console.log(
    JSON.stringify({
      ok: true,
      backupPath: result.backupPath,
      bytes: result.bytes,
      integrity: result.integrity,
      fkViolations: result.fkViolations,
      tables: result.tables,
    }),
  );
} catch (err) {
  console.error('[backup:failed]', err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
} finally {
  checkpointAndClose();
}
