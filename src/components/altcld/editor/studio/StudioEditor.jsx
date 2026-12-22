import { assetFolder } from '@/lib/cloudinaryFolders';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { X, RotateCcw, Wand2, Copy, Check, Crosshair, Trash2 } from 'lucide-react';
import CanvasStage from './CanvasStage';
import OpsSidebar from './OpsSidebar';
import { opDef, opsForKind } from './registry';
import { buildPipeline, defaultInsertIndex, mediaKindOf } from '@/lib/pipeline';
import { buildTransformedUrl, aspectToNumber } from '@/lib/transform';
import { cld } from '@/lib/cloudinaryApi';
import { copyToClipboard } from '@/lib/assetUtils';
import { DEFAULT_WEB_OPTIMIZATION, optimizationTransform, optimizedPipeline, joinTransforms } from '@/lib/webOptimization';
import { useToast } from '@/components/ui/use-toast';

// Centered box at 80% of the smaller dimension, shaped to the given aspect ratio.
function seedBox(w, h, ratio) {
  const r = ratio || 1;
  let bw = w * 0.8;
  let bh = bw / r;
  if (bh > h * 0.8) {
    bh = h * 0.8;
    bw = bh * r;
  }
  return { x: (w - bw) / 2, y: (h - bh) / 2, w: bw, h: bh };
}

let opSeq = 0;
const makeOp = (type) => ({ id: `${type}-${++opSeq}`, type, params: { ...opDef(type).defaults }, enabled: true });

// Ops that need on-canvas interaction before their result is meaningful —
// they enter a "pending" state and require an explicit Confirm.
const isInteractiveOp = (op) => (
  (op.type === 'crop' && op.params.mode === 'crop')
  || (op.type === 'genRemove' && op.params.mode === 'region')
  || op.type === 'genFill'
);

