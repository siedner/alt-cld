import React from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CROP_MODES, GRAVITIES, ASPECT_PRESETS } from '@/lib/transform';

const selectCls = 'bg-sunken border-line text-foreground text-sm focus:ring-brand';
const contentCls = 'bg-popover border-line text-foreground';
const itemCls = 'text-sm text-foreground focus:bg-fill-strong focus:text-foreground';
const inputCls = 'bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand h-9';

// Params panel for the crop op. `params` matches the crop builder in
// lib/pipeline.js; aspect doubles as the freeform box lock ('free' → null).
export default function CropPanel({ params, onChange }) {
  const modeDef = CROP_MODES.find((m) => m.key === params.mode);
  const isFreeform = params.mode === 'crop';
  const presetKey = params.aspect || 'free';
  const set = (patch) => onChange(patch);

  return (
    <div className="space-y-4">
      {/* Crop mode */}
      <div>
        <Label className="text-subtle text-xs mb-2 block">Mode</Label>
        <div className="grid grid-cols-2 gap-1.5">
          {CROP_MODES.map((m) => (
            <button
              key={m.key}
              onClick={() => set({ mode: m.key })}
              title={m.desc}
              className={`text-left px-3 py-2 rounded-lg border text-sm transition-colors ${
                params.mode === m.key
                  ? 'border-brand bg-brand/10 text-foreground'
                  : 'border-line text-foreground hover:bg-fill-strong'
              }`}
            >
              <div className="font-medium">{m.label}</div>
            </button>
          ))}
        </div>
        {modeDef && <p className="text-2xs text-subtle mt-1.5">{modeDef.desc}</p>}
      </div>

      {/* Aspect ratio */}
      <div>
        <Label className="text-subtle text-xs mb-1.5 block">Aspect ratio</Label>
        <div className="flex flex-wrap gap-1.5">
          {ASPECT_PRESETS.map((a) => (
            <button
              key={a.key}
              onClick={() => set({ aspect: a.key === 'free' ? null : a.key })}
              className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                presetKey === a.key
                  ? 'border-brand bg-brand/10 text-foreground'
                  : 'border-line text-subtle hover:bg-fill-strong'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      {/* Gravity — only for smart-crop modes */}
      {modeDef?.needsGravity && (
        <div>
          <Label className="text-subtle text-xs mb-1.5 block">Gravity (focus)</Label>
          <Select value={params.gravity || 'auto'} onValueChange={(v) => set({ gravity: v })}>
            <SelectTrigger className={selectCls}><SelectValue /></SelectTrigger>
            <SelectContent className={contentCls}>
              {GRAVITIES.map((g) => (
                <SelectItem key={g.key} value={g.key} className={itemCls}>{g.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Output dimensions — for resize-style modes */}
      {!isFreeform && (
        <div>
          <Label className="text-subtle text-xs mb-1.5 block">Output size (px)</Label>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              placeholder="Width"
              value={params.width || ''}
              onChange={(e) => set({ width: e.target.value ? Number(e.target.value) : null })}
              className={inputCls}
            />
            <span className="text-subtle">×</span>
            <Input
              type="number"
              placeholder="Height"
              value={params.height || ''}
              onChange={(e) => set({ height: e.target.value ? Number(e.target.value) : null })}
              className={inputCls}
            />
          </div>
          <p className="text-2xs text-subtle mt-1.5">
            Leave one blank to derive it from the aspect ratio.
          </p>
        </div>
      )}

      {/* Freeform crop readout */}
      {isFreeform && params.box && (
        <div className="rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-subtle font-mono">
          x {Math.round(params.box.x)} · y {Math.round(params.box.y)}<br />
          {Math.round(params.box.w)} × {Math.round(params.box.h)} px
        </div>
      )}
    </div>
  );
}
