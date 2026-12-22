// Turns whatever someone copied out of Cloudinary, or out of a project, into the
// three values we need. Returns only what it is sure about.

export const EMPTY_CREDENTIALS = { cloud_name: '', api_key: '', api_secret: '' };

const FIELDS = { cloudname: 'cloud_name', apikey: 'api_key', apisecret: 'api_secret' };
const PAIR = /(cloud[ _-]?name|api[ _-]?key|api[ _-]?secret)["']?\s*[:=]\s*["'`]?([^\s"'`,;}]+)/gi;
const URL_FORM = /cloudinary:\/\/([^:\s]+):([^@\s]+)@([^\s"'`/?]+)/i;
const DELIVERY = /(?:https?:\/\/)?res\.cloudinary\.com\/([^/\s]+)\//i;

const isPlaceholder = (value) => /^<.*>$|^your[_-]/i.test(value);
const isMasked = (value) => /^[*•●·]{3,}$/.test(value);

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

// `note` explains a paste that was understood but incomplete: 'placeholder' for the
// CLOUDINARY_URL template Cloudinary shows, 'masked' for copied asterisks.
export function parseCredentials(input) {
  const text = String(input ?? '').trim();
  const found = {};
  let note = null;
  const take = (field, raw) => {
    const value = decode(raw).trim();
    if (!value) return;
    if (isPlaceholder(value)) note = 'placeholder';
    else if (isMasked(value)) note = 'masked';
    else found[field] = value;
  };

  const url = text.match(URL_FORM);
  if (url) {
    take('api_key', url[1]);
    take('api_secret', url[2]);
    take('cloud_name', url[3]);
    return { values: found, note };
  }

  for (const [, name, value] of text.matchAll(PAIR)) {
    take(FIELDS[name.toLowerCase().replace(/[ _-]/g, '')], value);
  }
  if (Object.keys(found).length || note) return { values: found, note };

  const delivery = text.match(DELIVERY);
  if (delivery) return { values: { cloud_name: delivery[1] }, note };

  // A single value, recognised by shape. Cloud names have none, so they are left alone.
  if (isMasked(text)) return { values: {}, note: 'masked' };
  if (/^\d{12,20}$/.test(text)) return { values: { api_key: text }, note };
  if (/^[\w-]{27}$/.test(text) && /[a-z]/.test(text) && /[A-Z]/.test(text)) return { values: { api_secret: text }, note };
  return { values: {}, note };
}

export function isComplete(values) {
  return Boolean(values.cloud_name.trim() && /^\d{6,}$/.test(values.api_key.trim()) && values.api_secret.trim().length >= 10);
}
