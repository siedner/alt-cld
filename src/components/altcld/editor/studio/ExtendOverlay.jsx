import React, { useRef, useState, useEffect, useCallback } from 'react';

// Interactive canvas-extension rectangle for generative fill — the inverse of
// the crop overlay: the box CONTAINS the image and its edges are dragged
// OUTWARD; everything between the image edge and the box edge is the region
// the AI will generate.
//
// Coordinates are DISPLAY pixels relative to the image's top-left, so x/y are
// ≤ 0 and the box always covers the full image. Cloudinary pad placement only
// supports 9 compass anchors — the parent normalizes gaps on release (both
// sides extended → centered split; one side → flush anchor), so what you see
// after release is exactly what gets rendered.
const HANDLES = [
  { key: 'nw', cls: 'top-0 left-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize' },
  { key: 'ne', cls: 'top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize' },
  { key: 'sw', cls: 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize' },
  { key: 'se', cls: 'bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize' },
  { key: 'n', cls: 'top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize' },
  { key: 's', cls: 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize' },
  { key: 'w', cls: 'top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize' },
  { key: 'e', cls: 'top-1/2 right-0 translate-x-1/2 -translate-y-1/2 cursor-ew-resize' },
];

const MAX_SCALE = 3; // cap the extension at 3× the image per axis

export default function ExtendOverlay({ box, bounds, scale = 1, onChange, onCommit }) {
  const dragRef = useRef(null);
  const listenersRef = useRef(null);
  const [active, setActive] = useState(false);

  useEffect(() => () => {
    if (listenersRef.current) {
      window.removeEventListener('pointermove', listenersRef.current.move);
      window.removeEventListener('pointerup', listenersRef.current.up);
      listenersRef.current = null;
    }
  }, []);

  // Inverse clamp: the box must always contain the image rect (0,0,bounds).
  const clamp = useCallback((next) => {
    let { x, y, w, h } = next;
    w = Math.min(w, bounds.w * MAX_SCALE);
    h = Math.min(h, bounds.h * MAX_SCALE);
    if (x > 0) x = 0;
    if (y > 0) y = 0;
    if (x + w < bounds.w) w = bounds.w - x;
    if (y + h < bounds.h) h = bounds.h - y;
    x = Math.max(x, bounds.w - w);
    y = Math.max(y, bounds.h - h);
    return { x, y, w, h };
  }, [bounds]);

  const onPointerDown = (e, handle) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const start = { ...box };
    dragRef.current = { handle, startX, startY, start };
    setActive(true);

    const move = (ev) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = ev.clientX - d.startX;
      const dy = ev.clientY - d.startY;
      const next = { ...d.start };
      const h = d.handle;
      if (h.includes('e')) next.w = d.start.w + dx;
      if (h.includes('s')) next.h = d.start.h + dy;
      if (h.includes('w')) { next.w = d.start.w - dx; next.x = d.start.x + dx; }
      if (h.includes('n')) { next.h = d.start.h - dy; next.y = d.start.y + dy; }
      onChange(clamp(next));
    };
    const up = () => {
      dragRef.current = null;
      setActive(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      listenersRef.current = null;
      onCommit?.();
    };
    listenersRef.current = { move, up };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const targetW = Math.round(box.w * scale);
  const targetH = Math.round(box.h * scale);
  const extended = box.w - bounds.w > 1 || box.h - bounds.h > 1;

  // Generated region: four panels between the image edges and the box edges.
  const fillPanel = 'absolute bg-brand/10';
  const stripes = {
    backgroundImage: 'repeating-linear-gradient(45deg, rgb(var(--brand-fill) / 0.2) 0 6px, transparent 6px 12px)',
  };

  return (
    <>
      {/* AI-generated region */}
      <div className="absolute pointer-events-none" style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
        <div className={fillPanel} style={{ left: 0, top: 0, right: 0, height: -box.y, ...stripes }} />
        <div className={fillPanel} style={{ left: 0, bottom: 0, right: 0, height: box.y + box.h - bounds.h, ...stripes }} />
        <div className={fillPanel} style={{ left: 0, top: -box.y, width: -box.x, height: bounds.h, ...stripes }} />
        <div className={fillPanel} style={{ right: 0, top: -box.y, width: box.x + box.w - bounds.w, height: bounds.h, ...stripes }} />
      </div>

      {/* The extension box */}
      <div
        className={`absolute border-2 border-dashed ${extended ? 'border-brand-fill' : 'border-brand-fill/50'}`}
        style={{ left: box.x, top: box.y, width: box.w, height: box.h, boxShadow: '0 0 0 1px rgba(0,0,0,0.35)' }}
      >
        {HANDLES.map((handle) => (
          <div
            key={handle.key}
            onPointerDown={(e) => onPointerDown(e, handle.key)}
            className={`cd-tap touch-none absolute w-3 h-3 max-md:w-4 max-md:h-4 rounded-full bg-white border-2 border-brand-fill ${handle.cls}`}
          />
        ))}

        {/* Target dimensions badge */}
        <div className="absolute left-1/2 -translate-x-1/2 -bottom-8 pointer-events-none">
          <span className={`px-2 py-1 rounded-md text-2xs font-mono font-medium shadow-lg whitespace-nowrap ${
            active || extended ? 'bg-brand-fill text-on-brand' : 'bg-black/70 text-white'
          }`}
          >
            {targetW} × {targetH} px{extended ? '' : ' — drag outward to extend'}
          </span>
        </div>
      </div>
    </>
  );
}
