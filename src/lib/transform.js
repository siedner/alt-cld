// Pure helpers for building Cloudinary transformation strings.
// No React here — kept tiny and dependency-free so it can be imported anywhere.

// Crop modes the editor exposes. `needsGravity` controls whether a gravity
// selector is meaningful for that mode.
export const CROP_MODES = [
  { key: 'crop', label: 'Crop', desc: 'Extract an exact region (freeform box)', needsGravity: false, freeform: true },
  { key: 'fill', label: 'Fill', desc: 'Fill the target size, cropping the overflow', needsGravity: true, freeform: false },
  { key: 'thumb', label: 'Thumb', desc: 'Smart thumbnail, great with face gravity', needsGravity: true, freeform: false },
  { key: 'fit', label: 'Fit', desc: 'Fit entirely inside, no cropping', needsGravity: false, freeform: false },
  { key: 'pad', label: 'Pad', desc: 'Fit inside and pad to exact size', needsGravity: false, freeform: false },
  { key: 'fill_pad', label: 'Fill + Pad', desc: 'Auto fill with smart padding', needsGravity: true, freeform: false },
];

// Gravity options for content-aware cropping.
export const GRAVITIES = [
  { key: 'auto', label: 'Auto (AI)' },
  { key: 'auto:faces', label: 'Auto · Faces' },
  { key: 'face', label: 'Face' },
  { key: 'faces', label: 'Faces' },
  { key: 'center', label: 'Center' },
  { key: 'north', label: 'Top' },
  { key: 'south', label: 'Bottom' },
  { key: 'east', label: 'Right' },
  { key: 'west', label: 'Left' },
  { key: 'north_west', label: 'Top-left' },
  { key: 'north_east', label: 'Top-right' },
  { key: 'south_west', label: 'Bottom-left' },
  { key: 'south_east', label: 'Bottom-right' },
];

// Common aspect-ratio presets. value=null means freeform (no AR lock).
export const ASPECT_PRESETS = [
  { key: 'free', label: 'Freeform', value: null },
  { key: '1:1', label: '1:1', value: 1 },
  { key: '4:3', label: '4:3', value: 4 / 3 },
  { key: '3:4', label: '3:4', value: 3 / 4 },
  { key: '16:9', label: '16:9', value: 16 / 9 },
  { key: '9:16', label: '9:16', value: 9 / 16 },
  { key: '3:2', label: '3:2', value: 3 / 2 },
  { key: '2:3', label: '2:3', value: 2 / 3 },
  { key: '5:4', label: '5:4', value: 5 / 4 },
  { key: '21:9', label: '21:9', value: 21 / 9 },
];

// Build the comma-separated transformation segment from editor state.
// `state` shape:
//   { mode, gravity, aspect (e.g. "16:9" or null), width, height,
//     box: { x, y, w, h } | null  (absolute px on the ORIGINAL image) }
export function buildCropTransform(state) {
  if (!state) return '';
  const { mode, gravity, aspect, width, height, box } = state;
  const parts = [];

  if (mode === 'crop' && box) {
    // Freeform exact-region crop on original-image pixel coordinates.
    parts.push('c_crop');
    parts.push(`x_${Math.round(box.x)}`, `y_${Math.round(box.y)}`);
    parts.push(`w_${Math.round(box.w)}`, `h_${Math.round(box.h)}`);
    return parts.join(',');
  }

  // Resize-style crops (fill/thumb/fit/pad/fill_pad).
  const cParam = mode === 'fill_pad' ? 'c_fill_pad' : `c_${mode}`;
  parts.push(cParam);

  const modeDef = CROP_MODES.find((m) => m.key === mode);
  if (modeDef?.needsGravity && gravity) parts.push(`g_${gravity}`);

  if (aspect) parts.push(`ar_${aspect.replace(':', ':')}`);
  if (width) parts.push(`w_${Math.round(width)}`);
  if (height) parts.push(`h_${Math.round(height)}`);

  // Pad modes get a sensible default background.
  if (mode === 'pad' || mode === 'fill_pad') parts.push('b_auto');

  return parts.join(',');
}

// Build the complete transformation chain: background removal, trim, then
// the crop/resize segment — in that order, since each stage should operate
// on the output of the previous one.
export function buildFullTransform(state) {
  if (!state) return '';
  const segments = [];
  if (state.bgRemoval) segments.push('e_background_removal');
  if (state.trim) segments.push('e_trim');

  const crop = buildCropTransform(state);
  if (crop) segments.push(crop);

  return segments.join('/');
}

// Compose a full delivery URL with a transformation segment inserted.
// Include `version` whenever available: unversioned URLs can serve stale
// CDN/browser-cached bytes after an asset is overwritten in place.
export function buildTransformedUrl({ cloud_name, public_id, resource_type = 'image', format, version }, transform) {
  const type = resource_type === 'raw' ? 'raw' : resource_type;
  const ext = format ? `.${format}` : '';
  const t = transform ? `${transform}/` : '';
  const v = version ? `v${version}/` : '';
  return `https://res.cloudinary.com/${cloud_name}/${type}/upload/${t}${v}${public_id}${ext}`;
}

// Parse an "w:h" aspect string into a numeric ratio, or null.
export function aspectToNumber(aspect) {
  if (!aspect) return null;
  const [w, h] = aspect.split(':').map(Number);
  if (!w || !h) return null;
  return w / h;
}