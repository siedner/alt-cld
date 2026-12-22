const modes = new Map();
const CACHE_TTL = 5 * 60 * 1000;

export async function getFolderMode(adminBase, authorization, cldFetch) {
  // Include credentials so an edited profile cannot reuse another key's result.
  const key = `${adminBase}|${authorization}`;
  const cached = modes.get(key);
  if (cached && cached.expires > Date.now()) return cached.promise;
  const promise = cldFetch(`${adminBase}/config?settings=true`, {
    headers: { Authorization: authorization },
  }).then((config) => {
    const mode = config.settings?.folder_mode;
    if (mode !== 'dynamic' && mode !== 'fixed') throw new Error('Cloudinary did not return its folder mode.');
    return mode;
  });
  modes.set(key, { promise, expires: Date.now() + CACHE_TTL });
  try {
    return await promise;
  } catch (error) {
    modes.delete(key);
    throw error;
  }
}

export function uploadFolderParams(mode, folder) {
  if (folder === undefined) return {};
  if (typeof folder !== 'string') throw new Error('folder must be a string.');
  // An empty asset_folder explicitly selects root rather than a preset's folder.
  return mode === 'dynamic' ? { asset_folder: folder } : folder ? { folder } : {};
}
