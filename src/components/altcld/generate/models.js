// Registry for the Cloudinary Image Generation API (v2).
// https://cloudinary.com/documentation/image_generation_addon
//
// Supports all three mutually exclusive `model` selector shapes:
//   1. Auto:        { mode: 'auto', preference: 'economy' | 'balanced' | 'quality' | '*_fast' }
//   2. Family+Tier: { family, tier } (resolves to the current slot model, or exact { id } when pinned)
//   3. Exact ID:    { id } (for ID-only models without a family+tier slot; `-edit` when refs > 0)

export const ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4'];
export const RESOLUTIONS = ['0.5K', '1K', '2K', '4K'];
export const FORMATS = ['png', 'jpeg', 'webp'];
export const DIMENSION_MIN = 64;
export const DIMENSION_MAX = 4096;

export const FAMILIES = [
  { id: 'auto', label: 'Auto (Recommended)', description: 'Cloudinary picks the best model' },
  { id: 'nano-banana', label: 'Nano Banana', description: 'General purpose & fast edits' },
  { id: 'flux', label: 'FLUX', description: 'Photorealism & precision' },
  { id: 'gpt-image', label: 'GPT Image', description: 'Marketing, campaigns & text' },
  { id: 'recraft', label: 'Recraft', description: 'Vector & illustration' },
  { id: 'ideogram', label: 'Ideogram', description: 'Realism, typography & art' },
  { id: 'mai-image', label: 'MAI Image', description: 'Fast & high-detail synthesis' },
  { id: 'more', label: 'More models', description: 'Specialized ID-only models' },
];

export const AUTO_PREFERENCES = ['economy', 'balanced', 'quality'];

// Auto selection choices — work for both text_to_image and image_to_image (up to 4 refs).
const AUTO_CHOICES = [
  {
    key: 'auto:economy',
    kind: 'auto',
    group: 'auto',
    family: 'auto',
    tier: 'economy',
    preference: 'economy',
    id: null,
    label: 'Auto · Economy',
    badge: 'economy',
    description: 'Cost first, quality second',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
    canPin: false,
    supportsFast: true,
  },
  {
    key: 'auto:balanced',
    kind: 'auto',
    group: 'auto',
    family: 'auto',
    tier: 'balanced',
    preference: 'balanced',
    id: null,
    label: 'Auto · Balanced',
    badge: 'balanced',
    description: 'Best balance of cost & quality',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
    canPin: false,
    supportsFast: true,
  },
  {
    key: 'auto:quality',
    kind: 'auto',
    group: 'auto',
    family: 'auto',
    tier: 'quality',
    preference: 'quality',
    id: null,
    label: 'Auto · Quality',
    badge: 'quality',
    description: 'Highest quality, cost secondary',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
    canPin: false,
    supportsFast: true,
  },
];

