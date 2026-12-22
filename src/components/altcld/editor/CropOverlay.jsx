import React, { useRef, useCallback, useState, useEffect } from 'react';
import CropGuides from './CropGuides';

// Interactive crop rectangle overlaid on the displayed image.
// `box` and `onChange` work in DISPLAY pixels (relative to the rendered image).
// Parent converts to original-image pixels using the scale factor.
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

// Distance (display px) within which the box's center magnet-snaps to the image center.
const CENTER_SNAP_PX = 6;

export default function CropOverlay({ box, bounds, aspect, scale = 1, onChange }) {
  const dragRef = useRef(null);
  const listenersRef = useRef(null);
  const [active, setActive] = useState(false);

  // If the editor unmounts mid-drag, the pointerup that would normally clean
  // up the window listeners never fires — remove them explicitly here too.
  useEffect(() => {
    return () => {
      if (listenersRef.current) {
        window.removeEventListener('pointermove', listenersRef.current.move);
        window.removeEventListener('pointerup', listenersRef.current.up);
        listenersRef.current = null;
      }
    };
  }, []);

  const clamp = useCallback((next) => {
    let { x, y, w, h } = next;
    // keep within bounds
    w = Math.max(20, Math.min(w, bounds.w));
    h = Math.max(20, Math.min(h, bounds.h));
    x = Math.max(0, Math.min(x, bounds.w - w));
    y = Math.max(0, Math.min(y, bounds.h - h));

    // Magnetic snap: pull the box's center onto the image's center per axis
    // once it's close, so users don't have to fine-tune placement by hand.
    const cx = x + w / 2;
    const cy = y + h / 2;
    const imgCx = bounds.w / 2;
    const imgCy = bounds.h / 2;
    if (Math.abs(cx - imgCx) <= CENTER_SNAP_PX) x = imgCx - w / 2;
    if (Math.abs(cy - imgCy) <= CENTER_SNAP_PX) y = imgCy - h / 2;

    return { x, y, w, h };
  }, [bounds]);

  const onPointerDown = (e, mode, handle) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const start = { ...box };
    dragRef.current = { mode, handle, startX, startY, start };
    setActive(true);

    const move = (ev) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = ev.clientX - d.startX;
      const dy = ev.clientY - d.startY;
      let next = { ...d.start };

      if (d.mode === 'move') {
        next.x = d.start.x + dx;
        next.y = d.start.y + dy;
      } else {
        // resize via handle
        const h = d.handle;
        if (h.includes('e')) next.w = d.start.w + dx;
        if (h.includes('s')) next.h = d.start.h + dy;
        if (h.includes('w')) { next.w = d.start.w - dx; next.x = d.start.x + dx; }
        if (h.includes('n')) { next.h = d.start.h - dy; next.y = d.start.y + dy; }

        // Lock aspect ratio if requested.
        if (aspect) {
          // Drive height from width for corner/side handles.
          const drivenByWidth = h.includes('e') || h.includes('w');
          if (drivenByWidth) {
            const newH = next.w / aspect;
            if (h.includes('n')) next.y = d.start.y + (d.start.h - newH);
            next.h = newH;
          } else {
            const newW = next.h * aspect;
            if (h.includes('w')) next.x = d.start.x + (d.start.w - newW);
            next.w = newW;
          }
        }
      }
      onChange(clamp(next));
    };
    const up = () => {
      dragRef.current = null;
      setActive(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      listenersRef.current = null;
    };
    listenersRef.current = { move, up };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <>
      {/* Dimmed mask outside the crop box (four panels) */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute bg-black/55" style={{ left: 0, top: 0, right: 0, height: box.y }} />
        <div className="absolute bg-black/55" style={{ left: 0, top: box.y + box.h, right: 0, bottom: 0 }} />
        <div className="absolute bg-black/55" style={{ left: 0, top: box.y, width: box.x, height: box.h }} />
        <div className="absolute bg-black/55" style={{ left: box.x + box.w, top: box.y, right: 0, height: box.h }} />
      </div>

      {/* Smart alignment guides — only while interacting, so they stay non-intrusive */}
      {active && <CropGuides box={box} bounds={bounds} scale={scale} />}

      {/* The crop box */}
      <div
        className="absolute border-2 border-brand-fill cursor-move touch-none"
        style={{ left: box.x, top: box.y, width: box.w, height: box.h, boxShadow: '0 0 0 1px rgba(0,0,0,0.4)' }}
        onPointerDown={(e) => onPointerDown(e, 'move')}
      >
        {/* Rule-of-thirds grid */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/3 left-0 right-0 border-t border-line-strong" />
          <div className="absolute top-2/3 left-0 right-0 border-t border-line-strong" />
          <div className="absolute left-1/3 top-0 bottom-0 border-l border-line-strong" />
          <div className="absolute left-2/3 top-0 bottom-0 border-l border-line-strong" />
        </div>

        {HANDLES.map((handle) => (
          <div
            key={handle.key}
            onPointerDown={(e) => onPointerDown(e, 'resize', handle.key)}
            className={`cd-tap touch-none absolute w-3 h-3 max-md:w-4 max-md:h-4 rounded-full bg-white border-2 border-brand-fill ${handle.cls}`}
          />
        ))}
      </div>
    </>
  );
}