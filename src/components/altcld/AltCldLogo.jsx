import React, { useId } from 'react';
import { normalizePaint, DEFAULT_BG, DEFAULT_FG } from '@/lib/logoPresets';

// The alt.cld mark: a cloud with the Alt key's symbol cut out of it, on a 32-unit grid.
// website/index.html and the favicons draw the same two shapes.
const CLOUD = 'M9.2 25.5a6.2 6.2 0 0 1-.9-12.3 8.3 8.3 0 0 1 15.9 1.2 5.6 5.6 0 0 1-.9 11.1Z';
const ALT_KEY = 'M9.4 16.2h3.9l4.6 6.2h4.4M17.9 16.2h4.4';

// `bg` / `fg` are paint objects: { type:'solid', color } | { type:'gradient', angle, stops }.
export default function AltCldLogo({
  bg,
  fg,
  size = 28,
  rounded = 8,
  className = '',
  style,
}) {
  const uid = useId().replace(/:/g, '');
  const background = normalizePaint(bg, DEFAULT_BG);
  const foreground = normalizePaint(fg, DEFAULT_FG);

  const bgId = `cd-bg-${uid}`;
  const fgId = `cd-fg-${uid}`;
  const cutId = `cd-cut-${uid}`;

  // Angle (deg) → gradient vector endpoints in objectBoundingBox space.
  const vector = (angle) => {
    const rad = (angle - 90) * (Math.PI / 180);
    const x = Math.cos(rad);
    const y = Math.sin(rad);
    return {
      x1: 0.5 - x / 2, y1: 0.5 - y / 2,
      x2: 0.5 + x / 2, y2: 0.5 + y / 2,
    };
  };

  const renderGradientDef = (paint, id) => {
    if (paint.type !== 'gradient') return null;
    const v = vector(paint.angle ?? 135);
    const stops = paint.stops || [];
    return (
      <linearGradient id={id} x1={v.x1} y1={v.y1} x2={v.x2} y2={v.y2}>
        {stops.map((c, i) => (
          <stop key={i} offset={stops.length > 1 ? i / (stops.length - 1) : 0} stopColor={c} />
        ))}
      </linearGradient>
    );
  };

  const bgFill = background.type === 'solid' ? background.color : `url(#${bgId})`;
  const fgFill = foreground.type === 'solid' ? foreground.color : `url(#${fgId})`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
      role="img"
      aria-label="alt.cld logo"
    >
      <defs>
        {renderGradientDef(background, bgId)}
        {renderGradientDef(foreground, fgId)}
        {/* A cutout, so the account's own background shows through the symbol */}
        <mask id={cutId} maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
          <path d={CLOUD} fill="#fff" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
          <path d={ALT_KEY} fill="none" stroke="#000" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </mask>
      </defs>
      <rect width="32" height="32" rx={(rounded / size) * 32} fill={bgFill} />
      <rect width="32" height="32" fill={fgFill} mask={`url(#${cutId})`} />
    </svg>
  );
}