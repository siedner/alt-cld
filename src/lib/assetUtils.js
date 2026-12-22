// Shared asset classification and clipboard utilities used across alt.cld.

export const AUDIO_FORMATS = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'];

export function isAudioAsset(asset) {
  return AUDIO_FORMATS.includes((asset?.format || '').toLowerCase());
}

export function isImageAsset(asset) {
  return asset?.resource_type === 'image' && !isAudioAsset(asset);
}

export function isVideoAsset(asset) {
  return asset?.resource_type === 'video' && !isAudioAsset(asset);
}

export function assetMediaType(asset) {
  if (isAudioAsset(asset)) return 'audio';
  return asset?.resource_type || 'raw';
}

export function assetKey(asset) {
  return asset?.asset_id || asset?.public_id || '';
}

export function assetFileName(asset) {
  return asset?.public_id?.split('/').pop() || asset?.public_id || '';
}

export async function copyToClipboard(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy when clipboard API is denied/unavailable.
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}
