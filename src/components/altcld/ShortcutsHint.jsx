import React, { useEffect } from 'react';
import { X, Keyboard } from 'lucide-react';

const SHORTCUTS = [
  { keys: ['/'], label: 'Focus search' },
  { keys: ['1'], label: 'Grid view' },
  { keys: ['2'], label: 'Table view' },
  { keys: ['⌘', 'R'], label: 'Refresh' },
  { keys: ['⌘', 'B'], label: 'Toggle sidebar' },
  { keys: ['←', '→'], label: 'Prev / next in inspector' },
  { keys: ['⌘', 'Scroll'], label: 'Resize grid / zoom preview' },
  { keys: ['A'], label: 'Select all' },
  { keys: ['C'], label: 'Copy selected URLs' },
  { keys: ['M'], label: 'Move selected' },
  { keys: ['Del'], label: 'Delete selected' },
  { keys: ['Esc'], label: 'Close inspector / clear' },
  { keys: ['?'], label: 'Toggle shortcuts' },
];

export default function ShortcutsHint({ open, onOpenChange }) {
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      const editable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      if (editable || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '?') {
        e.preventDefault();
        onOpenChange?.(!open);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        onOpenChange?.(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Keyboard shortcuts"
      className="cd-vt-shortcuts cd-reveal cd-float fixed bottom-4 left-4 z-50 w-72 rounded-2xl p-4"
    >
      <div className="flex items-center justify-between mb-3">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Keyboard className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
          Shortcuts
        </span>
        <button
          type="button"
          onClick={() => onOpenChange?.(false)}
          aria-label="Close shortcuts"
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="space-y-1.5">
        {SHORTCUTS.map((s) => (
          <div key={s.label} className="flex items-center justify-between gap-2 text-sm">
            <span className="text-foreground">{s.label}</span>
            <span className="flex gap-1 shrink-0">
              {s.keys.map((k) => (
                <kbd
                  key={k}
                  className="px-1.5 py-0.5 rounded-md bg-sunken border border-line text-2xs text-foreground font-mono leading-none"
                >
                  {k}
                </kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 pt-2.5 border-t border-line text-2xs text-subtle">
        Shift-click selects ranges. Letter keys act on selected items.
      </p>
    </div>
  );
}
