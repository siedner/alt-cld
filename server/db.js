import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

const { Pool } = pg;

export const defaultDataDir = process.env.ALTCLD_DATA_DIR || join(homedir(), '.alt-cld', 'pgdata');

export function getStorageMode() {
  return process.env.DATABASE_URL ? 'postgres' : 'pglite';
}

export const connectionString = process.env.DATABASE_URL ?? null;

let pgPool = null;
let pglitePromise = null;
let pgliteLock = Promise.resolve();

function getPgPool() {
  if (!pgPool) {
    pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
    pgPool.on('error', (error) => {
      console.error('Unexpected PostgreSQL pool error:', error);
    });
  }
  return pgPool;
}

async function getPglite() {
  if (!pglitePromise) {
    if (process.env.VERCEL === '1') {
      throw new Error('DATABASE_URL is required when running on Vercel. Connect a PostgreSQL database (for example, Neon or Supabase).');
    }
    pglitePromise = (async () => {
      const { PGlite } = await import('@electric-sql/pglite');
      const dataDir = process.env.ALTCLD_DATA_DIR || defaultDataDir;
      if (dataDir !== 'memory://') {
        mkdirSync(dataDir, { recursive: true });
      }
      const instance = new PGlite(dataDir);
      await instance.waitReady;
      return instance;
    })();
  }
  return pglitePromise;
}

function normalizePgliteResult(result) {
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  const rowCount = Number.isInteger(result?.rowCount)
    ? result.rowCount
    : (Number.isInteger(result?.affectedRows) && result.affectedRows > 0 ? result.affectedRows : rows.length);
  return { ...result, rows, rowCount };
}

async function pgliteQuery(db, sql, params) {
  if (params === undefined) {
    const result = await db.query(sql);
    return normalizePgliteResult(result);
  }
  const result = await db.query(sql, params);
  return normalizePgliteResult(result);
}

// Acquire an exclusive turn on the embedded PGlite connection so concurrent
// transactions (BEGIN ... COMMIT) never interleave.
function acquirePgliteLock() {
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  const wait = pgliteLock;
  pgliteLock = wait.then(() => next);
  return wait.then(() => {
    let released = false;
    return () => {
      if (!released) {
        released = true;
        release();
      }
    };
  });
}

export const pool = {
  async query(sql, params) {
    if (process.env.DATABASE_URL) {
      return getPgPool().query(sql, params);
    }
    const release = await acquirePgliteLock();
    try {
      const db = await getPglite();
      return await pgliteQuery(db, sql, params);
    } finally {
      release();
    }
  },

  async connect() {
    if (process.env.DATABASE_URL) {
      return getPgPool().connect();
    }
    const release = await acquirePgliteLock();
    try {
      const db = await getPglite();
      return {
        query: (sql, params) => pgliteQuery(db, sql, params),
        exec: (sql) => db.exec(sql),
        release,
      };
    } catch (error) {
      release();
      throw error;
    }
  },

  async end() {
    if (pgPool) {
      const active = pgPool;
      pgPool = null;
      await active.end();
    }
    if (pglitePromise) {
      const active = await pglitePromise;
      pglitePromise = null;
      await active.close();
    }
  },
};