// Concrete model capability matrix (current Cloudinary Image Generation API roster).
// - `kind: 'slot'` has a `{ family, tier }` selector and can optionally be pinned to exact `{ id }`.
// - `kind: 'id'` is an ID-only model and is always sent as `{ id }`.
// - `maxRefs: 0` = text-to-image only (no `-edit` variant).
// - `formats: null` = model picks its own output format (omit `format` from payload).
const MODEL_CAPS = [
  // Nano Banana
  {
    id: 'nano-banana-2-lite',
    label: 'Nano Banana 2 Lite',
    kind: 'id',
    group: 'nano-banana',
    family: null,
    tier: null,
    badge: 'budget',
    description: 'Fastest, lowest-cost Nano Banana',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
  },
  {
    id: 'nano-banana-1',
    label: 'Nano Banana 1',
    kind: 'slot',
    group: 'nano-banana',
    family: 'nano-banana',
    tier: 'standard',
    badge: 'standard',
    description: 'Reliable everyday generation',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
  },
  {
    id: 'nano-banana-2.1',
    label: 'Nano Banana 2.1',
    kind: 'slot',
    group: 'nano-banana',
    family: 'nano-banana',
    tier: 'premium',
    badge: 'premium',
    description: 'High-quality general purpose & edits',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
  },
  {
    id: 'nano-banana-3',
    label: 'Nano Banana 3',
    kind: 'id',
    group: 'nano-banana',
    family: null,
    tier: null,
    badge: 'id',
    description: 'Flagship Nano Banana (up to 4K, transparency)',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
  },

  // FLUX
  {
    id: 'flux-2-flash',
    label: 'FLUX.2 Flash',
    kind: 'id',
    group: 'flux',
    family: null,
    tier: null,
    badge: 'fast',
    description: 'Fast, economical FLUX',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
  },
  {
    id: 'flux-2-klein-9b',
    label: 'FLUX.2 Klein 9B',
    kind: 'slot',
    group: 'flux',
    family: 'flux',
    tier: 'standard',
    badge: 'standard',
    description: 'Lightweight photorealistic FLUX',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: true,
  },
  {
    id: 'flux-2-pro',
    label: 'FLUX.2 Pro',
    kind: 'slot',
    group: 'flux',
    family: 'flux',
    tier: 'premium',
    badge: 'premium',
    description: 'High-precision photorealism (PNG/JPEG)',
    maxRefs: 4,
    formats: ['png', 'jpeg'],
    seedSupport: true,
  },
  {
    id: 'flux-3',
    label: 'FLUX.3',
    kind: 'id',
    group: 'flux',
    family: null,
    tier: null,
    badge: 'id',
    description: 'Complex prompts & multilingual text',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },

  // GPT Image
  {
    id: 'gpt-image-2.5-flare',
    label: 'GPT Image 2.5 Flare',
    kind: 'id',
    group: 'gpt-image',
    family: null,
    tier: null,
    badge: 'fast',
    description: 'Fast high-quality general purpose',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },
  {
    id: 'gpt-image-2.6-flare',
    label: 'GPT Image 2.6 Flare',
    kind: 'slot',
    group: 'gpt-image',
    family: 'gpt-image',
    tier: 'standard',
    badge: 'standard',
    description: 'Standard GPT Image for marketing & edits',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },
  {
    id: 'gpt-image-2.6-sunburst',
    label: 'GPT Image 2.6 Sunburst',
    kind: 'slot',
    group: 'gpt-image',
    family: 'gpt-image',
    tier: 'premium',
    badge: 'premium',
    description: 'Premium GPT Image quality & instruction following',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },
  {
    id: 'gpt-image-2',
    label: 'GPT Image 2',
    kind: 'id',
    group: 'gpt-image',
    family: null,
    tier: null,
    badge: 'id',
    description: 'Campaign & marketing visuals',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },

  // Recraft
  {
    id: 'recraft-v3',
    label: 'Recraft V3',
    kind: 'slot',
    group: 'recraft',
    family: 'recraft',
    tier: 'standard',
    badge: 'standard',
    description: 'Illustration & brand design (1 ref edit)',
    maxRefs: 1,
    formats: null,
    seedSupport: false,
  },
  {
    id: 'recraft-v4',
    label: 'Recraft V4',
    kind: 'slot',
    group: 'recraft',
    family: 'recraft',
    tier: 'premium',
    badge: 'premium',
    description: 'Flagship Recraft design & vector style',
    maxRefs: 0,
    formats: null,
    seedSupport: false,
  },
  {
    id: 'recraft-v4.1-utility',
    label: 'Recraft V4.1 Utility',
    kind: 'id',
    group: 'recraft',
    family: null,
    tier: null,
    badge: 'budget',
    description: 'Faster, lighter Recraft',
    maxRefs: 0,
    formats: null,
    seedSupport: false,
  },
  {
    id: 'recraft-v4.1-utility-pro',
    label: 'Recraft V4.1 Utility Pro',
    kind: 'id',
    group: 'recraft',
    family: null,
    tier: null,
    badge: 'id',
    description: 'High-resolution, cost-efficient Recraft',
    maxRefs: 0,
    formats: null,
    seedSupport: false,
  },

  // Ideogram
  {
    id: 'ideogram-v4-turbo',
    label: 'Ideogram V4 Turbo',
    kind: 'slot',
    group: 'ideogram',
    family: 'ideogram',
    tier: 'standard',
    badge: 'standard',
    description: 'Fast typography & poster art',
    maxRefs: 0,
    formats: FORMATS,
    seedSupport: true,
  },
  {
    id: 'ideogram-v4-base',
    label: 'Ideogram V4 Base',
    kind: 'slot',
    group: 'ideogram',
    family: 'ideogram',
    tier: 'premium',
    badge: 'premium',
    description: 'High-fidelity typography & artistic detail',
    maxRefs: 0,
    formats: FORMATS,
    seedSupport: true,
  },

  // MAI Image
  {
    id: 'mai-image-2.7-flash',
    label: 'MAI Image 2.7 Flash',
    kind: 'slot',
    group: 'mai-image',
    family: 'mai-image',
    tier: 'standard',
    badge: 'standard',
    description: 'Fast MAI synthesis & edits',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },
  {
    id: 'mai-image-2.7',
    label: 'MAI Image 2.7',
    kind: 'slot',
    group: 'mai-image',
    family: 'mai-image',
    tier: 'premium',
    badge: 'premium',
    description: 'High-detail MAI synthesis & edits',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },

  // Specialty ID-only models
  {
    id: 'seedream-5-lite',
    label: 'Seedream 5 Lite',
    kind: 'id',
    group: 'more',
    family: null,
    tier: null,
    badge: 'budget',
    description: 'Low-cost model up to 4K',
    maxRefs: 4,
    formats: null,
    seedSupport: false,
  },
  {
    id: 'seedream-5-pro',
    label: 'Seedream 5 Pro',
    kind: 'id',
    group: 'more',
    family: null,
    tier: null,
    badge: 'id',
    description: 'High-fidelity Seedream generation & edits',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },
  {
    id: 'muse-image',
    label: 'Muse Image',
    kind: 'id',
    group: 'more',
    family: null,
    tier: null,
    badge: 'id',
    description: 'Precise multi-reference image edits',
    maxRefs: 4,
    formats: FORMATS,
    seedSupport: false,
  },
  {
    id: 'grok-imagine-image',
    label: 'Grok Imagine Image',
    kind: 'id',
    group: 'more',
    family: null,
    tier: null,
    badge: 'id',
    description: 'Stylized generation & edits (up to 3 refs)',
    maxRefs: 3,
    formats: FORMATS,
    seedSupport: false,
  },
  {
    id: 'qwen-image-3',
    label: 'Qwen Image 3',
    kind: 'id',
    group: 'more',
    family: null,
    tier: null,
    badge: 'id',
    description: 'Multilingual text & edits (up to 3 refs)',
    maxRefs: 3,
    formats: FORMATS,
    seedSupport: true,
  },
];

