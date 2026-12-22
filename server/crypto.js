import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';
const IV_BYTES = 12;

export function getEncryptionKey(env = process.env) {
  const raw = typeof env?.ALTCLD_ENCRYPTION_KEY === 'string' ? env.ALTCLD_ENCRYPTION_KEY.trim() : '';
  if (!raw) return null;
  return createHash('sha256').update(raw, 'utf8').digest();
}

export function isEncryptionEnabled(env = process.env) {
  return Boolean(getEncryptionKey(env));
}

export function encryptSecret(plaintext, env = process.env) {
  if (typeof plaintext !== 'string' || !plaintext) return plaintext;
  if (plaintext.startsWith(PREFIX)) return plaintext;
  const key = getEncryptionKey(env);
  if (!key) return plaintext;

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(stored, env = process.env) {
  if (typeof stored !== 'string' || !stored) return stored;
  if (!stored.startsWith(PREFIX)) return stored;

  const key = getEncryptionKey(env);
  if (!key) {
    const error = new Error('Stored API secrets are encrypted, but ALTCLD_ENCRYPTION_KEY is not set.');
    error.status = 500;
    throw error;
  }

  const parts = stored.slice(PREFIX.length).split(':');
  if (parts.length !== 3) {
    const error = new Error('Stored API secret is malformed.');
    error.status = 500;
    throw error;
  }

  try {
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    const error = new Error('Failed to decrypt stored API secret — verify ALTCLD_ENCRYPTION_KEY.');
    error.status = 500;
    throw error;
  }
}

export function secretHint(plaintext) {
  if (typeof plaintext !== 'string' || !plaintext) return null;
  if (plaintext.length >= 6) return `••••${plaintext.slice(-4)}`;
  return '••••';
}

export function serializeProfile(row, env = process.env) {
  if (!row || typeof row !== 'object') return row;
  const { api_secret: storedSecret, ...rest } = row;
  const hasSecret = typeof storedSecret === 'string' && storedSecret.length > 0;
  let hint = null;
  let decryptError = false;
  if (hasSecret) {
    try {
      hint = secretHint(decryptSecret(storedSecret, env));
    } catch {
      hint = '••••';
      decryptError = true;
    }
  }
  return {
    ...rest,
    has_api_secret: hasSecret,
    api_secret_hint: hint,
    ...(decryptError ? { secret_decrypt_error: true } : {}),
  };
}
