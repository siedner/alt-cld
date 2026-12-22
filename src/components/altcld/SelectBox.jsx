import React from 'react';
import { Check } from 'lucide-react';

// Bare checkbox for cards and rows, where hundreds mount at once. The wrapping
// element owns the click so shift-select and range logic stay in one place.
export default function SelectBox({ checked, label, className = '' }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`cd-tap relative flex items-center justify-center border ${
        checked ? 'bg-brand-fill text-on-brand border-brand' : ''
      } ${className}`}
    >
      {checked && <Check className="cd-pop w-4 h-4" aria-hidden="true" />}
    </button>
  );
}
