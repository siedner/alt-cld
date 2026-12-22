// Studio v2 pipeline — pure helpers for building Cloudinary transformation
// chains from an ordered list of operations. No React here.
//
// An op is `{ id, type, params, enabled }`. Each op type has a builder that
// turns params into transformation segments. The chain is emitted in ops
// array order — the user owns sequencing (Cloudinary components apply
// sequentially, so order is semantics). `stage` only picks a sensible
// default insertion point when an op is first added:
//
//   10 source    — generative/AI fixes acting on the source pixels
//   20 cleanup   — trim etc.
//   30 geometry  — crop / resize / extend
//   40 finish    — adjustments & effects (post-MVP)
//   50 timeline  — video trim/speed/volume (post-MVP)

export const STAGES = { source: 10, cleanup: 20, geometry: 30, finish: 40, timeline: 50 };

const AUDIO_FORMATS = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'];

// Cloudinary stores audio under resource_type 'video'; tell them apart by format.
export function mediaKindOf(asset) {
  if (!asset) return null;
  const fmt = (asset.format || '').toLowerCase();
  if (AUDIO_FORMATS.includes(fmt)) return 'audio';
  if (asset.resource_type === 'video') return 'video';
  if (asset.resource_type === 'image') return 'image';
  return null;
}

// Encode free text for use inside a gen-AI directive: URL-encoded, wrapped in
// parentheses (the multi-word-safe form Cloudinary documents).
const prompt = (text) => `(${encodeURIComponent(String(text || '').trim())})`;

// ---- Crop (ported from lib/transform.js buildCropTransform, params-shaped) ----
// params: { mode, gravity, aspect ('16:9'|null), width, height,
//           box: {x,y,w,h} in ORIGINAL pixels | null }
const GRAVITY_MODES = new Set(['fill', 'thumb', 'fill_pad']);

function cropSegments({ mode = 'crop', gravity, aspect, width, height, box, background = 'auto' } = {}) {
  if (mode === 'crop') {
    if (!box) return [];
    return [[
      'c_crop',
      `x_${Math.round(box.x)}`, `y_${Math.round(box.y)}`,
      `w_${Math.round(box.w)}`, `h_${Math.round(box.h)}`,
    ].join(',')];
  }
  const parts = [mode === 'fill_pad' ? 'c_fill_pad' : `c_${mode}`];
  if (GRAVITY_MODES.has(mode) && gravity) parts.push(`g_${gravity}`);
  if (aspect) parts.push(`ar_${aspect}`);
  if (width) parts.push(`w_${Math.round(width)}`);
  if (height) parts.push(`h_${Math.round(height)}`);
  if (mode === 'pad' || mode === 'fill_pad') parts.push(`b_${background}`);
  return [parts.join(',')];
}

// ---- Builders: op type → { stage, build(params) → string[] } ----
// A builder returning [] means "incomplete params, contributes nothing" —
// the op stays in the list but is inert until the user fills it in.
export const OP_BUILDERS = {
  // stage 10 — source
  genRemove: {
    stage: STAGES.source,
    build: (p) => {
      if (p?.mode === 'region') {
        const r = p.region;
        if (!r || r.w <= 0 || r.h <= 0) return [];
        const region = [
          `x_${Math.round(r.x)}`,
          `y_${Math.round(r.y)}`,
          `w_${Math.round(r.w)}`,
          `h_${Math.round(r.h)}`,
        ].join(';');
        return [`e_gen_remove:region_(${region})`];
      }
      return p?.prompt?.trim() ? [`e_gen_remove:prompt_${prompt(p.prompt)}`] : [];
    },
  },
  genReplace: {
    stage: STAGES.source,
    build: (p) => {
      if (!p?.from?.trim() || !p?.to?.trim()) return [];
      const seg = `e_gen_replace:from_${prompt(p.from)};to_${prompt(p.to)}`;
      return [p.preserveGeometry ? `${seg};preserve-geometry_true` : seg];
    },
  },
  genBackgroundReplace: {
    stage: STAGES.source,
    build: (p) => [p?.prompt?.trim() ? `e_gen_background_replace:prompt_${prompt(p.prompt)}` : 'e_gen_background_replace'],
  },
  bgRemoval: { stage: STAGES.source, build: () => ['e_background_removal'] },
  genRestore: { stage: STAGES.source, build: () => ['e_gen_restore'] },
  upscale: { stage: STAGES.source, build: () => ['e_upscale'] },

  // stage 20 — cleanup
  trim: { stage: STAGES.cleanup, build: () => ['e_trim'] },

  // stage 30 — geometry
  crop: { stage: STAGES.geometry, build: cropSegments },
  // Extend the canvas to explicit target dimensions; AI fills the new area.
  // c_lpad (not c_pad) so the source is never upscaled — the overlay's box
  // math stays pixel-exact. gravity = where the ORIGINAL sits in the result.
  genFill: {
    stage: STAGES.geometry,
    build: (p) => {
      if (!p?.width || !p?.height) return [];
      const parts = ['b_gen_fill', 'c_lpad', `w_${Math.round(p.width)}`, `h_${Math.round(p.height)}`];
      if (p.gravity && p.gravity !== 'center') parts.push(`g_${p.gravity}`);
      return [parts.join(',')];
    },
  },
};

const enabledOps = (ops) => ops.filter((op) => op.enabled !== false && OP_BUILDERS[op.type]);

// Full transformation chain for saving / preview URLs, in ops array order.
export function buildPipeline(ops) {
  return enabledOps(ops)
    .flatMap((op) => OP_BUILDERS[op.type].build(op.params))
    .join('/');
}

// Default insertion index for a newly added op: after the last op whose
// stage is ≤ the new op's stage, so fresh pipelines assemble in a sensible
// order while the user remains free to reorder afterwards.
export function defaultInsertIndex(ops, type) {
  const stage = OP_BUILDERS[type]?.stage ?? Infinity;
  for (let i = ops.length - 1; i >= 0; i--) {
    const s = OP_BUILDERS[ops[i].type]?.stage ?? Infinity;
    if (s <= stage) return i + 1;
  }
  return 0;
}

// Does the pipeline produce anything savable?
export function pipelineHasOutput(ops) {
  return buildPipeline(ops).length > 0;
}
