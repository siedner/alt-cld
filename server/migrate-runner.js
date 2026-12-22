import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const migrationsDirectory = fileURLToPath(new URL('./migrations/', import.meta.url));
let migratedPromise = null;

export async function runMigrations(db = pool, { silent = false } = {}) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_date TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const files = (await readdir(migrationsDirectory))
    .filter((file) => file.endsWith('.sql'))
    .sort();
  const applied = new Set(
    (await db.query('SELECT name FROM schema_migrations')).rows.map((row) => row.name),
  );

  for (const file of files) {
    if (applied.has(file)) continue;

    const sql = await readFile(new URL(`./migrations/${file}`, import.meta.url), 'utf8');
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      // Re-check inside the transaction so concurrent cold starts do not double-apply.
      const check = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
      if (check.rowCount) {
        await client.query('ROLLBACK');
        continue;
      }
      if (typeof client.exec === 'function') {
        await client.exec(sql);
      } else {
        await client.query(sql);
      }
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      if (!silent) console.log(`Applied migration ${file}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

export function ensureMigrated(db = pool) {
  if (!migratedPromise) {
    migratedPromise = runMigrations(db).catch((error) => {
      migratedPromise = null;
      throw error;
    });
  }
  return migratedPromise;
}

export function resetMigrationState() {
  migratedPromise = null;
}
