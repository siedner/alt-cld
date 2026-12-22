import React, { useEffect, useRef, useState } from 'react';

const MIN_SIZE = 8;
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

const clampPoint = (value, max) => Math.max(0, Math.min(value, max));

export default function RemoveRegionOverlay({ box, bounds, scale = 1, onChange }) {
  const overlayRef = useRef(null);
  const dragRef = useRef(null);
  const listenersRef = useRef(null);
  const [active, setActive] = useState(false);

  useEffect(() => () => {
    if (!listenersRef.current) return;
    window.removeEventListener('pointermove', listenersRef.current.move);
    window.removeEventListener('pointerup', listenersRef.current.up);
  }, []);

  const startDrag = (e, mode, handle = null) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = overlayRef.current.getBoundingClientRect();
    const pointer = {
      x: clampPoint(e.clientX - rect.left, bounds.w),
      y: clampPoint(e.clientY - rect.top, bounds.h),
    };
    const start = mode === 'draw' ? { x: pointer.x, y: pointer.y, w: 0, h: 0 } : { ...box };
    dragRef.current = { mode, handle, pointer, start };
    setActive(true);
    if (mode === 'draw') onChange(start);

    const move = (ev) => {
      const drag = dragRef.current;
      if (!drag) return;
      const x = clampPoint(ev.clientX - rect.left, bounds.w);
      const y = clampPoint(ev.clientY - rect.top, bounds.h);
      const dx = x - drag.pointer.x;
      const dy = y - drag.pointer.y;
      let next = { ...drag.start };

      if (drag.mode === 'draw') {
        next = {
          x: Math.min(drag.pointer.x, x),
          y: Math.min(drag.pointer.y, y),
          w: Math.abs(x - drag.pointer.x),
          h: Math.abs(y - drag.pointer.y),
        };
      } else if (drag.mode === 'move') {
        next.x = clampPoint(drag.start.x + dx, bounds.w - drag.start.w);
        next.y = clampPoint(drag.start.y + dy, bounds.h - drag.start.h);
      } else {
        const h = drag.handle;
        if (h.includes('e')) next.w = Math.min(bounds.w - next.x, drag.start.w + dx);
        if (h.includes('s')) next.h = Math.min(bounds.h - next.y, drag.start.h + dy);
        if (h.includes('w')) {
          const right = drag.start.x + drag.start.w;
          next.x = clampPoint(drag.start.x + dx, right - MIN_SIZE);
          next.w = right - next.x;
        }
        if (h.includes('n')) {
          const bottom = drag.start.y + drag.start.h;
          next.y = clampPoint(drag.start.y + dy, bottom - MIN_SIZE);
          next.h = bottom - next.y;
        }
        next.w = Math.max(MIN_SIZE, next.w);
        next.h = Math.max(MIN_SIZE, next.h);
      }
      dragRef.current.latest = next;
      onChange(next);
    };

    const up = () => {
      const finalBox = dragRef.current?.latest;
      if (dragRef.current?.mode === 'draw' && (!finalBox || finalBox.w < MIN_SIZE || finalBox.h < MIN_SIZE)) onChange(null);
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

  const beginDraw = (e) => startDrag(e, 'draw');
  const displayW = box ? Math.round(box.w * scale) : 0;
  const displayH = box ? Math.round(box.h * scale) : 0;

  return (
    <div
      ref={overlayRef}
      className="absolute inset-0 z-[2] cursor-crosshair touch-none rounded-lg"
      onPointerDown={beginDraw}
    >
      {!box && !active && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center bg-black/10">
          <span className="px-3 py-1.5 rounded-full bg-black/70 border border-white/10 text-xs text-white shadow-lg">
            Drag to select an area
          </span>
        </div>
      )}
      {box && box.w > 0 && box.h > 0 && (
        <div
          className="absolute border-2 border-warning cursor-move bg-warning/15"
          style={{
            left: box.x,
            top: box.y,
            width: box.w,
            height: box.h,
            boxShadow: '0 0 0 1px rgba(0,0,0,0.5)',
            backgroundImage: 'repeating-linear-gradient(135deg, rgba(245,158,11,0.12) 0, rgba(245,158,11,0.12) 8px, rgba(245,158,11,0.25) 8px, rgba(245,158,11,0.25) 16px)',
          }}
          onPointerDown={(e) => startDrag(e, 'move')}
        >
          <span className="absolute left-1.5 top-1.5 px-1.5 py-0.5 rounded bg-black/70 text-2xs text-white pointer-events-none">
            Remove · {displayW} × {displayH} px
          </span>
          {HANDLES.map((handle) => (
            <span
              key={handle.key}
              onPointerDown={(e) => startDrag(e, 'resize', handle.key)}
              className={`cd-tap touch-none absolute w-3 h-3 max-md:w-4 max-md:h-4 rounded-full bg-white border-2 border-warning ${handle.cls}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
