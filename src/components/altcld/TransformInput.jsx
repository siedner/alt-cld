import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Plus, X } from 'lucide-react';
import { suggest, validateTransform, parseTransform } from '@/lib/transformSuggest';

// Quick-start recipes. `value` replaces the whole string; the f_auto/q_auto
// entry appends the optimize component only if it isn't already there.
const OPTIMIZE = 'f_auto/q_auto';
const PRESETS = [
  { label: 'Optimize WebP', value: 'q_auto/f_webp', title: 'Auto-quality WebP while keeping original resolution' },
  { label: 'Web optimize', value: 'c_limit,w_1600/f_auto/q_auto', title: 'Cap width at 1600px with auto format and quality' },
  { label: 'Square thumb', value: 'c_fill,g_auto,ar_1:1,w_400/f_auto/q_auto', title: 'Smart-cropped 400px square' },
  { label: '16:9 cover', value: 'c_fill,g_auto,ar_16:9,w_1280', title: 'Smart-cropped 1280×720 cover' },
  { label: 'Fit 1000', value: 'c_limit,w_1000', title: 'Limit to 1000px wide, no upscale' },
  { label: 'Remove BG', value: 'e_background_removal', title: 'Remove image background' },
  { label: 'Grayscale', value: 'e_grayscale', title: 'Convert to grayscale' },
];

const EMPTY_RESULT = { items: [], replaceRange: null, signature: null };

// Append a component if every part of it isn't already present.
function appendComponent(v, comp) {
  const base = v.trim().replace(/^\/+|\/+$/g, '');
  if (!base) return comp;
  const have = base.split('/');
  if (comp.split('/').every((c) => have.includes(c))) return base;
  return `${base}/${comp}`;
}

// Remove a token and one adjacent separator so the chain stays well-formed.
function removeToken(value, start, end) {
  if (end < value.length && (value[end] === ',' || value[end] === '/')) {
    return value.slice(0, start) + value.slice(end + 1);
  }
  if (start > 0 && (value[start - 1] === ',' || value[start - 1] === '/')) {
    return value.slice(0, start - 1) + value.slice(end);
  }
  return value.slice(0, start) + value.slice(end);
}

// Extract the transformation portion of a pasted Cloudinary delivery URL,
// stopping before version segments (v123) or public_id/filename segments.
function extractTransformFromUrl(cleaned) {
  const match = cleaned.match(/\/(?:image|video)\/(?:upload|fetch|private|authenticated)\/(.+)$/);
  if (!match) return cleaned;
  const segments = match[1].split('/');
  const kept = [];
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (/^v\d+$/.test(seg)) break;
    if (!/^[a-z]{1,3}_[^/]+(,[a-z]{1,3}_[^,/]+)*$/i.test(seg)) break;
    kept.push(seg);
  }
  return kept.length ? kept.join('/') : cleaned;
}

