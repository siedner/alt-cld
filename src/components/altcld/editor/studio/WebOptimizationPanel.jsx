import React, { useState } from 'react';

const fieldClass = 'w-full rounded-md border border-line bg-sunken px-2 py-1.5 text-xs text-foreground';

export default function WebOptimizationPanel({ value, onChange, ops, previewBackground, onPreviewBackgroundChange }) {
  const [customSize, setCustomSize] = useState(false);
  const patch = (update) => onChange({ ...value, ...update });
  const replacesBackground = ops.some((op) => op.enabled !== false && ['genFill', 'genBackgroundReplace'].includes(op.type));
  return (
    <section className="border-t border-line pt-4 space-y-3">
      <label className="flex items-center justify-between gap-2 text-sm font-medium text-foreground">
        Optimize for web
        <input type="checkbox" checked={value.enabled} onChange={(e) => patch({ enabled: e.target.checked })} className="accent-brand" />
      </label>
      {value.enabled && (
        <div className="space-y-3">
          <p className="text-2xs text-subtle">Applied after all editing operations.</p>
          <label className="block text-xs text-subtle space-y-1">
            <span>Quality</span>
            <select className={fieldClass} value={value.quality} onChange={(e) => patch({ quality: e.target.value })}>
              <option value="balanced">Balanced</option>
              <option value="small">Smaller file</option>
              <option value="lossless">Highest fidelity (lossless)</option>
            </select>
          </label>
          <label className="block text-xs text-subtle space-y-1">
            <span>Maximum width and height</span>
            <select className={fieldClass} value={customSize ? "custom" : value.maxSize} onChange={(e) => { setCustomSize(e.target.value === "custom"); patch({ maxSize: e.target.value }); }}>
              <option value="">Keep dimensions</option>
              <option value="800">800 px</option>
              <option value="1600">1600 px</option>
              <option value="2400">2400 px</option>
              <option value="custom">Custom…</option>
            </select>
            {customSize && (
              <input aria-label="Custom maximum dimension" type="number" min="1" max="16384" className={fieldClass} value={value.maxSize === 'custom' ? '' : value.maxSize} onChange={(e) => patch({ maxSize: e.target.value || 'custom' })} />
            )}
            <span className="block text-2xs">Fits within this square; never enlarges.</span>
          </label>
          <label className="flex items-center justify-between gap-2 text-xs text-foreground">
            Preserve transparency
            <input type="checkbox" checked={value.preserveTransparency} onChange={(e) => patch({ preserveTransparency: e.target.checked })} className="accent-brand" />
          </label>
          {!value.preserveTransparency && (
            <label className="flex items-center justify-between text-xs text-subtle">
              Flatten onto color
              <input aria-label="Flatten background color" type="color" value={value.background} onChange={(e) => patch({ background: e.target.value })} />
            </label>
          )}
          {value.preserveTransparency && replacesBackground && <p className="text-2xs text-warning">Background replacement or generative fill can add opaque pixels. Preserve keeps transparency remaining after those edits.</p>}
          <label className="block text-xs text-subtle space-y-1">
            <span>Saved format</span>
            <select className={fieldClass} value={value.format} onChange={(e) => patch({ format: e.target.value })}>
              <option value="webp">WebP</option>
              <option value="png">PNG (lossless, larger files)</option>
            </select>
          </label>
          <p className="text-2xs text-subtle">{value.quality === 'lossless' ? 'URL and saved file use the selected lossless format.' : 'Copied URL adapts to each browser. Preview and saved file use the selected format.'}</p>
        </div>
      )}
      <label className="block text-xs text-subtle space-y-1">
        <span>Canvas background (preview only)</span>
        <select className={fieldClass} value={previewBackground} onChange={(e) => onPreviewBackgroundChange(e.target.value)}>
          <option value="checkerboard">Checkerboard</option>
          <option value="dark">Dark</option>
          <option value="white">White</option>
        </select>
      </label>
    </section>
  );
}
