import { createApp } from './app.js';
import { getAuthConfig } from './auth.js';
import { defaultDataDir, getStorageMode, pool } from './db.js';
import { ensureMigrated } from './migrate-runner.js';

const host = process.env.LISTEN_HOST ?? '127.0.0.1';
const serveStatic = process.env.SERVE_STATIC === 'true' || process.argv.includes('--static');
// 4310 is where people open alt.cld: Vite in development, this server once built.
const port = Number(process.env.API_PORT ?? process.env.PORT ?? (serveStatic ? 4310 : 4311));

const app = createApp({ serveStatic, autoMigrate: true });

async function start() {
  const config = getAuthConfig();
  if (!config.misconfigured) {
    await ensureMigrated(pool);
  }

  const server = app.listen(port, host, () => {
    const storage = getStorageMode();
    const location = storage === 'pglite' ? `PGlite (${defaultDataDir})` : 'PostgreSQL';
    console.log(`alt.cld listening at http://${host}:${port} [${storage}: ${location}]`);
    if (config.misconfigured) {
      console.warn(`Refusing API requests until these are set: ${config.missingEnv.join(', ')}`);
    }
  });

  // Sync image generations can take several minutes; keep Node's request timeout
  // above the 300s upstream fetch timeout so the server returns a clean JSON error
  // instead of resetting the socket.
  server.requestTimeout = 360_000;

  async function shutdown(signal) {
    console.log(`Received ${signal}; shutting down alt.cld.`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  }

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

start().catch(async (error) => {
  console.error('Failed to start alt.cld:', error);
  await pool.end().catch(() => {});
  process.exit(1);
});
