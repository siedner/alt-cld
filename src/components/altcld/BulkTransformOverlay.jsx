import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  X, Copy, Check, Download, Loader2, ImageOff, Wand2, AlertTriangle,
  Maximize2, ChevronLeft, ChevronRight, Square, Replace, Scale,
} from 'lucide-react';
import TransformInput from './TransformInput';
import BulkTransformReview from './BulkTransformReview';
import { buildTransformedUrl } from '@/lib/transform';
import { validateTransform } from '@/lib/transformSuggest';
import { aspectRatio, cld, formatBytes } from '@/lib/cloudinaryApi';
import { assetFolder } from '@/lib/cloudinaryFolders';
import { assetFileName, assetKey, copyToClipboard } from '@/lib/assetUtils';
import {
  COMPOSE_PREVIEW_SUFFIX,
  defaultOutputFormat,
  formatSizeDelta,
  isOverwriteEligible,
  isPreviewCapped,
  normalizeFormat,
  planStoredTransform,
} from '@/lib/bulkTransform';
import { fetchTransformInfo, fetchTransformInfoBatch, getCachedTransformInfo } from '@/lib/transformInfo';
import { useToast } from '@/components/ui/use-toast';

const PREVIEW_CAP = 24;

const urlParts = (asset, profile) => ({
  cloud_name: profile.cloud_name,
  public_id: asset.public_id,
  resource_type: asset.resource_type || 'image',
  format: asset.format,
  version: asset.version,
});

// Cloudinary-safe download filename (server sets it via fl_attachment:<name>).
const downloadName = (asset) => (asset.public_id.split('/').pop() || 'image').replace(/[^a-zA-Z0-9_-]/g, '_');

