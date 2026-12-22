import { Router } from 'express';
import { pool } from '../db.js';
import { checkConnection } from '../cloudinary-connection.js';
import { decryptSecret, encryptSecret, serializeProfile } from '../crypto.js';

const router = Router();
const editableFields = ['label', 'cloud_name', 'email', 'api_key', 'api_secret', 'logo_bg', 'logo_fg', 'is_default', 'is_disabled', 'sort_order'];
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw badRequest('email must be a string.');
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!emailPattern.test(trimmed)) throw badRequest('Please enter a valid email address.');
  return trimmed;
}

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function requireProfileFields(profile) {
  for (const field of ['label', 'cloud_name', 'api_key', 'api_secret']) {
    if (typeof profile[field] !== 'string' || !profile[field].trim()) {
      throw badRequest(`${field} is required.`);
    }
  }
}

function profileUpdates(input) {
  return Object.fromEntries(
    editableFields
      .filter((field) => Object.hasOwn(input, field))
      .map((field) => [field, input[field]]),
  );
}

router.get('/', async (_request, response, next) => {
  try {
    const result = await pool.query('SELECT * FROM cloud_profiles ORDER BY sort_order, created_date');
    response.json(result.rows.map((row) => serializeProfile(row)));
  } catch (error) {
    next(error);
  }
});

