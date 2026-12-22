import { flushSync } from 'react-dom';

let current = null;

// Runs a state update inside a View Transition. The layout changes once and the
// browser animates snapshots of the before and after, so motion cost stays flat
// no matter how many assets are on screen. `kind` lands on <html data-motion> to
// scope the CSS in index.css. Without support, or with reduced motion requested,
// the update simply applies.
export function withViewTransition(kind, update) {
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }
  document.documentElement.dataset.motion = kind;
  const transition = document.startViewTransition(() => flushSync(update));
  current = transition;
  // A newer transition skips this one, which rejects `ready`; the update still ran.
  transition.ready.catch(() => {});
  transition.finished.finally(() => {
    if (current !== transition) return;
    current = null;
    delete document.documentElement.dataset.motion;
  });
}
