import React from 'react';

// Sliding highlight for a segmented control with equal-width options. Place it first
// inside a `cd-segments` container; it moves with transform only.
export default function SegmentThumb({ index, count }) {
  if (index < 0) return null;
  return (
    <span
      aria-hidden="true"
      className="cd-segment-thumb"
      style={{ width: `calc((100% - 4px) / ${count})`, transform: `translateX(${index * 100}%)` }}
    />
  );
}
