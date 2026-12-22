import express from 'express';
import { fileURLToPath } from 'node:url';
import { authMiddleware, getAuthConfig } from './auth.js';
import { getStorageMode, pool } from './db.js';
import { ensureMigrated } from './migrate-runner.js';
import authRouter from './routes/auth.js';
import cloudinaryRouter from './routes/cloudinary.js';
import cloudProfilesRouter from './routes/cloud-profiles.js';
import generationsRouter from './routes/generations.js';

const distDirectory = fileURLToPath(new URL('../dist/', import.meta.url));
const indexFile = fileURLToPath(new URL('../dist/index.html', import.meta.url));

export function createApp({ serveStatic = process.env.SERVE_STATIC === 'true', autoMigrate = true } = {}) {
  const app = express();

  app.disable('x-powered-by');
  if (process.env.VERCEL === '1' || process.env.ALTCLD_TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }
  app.use((_request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use((request, _response, next) => {
    // Express 5 leaves body undefined when none was sent; routes validate fields themselves.
    request.body ??= {};
    next();
  });
  app.use(authMiddleware);

  app.use('/api/auth', authRouter);

  app.get('/api/health', async (_request, response, next) => {
    try {
      const config = getAuthConfig();
      if (config.misconfigured) {
        response.json({
          name: 'alt.cld',
          status: 'misconfigured',
          missingEnv: config.missingEnv,
          storage: getStorageMode(),
        });
        return;
      }
      if (autoMigrate) await ensureMigrated(pool);
      const result = await pool.query('SELECT current_database() AS database');
      response.json({
        name: 'alt.cld',
        database: result.rows[0].database,
        storage: getStorageMode(),
        authRequired: config.authEnabled,
        encryptionEnabled: config.encryptionEnabled,
      });
    } catch (error) {
      next(error);
    }
  });

  if (autoMigrate) {
    app.use('/api', async (request, _response, next) => {
      if (request.path === '/health' || request.path.startsWith('/auth/')) {
        next();
        return;
      }
      try {
        await ensureMigrated(pool);
        next();
      } catch (error) {
        next(error);
      }
    });
  }

  app.use('/api/cloud-profiles', cloudProfilesRouter);
  app.use('/api/cloudinary', cloudinaryRouter);
  app.use('/api/generations', generationsRouter);

  app.use('/api', (_request, response) => {
    response.status(501).json({ error: 'API endpoint not implemented.' });
  });

  if (serveStatic) {
    app.use(express.static(distDirectory));
    app.get('/{*splat}', (_request, response, next) => response.sendFile(indexFile, next));
  }

  app.use((error, _request, response, _next) => {
    console.error('API request failed:', error);
    if (error.code === '23505') {
      response.status(409).json({ error: 'A cloud profile with that cloud name already exists.' });
      return;
    }
    if (error.code === '22P02') {
      response.status(400).json({ error: 'Invalid request data.' });
      return;
    }
    if (error.status && Number.isInteger(error.status)) {
      response.status(error.status).json({ error: error.message, ...(error.field ? { field: error.field } : {}) });
      return;
    }
    response.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

export default createApp;