// Studio — the op-pipeline transformation editor. State is an ordered list of
// ops; lib/pipeline.js turns it into the canonical transformation chain, in
// array order (the user sequences ops by drag & drop). The canvas always shows
// the live full-pipeline result, except while an interactive op (freeform
// crop, generative fill) is pending: then it shows the output of the ops
// BEFORE it, with the interactive overlay on top, until the user confirms.
export default function StudioEditor({ asset, profile, onClose, onSaved }) {
  const { toast } = useToast();
  const mediaRef = useRef(null);

  const kind = mediaKindOf(asset) || 'image';
  const availableOps = opsForKind(kind);

  // Pipeline starts EMPTY — no op is silently applied. The user explicitly
  // enables what they want; Save stays disabled until something contributes.
  const [ops, setOps] = useState([]);
  const [pendingId, setPendingId] = useState(null); // op being edited on-canvas
  const [compare, setCompare] = useState('result'); // original | result
  const [displayBox, setDisplayBox] = useState(null); // display px
  const [bounds, setBounds] = useState({ w: 0, h: 0 }); // displayed media size
  const [natural, setNatural] = useState({ w: asset.width || 0, h: asset.height || 0 });
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveMode, setSaveMode] = useState('overwrite'); // overwrite | copy
  const [canvasLoading, setCanvasLoading] = useState(true);
  const [optimization, setOptimization] = useState({ ...DEFAULT_WEB_OPTIMIZATION });
  const [previewBackground, setPreviewBackground] = useState('checkerboard');

  const getOp = (type) => ops.find((o) => o.type === type);
  const cropOp = getOp('crop');
  const aspectNum = aspectToNumber(cropOp?.params.aspect);

  const pendingIdx = pendingId ? ops.findIndex((o) => o.id === pendingId) : -1;
  const pendingOp = pendingIdx >= 0 ? ops[pendingIdx] : null;

  // Overlays only show while their op is pending — a confirmed geometry op is
  // baked into the canvas image instead.
  const cropBoxActive = !!pendingOp && pendingOp.type === 'crop' && pendingOp.params.mode === 'crop';
  const removeRegionActive = !!pendingOp && pendingOp.type === 'genRemove' && pendingOp.params.mode === 'region';
  const extendActive = !!pendingOp && pendingOp.type === 'genFill' && kind === 'image';

  // scale: original px per display px. While an op is pending, `natural` is
  // the measured output of the ops BEFORE it — exactly the coordinate space
  // chained Cloudinary segments expect.
  const scale = bounds.w ? natural.w / bounds.w : 1;

  const addOp = (type) => {
    const op = makeOp(type);
    setOps((prev) => {
      if (prev.some((o) => o.type === type)) return prev;
      // Mutually exclusive ops (e.g. crop vs generative fill — both own the
      // canvas container) displace each other.
      const excluded = new Set(opDef(type).excludes || []);
      const next = prev.filter((o) => !excluded.has(o.type));
      next.splice(defaultInsertIndex(next, type), 0, op);
      return next;
    });
    if (isInteractiveOp(op)) {
      setPendingId(op.id);
      setDisplayBox(null);
    }
  };

  const removeOp = (id) => {
    setOps((prev) => prev.filter((o) => o.id !== id));
  };

  const reorderOps = (from, to) => {
    let moved;
    setOps((prev) => {
      const next = [...prev];
      [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    // A coordinate-bearing op moved to a new position acts on a different
    // base image — its pixel coords are stale, so it must be re-confirmed.
    if (moved && isInteractiveOp(moved)) editOp(moved.id);
  };

  // Re-open a confirmed interactive op for on-canvas editing.
  const editOp = (id) => {
    setPendingId(id);
    setDisplayBox(null); // re-derived from params.box once the base image measures
  };

  const confirmPending = () => {
    setPendingId(null);
    setDisplayBox(null);
  };

  // Pending op removed, or its type stopped being interactive (e.g. crop mode
  // switched from freeform to fill) → nothing left to confirm.
  useEffect(() => {
    if (!pendingId) return;
    const op = ops.find((o) => o.id === pendingId);
    if (!op || !isInteractiveOp(op)) setPendingId(null);
  }, [ops, pendingId]);

  const setOpParams = (type, patch) => {
    setOps((prev) => prev.map((o) => (o.type === type ? { ...o, params: { ...o.params, ...patch } } : o)));
  };

  // Crop params need interception: an aspect change re-shapes the live box,
  // and switching back to freeform re-opens on-canvas editing.
  const handleCropChange = (patch) => {
    setOpParams('crop', patch);
    if (patch.mode === 'crop' && cropOp) editOp(cropOp.id);
    if ('aspect' in patch && patch.aspect && displayBox) {
      const ratio = aspectToNumber(patch.aspect);
      if (ratio) {
        const newH = displayBox.w / ratio;
        setDisplayBox({ ...displayBox, h: Math.min(newH, bounds.h - displayBox.y) });
      }
    }
  };

  const genRemoveOp = getOp('genRemove');
  const handleGenRemoveChange = (patch) => {
    setOpParams('genRemove', patch);
    if (patch.mode === 'region' && genRemoveOp) editOp(genRemoveOp.id);
    if (patch.region === null) setDisplayBox(null);
  };

  // ---- Live transformation chain (what Save will produce) ----
  const editTransform = useMemo(() => buildPipeline(optimizedPipeline(ops, optimization)), [ops, optimization]);
  const transform = joinTransforms(editTransform, kind === 'image' ? optimizationTransform(optimization) : '');
  const saveTransform = joinTransforms(editTransform, kind === 'image' ? optimizationTransform(optimization, 'save') : '');
  const optimizationValid = !optimization.enabled || optimization.maxSize === '' || (Number.isInteger(Number(optimization.maxSize)) && Number(optimization.maxSize) > 0 && Number(optimization.maxSize) <= 16384);

  // ---- Canvas media: the live result ----
  // While a pending op is being edited, the canvas shows only the ops BEFORE
  // it (its overlay coords are relative to that output); otherwise the full
  // chain. The Original|Result toggle swaps in the untouched source.
  const baseOps = pendingOp ? ops.slice(0, pendingIdx) : ops;
  const baseOpsKey = JSON.stringify(baseOps);
  const hasPendingOp = !!pendingOp;
  const canvasTransform = useMemo(() => {
    const t = compare === 'original' ? '' : buildPipeline(optimizedPipeline(baseOps, optimization));
    if (kind === 'video') return t;
    if (compare === 'original') return '';
    const finish = hasPendingOp ? '' : optimizationTransform(optimization, 'save');
    return joinTransforms(t, finish);
  }, [compare, kind, baseOpsKey, baseOps, optimization, hasPendingOp]);

  const canvasSrc = useMemo(() => buildTransformedUrl({
    cloud_name: profile.cloud_name,
    public_id: asset.public_id,
    resource_type: kind === 'video' ? 'video' : 'image',
    version: asset.version, // pin — unversioned URLs go stale after overwrite
  }, canvasTransform), [profile.cloud_name, asset.public_id, asset.version, kind, canvasTransform]);
  useEffect(() => setCanvasLoading(true), [canvasSrc]);

  // Nothing applied → nothing to compare against.
  useEffect(() => {
    if (!transform && compare === 'original') setCompare('result');
  }, [transform, compare]);
  useEffect(() => {
    if (pendingId) setCompare('result');
  }, [pendingId]);

  // Measure the displayed media. `natural` tracks the dimensions of whatever
  // the canvas currently shows — the base image for overlay math while
  // pending, the final result otherwise.
  const measure = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    setCanvasLoading(false);
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w) return;
    setBounds({ w, h });
    const nw = el.naturalWidth || el.videoWidth;
    const nh = el.naturalHeight || el.videoHeight;
    if (nw) setNatural({ w: nw, h: nh });
  }, []);

  // Seed the freeform crop box when crop editing starts. Waits for the canvas
  // to finish loading so bounds/scale describe the CURRENT base image (on
  // re-edit the canvas swaps from the cropped result back to the base). An
  // existing params.box (re-edit) is restored; otherwise a default is seeded.
  useEffect(() => {
    if (!cropBoxActive || displayBox || !bounds.w || canvasLoading) return;
    const box = cropOp?.params.box;
    if (box) {
      setDisplayBox({ x: box.x / scale, y: box.y / scale, w: box.w / scale, h: box.h / scale });
    } else {
      setDisplayBox(seedBox(bounds.w, bounds.h, aspectToNumber(cropOp?.params.aspect)));
    }
  }, [cropBoxActive, displayBox, bounds, canvasLoading, cropOp, scale]);

  // Restore an existing remove region when it is re-opened. A new region is
  // deliberately left empty so the user can draw it directly on the image.
  useEffect(() => {
    if (!removeRegionActive || displayBox || !bounds.w || canvasLoading) return;
    const region = genRemoveOp?.params.region;
    if (region) {
      setDisplayBox({
        x: region.x / scale,
        y: region.y / scale,
        w: region.w / scale,
        h: region.h / scale,
      });
    }
  }, [removeRegionActive, displayBox, bounds, canvasLoading, genRemoveOp, scale]);

  useEffect(() => {
    const onResize = () => measure();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [measure]);

  // Sync freeform displayBox → crop params.box (original px).
  useEffect(() => {
    if (!cropBoxActive || !displayBox) return;
    setOps((prev) => prev.map((o) => (o.type === 'crop'
      ? {
        ...o,
        params: {
          ...o.params,
          box: {
            x: displayBox.x * scale,
            y: displayBox.y * scale,
            w: displayBox.w * scale,
            h: displayBox.h * scale,
          },
        },
      }
      : o)));
  }, [displayBox, scale, cropBoxActive]);

  // Sync the drawn remove region into the current base image's pixel space.
  useEffect(() => {
    if (!removeRegionActive || !displayBox) return;
    setOps((prev) => prev.map((o) => (o.type === 'genRemove'
      ? {
        ...o,
        params: {
          ...o.params,
          region: {
            x: displayBox.x * scale,
            y: displayBox.y * scale,
            w: displayBox.w * scale,
            h: displayBox.h * scale,
          },
        },
      }
      : o)));
  }, [displayBox, scale, removeRegionActive]);

  const handleRemoveRegionChange = (next) => {
    setDisplayBox(next);
    if (next === null) setOpParams('genRemove', { region: null });
  };

  // ---- Generative-fill extend box ----
  // Params ({width, height, gravity} in ORIGINAL px) are the single source of
  // truth; the display box is derived from them. During a drag a local draft
  // shows raw geometry, and on release it's normalized into the nearest
  // Cloudinary-representable placement (9 compass anchors, per-axis: flush
  // one side or centered) and written back to params — so the box you see
  // after release is exactly what renders.
  const genFillOp = getOp('genFill');
  const [extendDraft, setExtendDraft] = useState(null);
  const extendDraftRef = useRef(null);

  const derivedExtendBox = useMemo(() => {
    if (!extendActive || !bounds.w || !natural.w) return null;
    const p = genFillOp.params;
    const tw = Math.max(p.width || natural.w, natural.w);
    const th = Math.max(p.height || natural.h, natural.h);
    const w = tw / scale;
    const h = th / scale;
    const gapX = w - bounds.w;
    const gapY = h - bounds.h;
    const g = p.gravity || 'center';
    const x = g.includes('west') ? 0 : g.includes('east') ? -gapX : -gapX / 2;
    const y = g.includes('north') ? 0 : g.includes('south') ? -gapY : -gapY / 2;
    return { x, y, w, h };
  }, [extendActive, genFillOp, bounds, natural, scale]);

  const handleExtendChange = (b) => {
    extendDraftRef.current = b;
    setExtendDraft(b);
  };

  const commitExtend = () => {
    const draft = extendDraftRef.current;
    extendDraftRef.current = null;
    setExtendDraft(null);
    if (!draft) return;
    const eps = 2;
    const leftGap = Math.max(0, -draft.x);
    const rightGap = Math.max(0, draft.x + draft.w - bounds.w);
    const topGap = Math.max(0, -draft.y);
    const bottomGap = Math.max(0, draft.y + draft.h - bounds.h);
    const tw = Math.round(draft.w * scale);
    const th = Math.round(draft.h * scale);
    // Shrunk back to (roughly) the original: op becomes inert.
    if (tw <= natural.w + 1 && th <= natural.h + 1) {
      setOpParams('genFill', { width: null, height: null, gravity: 'center' });
      return;
    }
    const ys = topGap < eps ? 'north' : bottomGap < eps ? 'south' : '';
    const xs = leftGap < eps ? 'west' : rightGap < eps ? 'east' : '';
    const gravity = ys && xs ? `${ys}_${xs}` : ys || xs || 'center';
    setOpParams('genFill', {
      width: Math.max(tw, natural.w),
      height: Math.max(th, natural.h),
      gravity,
    });
  };

  // The media shrinks/grows when the extend tool toggles — re-measure and
  // re-seed the display geometry once layout settles.
  useEffect(() => {
    if (!extendActive) {
      setExtendDraft(null);
      extendDraftRef.current = null;
    }
    const id = requestAnimationFrame(() => {
      setDisplayBox(null);
      measure();
    });
    return () => cancelAnimationFrame(id);
  }, [extendActive, measure]);

  const outputUrl = useMemo(() => buildTransformedUrl({
    cloud_name: profile.cloud_name,
    public_id: asset.public_id,
    resource_type: kind === 'video' ? 'video' : 'image',
    format: asset.format,
    version: asset.version,
  }, transform), [transform, profile.cloud_name, asset.public_id, asset.format, asset.version, kind]);

  const copyUrl = async () => {
    const ok = await copyToClipboard(outputUrl);
    if (!ok) {
      toast({ title: 'Copy failed', description: 'Clipboard is unavailable.', variant: 'destructive' });
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const reset = () => {
    setOps([]);
    setOptimization({ ...DEFAULT_WEB_OPTIMIZATION });
    setPreviewBackground('checkerboard');
    setDisplayBox(null);
    setPendingId(null);
    setCompare('result');
  };

  // Re-center the crop box without changing its size.
  const centerCrop = () => {
    setDisplayBox((prev) => (prev ? { ...prev, x: (bounds.w - prev.w) / 2, y: (bounds.h - prev.h) / 2 } : prev));
  };

  // Arrow-key nudging (1px) for fine placement of the crop box.
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!cropBoxActive && !removeRegionActive) return;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      setDisplayBox((prev) => {
        if (!prev) return prev;
        let { x, y } = prev;
        const { w, h } = prev;
        if (e.key === 'ArrowUp') y -= 1;
        if (e.key === 'ArrowDown') y += 1;
        if (e.key === 'ArrowLeft') x -= 1;
        if (e.key === 'ArrowRight') x += 1;
        x = Math.max(0, Math.min(x, bounds.w - w));
        y = Math.max(0, Math.min(y, bounds.h - h));
        return { x, y, w, h };
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cropBoxActive, removeRegionActive, bounds]);

  const filename = asset.public_id.split('/').pop();
  const folder = assetFolder(asset);

  const handleSave = async () => {
    if (!saveTransform || !optimizationValid) {
      toast({ title: 'Nothing to apply', description: 'Add an operation first.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      let targetId;
      if (saveMode === 'overwrite') {
        targetId = asset.public_id;
      } else {
        const base = (saveName || `${filename}-edited`).trim();
        targetId = folder && profile.folder_mode !== 'dynamic' ? `${folder}/${base}` : base;
      }

      const result = await cld('applyTransform', profile.id, {
        source_public_id: asset.public_id,
        folder: profile.folder_mode === 'dynamic' ? folder : undefined,
        transformation: saveTransform,
        ...(kind === 'image' && optimization.enabled ? { output_format: optimization.format } : {}),
        public_id: targetId,
        overwrite: saveMode === 'overwrite',
        resource_type: kind === 'video' ? 'video' : 'image',
      });

      toast({ title: 'Saved', description: saveMode === 'overwrite' ? 'Original updated' : `Saved as ${targetId}` });
      onSaved?.(result);
      onClose();
    } catch (e) {
      toast({ title: 'Save failed', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  // Confirm is meaningless while the pending op contributes nothing (crop box
  // not placed yet, fill not extended beyond the original).
  const pendingIncomplete = !!pendingOp && !buildPipeline([pendingOp]);
  const pendingLabel = pendingOp?.type === 'genFill'
    ? 'fill'
    : pendingOp?.type === 'genRemove' ? 'removal area' : 'crop';

  return (
    <div role="dialog" aria-label={`Studio editor for ${filename}`} className="fixed inset-0 z-50 flex flex-col bg-sunken">
      {/* Header */}
      <div className="flex items-center gap-3 max-md:gap-2 px-4 max-md:px-3 h-[54px] border-b border-line bg-sunken shrink-0">
        <div className="w-8 h-8 max-md:hidden rounded-lg bg-brand/15 border border-brand/25 flex items-center justify-center shrink-0">
          <Wand2 className="w-4 h-4 text-brand" aria-hidden="true" />
        </div>
        <div className="min-w-0 md:shrink-0 max-md:flex-1">
          <h2 className="text-base font-semibold text-foreground truncate md:max-w-[240px] leading-tight">{filename}</h2>
          <p className="text-2xs text-subtle tabular-nums mt-0.5 leading-tight">
            {natural.w > 0 ? `${natural.w} × ${natural.h} px · ` : ''}Studio
          </p>
        </div>
        {/* Live transformation string */}
        <div className="flex-1 min-w-0 hidden md:flex items-center gap-1.5 px-2">
          <code
            title={transform || undefined}
            className="min-w-0 flex-1 truncate px-2.5 py-1.5 rounded-lg bg-card border border-line text-2xs text-brand font-mono text-right"
          >
            {transform || '—'}
          </code>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={copyUrl}
            disabled={!transform || !!pendingId || !optimizationValid}
            title="Copy full URL"
            aria-label="Copy transformed URL"
            className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-fill-strong shrink-0 disabled:opacity-35"
          >
            {copied ? <Check className="cd-pop w-4 h-4 text-success" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
          </Button>
        </div>
        {/* Before ↔ after comparison */}
        <div role="group" aria-label="Preview comparison" className="flex rounded-lg bg-fill-strong p-0.5 mr-1 shrink-0">
          {['original', 'result'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setCompare(m)}
              aria-pressed={compare === m}
              disabled={m === 'original' && (!transform || !!pendingId)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                compare === m ? 'bg-control text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <Button type="button" variant="ghost" onClick={reset} className="h-8 text-sm text-muted-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 shrink-0 max-md:px-2" aria-label="Reset all edits">
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> <span className="max-md:hidden">Reset</span>
        </Button>
        <Button type="button" variant="ghost" size="icon" onClick={onClose} title="Close studio" aria-label="Close studio" className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-fill-strong shrink-0">
          <X className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex max-md:flex-col flex-1 min-h-0">
        {/* Canvas */}
        <div className="relative flex-1 max-md:flex-none max-md:h-[40dvh] min-w-0 flex items-center justify-center p-6 max-md:p-4 overflow-auto cd-scroll">
          <CanvasStage
            kind={kind}
            previewBackground={previewBackground}
            src={canvasSrc}
            alt={filename}
            mediaRef={mediaRef}
            onMeasure={measure}
            loading={canvasLoading}
            loadingLabel={canvasTransform && canvasTransform !== 'q_auto' ? 'Applying transformation…' : `Loading ${kind}…`}
            cropActive={cropBoxActive}
            box={displayBox}
            bounds={bounds}
            aspect={aspectNum}
            scale={scale}
            onBoxChange={setDisplayBox}
            removeRegionActive={removeRegionActive}
            removeRegionBox={displayBox}
            onRemoveRegionChange={handleRemoveRegionChange}
            extendActive={extendActive}
            extendBox={extendDraft || derivedExtendBox}
            onExtendChange={handleExtendChange}
            onExtendCommit={commitExtend}
            resultDims={!pendingOp && transform && !canvasLoading && compare === 'result' ? natural : null}
          />

          {/* Confirm bar */}
          {pendingOp && (
            <div className="cd-float absolute bottom-5 max-md:bottom-2 left-1/2 -translate-x-1/2 z-10 max-md:w-max flex items-center gap-1.5 px-2.5 py-2 rounded-xl">
              {(cropBoxActive || removeRegionActive) && displayBox && (
                <Button type="button" variant="ghost" onClick={centerCrop} className="text-muted-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 h-8 text-sm">
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" /> Center
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => removeOp(pendingOp.id)}
                className="text-muted-foreground hover:bg-danger/10 hover:text-danger gap-1.5 h-8 text-sm"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Remove
              </Button>
              <Button
                type="button"
                onClick={confirmPending}
                disabled={pendingIncomplete}
                className="font-semibold disabled:opacity-40 gap-1.5 h-8 text-sm"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" /> Confirm {pendingLabel}
              </Button>
            </div>
          )}
        </div>

        <OpsSidebar
          ops={ops}
          pendingId={pendingId}
          availableOps={availableOps}
          onAdd={addOp}
          onRemove={removeOp}
          onReorder={reorderOps}
          onEdit={editOp}
          onParamsChange={(type, patch) => {
            if (type === 'crop') handleCropChange(patch);
            else if (type === 'genRemove') handleGenRemoveChange(patch);
            else setOpParams(type, patch);
          }}
          isInteractiveOp={isInteractiveOp}
          asset={asset}
          profile={profile}
          saveMode={saveMode}
          onSaveModeChange={setSaveMode}
          saveName={saveName}
          onSaveNameChange={setSaveName}
          savePlaceholder={`${filename}-edited`}
          saving={saving}
          optimization={kind === 'image' ? optimization : null}
          onOptimizationChange={setOptimization}
          previewBackground={previewBackground}
          onPreviewBackgroundChange={setPreviewBackground}
          outputSummary={kind === 'image' && optimization.enabled ? `${saveMode === 'overwrite' ? 'Replace original' : 'Save copy'} as ${optimization.format.toUpperCase()} · ${compare === 'result' && !pendingId && !canvasLoading ? `${natural.w} × ${natural.h} px · ` : ''}${optimization.preserveTransparency ? 'keep remaining transparency' : 'flatten background'}` : null}
          canSave={!saving && !!saveTransform && !pendingId && optimizationValid}
          pendingHint={pendingOp ? `Confirm the ${pendingLabel} to enable saving.` : null}
          onSave={handleSave}
        />
      </div>
    </div>
  );
}
