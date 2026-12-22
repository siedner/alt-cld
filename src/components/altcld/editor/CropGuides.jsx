import React from 'react';

// Smart alignment guides drawn while the user drags/resizes the crop box.
// Everything works in DISPLAY pixels relative to the image container.
// Designed to be subtle: only shown during interaction, thin lines, soft colors.

const ACCENT = 'rgb(var(--brand-fill))';
const SNAP_PX = 2; // tolerance to consider an edge "perfectly" aligned

// Padding chip: shows the gap (in original-image px) between a crop edge and the image edge.
function PadChip({ style, value, scale }) {
  const px = Math.round(value / scale);
  return (
    <div
      className="absolute flex items-center justify-center pointer-events-none"
      style={style}
    >
      <span className="px-1 py-px rounded text-2xs font-medium tabular-nums bg-black/70 text-white/90 shadow">
        {px}px
      </span>
    </div>
  );
}

export default function CropGuides({ box, bounds, scale = 1 }) {
  const left = box.x;
  const right = bounds.w - (box.x + box.w);
  const top = box.y;
  const bottom = bounds.h - (box.y + box.h);

  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const imgCx = bounds.w / 2;
  const imgCy = bounds.h / 2;

  const centeredX = Math.abs(cx - imgCx) <= SNAP_PX;
  const centeredY = Math.abs(cy - imgCy) <= SNAP_PX;
  const symX = Math.abs(left - right) <= SNAP_PX;
  const symY = Math.abs(top - bottom) <= SNAP_PX;

  return (
    <div className="absolute inset-0 pointer-events-none z-10">
      {/* Image-center reference lines — brighten when the box is centered on that axis */}
      <div
        className="absolute top-0 bottom-0 border-l border-dashed transition-colors"
        style={{ left: imgCx, borderColor: centeredX ? ACCENT : 'rgba(255,255,255,0.18)' }}
      />
      <div
        className="absolute left-0 right-0 border-t border-dashed transition-colors"
        style={{ top: imgCy, borderColor: centeredY ? ACCENT : 'rgba(255,255,255,0.18)' }}
      />

      {/* Crop-box center crosshair */}
      <div className="absolute" style={{ left: cx - 6, top: cy - 0.5, width: 12, height: 1, background: 'rgba(255,255,255,0.7)' }} />
      <div className="absolute" style={{ left: cx - 0.5, top: cy - 6, width: 1, height: 12, background: 'rgba(255,255,255,0.7)' }} />

      {/* Symmetry connectors — horizontal padding (left/right) at vertical center of box */}
      <div className="absolute border-t border-dashed" style={{ left: 0, width: left, top: cy, borderColor: symX ? ACCENT : 'rgb(var(--brand-fill) / 0.5)' }} />
      <div className="absolute border-t border-dashed" style={{ left: box.x + box.w, width: right, top: cy, borderColor: symX ? ACCENT : 'rgb(var(--brand-fill) / 0.5)' }} />
      <PadChip scale={scale} value={left} style={{ left: 0, width: left, top: cy - 18, height: 16 }} />
      <PadChip scale={scale} value={right} style={{ left: box.x + box.w, width: right, top: cy - 18, height: 16 }} />

      {/* Symmetry connectors — vertical padding (top/bottom) at horizontal center of box */}
      <div className="absolute border-l border-dashed" style={{ top: 0, height: top, left: cx, borderColor: symY ? ACCENT : 'rgb(var(--brand-fill) / 0.5)' }} />
      <div className="absolute border-l border-dashed" style={{ top: box.y + box.h, height: bottom, left: cx, borderColor: symY ? ACCENT : 'rgb(var(--brand-fill) / 0.5)' }} />
      <PadChip scale={scale} value={top} style={{ top: 0, height: top, left: cx + 4, width: 40, alignItems: 'center', justifyContent: 'flex-start' }} />
      <PadChip scale={scale} value={bottom} style={{ top: box.y + box.h, height: bottom, left: cx + 4, width: 40, alignItems: 'center', justifyContent: 'flex-start' }} />

      {/* Size badge near the box */}
      <div
        className="absolute px-1.5 py-0.5 rounded text-2xs font-semibold tabular-nums bg-black/75 text-white shadow"
        style={{ left: box.x, top: box.y - 20 }}
      >
        {Math.round(box.w / scale)} × {Math.round(box.h / scale)}
      </div>

      {/* Perfectly-centered confirmation pill */}
      {centeredX && centeredY && (
        <div
          className="absolute -translate-x-1/2 px-2 py-0.5 rounded-full text-2xs font-semibold shadow"
          style={{ left: imgCx, top: imgCy + 10, background: ACCENT, color: 'rgb(var(--on-brand))' }}
        >
          Centered
        </div>
      )}
    </div>
  );
}