// Edit models — selectable only on image_to_image; capabilities inherited
// from their text-to-image base (Recraft's edit model is V3-based only).
const EDIT_MODEL_IDS = new Set([
  'nano-banana-1-edit',
  'nano-banana-2-lite-edit',
  'nano-banana-2.1-edit',
  'nano-banana-3-edit',
  'flux-2-flash-edit',
  'flux-2-klein-9b-edit',
  'flux-2-pro-edit',
  'flux-3-edit',
  'gpt-image-2.5-flare-edit',
  'gpt-image-2.6-flare-edit',
  'gpt-image-2.6-sunburst-edit',
  'gpt-image-2-edit',
  'recraft-v3-edit',
  'mai-image-2.7-flash-edit',
  'mai-image-2.7-edit',
  'seedream-5-lite-edit',
  'seedream-5-pro-edit',
  'muse-image-edit',
  'grok-imagine-image-edit',
  'qwen-image-3-edit',
]);

// Legacy model ID aliases for restoring older history entries gracefully.
const LEGACY_KEY_MAP = {
  'id:nano-banana-2': 'nano-banana:premium',
  'nano-banana-2': 'nano-banana:premium',
  'id:gpt-image-1-mini': 'gpt-image:standard',
  'gpt-image-1-mini': 'gpt-image:standard',
};