// Expert transformation composer — IDE-style inline completion for Cloudinary
// transformation syntax, with a parsed-chain chip row and quick presets.
// Initial autoFocus keeps the popup closed while empty so the preview grid stays
// visible; typing, clicking the input, ArrowDown, or Ctrl+Space opens it.
export default function TransformInput({ value, onChange, onSubmit, placeholder, autoFocus, rightSlot }) {
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [result, setResult] = useState(EMPTY_RESULT);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const [navigated, setNavigated] = useState(false);
  const suppressRef = useRef(false); // skip the onSelect echo after we set caret
  const suppressInitialFocusRef = useRef(Boolean(autoFocus));

  const validity = useMemo(() => validateTransform(value), [value]);
  const chips = useMemo(
    () => parseTransform(value).filter((t) => t.text.trim()),
    [value],
  );

  const closePopup = useCallback(() => {
    setOpen(false);
    setResult(EMPTY_RESULT);
    setNavigated(false);
  }, []);

  const refresh = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = suggest(el.value, el.selectionStart ?? el.value.length);
    setResult(r);
    setActive(0);
    setNavigated(false);
    setOpen(r.items.length > 0);
  }, []);

  const handleFocus = () => {
    setFocused(true);
    if (suppressInitialFocusRef.current) {
      suppressInitialFocusRef.current = false;
      if (!value) return;
    }
    if (value) refresh();
  };

  const handleBlur = () => {
    setTimeout(() => {
      if (document.activeElement === inputRef.current) return;
      setFocused(false);
      closePopup();
    }, 120);
  };

  const handleChange = (e) => {
    onChange(e.target.value);
    requestAnimationFrame(refresh);
  };

  // Caret moves (arrows, clicks) change the completion context when non-empty or already open.
  const handleSelect = () => {
    if (suppressRef.current) {
      suppressRef.current = false;
      return;
    }
    if (document.activeElement === inputRef.current && (inputRef.current.value || open)) {
      refresh();
    }
  };

  const setCaret = (next, caret, reopen) => {
    onChange(next);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      suppressRef.current = true;
      el.setSelectionRange(caret, caret);
      if (reopen) {
        const r = suggest(next, caret);
        setResult(r);
        setActive(0);
        setNavigated(false);
        setOpen(r.items.length > 0);
      } else {
        closePopup();
      }
    });
  };

  const accept = (item) => {
    if (!result.replaceRange) return;
    const { start, end } = result.replaceRange;
    const next = value.slice(0, start) + item.insert + value.slice(end);
    const caret = start + item.insert.length;
    setOpen(false);
    setCaret(next, caret, item.keepOpen);
  };

  const applyPreset = (preset) => {
    const next = preset.value != null ? preset.value : appendComponent(value, OPTIMIZE);
    setCaret(next, next.length, false);
  };

  const clearValue = () => {
    setCaret('', 0, false);
  };

  const editChip = (tok) => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(tok.start, tok.end);
    refresh();
  };

  const removeChip = (tok) => {
    const next = removeToken(value, tok.start, tok.end);
    setCaret(next, Math.min(tok.start, next.length), false);
  };

  const popupVisible = focused && (open || Boolean(result.signature));

  const handleKeyDown = (e) => {
    if (open && result.items.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setNavigated(true);
        setActive((a) => (a + 1) % result.items.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setNavigated(true);
        setActive((a) => (a - 1 + result.items.length) % result.items.length);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        accept(result.items[active]);
        return;
      }
      if (e.key === 'Enter' && navigated) {
        e.preventDefault();
        accept(result.items[active]);
        return;
      }
    }
    if (e.key === 'Escape' && popupVisible) {
      e.preventDefault();
      e.stopPropagation();
      closePopup();
      return;
    }
    if (e.key === 'ArrowDown' && !open) {
      e.preventDefault();
      refresh();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      closePopup();
      onSubmit?.();
      return;
    }
    if (e.key === ' ' && e.ctrlKey) {
      e.preventDefault();
      refresh();
    }
  };

  const handlePaste = (e) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;
    const cleaned = extractTransformFromUrl(text.replace(/\s+/g, ''));
    if (cleaned !== text) {
      e.preventDefault();
      const el = inputRef.current;
      const start = el.selectionStart ?? value.length;
      const end = el.selectionEnd ?? start;
      const next = value.slice(0, start) + cleaned + value.slice(end);
      setCaret(next, start + cleaned.length, false);
    }
  };

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const dotColor = !value ? 'bg-subtle'
    : validity.level === 'error' ? 'bg-danger'
      : validity.level === 'warn' ? 'bg-warning' : 'bg-success';

  return (
    <div className="min-w-0">
      {/* Presets */}
      <div className="flex flex-wrap items-center gap-1.5 mb-2">
        <span className="text-xs font-medium text-subtle mr-0.5">Presets</span>
        {PRESETS.map((p) => {
          const isSelected = value.trim() === p.value;
          return (
            <button
              key={p.label}
              type="button"
              title={p.title}
              onClick={() => applyPreset(p)}
              className={`px-2 py-0.5 rounded-md text-xs border transition-colors ${
                isSelected
                  ? 'border-brand/60 bg-brand/15 text-foreground'
                  : 'text-foreground bg-card border-line hover:border-brand/60 hover:text-foreground'
              }`}
            >
              {p.label}
            </button>
          );
        })}
        <button
          type="button"
          title="Append f_auto/q_auto (for delivery URLs)"
          onClick={() => applyPreset({ label: OPTIMIZE })}
          className="flex items-center gap-0.5 px-2 py-0.5 rounded-md text-xs font-mono text-brand bg-brand/10 border border-brand/30 hover:bg-brand/20 transition-colors"
        >
          <Plus className="w-3 h-3" aria-hidden="true" /> {OPTIMIZE}
        </button>
      </div>

      {/* Input row */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            value={value}
            onChange={handleChange}
            onSelect={handleSelect}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onBlur={handleBlur}
            onFocus={handleFocus}
            onClick={() => { if (!open && !value) refresh(); }}
            autoFocus={autoFocus}
            placeholder={placeholder}
            aria-label="Cloudinary transformation"
            aria-expanded={popupVisible}
            aria-autocomplete="list"
            spellCheck={false}
            autoComplete="off"
            className={`w-full h-10 pl-3 rounded-lg bg-sunken border border-line focus:border-brand focus:outline-none text-sm text-foreground font-mono placeholder:text-subtle placeholder:font-sans transition-colors ${
              value ? 'pr-14' : 'pr-9'
            }`}
          />
          {value && (
            <button
              type="button"
              onClick={clearValue}
              title="Clear transformation"
              aria-label="Clear transformation"
              className="absolute right-7 top-1/2 -translate-y-1/2 p-1 rounded text-subtle hover:text-foreground hover:bg-fill-strong transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <span
            title={validity.message || (value ? 'Syntax looks valid' : 'Type a transformation or click to browse parameters')}
            className={`absolute right-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full ${dotColor}`}
          />

          {popupVisible && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-line bg-popover shadow-2xl overflow-hidden">
              {open && (
                <ul ref={listRef} role="listbox" className="max-h-60 overflow-y-auto cd-scroll py-1">
                  {result.items.map((item, i) => (
                    <li key={item.label + i} role="option" aria-selected={i === active}>
                      <button
                        type="button"
                        onMouseDown={(e) => { e.preventDefault(); accept(item); }}
                        onMouseEnter={() => setActive(i)}
                        className={`w-full flex items-baseline gap-3 px-3 py-1.5 text-left ${
                          i === active ? 'bg-brand/15' : ''
                        }`}
                      >
                        <code className="shrink-0 text-sm font-mono text-brand">{item.label}</code>
                        <span className="flex-1 min-w-0 truncate text-xs text-muted-foreground">{item.desc}</span>
                        {item.detail && (
                          <code className="shrink-0 hidden md:block text-2xs font-mono text-subtle">{item.detail}</code>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {result.signature && (
                <div className={`px-3 py-1.5 text-2xs font-mono text-foreground bg-card ${open ? 'border-t border-line' : ''}`}>
                  {result.signature}
                </div>
              )}
              <div className="flex items-center gap-3 px-3 py-1 text-2xs text-subtle bg-sunken border-t border-line">
                <span><kbd className="font-mono text-muted-foreground">↑↓</kbd> navigate</span>
                <span><kbd className="font-mono text-muted-foreground">Tab</kbd> accept</span>
                <span><kbd className="font-mono text-muted-foreground">Enter</kbd> apply</span>
                <span><kbd className="font-mono text-muted-foreground">Esc</kbd> close</span>
              </div>
            </div>
          )}
        </div>
        {rightSlot}
      </div>

      {/* Inline validity message */}
      {value && validity.level !== 'ok' && (
        <p className={`mt-1.5 text-xs ${validity.level === 'error' ? 'text-danger' : 'text-warning'}`}>
          {validity.message}
        </p>
      )}

      {/* Parsed-chain chips */}
      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {chips.map((tok, i) => (
            <React.Fragment key={`${tok.component}-${tok.start}`}>
              {i > 0 && chips[i - 1].component !== tok.component && (
                <span className="text-subtle/50 font-mono text-sm px-0.5">/</span>
              )}
              <span className="group flex items-center rounded-md bg-card border border-line hover:border-brand/60 transition-colors">
                <button
                  type="button"
                  onClick={() => editChip(tok)}
                  title="Edit this parameter"
                  className="pl-2 pr-1 py-0.5 text-xs font-mono text-foreground group-hover:text-foreground"
                >
                  {tok.text.trim()}
                </button>
                <button
                  type="button"
                  onClick={() => removeChip(tok)}
                  title="Remove parameter"
                  aria-label={`Remove ${tok.text.trim()}`}
                  className="pr-1.5 pl-0.5 py-0.5 text-subtle hover:text-danger"
                >
                  ×
                </button>
              </span>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
