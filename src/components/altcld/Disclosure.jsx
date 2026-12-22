import React, { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';

const read = (key, fallback) => {
  if (!key) return fallback;
  try {
    const saved = localStorage.getItem(`cd_open_${key}`);
    return saved === null ? fallback : saved === '1';
  } catch {
    return fallback;
  }
};

// A titled section that mounts its content only while open. `hint` previews what is
// inside when closed. With `storageKey`, the person's choice is remembered.
export default function Disclosure({ title, hint, storageKey, defaultOpen = false, children }) {
  const id = useId();
  const [open, setOpen] = useState(() => read(storageKey, defaultOpen));

  const toggle = () => {
    setOpen(!open);
    if (!storageKey) return;
    try { localStorage.setItem(`cd_open_${storageKey}`, open ? '0' : '1'); } catch { /* storage blocked */ }
  };

  return (
    <section>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className="group/disclosure w-full flex items-center gap-1.5 py-1 text-xs font-medium text-subtle hover:text-foreground transition-colors"
      >
        <ChevronRight
          className={`w-3.5 h-3.5 -ml-0.5 shrink-0 transition-transform duration-150 ${open ? 'rotate-90' : ''}`}
          aria-hidden="true"
        />
        <span className="shrink-0">{title}</span>
        {!open && hint && <span className="ml-auto min-w-0 truncate font-normal text-subtle">{hint}</span>}
      </button>
      {open && <div id={id} className="cd-reveal pt-1.5">{children}</div>}
    </section>
  );
}
