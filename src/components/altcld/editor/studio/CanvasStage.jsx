import React from 'react';
import { Loader2 } from 'lucide-react';
import CropOverlay from '../CropOverlay';
import ExtendOverlay from './ExtendOverlay';
import RemoveRegionOverlay from './RemoveRegionOverlay';

// The Studio canvas: renders the media (with non-geometric transformations
// already applied via `src`), and the interactive crop overlay on top of it.
// All box coordinates are DISPLAY pixels; the parent owns the display↔original
// scale math. Media-kind dispatch lives here so the shell stays agnostic.
export default function CanvasStage({
  previewBackground = 'dark',
  kind, // 'image' | 'video'
  src,
  alt,
  mediaRef,
  onMeasure, // called on load/metadata — parent measures the element
  loading,
  cropActive,
  box,
  bounds,
  aspect,
  scale,
  onBoxChange,
  removeRegionActive,
  removeRegionBox,
  onRemoveRegionChange,
  extendActive,
  extendBox,
  onExtendChange,
  onExtendCommit,
  loadingLabel,
  resultDims, // {w,h} of the current result — shown as a badge when set
}) {
  // While the extend tool is active the media shrinks so there's room to drag
  // the canvas-extension box outward around it.
  const mediaCls = `block max-w-full ${extendActive ? 'max-h-[45dvh] max-md:max-h-[24dvh]' : 'max-h-[calc(100dvh-180px)] max-md:max-h-[calc(40dvh-2rem)]'} object-contain select-none rounded-lg`;
  // Before any bytes arrive the media element is 0×0 and would collapse the
  // wrapper — keep a minimum footprint so the loading indicator has a stage.
  return (
    <div className={`relative inline-block max-w-full max-h-full ${loading ? 'min-w-[min(320px,80vw)] min-h-[220px]' : ''}`}>
      {kind === 'video' ? (
        <video
          ref={mediaRef}
          src={src}
          muted
          loop
          playsInline
          controls={!cropActive}
          onLoadedMetadata={onMeasure}
          onLoadedData={onMeasure}
          className={mediaCls}
        />
      ) : (
        <img
          ref={mediaRef}
          src={src}
          alt={alt}
          onLoad={onMeasure}
          onError={onMeasure}
          draggable={false}
          className={mediaCls}
          style={previewBackground === 'white' ? { backgroundColor: '#ffffff' } : previewBackground === 'checkerboard' ? { backgroundColor: '#242427', backgroundImage: 'conic-gradient(#39393e 25%, transparent 0 50%, #39393e 0 75%, transparent 0)', backgroundSize: '20px 20px' } : { backgroundColor: '#0D0D0F' }}
        />
      )}
      {cropActive && box && bounds.w > 0 && (
        <CropOverlay
          box={box}
          bounds={bounds}
          aspect={aspect}
          scale={scale}
          onChange={onBoxChange}
        />
      )}
      {removeRegionActive && bounds.w > 0 && (
        <RemoveRegionOverlay
          box={removeRegionBox}
          bounds={bounds}
          scale={scale}
          onChange={onRemoveRegionChange}
        />
      )}
      {extendActive && extendBox && bounds.w > 0 && (
        <ExtendOverlay
          box={extendBox}
          bounds={bounds}
          scale={scale}
          onChange={onExtendChange}
          onCommit={onExtendCommit}
        />
      )}
      {resultDims && !loading && (
        <div className="absolute left-1/2 -translate-x-1/2 -bottom-8 pointer-events-none">
          <span className="px-2 py-1 rounded-md bg-black/70 text-white text-2xs font-mono whitespace-nowrap">
            result · {resultDims.w} × {resultDims.h} px
          </span>
        </div>
      )}
      <TransformProgress active={loading} label={loadingLabel} />
    </div>
  );
}

// Overlay shown while a transformed asset is being fetched/decoded, so the
// user always knows a change is in flight rather than wondering if it stuck.
export function TransformProgress({ active, label = 'Applying transformation…' }) {
  if (!active) return null;
  return (
    <div className="absolute inset-0 rounded-lg overflow-hidden pointer-events-none border border-line">
      <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-fill-strong">
        <div className="h-full w-1/3 bg-brand animate-shimmer" />
      </div>
      <div className="absolute inset-0 flex items-center justify-center bg-black/25">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/70 text-white text-xs font-medium shadow-lg">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> {label}
        </div>
      </div>
    </div>
  );
}