function StageImage({ src, alt, checkerboard, onState }) {
  const [state, setState] = useState('loading');

  useEffect(() => {
    setState('loading');
    onState?.(src, 'loading', null);
  }, [src, onState]);

  return (
    <div className={`relative w-full h-full flex items-center justify-center overflow-hidden ${checkerboard ? 'cd-checker' : 'bg-sunken'}`}>
      {state === 'error' ? (
        <div className="flex flex-col items-center justify-center gap-1.5 px-3 text-center text-danger">
          <ImageOff className="w-5 h-5" aria-hidden="true" />
          <span className="text-2xs">Transformation failed</span>
        </div>
      ) : (
        <img
          key={src}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            const dims = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight };
            setState('ok');
            onState?.(src, 'ok', dims);
          }}
          onError={() => {
            setState('error');
            onState?.(src, 'error', null);
          }}
          className={`w-full h-full object-contain transition-opacity duration-200 ${state === 'ok' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {state === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="w-4 h-4 animate-spin text-brand" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

function PreviewCell({
  asset,
  profile,
  applied,
  compare,
  checkerboard,
  included,
  measuredInfo,
  onToggle,
  onInspect,
  onState,
}) {
  const key = assetKey(asset);
  const filename = assetFileName(asset);
  const parts = useMemo(() => urlParts(asset, profile), [asset, profile]);
  const originalSrc = useMemo(() => buildTransformedUrl(parts, COMPOSE_PREVIEW_SUFFIX), [parts]);
  const transformedChain = applied ? `${applied}/${COMPOSE_PREVIEW_SUFFIX}` : COMPOSE_PREVIEW_SUFFIX;
  const transformedSrc = useMemo(() => buildTransformedUrl(parts, transformedChain), [parts, transformedChain]);

  const [meta, setMeta] = useState({ status: 'loading', dims: null });
  const handleTransformedState = useCallback((src, status, dims) => {
    if (src !== transformedSrc) return;
    setMeta({ status, dims });
    onState(key, src, status, dims);
  }, [key, transformedSrc, onState]);

  const isSplit = compare === 'split' && Boolean(applied);
  const showingOriginal = compare === 'original' || !applied;
  const origDims = asset.width && asset.height ? `${asset.width}×${asset.height}` : null;
  const infoData = measuredInfo?.status === 'ok' ? measuredInfo.data : null;
  const dimsBadge = (() => {
    if (showingOriginal) return origDims;
    if (infoData?.width && infoData?.height) return `${infoData.width}×${infoData.height}`;
    if (meta.status !== 'ok' || !meta.dims) return null;
    if (isPreviewCapped(meta.dims)) {
      const ratio = aspectRatio(meta.dims.w, meta.dims.h);
      return ratio ? `${ratio} · preview` : 'preview';
    }
    return `${meta.dims.w}×${meta.dims.h}`;
  })();
  const sizeDelta = !showingOriginal && infoData && Number.isFinite(infoData.bytes)
    ? formatSizeDelta(asset.bytes, infoData.bytes)
    : null;

  const eligible = isOverwriteEligible(asset);

  return (
    <div
      className={`group relative rounded-xl overflow-hidden border transition-colors flex flex-col ${
        !included
          ? 'border-line bg-background opacity-50'
          : !showingOriginal && meta.status === 'error'
            ? 'border-danger/45 bg-card'
            : 'border-line bg-card hover:border-line-strong'
      }`}
    >
      <div className={`relative ${isSplit ? 'aspect-[2/1] grid grid-cols-2 divide-x divide-line' : 'aspect-square'}`}>
        {isSplit ? (
          <>
            <div className="relative h-full min-w-0">
              <StageImage src={originalSrc} alt={`${filename} original`} checkerboard={checkerboard} />
              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-2xs font-medium text-white pointer-events-none">
                Before
              </span>
            </div>
            <div className="relative h-full min-w-0">
              <StageImage src={transformedSrc} alt={`${filename} transformed`} checkerboard={checkerboard} onState={handleTransformedState} />
              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-brand-fill text-2xs font-medium text-on-brand pointer-events-none">
                After
              </span>
            </div>
          </>
        ) : (
          <StageImage
            src={showingOriginal ? originalSrc : transformedSrc}
            alt={filename}
            checkerboard={checkerboard}
            onState={showingOriginal ? undefined : handleTransformedState}
          />
        )}

        {/* Click target to zoom */}
        <button
          type="button"
          onClick={() => onInspect(asset)}
          aria-label={`Inspect ${filename}`}
          className="absolute inset-0 z-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
        />

        {/* Include/exclude toggle */}
        <div
          className="absolute top-2 left-2 z-10"
          onClick={(e) => e.stopPropagation()}
        >
          <Checkbox
            checked={included}
            onCheckedChange={() => onToggle(key)}
            aria-label={included ? `Exclude ${filename} from batch` : `Include ${filename} in batch`}
            className="w-5 h-5 rounded-md bg-black/65 backdrop-blur-sm border-white/35 data-[state=checked]:bg-brand-fill data-[state=checked]:text-on-brand data-[state=checked]:border-brand"
          />
        </div>

        {/* Dimensions & zoom */}
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1 pointer-events-none">
          {dimsBadge && (
            <span
              title={!showingOriginal && !infoData?.width && isPreviewCapped(meta.dims) ? 'Preview is scaled to 600px wide for speed' : undefined}
              className="px-1.5 py-0.5 rounded bg-black/65 backdrop-blur-sm text-2xs tabular-nums text-white"
            >
              {dimsBadge}
            </span>
          )}
          <span className="cd-hover-reveal w-6 h-6 rounded-md bg-black/65 backdrop-blur-sm border border-white/10 flex items-center justify-center text-white/85">
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
          </span>
        </div>
      </div>

      <div className="px-2.5 py-2 border-t border-line flex items-center justify-between gap-2 min-w-0">
        <span className="text-xs font-medium text-foreground truncate" title={asset.public_id}>
          {filename}
        </span>
        <span className="text-2xs uppercase text-subtle shrink-0 tabular-nums inline-flex items-center gap-1">
          {!eligible ? `${asset.type} · ` : ''}
          {!showingOriginal && infoData && Number.isFinite(infoData.bytes) ? (
            <>
              <span className="text-foreground normal-case">{formatBytes(infoData.bytes)}</span>
              {sizeDelta && (
                <span className={sizeDelta.diff < 0 ? 'text-success' : sizeDelta.diff > 0 ? 'text-warning' : 'text-muted-foreground'}>
                  {sizeDelta.label}
                </span>
              )}
            </>
          ) : (
            <>
              {asset.format || '—'} · {formatBytes(asset.bytes)}
            </>
          )}
        </span>
      </div>
    </div>
  );
}

function CompareLightbox({ asset, profile, previewChain, checkerboard, included, onToggle, onPrev, onNext, hasPrev, hasNext, onClose }) {
  const filename = assetFileName(asset);
  const parts = useMemo(() => urlParts(asset, profile), [asset, profile]);
  const originalSrc = useMemo(() => buildTransformedUrl(parts, 'w_1400,c_limit'), [parts]);
  const nextSrc = useMemo(
    () => buildTransformedUrl(parts, previewChain ? `${previewChain}/w_1400,c_limit` : 'w_1400,c_limit'),
    [parts, previewChain],
  );
  const [nextDims, setNextDims] = useState(null);
  const [nextStatus, setNextStatus] = useState('loading');
  const [exactInfo, setExactInfo] = useState(null);

  useEffect(() => {
    setNextDims(null);
    setNextStatus('loading');
  }, [nextSrc]);

  useEffect(() => {
    if (!previewChain) {
      setExactInfo(null);
      return undefined;
    }
    const cached = getCachedTransformInfo(parts, previewChain);
    if (cached !== undefined) {
      setExactInfo(cached);
      return undefined;
    }
    setExactInfo(null);
    let cancelled = false;
    fetchTransformInfo(parts, previewChain).then((data) => {
      if (!cancelled) setExactInfo(data);
    });
    return () => { cancelled = true; };
  }, [parts, previewChain]);

  const exactDelta = exactInfo && Number.isFinite(exactInfo.bytes)
    ? formatSizeDelta(asset.bytes, exactInfo.bytes)
    : null;
  const origDimsLabel = asset.width && asset.height ? `${asset.width}×${asset.height}` : null;
  const nextDimsLabel = exactInfo?.width && exactInfo?.height
    ? `${exactInfo.width}×${exactInfo.height}`
    : (nextStatus === 'ok' && nextDims
      ? (nextDims.w >= 1400 ? `${aspectRatio(nextDims.w, nextDims.h) || 'preview'} (≤1400px)` : `${nextDims.w}×${nextDims.h}`)
      : null);

  return (
    <div
      role="dialog"
      aria-label={`Inspect ${filename}`}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col p-4 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-3 mb-3 text-foreground"
      >
        <div className="min-w-0">
          <p className="text-base font-semibold truncate">{filename}</p>
          <p className="text-xs text-muted-foreground truncate tabular-nums">
            {origDimsLabel || '—'}
            {previewChain && nextDimsLabel ? ` → ${nextDimsLabel}` : ''}
            {' · '}
            {(normalizeFormat(asset.format) || asset.format || '').toUpperCase()}
            {previewChain && exactInfo?.format && normalizeFormat(exactInfo.format) !== normalizeFormat(asset.format)
              ? ` → ${normalizeFormat(exactInfo.format).toUpperCase()}`
              : ''}
            {' · '}
            {formatBytes(asset.bytes)}
            {previewChain && exactInfo && Number.isFinite(exactInfo.bytes) ? (
              <>
                {' → '}
                {formatBytes(exactInfo.bytes)}
                {exactDelta ? ` (${exactDelta.label}${exactDelta.diff < 0 ? `, saves ${formatBytes(Math.abs(exactDelta.diff))}` : ''})` : ''}
              </>
            ) : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-fill-strong border border-line text-xs cursor-pointer">
            <Checkbox
              checked={included}
              onCheckedChange={() => onToggle(assetKey(asset))}
              className="border-line-strong data-[state=checked]:bg-brand-fill data-[state=checked]:text-on-brand data-[state=checked]:border-brand"
            />
            Include in batch
          </label>
          <Button type="button" variant="ghost" size="icon" onClick={onPrev} disabled={!hasPrev} aria-label="Previous image" className="h-8 w-8 text-foreground hover:text-foreground hover:bg-fill-strong disabled:opacity-30">
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" onClick={onNext} disabled={!hasNext} aria-label="Next image" className="h-8 w-8 text-foreground hover:text-foreground hover:bg-fill-strong disabled:opacity-30">
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close inspector" className="h-8 w-8 text-foreground hover:text-foreground hover:bg-fill-strong">
            <X className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex-1 min-h-0 grid gap-4 ${previewChain ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}
      >
        <div className={`relative rounded-xl border border-line overflow-hidden flex items-center justify-center ${checkerboard ? 'cd-checker' : 'bg-sunken'}`}>
          <img src={originalSrc} alt={`${filename} original`} className="max-w-full max-h-full object-contain" />
          <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-black/70 text-2xs font-medium text-white tabular-nums">
            Original{origDimsLabel ? ` · ${origDimsLabel}` : ''} · {formatBytes(asset.bytes)}
          </span>
        </div>
        {previewChain && (
          <div className={`relative rounded-xl border border-brand/35 overflow-hidden flex items-center justify-center ${checkerboard ? 'cd-checker' : 'bg-sunken'}`}>
            {nextStatus === 'error' ? (
              <div className="flex flex-col items-center gap-2 text-danger">
                <ImageOff className="w-7 h-7" aria-hidden="true" />
                <span className="text-sm">Cloudinary rejected this transformation</span>
              </div>
            ) : (
              <img
                key={nextSrc}
                src={nextSrc}
                alt={`${filename} transformed`}
                onLoad={(e) => {
                  setNextDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
                  setNextStatus('ok');
                }}
                onError={() => setNextStatus('error')}
                className={`max-w-full max-h-full object-contain transition-opacity duration-200 ${nextStatus === 'ok' ? 'opacity-100' : 'opacity-0'}`}
              />
            )}
            {nextStatus === 'loading' && (
              <div className="absolute inset-0 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-brand" aria-hidden="true" />
              </div>
            )}
            <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-brand-fill text-2xs font-medium text-on-brand tabular-nums">
              Transformed
              {nextDimsLabel ? ` · ${nextDimsLabel}` : ''}
              {exactInfo && Number.isFinite(exactInfo.bytes) ? ` · ${formatBytes(exactInfo.bytes)}${exactDelta ? ` (${exactDelta.label})` : ''}` : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

const STEPS = [
  { id: 'compose', label: '1. Transform' },
  { id: 'review', label: '2. Review' },
  { id: 'apply', label: '3. Overwrite' },
];

// Bulk Transform — compose one Cloudinary transformation with inline
// autocomplete, preview/compare across selected images, copy URLs or download,
// or proceed into a dedicated two-step review flow to overwrite originals.
export default function BulkTransformOverlay({
  assets,
  profile,
  excludedCount = 0,
  onAssetSaved,
  onCompleted,
  onClose,
}) {
  const { toast } = useToast();
  // Snapshot initial assets so mid-batch updates pushed to Dashboard never
  // mutate the overlay's originals or trigger double-transformed previews.
  const [sourceAssets, setSourceAssets] = useState(() => assets);
  const [phase, setPhase] = useState('compose'); // compose | review | applying | done
  const [transform, setTransform] = useState('');
  const [applied, setApplied] = useState('');
  const [compare, setCompare] = useState('result'); // result | split | original
  const [checkerboard, setCheckerboard] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PREVIEW_CAP);
  const [excludedIds, setExcludedIds] = useState(() => new Set());
  const [outputFormat, setOutputFormat] = useState('original');
  const [inspectKey, setInspectKey] = useState(null);

  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(null); // {done, total} | null
  const [cellState, setCellState] = useState({});
  const [composeInfo, setComposeInfo] = useState({}); // key -> { chain, status, data }
  const [measuringCompose, setMeasuringCompose] = useState(false);
  const measureAbortRef = useRef(null);
  const [runItems, setRunItems] = useState([]);
  const [stopping, setStopping] = useState(false);

  const downloadRef = useRef(false);
  const cancelRunRef = useRef(false);
  const savedAnyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      downloadRef.current = false;
      cancelRunRef.current = true;
      measureAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    measureAbortRef.current?.abort();
    setMeasuringCompose(false);
  }, [applied, phase]);

  // Warn before closing/reloading the browser tab while an overwrite batch is running.
  useEffect(() => {
    if (phase !== 'applying') return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [phase]);

  const finishAndClose = useCallback(() => {
    if (phase === 'applying') return;
    if (savedAnyRef.current) onCompleted?.();
    onClose();
  }, [phase, onCompleted, onClose]);

  const validity = useMemo(() => validateTransform(transform), [transform]);
  const dirty = transform.trim() !== applied;
  const plan = useMemo(() => planStoredTransform(applied, outputFormat), [applied, outputFormat]);

  const includedAssets = useMemo(
    () => sourceAssets.filter((a) => !excludedIds.has(assetKey(a))),
    [sourceAssets, excludedIds],
  );
  const eligibleAssets = useMemo(() => sourceAssets.filter(isOverwriteEligible), [sourceAssets]);
  const ineligibleAssets = useMemo(() => sourceAssets.filter((a) => !isOverwriteEligible(a)), [sourceAssets]);
  const includedEligible = useMemo(
    () => eligibleAssets.filter((a) => !excludedIds.has(assetKey(a))),
    [eligibleAssets, excludedIds],
  );

  const reportState = useCallback((id, src, status, dims) => {
    setCellState((prev) => {
      const curr = prev[id];
      if (curr && curr.src === src && curr.status === status) return prev;
      return { ...prev, [id]: { src, status, dims } };
    });
  }, []);

  // Auto-apply 600ms after the last keystroke when syntax is valid.
  useEffect(() => {
    if (phase !== 'compose') return undefined;
    const t = transform.trim();
    if (validateTransform(t).level === 'error') return undefined;
    const id = setTimeout(() => setApplied(t), 600);
    return () => clearTimeout(id);
  }, [transform, phase]);

  const applyNow = () => {
    const t = transform.trim();
    if (validateTransform(t).level === 'error') {
      toast({ title: 'Invalid transformation', description: validity.message, variant: 'destructive' });
      return;
    }
    setApplied(t);
  };

  const toggleAsset = useCallback((key) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const excludeKeys = useCallback((keys) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => next.add(k));
      return next;
    });
  }, []);

  const restoreAll = useCallback(() => setExcludedIds(new Set()), []);

  const inspectPool = phase === 'review' ? eligibleAssets : sourceAssets;
  const inspectIndex = inspectKey ? inspectPool.findIndex((a) => assetKey(a) === inspectKey) : -1;
  const inspectingAsset = inspectIndex >= 0 ? inspectPool[inspectIndex] : null;

  // Keyboard navigation for lightbox and Escape layering.
  useEffect(() => {
    const onKey = (e) => {
      if (inspectKey) {
        if (e.key === 'Escape') { e.preventDefault(); setInspectKey(null); }
        else if (e.key === 'ArrowLeft' && inspectIndex > 0) { e.preventDefault(); setInspectKey(assetKey(inspectPool[inspectIndex - 1])); }
        else if (e.key === 'ArrowRight' && inspectIndex < inspectPool.length - 1) { e.preventDefault(); setInspectKey(assetKey(inspectPool[inspectIndex + 1])); }
        return;
      }
      if (e.key === 'Escape') {
        if (phase === 'review') { setPhase('compose'); return; }
        if (phase === 'compose' || phase === 'done') finishAndClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectKey, inspectIndex, inspectPool, phase, finishAndClose]);

  const allUrls = useMemo(
    () => (applied ? includedAssets.map((a) => buildTransformedUrl(urlParts(a, profile), applied)) : []),
    [includedAssets, profile, applied],
  );

  const copyUrls = async () => {
    if (!allUrls.length) return;
    const ok = await copyToClipboard(allUrls.join('\n'));
    if (!ok) {
      toast({ title: 'Copy failed', description: 'Clipboard is unavailable.', variant: 'destructive' });
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadAll = async () => {
    if (!applied || downloading || !includedAssets.length) return;
    const targets = [...includedAssets];
    if (targets.length > 15) {
      toast({
        title: `Downloading ${targets.length} files`,
        description: 'Your browser may ask permission for multiple downloads.',
      });
    }
    downloadRef.current = true;
    setDownloading({ done: 0, total: targets.length });
    let done = 0;
    for (let i = 0; i < targets.length; i += 1) {
      if (!downloadRef.current) break;
      const a = targets[i];
      const url = buildTransformedUrl(urlParts(a, profile), `${applied}/fl_attachment:${downloadName(a)}`);
      const link = document.createElement('a');
      link.href = url;
      link.download = downloadName(a);
      document.body.appendChild(link);
      link.click();
      link.remove();
      done = i + 1;
      setDownloading({ done, total: targets.length });
      await new Promise((r) => setTimeout(r, 350));
    }
    if (mountedRef.current) setDownloading(null);
    if (downloadRef.current) toast({ title: `Started ${done} download${done === 1 ? '' : 's'}` });
  };

  const enterReview = () => {
    const t = transform.trim();
    if (!t || validateTransform(t).level === 'error') return;
    if (t !== applied) setApplied(t);
    setOutputFormat(defaultOutputFormat(t));
    setInspectKey(null);
    setPhase('review');
  };

  const runOverwrite = async () => {
    if (!plan.canApply || !includedEligible.length) return;
    const targets = [...includedEligible];
    const initialItems = targets.map((asset) => ({ asset, status: 'queued', result: null, error: null }));
    cancelRunRef.current = false;
    setStopping(false);
    setRunItems(initialItems);
    setPhase('applying');

    let succeededCount = 0;
    let failedCount = 0;
    let cancelledCount = 0;

    for (let i = 0; i < targets.length; i += 1) {
      if (cancelRunRef.current) {
        cancelledCount = targets.length - i;
        if (mountedRef.current) {
          setRunItems((prev) => prev.map((item, idx) => (idx >= i ? { ...item, status: 'cancelled' } : item)));
        }
        break;
      }

      const asset = targets[i];
      if (mountedRef.current) {
        setRunItems((prev) => prev.map((item, idx) => (idx === i ? { ...item, status: 'running' } : item)));
      }

      try {
        const result = await cld('applyTransform', profile.id, {
          source_public_id: asset.public_id,
          public_id: asset.public_id,
          folder: profile.folder_mode === 'dynamic' ? assetFolder(asset) : undefined,
          transformation: plan.storedTransform,
          output_format: plan.outputFormat,
          overwrite: true,
          resource_type: 'image',
        });
        succeededCount += 1;
        savedAnyRef.current = true;
        onAssetSaved?.(result);
        if (mountedRef.current) {
          setRunItems((prev) => prev.map((item, idx) => (idx === i ? { ...item, status: 'done', result } : item)));
        }
      } catch (error) {
        failedCount += 1;
        const message = error?.message || 'Overwrite failed.';
        if (mountedRef.current) {
          setRunItems((prev) => prev.map((item, idx) => (idx === i ? { ...item, status: 'error', error: message } : item)));
        }
      }
    }

    if (!mountedRef.current) return;
    setStopping(false);
    setPhase('done');
    if (succeededCount > 0 && failedCount === 0 && cancelledCount === 0) {
      toast({
        title: `Overwrote ${succeededCount} asset${succeededCount === 1 ? '' : 's'}`,
        description: `Updated in ${profile.cloud_name} with CDN invalidation.`,
      });
    } else if (failedCount > 0) {
      toast({
        title: `Overwrite finished with ${failedCount} failure${failedCount === 1 ? '' : 's'}`,
        description: `${succeededCount} updated${cancelledCount ? `, ${cancelledCount} cancelled` : ''}.`,
        variant: 'destructive',
      });
    }
  };

  const retryRemaining = (remainingKeys) => {
    const keepSet = new Set(remainingKeys);
    // Drop already-overwritten assets so retrying can never transform them twice.
    setSourceAssets((prev) => prev.filter((asset) => keepSet.has(assetKey(asset))));
    setExcludedIds(new Set());
    setRunItems([]);
    setPhase('review');
  };

  const shown = sourceAssets.slice(0, visibleCount);
  const hidden = Math.max(0, sourceAssets.length - shown.length);

  const measureShownSizes = async () => {
    if (!applied || measuringCompose || !shown.length) return;
    measureAbortRef.current?.abort();
    const controller = new AbortController();
    measureAbortRef.current = controller;
    setMeasuringCompose(true);
    const chain = applied;
    const entries = shown.map((a) => ({ key: assetKey(a), parts: urlParts(a, profile), chain }));
    await fetchTransformInfoBatch(entries, {
      concurrency: 4,
      signal: controller.signal,
      onUpdate: (key, entryChain, state) => {
        if (!mountedRef.current) return;
        setComposeInfo((prev) => ({ ...prev, [key]: { chain: entryChain, ...state } }));
      },
    });
    if (mountedRef.current && measureAbortRef.current === controller) setMeasuringCompose(false);
  };

  const composeSizeTotals = useMemo(() => {
    if (!applied) return null;
    let count = 0;
    let before = 0;
    let after = 0;
    for (const a of shown) {
      if (excludedIds.has(assetKey(a))) continue;
      const entry = composeInfo[assetKey(a)];
      if (entry?.chain === applied && entry.status === 'ok' && entry.data && Number.isFinite(entry.data.bytes) && Number.isFinite(Number(a.bytes))) {
        count += 1;
        before += Number(a.bytes);
        after += entry.data.bytes;
      }
    }
    if (!count) return null;
    return { count, before, after, delta: formatSizeDelta(before, after) };
  }, [applied, shown, excludedIds, composeInfo]);
  const failedShownKeys = useMemo(() => {
    if (!applied || compare === 'original') return [];
    return shown
      .filter((a) => {
        const key = assetKey(a);
        const expectedSrc = buildTransformedUrl(urlParts(a, profile), `${applied}/${COMPOSE_PREVIEW_SUFFIX}`);
        return cellState[key]?.src === expectedSrc && cellState[key]?.status === 'error';
      })
      .map(assetKey);
  }, [shown, applied, compare, profile, cellState]);

  const activeStepId = phase === 'compose' ? 'compose' : phase === 'review' ? 'review' : 'apply';
  const canOpenReview = Boolean(transform.trim())
    && validity.level !== 'error'
    && includedEligible.length > 0
    && !downloading;
  const lightboxChain = phase === 'review'
    ? (plan.effectiveDisplayChain || '')
    : applied;

  return (
    <div role="dialog" aria-label="Bulk transform" className="fixed inset-0 z-50 flex flex-col bg-sunken">
      {/* Header */}
      <div className="flex items-center gap-3 max-sm:gap-1.5 px-4 max-sm:px-3 h-[54px] border-b border-line bg-sunken shrink-0">
        <div className="w-8 h-8 max-sm:hidden rounded-lg bg-brand/15 border border-brand/25 flex items-center justify-center shrink-0">
          <Wand2 className="w-4 h-4 text-brand" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground leading-tight whitespace-nowrap">Bulk transform</h2>
          <p className="text-2xs text-subtle tabular-nums mt-0.5 leading-tight truncate">
            {includedAssets.length} of {sourceAssets.length} image{sourceAssets.length === 1 ? '' : 's'}
            {excludedCount > 0 ? ` · ${excludedCount} non-image skipped` : ''}
          </p>
        </div>

        {/* Stepper */}
        <nav aria-label="Bulk transform steps" className="hidden md:flex items-center gap-1 ml-4 text-xs">
          {STEPS.map((step, index) => {
            const stepIndex = STEPS.findIndex((s) => s.id === activeStepId);
            const isCurrent = step.id === activeStepId;
            const isDone = index < stepIndex || (phase === 'done' && step.id === 'apply');
            return (
              <React.Fragment key={step.id}>
                {index > 0 && <ChevronRight className="w-3.5 h-3.5 text-subtle/50" aria-hidden="true" />}
                <span
                  className={`px-2 py-0.5 rounded-md font-medium ${
                    isCurrent
                      ? 'bg-fill-strong text-foreground'
                      : isDone
                        ? 'text-success'
                        : 'text-subtle'
                  }`}
                >
                  {step.label}
                </span>
              </React.Fragment>
            );
          })}
        </nav>

        <div className="flex-1" />

        {phase === 'compose' && (
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={copyUrls}
              disabled={!applied || dirty || includedAssets.length === 0}
              className="h-8 text-sm text-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 shrink-0 disabled:opacity-35"
            >
              {copied ? <Check className="cd-pop w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
              <span className="hidden sm:inline">{copied ? 'Copied!' : 'Copy URLs'}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={downloadAll}
              disabled={!applied || dirty || !!downloading || includedAssets.length === 0}
              className="h-8 text-sm text-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 shrink-0 disabled:opacity-35 tabular-nums"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Download className="w-3.5 h-3.5" aria-hidden="true" />}
              <span className="hidden sm:inline">{downloading ? `${downloading.done}/${downloading.total}` : 'Download all'}</span>
            </Button>
            <Button
              type="button"
              onClick={enterReview}
              disabled={!canOpenReview}
              title={includedEligible.length === 0 ? 'No upload-type images included' : 'Review before overwriting original assets'}
              className="h-8 text-sm font-semibold gap-1.5 shrink-0 disabled:opacity-35"
            >
              <Replace className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="max-sm:hidden">Review &amp; overwrite</span>
              <span className="sm:hidden">Review</span>
            </Button>
          </>
        )}

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={finishAndClose}
          disabled={phase === 'applying'}
          title={phase === 'applying' ? 'Wait for current overwrite to finish' : 'Close (Esc)'}
          aria-label="Close bulk transform"
          className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-fill-strong shrink-0 disabled:opacity-30"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      {phase === 'compose' ? (
        <>
          {/* Composer */}
          <div className="px-5 py-3 border-b border-line bg-sunken/60 shrink-0">
            <TransformInput
              value={transform}
              onChange={setTransform}
              onSubmit={applyNow}
              autoFocus
              placeholder="Type a transformation — e.g. c_fill,g_auto,w_800/e_grayscale"
              rightSlot={(
                <div className="flex items-center gap-2 shrink-0">
                  {transform.trim() && (
                    <span className={`text-2xs font-medium ${
                      validity.level === 'error' ? 'text-danger' : dirty ? 'text-warning' : 'text-success'
                    }`}>
                      {validity.level === 'error' ? 'invalid' : dirty ? 'pending…' : 'applied'}
                    </span>
                  )}
                  <Button
                    type="button"
                    onClick={applyNow}
                    disabled={!dirty || validity.level === 'error'}
                    className="h-10 font-semibold disabled:opacity-40"
                  >
                    Apply
                  </Button>
                </div>
              )}
            />
          </div>

          {/* Preview grid */}
          <div className="flex-1 min-h-0 overflow-y-auto cd-scroll p-6 max-sm:p-3">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {applied ? (
                  <div role="group" aria-label="Preview mode" className="flex rounded-lg bg-fill-strong p-0.5 text-xs">
                    {[
                      { id: 'result', label: 'Transformed' },
                      { id: 'split', label: 'Split' },
                      { id: 'original', label: 'Original' },
                    ].map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={compare === mode.id}
                        onClick={() => setCompare(mode.id)}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                          compare === mode.id ? 'bg-control text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-subtle">
                    Showing originals — pick a preset, type a transformation, or click the box to browse parameters.
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => setCheckerboard((v) => !v)}
                  aria-pressed={checkerboard}
                  title="Toggle transparency checkerboard"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                    checkerboard
                      ? 'border-brand/50 bg-brand/10 text-foreground'
                      : 'border-line text-muted-foreground hover:text-foreground hover:bg-fill'
                  }`}
                >
                  <Square className="w-3 h-3" aria-hidden="true" /> Transparency
                </button>

                {applied && (
                  <button
                    type="button"
                    onClick={measureShownSizes}
                    disabled={measuringCompose || dirty}
                    title="Fetch exact output resolution and file size for shown previews"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-line text-muted-foreground hover:text-foreground hover:bg-fill disabled:opacity-50 transition-colors"
                  >
                    {measuringCompose
                      ? <Loader2 className="w-3 h-3 animate-spin text-brand" aria-hidden="true" />
                      : <Scale className="w-3 h-3" aria-hidden="true" />}
                    {measuringCompose ? 'Measuring…' : 'Check sizes'}
                  </button>
                )}

                {composeSizeTotals && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-card border border-line text-2xs tabular-nums text-foreground">
                    {formatBytes(composeSizeTotals.before)} → {formatBytes(composeSizeTotals.after)}
                    {composeSizeTotals.delta && (
                      <span className={composeSizeTotals.delta.diff < 0 ? 'text-success' : composeSizeTotals.delta.diff > 0 ? 'text-warning' : 'text-muted-foreground'}>
                        {composeSizeTotals.delta.label}
                      </span>
                    )}
                  </span>
                )}

                {excludedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={restoreAll}
                    className="text-xs text-brand hover:text-foreground transition-colors"
                  >
                    Restore {excludedIds.size} excluded
                  </button>
                )}
              </div>

              {failedShownKeys.length > 0 && (
                <div className="flex items-center gap-2 text-xs text-danger">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{failedShownKeys.length} of {shown.length} previews failed</span>
                  <button
                    type="button"
                    onClick={() => excludeKeys(failedShownKeys)}
                    className="underline underline-offset-2 hover:text-foreground transition-colors"
                  >
                    Exclude failed
                  </button>
                </div>
              )}
            </div>

            <div
              className="grid gap-3.5"
              style={{
                gridTemplateColumns: compare === 'split' && applied
                  ? 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))'
                  : 'repeat(auto-fill, minmax(min(190px, calc(50% - 0.5rem)), 1fr))',
              }}
            >
              {shown.map((a) => {
                const key = assetKey(a);
                return (
                  <PreviewCell
                    key={key}
                    asset={a}
                    profile={profile}
                    applied={applied}
                    compare={compare}
                    checkerboard={checkerboard}
                    included={!excludedIds.has(key)}
                    measuredInfo={composeInfo[key]?.chain === applied ? composeInfo[key] : null}
                    onToggle={toggleAsset}
                    onInspect={(asset) => setInspectKey(assetKey(asset))}
                    onState={reportState}
                  />
                );
              })}
            </div>

            {hidden > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setVisibleCount((c) => c + PREVIEW_CAP)}
                  className="bg-transparent border-line-strong text-foreground hover:bg-fill-strong"
                >
                  Show {Math.min(PREVIEW_CAP, hidden)} more ({hidden} hidden)
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setVisibleCount(sourceAssets.length)}
                  className="text-muted-foreground hover:text-foreground hover:bg-fill-strong"
                >
                  Show all {sourceAssets.length}
                </Button>
              </div>
            )}
          </div>
        </>
      ) : (
        <BulkTransformReview
          phase={phase}
          profile={profile}
          eligibleAssets={eligibleAssets}
          ineligibleAssets={ineligibleAssets}
          excludedIds={excludedIds}
          onToggleAsset={toggleAsset}
          onExcludeKeys={excludeKeys}
          onRestoreAll={restoreAll}
          outputFormat={outputFormat}
          onOutputFormatChange={setOutputFormat}
          plan={plan}
          checkerboard={checkerboard}
          onToggleCheckerboard={() => setCheckerboard((v) => !v)}
          onInspect={(asset) => setInspectKey(assetKey(asset))}
          onBack={() => setPhase('compose')}
          onConfirmOverwrite={runOverwrite}
          runItems={runItems}
          stopping={stopping}
          onStop={() => { cancelRunRef.current = true; setStopping(true); }}
          onRetryRemaining={retryRemaining}
          onDone={finishAndClose}
        />
      )}

      {inspectingAsset && (
        <CompareLightbox
          asset={inspectingAsset}
          profile={profile}
          previewChain={lightboxChain}
          checkerboard={checkerboard}
          included={!excludedIds.has(assetKey(inspectingAsset))}
          onToggle={toggleAsset}
          hasPrev={inspectIndex > 0}
          hasNext={inspectIndex < inspectPool.length - 1}
          onPrev={() => { if (inspectIndex > 0) setInspectKey(assetKey(inspectPool[inspectIndex - 1])); }}
          onNext={() => { if (inspectIndex < inspectPool.length - 1) setInspectKey(assetKey(inspectPool[inspectIndex + 1])); }}
          onClose={() => setInspectKey(null)}
        />
      )}
    </div>
  );
}
