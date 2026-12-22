import { pool } from './db.js';
import { runMigrations } from './migrate-runner.js';

runMigrations(pool)
  .then(() => pool.end())
  .catch(async (error) => {
    console.error('Database migration failed:', error);
    await pool.end();
    process.exitCode = 1;
  });
