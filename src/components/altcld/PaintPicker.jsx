import React from 'react';
import { Slider } from '@/components/ui/slider';
import { GRADIENT_PRESETS, SOLID_PRESETS, paintToCss } from '@/lib/logoPresets';

// A delightful paint picker: choose a solid color or a fancy gradient.
// `value` is a paint object; `onChange` receives the new paint.
export default function PaintPicker({ value, onChange, allowTransparent = false }) {
  const isGradient = value?.type === 'gradient';

  const setSolid = (color) => onChange({ type: 'solid', color });
  const setGradient = (preset) =>
    onChange({ type: 'gradient', angle: value?.angle ?? preset.angle ?? 135, stops: preset.stops });

  const updateStop = (i, color) => {
    const stops = [...(value.stops || [])];
    stops[i] = color;
    onChange({ ...value, stops });
  };

  return (
    <div className="space-y-3">
      {/* Mode toggle */}
      <div className="flex gap-1 p-1 rounded-lg bg-sunken border border-line">
        <button
          type="button"
          onClick={() => onChange({ type: 'solid', color: isGradient ? (value.stops?.[0] || '#FEFEFE') : (value?.color || '#FEFEFE') })}
          className={`flex-1 text-xs font-medium py-1.5 rounded-md transition-colors ${!isGradient ? 'bg-brand-fill text-on-brand' : 'text-subtle hover:text-foreground'}`}
        >
          Solid
        </button>
        <button
          type="button"
          onClick={() => !isGradient && setGradient(GRADIENT_PRESETS[0])}
          className={`flex-1 text-xs font-medium py-1.5 rounded-md transition-colors ${isGradient ? 'bg-brand-fill text-on-brand' : 'text-subtle hover:text-foreground'}`}
        >
          Gradient
        </button>
      </div>

      {!isGradient ? (
        <div className="space-y-3">
          {/* Swatches */}
          <div className="grid grid-cols-12 gap-1.5">
            {(allowTransparent ? ['transparent', ...SOLID_PRESETS] : SOLID_PRESETS).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSolid(c)}
                title={c}
                className={`h-6 rounded-md border transition-transform hover:scale-110 ${value.color === c ? 'border-white ring-2 ring-brand' : 'border-line'}`}
                style={c === 'transparent'
                  ? { backgroundImage: 'linear-gradient(45deg,#444 25%,transparent 25%,transparent 75%,#444 75%),linear-gradient(45deg,#444 25%,transparent 25%,transparent 75%,#444 75%)', backgroundSize: '8px 8px', backgroundPosition: '0 0,4px 4px' }
                  : { background: c }}
              />
            ))}
          </div>
          {/* Custom hex */}
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={value.color === 'transparent' ? '#000000' : (value.color || '#FEFEFE')}
              onChange={(e) => setSolid(e.target.value)}
              className="w-9 h-9 rounded-md bg-transparent border border-line cursor-pointer"
            />
            <input
              value={value.color || ''}
              onChange={(e) => setSolid(e.target.value)}
              className="flex-1 h-9 px-2 rounded-md bg-sunken border border-line text-foreground text-xs font-mono focus:outline-none focus:ring-1 focus:ring-brand"
              placeholder="#FEFEFE"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Gradient presets */}
          <div className="grid grid-cols-8 gap-1.5">
            {GRADIENT_PRESETS.map((p) => {
              const active = isGradient && JSON.stringify(value.stops) === JSON.stringify(p.stops);
              return (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setGradient(p)}
                  title={p.name}
                  className={`h-6 rounded-md border transition-transform hover:scale-110 ${active ? 'border-white ring-2 ring-brand' : 'border-line'}`}
                  style={{ background: `linear-gradient(135deg, ${p.stops.join(', ')})` }}
                />
              );
            })}
          </div>

          {/* Custom stop colors */}
          <div className="flex items-center gap-2">
            {(value.stops || []).map((c, i) => (
              <input
                key={i}
                type="color"
                value={c}
                onChange={(e) => updateStop(i, e.target.value)}
                className="w-9 h-9 rounded-md bg-transparent border border-line cursor-pointer"
                title={`Stop ${i + 1}`}
              />
            ))}
            <div
              className="flex-1 h-9 rounded-md border border-line"
              style={{ background: paintToCss(value) }}
            />
          </div>

          {/* Angle */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-2xs text-subtle">Angle</span>
              <span className="text-2xs text-subtle font-mono">{value.angle ?? 135}°</span>
            </div>
            <Slider
              value={[value.angle ?? 135]}
              min={0}
              max={360}
              step={1}
              onValueChange={([a]) => onChange({ ...value, angle: a })}
            />
          </div>
        </div>
      )}
    </div>
  );
}