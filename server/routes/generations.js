import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function notFound(message) {
  const error = new Error(message);
  error.status = 404;
  return error;
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export const OBSERVED_COSTS_SQL = `
  SELECT
    result->>'model_id' AS model_id,
    settings->>'choice' AS choice,
    (settings->>'autoFast' = 'true') AS auto_fast,
    settings->>'sizeMode' AS size_mode,
    settings->>'resolution' AS resolution,
    COALESCE(NULLIF(result->>'width', ''), NULLIF(settings->>'width', '')) AS width,
    COALESCE(NULLIF(result->>'height', ''), NULLIF(settings->>'height', '')) AS height,
    (jsonb_typeof(settings->'refs') = 'array' AND jsonb_array_length(settings->'refs') > 0) AS is_edit,
    result->>'credits_used' AS credits_used,
    created_date
  FROM generation_history
  WHERE result ? 'credits_used'
    AND (result->>'credits_used') ~ '^[0-9]+(\\.[0-9]+)?$'
  ORDER BY created_date DESC
  LIMIT 1000
`;

export function normalizeObservedCostRow(row) {
  const creditsUsed = Number(row?.credits_used);
  if (!Number.isFinite(creditsUsed) || creditsUsed <= 0) return null;
  const width = Number(row.width);
  const height = Number(row.height);
  const modelId = typeof row.model_id === 'string' && row.model_id.trim() ? row.model_id.trim() : null;
  const choice = typeof row.choice === 'string' && row.choice.trim() ? row.choice.trim() : null;
  const isEdit = Boolean(row.is_edit) || Boolean(modelId && modelId.endsWith('-edit'));
  return {
    model_id: modelId,
    choice,
    auto_fast: Boolean(row.auto_fast),
    size_mode: row.size_mode === 'pixels' ? 'pixels' : 'ratio',
    resolution: typeof row.resolution === 'string' && row.resolution.trim() ? row.resolution.trim() : null,
    width: Number.isFinite(width) && width > 0 ? width : null,
    height: Number.isFinite(height) && height > 0 ? height : null,
    is_edit: isEdit,
    credits_used: creditsUsed,
    created_date: row.created_date || null,
  };
}

export async function listObservedGenerationCosts(db = pool) {
  const result = await db.query(OBSERVED_COSTS_SQL);
  const samples = [];
  for (const row of result.rows || []) {
    const normalized = normalizeObservedCostRow(row);
    if (normalized) samples.push(normalized);
  }
  return samples;
}

router.get('/costs', async (_request, response, next) => {
  try {
    const samples = await listObservedGenerationCosts(pool);
    response.json({ samples });
  } catch (error) {
    next(error);
  }
});

router.get('/', async (request, response, next) => {
  try {
    const { profileId } = request.query;
    if (typeof profileId !== 'string' || !profileId) throw badRequest('Missing profileId.');
    const result = await pool.query(
      'SELECT * FROM generation_history WHERE profile_id = $1 ORDER BY created_date DESC LIMIT 50',
      [profileId],
    );
    response.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.post('/', async (request, response, next) => {
  try {
    const { profileId, prompt, settings, result } = request.body || {};
    if (typeof profileId !== 'string' || !profileId) throw badRequest('Missing profileId.');
    if (typeof prompt !== 'string' || !prompt.trim()) throw badRequest('Missing prompt.');
    if (!isPlainObject(settings)) throw badRequest('Missing settings.');
    if (!isPlainObject(result)) throw badRequest('Missing result.');
    const profile = await pool.query('SELECT 1 FROM cloud_profiles WHERE id = $1', [profileId]);
    if (!profile.rowCount) throw notFound('Cloud profile not found.');
    const inserted = await pool.query(
      'INSERT INTO generation_history (profile_id, prompt, settings, result) VALUES ($1, $2, $3, $4) RETURNING *',
      [profileId, prompt.trim(), settings, result],
    );
    response.status(201).json(inserted.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (request, response, next) => {
  try {
    const result = await pool.query('DELETE FROM generation_history WHERE id = $1 RETURNING id', [request.params.id]);
    if (!result.rowCount) throw notFound('History entry not found.');
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
