import { readFile } from 'node:fs/promises';
import { pool } from './db.js';
import { encryptSecret } from './crypto.js';
import { runMigrations } from './migrate-runner.js';

const sourceFile = process.env.CLOUD_PROFILE_CSV || process.argv.find((arg) => !arg.startsWith('-') && arg !== process.argv[0] && arg !== process.argv[1]);

function parseCsv(input) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(value);
      value = '';
    } else if (character === '\n') {
      row.push(value.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += character;
    }
  }

  if (value || row.length) {
    row.push(value.replace(/\r$/, ''));
    rows.push(row);
  }

  return rows;
}

function asJson(value) {
  return value ? JSON.parse(value) : null;
}

async function importProfiles() {
  if (!sourceFile) {
    if (process.argv.includes('--if-empty')) {
      console.log('CloudProfile import skipped because CLOUD_PROFILE_CSV is not set.');
      return;
    }
    throw new Error('Set CLOUD_PROFILE_CSV=/path/to/profiles.csv (or pass the CSV path as an argument).');
  }
  await runMigrations(pool);
  if (process.argv.includes('--if-empty')) {
    const result = await pool.query('SELECT count(*)::int AS count FROM cloud_profiles');
    if (result.rows[0].count > 0) {
      console.log('CloudProfile import skipped because the database already has profiles.');
      return;
    }
  }
  const rows = parseCsv(await readFile(sourceFile, 'utf8'));
  const [header, ...records] = rows;
  if (!header || records.length === 0) {
    console.log(`CloudProfile import skipped because ${sourceFile} contains no records.`);
    return;
  }
  const columns = new Map(header.map((name, index) => [name, index]));
  const get = (record, name) => record[columns.get(name)] ?? '';

  for (const record of records) {
    if (!get(record, 'cloud_name')) continue;

    await pool.query(
      `INSERT INTO cloud_profiles (
        label, cloud_name, email, api_key, api_secret, is_default, sort_order, logo_bg, logo_fg
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (cloud_name) DO UPDATE SET
        label = EXCLUDED.label,
        email = COALESCE(EXCLUDED.email, cloud_profiles.email),
        api_key = EXCLUDED.api_key,
        api_secret = EXCLUDED.api_secret,
        is_default = EXCLUDED.is_default,
        sort_order = EXCLUDED.sort_order,
        logo_bg = EXCLUDED.logo_bg,
        logo_fg = EXCLUDED.logo_fg`,
      [
        get(record, 'label'),
        get(record, 'cloud_name'),
        get(record, 'email').trim() || null,
        get(record, 'api_key'),
        encryptSecret(get(record, 'api_secret')),
        get(record, 'is_default') === 'true',
        Number(get(record, 'sort_order')) || 0,
        asJson(get(record, 'logo_bg')),
        asJson(get(record, 'logo_fg')),
      ],
    );
  }
}

importProfiles()
  .then(() => {
    if (sourceFile) console.log(`Imported CloudProfile records from ${sourceFile}`);
  })
  .then(() => pool.end())
  .catch(async (error) => {
    console.error('CloudProfile import failed:', error);
    await pool.end();
    process.exitCode = 1;
  });
