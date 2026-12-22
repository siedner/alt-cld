// Shared helpers for dragging internal assets onto the folder tree.

export const ASSET_DRAG_MIME = 'application/x-altcld-assets';

export function isInternalAssetDrag(dataTransfer) {
  if (!dataTransfer?.types) return false;
  return Array.from(dataTransfer.types).includes(ASSET_DRAG_MIME);
}

export function isExternalFileDrag(dataTransfer) {
  if (!dataTransfer?.types) return false;
  const types = Array.from(dataTransfer.types);
  return types.includes('Files') && !types.includes(ASSET_DRAG_MIME);
}

export function readDraggedAssetKeys(dataTransfer) {
  try {
    const raw = dataTransfer?.getData(ASSET_DRAG_MIME);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string' && v) : [];
  } catch {
    return [];
  }
}

// Creates a compact floating drag ghost so dragging a large card or table row
// never obscures the folder tree underneath the cursor.
export function setAssetDragImage(dataTransfer, { label, count }) {
  if (!dataTransfer?.setDragImage || typeof document === 'undefined') return;
  const pill = document.createElement('div');
  pill.style.position = 'fixed';
  pill.style.top = '-9999px';
  pill.style.left = '-9999px';
  pill.style.zIndex = '99999';
  pill.style.display = 'inline-flex';
  pill.style.alignItems = 'center';
  pill.style.gap = '8px';
  pill.style.maxWidth = '240px';
  pill.style.padding = '7px 12px';
  pill.style.borderRadius = '10px';
  pill.style.background = 'rgb(var(--popover))';
  pill.style.border = '1px solid rgb(var(--brand) / 0.7)';
  pill.style.boxShadow = 'var(--shadow-lg)';
  pill.style.color = 'rgb(var(--foreground))';
  pill.style.fontFamily = 'var(--font-sans)';
  pill.style.fontSize = '13px';
  pill.style.fontWeight = '600';
  pill.style.whiteSpace = 'nowrap';
  pill.style.pointerEvents = 'none';

  const badge = document.createElement('span');
  badge.textContent = String(count);
  badge.style.display = 'inline-flex';
  badge.style.alignItems = 'center';
  badge.style.justifyContent = 'center';
  badge.style.minWidth = '20px';
  badge.style.height = '20px';
  badge.style.padding = '0 6px';
  badge.style.borderRadius = '6px';
  badge.style.background = 'rgb(var(--brand-fill))';
  badge.style.color = 'rgb(var(--on-brand))';
  badge.style.fontSize = '11px';
  badge.style.fontWeight = '700';

  const text = document.createElement('span');
  text.textContent = count > 1 ? `${count} assets` : label;
  text.style.overflow = 'hidden';
  text.style.textOverflow = 'ellipsis';

  pill.appendChild(badge);
  pill.appendChild(text);
  document.body.appendChild(pill);
  dataTransfer.setDragImage(pill, 18, 18);
  requestAnimationFrame(() => pill.remove());
}
