// Fancy gradient / solid presets for the alt.cld logo customization.
// A "paint" is either { type: 'solid', color } or { type: 'gradient', angle, stops: [..] }.

export const DEFAULT_BG = { type: 'gradient', angle: 135, stops: ['#4F8EF7', '#1E3A8A'] };
export const DEFAULT_FG = { type: 'solid', color: '#FEFEFE' };

export const BRAND_BG = { type: 'gradient', angle: 135, stops: ['#1F8F97', '#0B4A50'] };

// New accounts each start with their own color, so the switcher is readable at a glance.
const STARTING_COLORS = [['#1F8F97', '#0B4A50'], ['#FF8A5B', '#EF476F'], ['#34D399', '#065F46'], ['#8B5CF6', '#DB2777'], ['#FDE68A', '#D97706'], ['#64748B', '#1E293B']];
export const startingLogo = (index) => ({ type: 'gradient', angle: 135, stops: STARTING_COLORS[index % STARTING_COLORS.length] });

// Rich gradient presets — used for both background and foreground.
export const GRADIENT_PRESETS = [
  { name: 'Ocean', angle: 135, stops: ['#4F8EF7', '#1E3A8A'] },
  { name: 'Sunset', angle: 135, stops: ['#FF8A5B', '#EF476F'] },
  { name: 'Aurora', angle: 135, stops: ['#22D3EE', '#7C3AED'] },
  { name: 'Mint', angle: 135, stops: ['#10B981', '#0EA5E9'] },
  { name: 'Candy', angle: 135, stops: ['#F472B6', '#A855F7'] },
  { name: 'Ember', angle: 135, stops: ['#F59E0B', '#DC2626'] },
  { name: 'Forest', angle: 135, stops: ['#34D399', '#065F46'] },
  { name: 'Slate', angle: 135, stops: ['#64748B', '#1E293B'] },
  { name: 'Royal', angle: 135, stops: ['#6366F1', '#312E81'] },
  { name: 'Peach', angle: 135, stops: ['#FDA4AF', '#FB923C'] },
  { name: 'Lagoon', angle: 135, stops: ['#06B6D4', '#3B82F6'] },
  { name: 'Grape', angle: 135, stops: ['#8B5CF6', '#DB2777'] },
  { name: 'Gold', angle: 135, stops: ['#FDE68A', '#D97706'] },
  { name: 'Steel', angle: 135, stops: ['#E5E7EB', '#6B7280'] },
  { name: 'Midnight', angle: 135, stops: ['#1E1E24', '#000000'] },
  { name: 'Frost', angle: 135, stops: ['#FFFFFF', '#CBD5E1'] },
];

// Solid color swatches.
export const SOLID_PRESETS = [
  '#FEFEFE', '#0D0D0F', '#4F8EF7', '#EF4444', '#22C55E', '#F59E0B',
  '#A855F7', '#EC4899', '#06B6D4', '#64748B', '#1E3A8A', '#F472B6',
];

// Build a CSS background value (for previews / swatches) from a paint.
export function paintToCss(paint) {
  if (!paint) return 'transparent';
  if (paint.type === 'solid') return paint.color;
  const stops = (paint.stops || []).join(', ');
  return `linear-gradient(${paint.angle ?? 135}deg, ${stops})`;
}

// Normalize possibly-missing/legacy values into a valid paint object.
export function normalizePaint(value, fallback) {
  if (!value) return fallback;
  if (typeof value === 'string') return { type: 'solid', color: value };
  if (value.type === 'solid' || value.type === 'gradient') return value;
  return fallback;
}