router.get('/:id/credentials', async (request, response, next) => {
  try {
    if (process.env.ALTCLD_DISABLE_CREDENTIAL_REVEAL === 'true') {
      response.status(403).json({ error: 'Credential reveal is disabled on this server.' });
      return;
    }
    const result = await pool.query('SELECT * FROM cloud_profiles WHERE id = $1', [request.params.id]);
    if (!result.rowCount) {
      response.status(404).json({ error: 'Cloud profile not found.' });
      return;
    }
    const row = result.rows[0];
    const apiSecret = decryptSecret(row.api_secret);
    response.json({
      id: row.id,
      label: row.label,
      cloud_name: row.cloud_name,
      email: row.email ?? null,
      api_key: row.api_key,
      api_secret: apiSecret,
      is_default: Boolean(row.is_default),
      is_disabled: Boolean(row.is_disabled),
      cloudinary_url: `cloudinary://${encodeURIComponent(row.api_key)}:${encodeURIComponent(apiSecret)}@${encodeURIComponent(row.cloud_name)}`,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (request, response, next) => {
  try {
    requireProfileFields(request.body);
    const profile = profileUpdates(request.body);
    const email = normalizeEmail(profile.email);
    if (profile.is_disabled !== undefined && typeof profile.is_disabled !== 'boolean') {
      throw badRequest('is_disabled must be a boolean.');
    }
    const isDisabled = profile.is_disabled === true;
    if (profile.is_default === true && isDisabled) {
      throw badRequest('Disabled accounts cannot be set as default.');
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const count = await client.query('SELECT count(*)::int AS count FROM cloud_profiles');
      const enabledCount = await client.query('SELECT count(*)::int AS count FROM cloud_profiles WHERE NOT is_disabled');
      const isDefault = isDisabled ? false : (profile.is_default ?? enabledCount.rows[0].count === 0);
      if (isDefault) {
        await client.query('UPDATE cloud_profiles SET is_default = false WHERE is_default');
      }
      const result = await client.query(
        `INSERT INTO cloud_profiles (
          label, cloud_name, email, api_key, api_secret, logo_bg, logo_fg, is_default, is_disabled, sort_order
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [
          profile.label.trim(),
          profile.cloud_name.trim(),
          email,
          profile.api_key.trim(),
          encryptSecret(profile.api_secret.trim()),
          profile.logo_bg ?? null,
          profile.logo_fg ?? null,
          isDefault,
          isDisabled,
          Number.isInteger(profile.sort_order) ? profile.sort_order : count.rows[0].count,
        ],
      );
      await client.query('COMMIT');
      response.status(201).json(serializeProfile(result.rows[0]));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', async (request, response, next) => {
  try {
    const changes = profileUpdates(request.body);
    // Preserve the stored secret when omitted or left blank in the edit dialog.
    if (Object.hasOwn(changes, 'api_secret')) {
      if (typeof changes.api_secret !== 'string' || !changes.api_secret.trim()) {
        delete changes.api_secret;
      } else {
        changes.api_secret = encryptSecret(changes.api_secret.trim());
      }
    }
    if (!Object.keys(changes).length) {
      response.status(400).json({ error: 'No editable profile fields were provided.' });
      return;
    }
    if (changes.label !== undefined && (typeof changes.label !== 'string' || !changes.label.trim())) {
      response.status(400).json({ error: 'label cannot be empty.' });
      return;
    }
    if (changes.cloud_name !== undefined && (typeof changes.cloud_name !== 'string' || !changes.cloud_name.trim())) {
      response.status(400).json({ error: 'cloud_name cannot be empty.' });
      return;
    }
    if (Object.hasOwn(changes, 'email')) {
      changes.email = normalizeEmail(changes.email);
    }
    if (changes.is_disabled !== undefined && typeof changes.is_disabled !== 'boolean') {
      response.status(400).json({ error: 'is_disabled must be a boolean.' });
      return;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM cloud_profiles WHERE id = $1 FOR UPDATE', [request.params.id]);
      if (!existing.rowCount) {
        await client.query('ROLLBACK');
        response.status(404).json({ error: 'Cloud profile not found.' });
        return;
      }

      const current = existing.rows[0];
      const willBeDisabled = changes.is_disabled !== undefined ? changes.is_disabled : Boolean(current.is_disabled);
      if (changes.is_default === true && willBeDisabled) {
        await client.query('ROLLBACK');
        response.status(400).json({ error: 'Disabled accounts cannot be set as default.' });
        return;
      }
      if (changes.is_default === false && current.is_default && changes.is_disabled !== true) {
        await client.query('ROLLBACK');
        response.status(400).json({ error: 'A cloud profile must remain the default.' });
        return;
      }

      let promoteNextDefault = false;
      if (changes.is_disabled === true && current.is_default) {
        changes.is_default = false;
        promoteNextDefault = true;
      } else if (changes.is_disabled === false && current.is_disabled && changes.is_default !== true) {
        const hasDefault = await client.query('SELECT 1 FROM cloud_profiles WHERE is_default AND NOT is_disabled LIMIT 1');
        if (!hasDefault.rowCount) {
          changes.is_default = true;
        }
      }

      if (changes.is_default === true) {
        await client.query('UPDATE cloud_profiles SET is_default = false WHERE is_default');
      }

      const values = Object.entries(changes).map(([field, value]) => [field, typeof value === 'string' ? value.trim() : value]);
      const assignments = values.map(([field], index) => `${field} = $${index + 1}`).join(', ');
      const result = await client.query(
        `UPDATE cloud_profiles SET ${assignments} WHERE id = $${values.length + 1} RETURNING *`,
        [...values.map(([, value]) => value), request.params.id],
      );
      if (promoteNextDefault) {
        await client.query(
          `UPDATE cloud_profiles SET is_default = true
           WHERE id = (
             SELECT id FROM cloud_profiles
             WHERE NOT is_disabled AND id <> $1
             ORDER BY sort_order, created_date
             LIMIT 1
           )`,
          [request.params.id],
        );
      }
      await client.query('COMMIT');
      response.json(serializeProfile(result.rows[0]));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    next(error);
  }
});

router.put('/:id/default', async (request, response, next) => {
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT id, is_disabled FROM cloud_profiles WHERE id = $1 FOR UPDATE', [request.params.id]);
      if (!existing.rowCount) {
        await client.query('ROLLBACK');
        response.status(404).json({ error: 'Cloud profile not found.' });
        return;
      }
      if (existing.rows[0].is_disabled) {
        await client.query('ROLLBACK');
        response.status(400).json({ error: 'Enable this account before making it the default.' });
        return;
      }
      await client.query('UPDATE cloud_profiles SET is_default = false WHERE is_default');
      const result = await client.query('UPDATE cloud_profiles SET is_default = true WHERE id = $1 RETURNING *', [request.params.id]);
      await client.query('COMMIT');
      response.json(serializeProfile(result.rows[0]));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (request, response, next) => {
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const deleted = await client.query('DELETE FROM cloud_profiles WHERE id = $1 RETURNING *', [request.params.id]);
      if (!deleted.rowCount) {
        await client.query('ROLLBACK');
        response.status(404).json({ error: 'Cloud profile not found.' });
        return;
      }
      if (deleted.rows[0].is_default) {
        await client.query(`
          UPDATE cloud_profiles SET is_default = true
          WHERE id = (SELECT id FROM cloud_profiles WHERE NOT is_disabled ORDER BY sort_order, created_date LIMIT 1)
        `);
      }
      await client.query('COMMIT');
      response.status(204).end();
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    next(error);
  }
});

router.post('/test-connection', async (request, response, next) => {
  try {
    const { cloud_name: cloudName, api_key: apiKey, profileId } = request.body;
    let apiSecret = typeof request.body.api_secret === 'string' ? request.body.api_secret.trim() : '';
    if (!apiSecret && typeof profileId === 'string' && profileId.trim()) {
      const existing = await pool.query('SELECT api_secret FROM cloud_profiles WHERE id = $1', [profileId.trim()]);
      if (!existing.rowCount) {
        response.status(404).json({ error: 'Cloud profile not found.' });
        return;
      }
      apiSecret = decryptSecret(existing.rows[0].api_secret);
    }
    requireProfileFields({ label: 'connection test', cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
    if (!profileId) {
      const saved = await pool.query('SELECT label FROM cloud_profiles WHERE cloud_name = $1', [cloudName.trim()]);
      if (saved.rowCount) {
        response.status(409).json({ error: `You already added this one, as "${saved.rows[0].label}".`, field: 'cloud_name' });
        return;
      }
    }
    response.json(await checkConnection({ cloudName: cloudName.trim(), apiKey: apiKey.trim(), apiSecret }));
  } catch (error) {
    next(error);
  }
});

export default router;
