// Dynamic folders are independent of public IDs, including at the root ('').
export function assetFolder(asset) {
  if (typeof asset.asset_folder === 'string') return asset.asset_folder;
  if (typeof asset.folder === 'string') return asset.folder;
  return (asset.public_id || '').split('/').slice(0, -1).join('/');
}

export function folderExpression(folder, mode) {
  const field = mode === 'dynamic' ? 'asset_folder' : 'folder';
  const value = folder.replace(/[\\"*?]/g, '\\$&');
  return `${field}="${value}"`;
}
