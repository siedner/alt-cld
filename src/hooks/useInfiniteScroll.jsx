import { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Fires `onLoadMore` when a sentinel element scrolls into view.
 *
 * Uses IntersectionObserver with a generous rootMargin so the next page starts
 * loading *before* the user hits the bottom — the page never visibly "runs out".
 * The latest callback is held in a ref so the observer never needs to be torn
 * down and rebuilt on every render, and `enabled` (e.g. !loading && hasMore)
 * gates firing so we never stack overlapping requests or hammer the API.
 */
export function useInfiniteScroll({ onLoadMore, enabled, rootMargin = '600px' }) {
  const sentinelRef = useRef(null);
  const cbRef = useRef(onLoadMore);
  const enabledRef = useRef(enabled);

  cbRef.current = onLoadMore;
  enabledRef.current = enabled;

  // Re-create the observer whenever the sentinel node mounts/changes, since it
  // lives inside a scroll container that toggles between grid/table views.
  const [node, setNode] = useState(null);
  const setSentinel = useCallback((el) => {
    sentinelRef.current = el;
    setNode(el);
  }, []);

  useEffect(() => {
    if (!node) return;

    // Find the nearest scrollable ancestor — the asset grid/table scrolls inside
    // its own overflow container, not the viewport, so root must be that element.
    const findScrollRoot = (el) => {
      let p = el.parentElement;
      while (p) {
        const oy = getComputedStyle(p).overflowY;
        if (oy === 'auto' || oy === 'scroll') return p;
        p = p.parentElement;
      }
      return null;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && enabledRef.current) {
          cbRef.current?.();
        }
      },
      { root: findScrollRoot(node), rootMargin, threshold: 0 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, rootMargin]);

  return setSentinel;
}