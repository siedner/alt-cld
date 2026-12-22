import { useCallback, useSyncExternalStore } from 'react';

// Below this width the sidebar becomes a drawer. Keep in step with Tailwind's `lg`.
export const COMPACT_QUERY = '(max-width: 1023px)';
// Below this width the inspector overlays the workspace instead of narrowing it (`xl`).
export const INSPECTOR_OVERLAY_QUERY = '(max-width: 1279px)';
// Phones and tablets: no hover, and long-press belongs to the context menu, not drag.
export const TOUCH_QUERY = '(hover: none)';

export function useMediaQuery(query) {
  const subscribe = useCallback((notify) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', notify);
    return () => list.removeEventListener('change', notify);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
