// Lazy chunks, shared by React.lazy and by hover/focus preloading so the code is
// usually in memory before the click lands. Repeat calls reuse the same module.
export const loadStudio = () => import('@/components/altcld/editor/studio/StudioEditor');
export const loadGenerator = () => import('@/components/altcld/generate/GenerateStudio');
export const loadBulkTransform = () => import('@/components/altcld/BulkTransformOverlay');
export const loadAssetTable = () => import('@/components/altcld/AssetTable');

export const preloadOn = (load) => ({ onPointerEnter: load, onFocus: load });
