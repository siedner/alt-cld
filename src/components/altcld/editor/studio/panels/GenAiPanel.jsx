import React, { useState, useEffect } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ASPECT_PRESETS } from '@/lib/transform';

const inputCls = 'bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand h-9';

// Text input that commits on blur/Enter instead of per keystroke — every
// param change re-derives the canvas image, and gen-AI derivations are slow
// and cost transformation credits.
function DeferredInput({ value, onCommit, placeholder }) {
  const [draft, setDraft] = useState(value || '');
  useEffect(() => setDraft(value || ''), [value]);
  return (
    <Input
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { if (draft !== (value || '')) onCommit(draft); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      placeholder={placeholder}
      className={inputCls}
    />
  );
}

// Generic params panel driven by a field spec — one renderer covers every
// gen-AI op. Field types: 'text' (deferred commit), 'toggle', 'aspect'.
function FieldsPanel({ fields, params, onChange }) {
  return (
    <div className="space-y-3">
      {fields.map((f) => (
        <div key={f.key}>
          {f.type !== 'toggle' && <Label className="text-subtle text-xs mb-1.5 block">{f.label}</Label>}

          {f.type === 'text' && (
            <DeferredInput
              value={params[f.key]}
              onCommit={(v) => onChange({ [f.key]: v })}
              placeholder={f.placeholder}
            />
          )}

          {f.type === 'toggle' && (
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <span
                role="switch"
                aria-checked={!!params[f.key]}
                tabIndex={0}
                onClick={() => onChange({ [f.key]: !params[f.key] })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChange({ [f.key]: !params[f.key] }); }
                }}
                className={`w-9 h-5 rounded-full shrink-0 flex items-center px-0.5 transition-colors ${params[f.key] ? 'bg-brand' : 'bg-subtle/40'}`}
              >
                <span className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${params[f.key] ? 'translate-x-4' : 'translate-x-0'}`} />
              </span>
              <span className="text-sm text-foreground">{f.label}</span>
            </label>
          )}

          {f.type === 'aspect' && (
            <div className="flex flex-wrap gap-1.5">
              {ASPECT_PRESETS.filter((a) => a.key !== 'free').map((a) => (
                <button
                  key={a.key}
                  onClick={() => onChange({ [f.key]: a.key })}
                  className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                    params[f.key] === a.key
                      ? 'border-brand bg-brand/10 text-foreground'
                      : 'border-line text-subtle hover:bg-fill-strong'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}

          {f.hint && <p className="text-2xs text-subtle mt-1.5">{f.hint}</p>}
        </div>
      ))}
    </div>
  );
}

// Factory: bind a field spec to the generic renderer, producing the Panel
// component the registry expects.
export function makeFieldsPanel(fields) {
  const Bound = (props) => <FieldsPanel fields={fields} {...props} />;
  Bound.displayName = 'FieldsPanel';
  return Bound;
}
