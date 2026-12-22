export const DEFAULT_WEB_OPTIMIZATION = {
  enabled: false,
  quality: 'balanced',
  maxSize: '',
  preserveTransparency: true,
  background: '#ffffff',
  format: 'webp',
};

// Delivery negotiates a format; stored assets must have a concrete encoding.
export function optimizationTransform(settings, target = 'url') {
  if (!settings.enabled) return '';
  const parts = [];
  const size = Number(settings.maxSize);
  if (Number.isInteger(size) && size > 0) parts.push(`c_limit,w_${size},h_${size}`);
  if (!settings.preserveTransparency) {
    const color = /^#[a-f\d]{6}$/i.test(settings.background) ? settings.background.slice(1) : 'ffffff';
    parts.push(`b_rgb:${color},c_pad,w_1.0`);
  }
  const lossless = settings.quality === 'lossless';
  const format = settings.format === 'png' ? 'png' : 'webp';
  if (target === 'url' && !lossless) {
    parts.push(settings.quality === 'small' ? 'q_auto:eco' : 'q_auto');
    parts.push(settings.preserveTransparency ? 'f_auto,fl_preserve_transparency' : 'f_auto');
  } else {
    if (format === 'webp') parts.push(lossless ? 'q_100' : settings.quality === 'small' ? 'q_auto:eco' : 'q_auto');
    // PNG keeps pixel fidelity; do not add automatic quality/palette reduction.
    parts.push(`f_${format}`);
  }
  return parts.join('/');
}

export function optimizedPipeline(ops, settings) {
  if (!settings.enabled || !settings.preserveTransparency) return ops;
  return ops.map((op) => op.type === 'crop'
    ? { ...op, params: { ...op.params, background: 'transparent' } }
    : op);
}

export const joinTransforms = (...parts) => parts.filter(Boolean).join('/');
