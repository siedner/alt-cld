import React, { useState, useEffect } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ASPECT_PRESETS, aspectToNumber } from '@/lib/transform';

const inputCls = 'bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand h-9';

// Anchor grid rows → Cloudinary pad gravity (where the ORIGINAL image sits
// in the extended canvas).
const ANCHORS = [
  ['north_west', 'north', 'north_east'],
  ['west', 'center', 'east'],
  ['south_west', 'south', 'south_east'],
];

// Numeric input committing on blur/Enter — target dims re-derive the canvas.
function DimInput({ value, onCommit, placeholder }) {
  const [draft, setDraft] = useState(value ? String(Math.round(value)) : '');
  useEffect(() => setDraft(value ? String(Math.round(value)) : ''), [value]);
  return (
    <Input
      type="number"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { const n = Number(draft); if (n && n !== Math.round(value || 0)) onCommit(n); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      placeholder={placeholder}
      className={inputCls}
    />
  );
}

// Params panel for generative fill. The canvas overlay is the primary control;
// this panel offers exact numbers, aspect presets and the anchor. All values
// are ORIGINAL pixels; targets are clamped to at least the source size.
export default function GenFillPanel({ params, onChange, asset }) {
  const srcW = asset.width || 0;
  const srcH = asset.height || 0;
  const targetW = params.width || srcW;
  const targetH = params.height || srcH;

  // Smallest canvas of ratio r that still contains the source.
  const applyAspect = (key) => {
    const r = aspectToNumber(key);
    if (!r || !srcW) return;
    const w = Math.max(srcW, Math.round(srcH * r));
    const h = Math.round(w / r);
    onChange({ width: w, height: Math.max(h, srcH), gravity: params.gravity || 'center' });
  };

  const setDim = (patch) => {
    onChange({
      width: Math.max(srcW, Math.round(patch.width ?? targetW)),
      height: Math.max(srcH, Math.round(patch.height ?? targetH)),
      gravity: params.gravity || 'center',
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-2xs text-subtle">
        Drag the dashed box on the canvas outward — AI generates the striped area.
      </p>

      {/* Aspect presets */}
      <div>
        <Label className="text-subtle text-xs mb-1.5 block">Extend to ratio</Label>
        <div className="flex flex-wrap gap-1.5">
          {ASPECT_PRESETS.filter((a) => a.key !== 'free').map((a) => (
            <button
              key={a.key}
              onClick={() => applyAspect(a.key)}
              className="px-2.5 py-1 rounded-md text-xs border border-line text-subtle hover:bg-fill-strong transition-colors"
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      {/* Exact target dimensions */}
      <div>
        <Label className="text-subtle text-xs mb-1.5 block">Target size (px)</Label>
        <div className="flex items-center gap-2">
          <DimInput value={targetW} onCommit={(w) => setDim({ width: w })} placeholder="Width" />
          <span className="text-subtle">×</span>
          <DimInput value={targetH} onCommit={(h) => setDim({ height: h })} placeholder="Height" />
        </div>
        <p className="text-2xs text-subtle mt-1.5">
          {srcW} × {srcH} → {Math.round(targetW)} × {Math.round(targetH)} px
        </p>
      </div>

      {/* Anchor — where the original sits in the extended canvas */}
      <div>
        <Label className="text-subtle text-xs mb-1.5 block">Anchor original</Label>
        <div className="grid grid-cols-3 gap-1 w-24">
          {ANCHORS.flat().map((g) => (
            <button
              key={g}
              onClick={() => onChange({ width: targetW, height: targetH, gravity: g })}
              title={g.replace('_', ' ')}
              className={`h-7 rounded border transition-colors ${
                (params.gravity || 'center') === g
                  ? 'border-brand bg-brand/20'
                  : 'border-line hover:bg-fill-strong'
              }`}
            >
              <span className={`block w-1.5 h-1.5 rounded-full mx-auto ${
                (params.gravity || 'center') === g ? 'bg-brand' : 'bg-subtle'
              }`}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