const hasEditVariant = (id) => EDIT_MODEL_IDS.has(`${id}-edit`);

// Model choices for the picker. With references → Auto choices + edit-capable
// models with enough capacity; without → Auto + all text-to-image models.
export const modelChoicesFor = (refCount = 0) => {
  const autoChoices = AUTO_CHOICES
    .filter((c) => (refCount > 0 ? c.maxRefs >= refCount : true))
    .map((c) => ({ ...c, resolvedId: null }));

  const concreteChoices = MODEL_CAPS
    .filter((m) => (refCount > 0 ? hasEditVariant(m.id) && m.maxRefs >= refCount : true))
    .map((m) => ({
      key: m.kind === 'slot' ? `${m.family}:${m.tier}` : `id:${m.id}`,
      ...m,
      canPin: m.kind === 'slot',
      supportsFast: false,
      resolvedId: refCount > 0 && hasEditVariant(m.id) ? `${m.id}-edit` : m.id,
    }));

  return [...autoChoices, ...concreteChoices];
};

export const DEFAULT_CHOICE = 'nano-banana:premium';

export const choiceByKey = (key, refCount = 0) => {
  if (!key) return null;
  const choices = modelChoicesFor(refCount);
  const direct = choices.find((c) => c.key === key);
  if (direct) return direct;
  const mapped = LEGACY_KEY_MAP[key];
  if (mapped) return choices.find((c) => c.key === mapped) || null;
  // Also resolve bare concrete IDs (e.g. 'flux-2-pro' or 'flux-2-pro-edit').
  const stripped = String(key).replace(/-edit$/, '');
  return choices.find((c) => c.id === stripped) || null;
};

export const familyLabel = (id) => FAMILIES.find((f) => f.id === id)?.label || id;

// Build the request payload for the Cloudinary v2 image generation endpoint.
// Reference images decide the endpoint server-side (image_to_image when present).
export function buildGenerationPayload({
  prompt,
  choiceInfo,
  autoPreference,
  autoFast = false,
  family,
  tier,
  modelId,
  sizeMode,
  aspectRatio,
  resolution,
  width,
  height,
  format,
  seed,
  refs = [],
  target,
}) {
  let model;
  let caps = choiceInfo || null;

  if (autoPreference || choiceInfo?.kind === 'auto') {
    const basePref = autoPreference || choiceInfo?.preference || 'balanced';
    const preference = autoFast && !basePref.endsWith('_fast') ? `${basePref}_fast` : basePref;
    model = { mode: 'auto', preference };
  } else if (modelId || choiceInfo?.kind === 'id') {
    const resolvedId = modelId || choiceInfo.resolvedId;
    model = { id: resolvedId };
    caps = MODEL_CAPS.find((m) => m.id === resolvedId || `${m.id}-edit` === resolvedId) || caps;
  } else {
    const resolvedFamily = family || choiceInfo?.family;
    const resolvedTier = tier || choiceInfo?.tier;
    model = { family: resolvedFamily, tier: resolvedTier };
    caps = caps || MODEL_CAPS.find((m) => m.family === resolvedFamily && m.tier === resolvedTier) || null;
  }

  const payload = {
    prompt: prompt.trim(),
    model,
    image_size: sizeMode === 'pixels'
      ? { width: Number(width), height: Number(height) }
      : { aspect_ratio: aspectRatio, resolution },
    target,
  };

  // Omit format entirely when the model chooses its own output format (e.g. Recraft, Seedream 5 Lite)
  // or when the selected format isn't supported by the model.
  const formatApplicable = !caps || (caps.formats !== null && (!format || caps.formats.includes(format)));
  if (formatApplicable && format) payload.format = format;
  if (seed !== '' && seed !== null && seed !== undefined) payload.seed = Number(seed);
  if (refs.length) {
    payload.reference_images = refs.map((ref) => (ref.kind === 'asset'
      ? { source_type: 'managed_asset', asset_id: ref.asset_id }
      : { source_type: 'url', url: ref.url }));
  }
  return payload;
}
