import React, { useState, useEffect, useMemo, useCallback, useId } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, Grid2X2,
  ImageOff, Info, List, Loader2, Maximize2, RotateCcw, ShieldAlert, Square, StopCircle, XCircle,
} from 'lucide-react';
import { buildTransformedUrl } from '@/lib/transform';
import { aspectRatio, formatBytes } from '@/lib/cloudinaryApi';
import { assetFileName, assetKey, copyToClipboard } from '@/lib/assetUtils';
import {
  CONFIRM_PHRASE,
  OUTPUT_FORMAT_OPTIONS,
  REVIEW_PREVIEW_SUFFIX,
  formatSizeDelta,
  isPreviewCapped,
  normalizeFormat,
  targetFormatForAsset,
} from '@/lib/bulkTransform';
import { fetchTransformInfoBatch } from '@/lib/transformInfo';

const INITIAL_REVIEW_CAP = 36;

function assetUrlParts(asset, profile) {
  return {
    cloud_name: profile.cloud_name,
    public_id: asset.public_id,
    resource_type: asset.resource_type || 'image',
    format: asset.format,
    version: asset.version,
  };
}

function ReviewPreviewImage({ src, alt, checkerboard, eager, onStatus }) {
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    setStatus('loading');
    onStatus?.(src, 'loading', null);
  }, [src, onStatus]);

  return (
    <div className={`relative w-full h-full flex items-center justify-center overflow-hidden ${checkerboard ? 'cd-checker' : 'bg-sunken'}`}>
      {status === 'error' ? (
        <div className="flex flex-col items-center justify-center gap-1 px-2 text-center text-danger">
          <ImageOff className="w-4 h-4" aria-hidden="true" />
          <span className="text-2xs leading-tight">Failed</span>
        </div>
      ) : (
        <img
          key={src}
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={(e) => {
            const dims = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight };
            setStatus('ok');
            onStatus?.(src, 'ok', dims);
          }}
          onError={() => {
            setStatus('error');
            onStatus?.(src, 'error', null);
          }}
          className={`w-full h-full object-contain transition-opacity duration-200 ${status === 'ok' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

function FormatTransition({ fromFmt, toFmt }) {
  const from = (fromFmt || '?').toUpperCase();
  const to = (toFmt || fromFmt || '?').toUpperCase();
  const changed = fromFmt && toFmt && fromFmt !== toFmt;
  if (!changed) {
    return (
      <span className="px-1.5 py-0.5 rounded bg-fill border border-line text-2xs font-mono text-muted-foreground shrink-0">
        {from}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-warning/10 border border-warning/30 text-2xs font-mono text-warning shrink-0">
      {from}
      <ArrowRight className="w-2.5 h-2.5" aria-hidden="true" />
      {to}
    </span>
  );
}

function DeltaPill({ delta, beforeBytes, afterBytes }) {
  if (!delta) return null;
  const diffAbs = Number.isFinite(beforeBytes) && Number.isFinite(afterBytes)
    ? formatBytes(Math.abs(afterBytes - beforeBytes))
    : null;
  const title = diffAbs
    ? (delta.diff < 0 ? `Saves ${diffAbs}` : delta.diff > 0 ? `Adds ${diffAbs}` : 'Same file size')
    : undefined;
  const cls = delta.diff < 0
    ? 'bg-success/15 border-success/30 text-success'
    : delta.diff > 0
      ? 'bg-warning/15 border-warning/30 text-warning'
      : 'bg-fill border-line text-muted-foreground';
  return (
    <span title={title} className={`px-1.5 py-px rounded border text-2xs tabular-nums shrink-0 ${cls}`}>
      {delta.label}
    </span>
  );
}

function ReviewItem({
  asset,
  profile,
  plan,
  outputFormat,
  included,
  checkerboard,
  layout,
  eager,
  infoEntry,
  onToggle,
  onInspect,
  onPreviewStatus,
}) {
  const key = assetKey(asset);
  const name = assetFileName(asset);
  const parts = useMemo(() => assetUrlParts(asset, profile), [asset, profile]);
  const originalSrc = useMemo(() => buildTransformedUrl(parts, REVIEW_PREVIEW_SUFFIX), [parts]);
  const nextSrc = useMemo(() => buildTransformedUrl(parts, plan.reviewPreviewChain), [parts, plan.reviewPreviewChain]);

  const fromFmt = normalizeFormat(asset.format);
  const measured = infoEntry?.status === 'ok' ? infoEntry.data : null;
  const measuring = infoEntry?.status === 'loading';
  const toFmt = normalizeFormat(measured?.format) || targetFormatForAsset(asset, plan, outputFormat);
  const [afterMeta, setAfterMeta] = useState({ status: 'loading', dims: null });

  const handleAfterStatus = useCallback((src, status, dims) => {
    if (src !== nextSrc) return;
    setAfterMeta({ status, dims });
    onPreviewStatus(key, src, status, dims);
  }, [key, nextSrc, onPreviewStatus]);

  const capped = isPreviewCapped(afterMeta.dims);
  const origW = Number(asset.width) || 0;
  const origH = Number(asset.height) || 0;
  const origDims = origW && origH ? `${origW}×${origH}` : null;
  const origRatio = aspectRatio(origW, origH);

  const exactW = measured?.width || (!capped && afterMeta.status === 'ok' ? afterMeta.dims?.w : null);
  const exactH = measured?.height || (!capped && afterMeta.status === 'ok' ? afterMeta.dims?.h : null);
  const nextRatio = exactW && exactH
    ? aspectRatio(exactW, exactH)
    : (afterMeta.dims ? aspectRatio(afterMeta.dims.w, afterMeta.dims.h) : null);
  const dimsChanged = Boolean(origW && origH && exactW && exactH && (origW !== exactW || origH !== exactH));
  const ratioChanged = Boolean(origRatio && nextRatio && origRatio !== nextRatio);
  const nextDimsLabel = exactW && exactH
    ? `${exactW}×${exactH}`
    : (afterMeta.status === 'ok' && afterMeta.dims ? (nextRatio ? `~${nextRatio}` : 'preview') : null);

  const afterBytes = measured && Number.isFinite(measured.bytes) ? measured.bytes : null;
  const sizeDelta = afterBytes !== null ? formatSizeDelta(asset.bytes, afterBytes) : null;

  const statusBadge = afterMeta.status === 'error' ? (
    <span className="inline-flex items-center gap-1 text-2xs font-medium text-danger shrink-0">
      <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> Failed
    </span>
  ) : afterMeta.status === 'ok' ? (
    <span className="inline-flex items-center gap-1 text-2xs font-medium text-success shrink-0">
      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Ready
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-2xs text-subtle shrink-0">
      <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> Loading
    </span>
  );

  if (layout === 'list') {
    return (
      <div className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors ${
        !included
          ? 'border-line bg-background/60 opacity-55'
          : afterMeta.status === 'error'
            ? 'border-danger/40 bg-danger/5'
            : 'border-line bg-card'
      }`}>
        <Checkbox
          checked={included}
          onCheckedChange={() => onToggle(key)}
          aria-label={included ? `Exclude ${name}` : `Include ${name}`}
          className="border-line-strong data-[state=checked]:bg-brand-fill data-[state=checked]:text-on-brand data-[state=checked]:border-brand shrink-0"
        />
        <button
          type="button"
          onClick={() => onInspect(asset)}
          className="flex items-center gap-1.5 shrink-0 group"
          title="Compare full size"
          aria-label={`Compare ${name} full size`}
        >
          <div className="w-12 h-12 rounded-md overflow-hidden border border-line">
            <ReviewPreviewImage src={originalSrc} alt={`${name} original`} checkerboard={checkerboard} eager={eager} />
          </div>
          <ArrowRight className="w-3 h-3 text-subtle" aria-hidden="true" />
          <div className="w-12 h-12 rounded-md overflow-hidden border border-brand/30 group-hover:border-brand transition-colors">
            <ReviewPreviewImage src={nextSrc} alt={`${name} transformed`} checkerboard={checkerboard} eager={eager} onStatus={handleAfterStatus} />
          </div>
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground truncate" title={asset.public_id}>{name}</p>
          <p className="text-2xs text-subtle truncate tabular-nums flex items-center gap-1.5 flex-wrap">
            {asset.public_id !== name && <span>{asset.public_id} ·</span>}
            <span>
              {origDims || '—'}
              {nextDimsLabel ? (
                <span className={dimsChanged ? 'text-foreground' : 'text-subtle'}> → {nextDimsLabel}</span>
              ) : measuring ? ' → …' : ''}
              {ratioChanged ? ` (${nextRatio})` : ''}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              {formatBytes(asset.bytes)}
              {afterBytes !== null ? (
                <>
                  <span className="text-foreground"> → {formatBytes(afterBytes)}</span>
                  <DeltaPill delta={sizeDelta} beforeBytes={asset.bytes} afterBytes={afterBytes} />
                </>
              ) : measuring ? (
                <span className="inline-block h-2.5 w-12 rounded cd-skeleton align-middle ml-0.5" aria-label="Measuring output size" />
              ) : null}
            </span>
          </p>
        </div>
        <FormatTransition fromFmt={fromFmt} toFmt={toFmt} />
        <div className="w-16 flex justify-end">{statusBadge}</div>
        <button
          type="button"
          onClick={() => onInspect(asset)}
          title="Inspect full size"
          aria-label={`Inspect ${name}`}
          className="p-1.5 rounded-md text-subtle hover:text-foreground hover:bg-fill-strong transition-colors shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className={`rounded-xl border overflow-hidden transition-colors flex flex-col ${
      !included
        ? 'border-line bg-background/60 opacity-55'
        : afterMeta.status === 'error'
          ? 'border-danger/45 bg-danger/5'
          : 'border-line bg-card'
    }`}>
      <div className="flex items-center gap-2 px-2.5 py-2 border-b border-line">
        <Checkbox
          checked={included}
          onCheckedChange={() => onToggle(key)}
          aria-label={included ? `Exclude ${name}` : `Include ${name}`}
          className="border-line-strong data-[state=checked]:bg-brand-fill data-[state=checked]:text-on-brand data-[state=checked]:border-brand shrink-0"
        />
        <span className="text-xs font-medium text-foreground truncate flex-1 min-w-0" title={asset.public_id}>
          {name}
        </span>
        <FormatTransition fromFmt={fromFmt} toFmt={toFmt} />
        <button
          type="button"
          onClick={() => onInspect(asset)}
          title="Inspect full size"
          aria-label={`Inspect ${name}`}
          className="p-1 rounded-md text-subtle hover:text-foreground hover:bg-fill-strong transition-colors shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => onInspect(asset)}
        className="grid grid-cols-2 divide-x divide-line aspect-[2/1] text-left group cursor-zoom-in"
        aria-label={`Compare ${name} before and after`}
      >
        <div className="relative min-w-0 h-full">
          <ReviewPreviewImage src={originalSrc} alt={`${name} original`} checkerboard={checkerboard} eager={eager} />
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-2xs font-medium text-white pointer-events-none">
            Before
          </span>
        </div>
        <div className="relative min-w-0 h-full">
          <ReviewPreviewImage src={nextSrc} alt={`${name} transformed`} checkerboard={checkerboard} eager={eager} onStatus={handleAfterStatus} />
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-brand-fill text-2xs font-medium text-on-brand pointer-events-none">
            After
          </span>
        </div>
      </button>

      <div className="px-2.5 py-2 border-t border-line space-y-1 text-2xs tabular-nums">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="truncate text-subtle flex items-center gap-1 min-w-0">
            <span className="text-subtle font-sans text-2xs w-7 shrink-0">Res</span>
            <span className="truncate">
              {origDims || '—'}
              {nextDimsLabel ? (
                <span className={dimsChanged ? 'text-foreground' : 'text-subtle'}>
                  {' '}→ {nextDimsLabel}
                  {!dimsChanged && exactW && exactH ? ' (same)' : ratioChanged ? ` (${nextRatio})` : ''}
                </span>
              ) : measuring ? (
                <span className="inline-block h-2.5 w-14 rounded cd-skeleton align-middle ml-1" aria-label="Measuring output resolution" />
              ) : null}
            </span>
          </span>
          {statusBadge}
        </div>
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="truncate text-subtle flex items-center gap-1 min-w-0">
            <span className="text-subtle font-sans text-2xs w-7 shrink-0">Size</span>
            {afterMeta.status === 'error' ? (
              <span className="text-danger/80 font-sans text-2xs">unavailable</span>
            ) : (
              <span className="truncate inline-flex items-center gap-1">
                <span>{formatBytes(asset.bytes)}</span>
                {afterBytes !== null ? (
                  <>
                    <span className="text-foreground">→ {formatBytes(afterBytes)}</span>
                    <DeltaPill delta={sizeDelta} beforeBytes={asset.bytes} afterBytes={afterBytes} />
                  </>
                ) : measuring ? (
                  <span className="inline-block h-2.5 w-16 rounded cd-skeleton align-middle ml-0.5" aria-label="Measuring output size" />
                ) : infoEntry?.status === 'unavailable' ? (
                  <span className="text-subtle font-sans text-2xs">→ —</span>
                ) : null}
              </span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function BulkTransformReview({
  phase,
  profile,
  eligibleAssets,
  ineligibleAssets,
  excludedIds,
  onToggleAsset,
  onExcludeKeys,
  onRestoreAll,
  outputFormat,
  onOutputFormatChange,
  plan,
  checkerboard,
  onToggleCheckerboard,
  onInspect,
  onBack,
  onConfirmOverwrite,
  runItems,
  stopping,
  onStop,
  onRetryRemaining,
  onDone,
}) {
  const uid = useId();
  const [layout, setLayout] = useState('cards'); // cards | list
  const [showExcluded, setShowExcluded] = useState(false);
  const [visibleCap, setVisibleCap] = useState(INITIAL_REVIEW_CAP);
  const [previewMap, setPreviewMap] = useState({}); // key -> { src, status, dims }
  const [infoMap, setInfoMap] = useState({}); // key -> { chain, status, data }
  const [ackChecked, setAckChecked] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [copiedChain, setCopiedChain] = useState(false);

  const includedEligible = useMemo(
    () => eligibleAssets.filter((a) => !excludedIds.has(assetKey(a))),
    [eligibleAssets, excludedIds],
  );
  const excludedEligibleCount = eligibleAssets.length - includedEligible.length;
  const includedSignature = useMemo(
    () => includedEligible.map(assetKey).sort().join('|'),
    [includedEligible],
  );

  // Reset confirmation whenever the effective write plan or selection changes.
  useEffect(() => {
    setAckChecked(false);
    setConfirmText('');
  }, [phase, plan.effectiveDisplayChain, outputFormat, includedSignature]);

  const handlePreviewStatus = useCallback((key, src, status, dims) => {
    setPreviewMap((prev) => {
      const curr = prev[key];
      if (curr && curr.src === src && curr.status === status && curr.dims?.w === dims?.w && curr.dims?.h === dims?.h) {
        return prev;
      }
      return { ...prev, [key]: { src, status, dims } };
    });
  }, []);

  const displayedAssets = useMemo(() => {
    const base = showExcluded ? eligibleAssets : includedEligible;
    return base.slice(0, visibleCap);
  }, [showExcluded, eligibleAssets, includedEligible, visibleCap]);

  const totalDisplayedPool = showExcluded ? eligibleAssets.length : includedEligible.length;
  const remainingHidden = Math.max(0, totalDisplayedPool - displayedAssets.length);

  const renderedKeys = useMemo(
    () => new Set(displayedAssets.map(assetKey)),
    [displayedAssets],
  );

  // Measure exact output resolution and file size for displayed review items.
  useEffect(() => {
    if (phase !== 'review' || !plan.effectiveDisplayChain || !displayedAssets.length) return undefined;
    const controller = new AbortController();
    const chain = plan.effectiveDisplayChain;
    const entries = displayedAssets.map((asset) => ({
      key: assetKey(asset),
      parts: assetUrlParts(asset, profile),
      chain,
    }));
    fetchTransformInfoBatch(entries, {
      concurrency: 4,
      signal: controller.signal,
      onUpdate: (key, entryChain, state) => {
        setInfoMap((prev) => {
          const curr = prev[key];
          if (curr && curr.chain === entryChain && curr.status === state.status && curr.data === state.data) return prev;
          return { ...prev, [key]: { chain: entryChain, ...state } };
        });
      },
    });
    return () => controller.abort();
  }, [phase, plan.effectiveDisplayChain, displayedAssets, profile]);

  const previewStats = useMemo(() => {
    let ready = 0;
    let loading = 0;
    let unloaded = 0;
    const failedKeys = [];
    for (const asset of includedEligible) {
      const key = assetKey(asset);
      if (!renderedKeys.has(key)) {
        unloaded += 1;
        continue;
      }
      const expectedSrc = buildTransformedUrl(assetUrlParts(asset, profile), plan.reviewPreviewChain);
      const entry = previewMap[key];
      if (!entry || entry.src !== expectedSrc || entry.status === 'loading') {
        loading += 1;
      } else if (entry.status === 'ok') {
        ready += 1;
      } else if (entry.status === 'error') {
        failedKeys.push(key);
      }
    }
    return { ready, loading, failedKeys, unloaded };
  }, [includedEligible, renderedKeys, profile, plan.reviewPreviewChain, previewMap]);

  const sizeStats = useMemo(() => {
    let measuredCount = 0;
    let loadingCount = 0;
    let beforeBytes = 0;
    let afterBytes = 0;
    let largerCount = 0;
    let maxIncreasePct = 0;
    const chain = plan.effectiveDisplayChain;
    for (const asset of includedEligible) {
      const entry = infoMap[assetKey(asset)];
      if (!entry || entry.chain !== chain) {
        if (renderedKeys.has(assetKey(asset)) && chain) loadingCount += 1;
        continue;
      }
      if (entry.status === 'loading') {
        loadingCount += 1;
        continue;
      }
      if (entry.status === 'ok' && entry.data && Number.isFinite(entry.data.bytes) && Number.isFinite(Number(asset.bytes))) {
        const b = Number(asset.bytes);
        const a = entry.data.bytes;
        measuredCount += 1;
        beforeBytes += b;
        afterBytes += a;
        if (a > b && b > 0) {
          largerCount += 1;
          maxIncreasePct = Math.max(maxIncreasePct, Math.round(((a - b) / b) * 100));
        }
      }
    }
    const delta = measuredCount > 0 ? formatSizeDelta(beforeBytes, afterBytes) : null;
    return { measuredCount, loadingCount, beforeBytes, afterBytes, largerCount, maxIncreasePct, delta };
  }, [includedEligible, infoMap, plan.effectiveDisplayChain, renderedKeys]);

  const formatChangeStats = useMemo(() => {
    let count = 0;
    let sample = null;
    let jpegKeptCount = 0;
    for (const asset of includedEligible) {
      const from = normalizeFormat(asset.format);
      const to = targetFormatForAsset(asset, plan, outputFormat);
      if (from && to && from !== to) {
        count += 1;
        if (!sample) sample = `${from.toUpperCase()} → ${to.toUpperCase()}`;
      }
      if (to === 'jpg') jpegKeptCount += 1;
    }
    return { count, sample, jpegKeptCount };
  }, [includedEligible, plan, outputFormat]);

  const copyChain = async () => {
    if (!plan.effectiveDisplayChain) return;
    const ok = await copyToClipboard(plan.effectiveDisplayChain);
    if (!ok) return;
    setCopiedChain(true);
    setTimeout(() => setCopiedChain(false), 1600);
  };

  if (phase === 'applying' || phase === 'done') {
    const total = runItems.length;
    const succeeded = runItems.filter((item) => item.status === 'done');
    const failed = runItems.filter((item) => item.status === 'error');
    const cancelled = runItems.filter((item) => item.status === 'cancelled');
    const finishedCount = succeeded.length + failed.length + cancelled.length;
    const activeItem = runItems.find((item) => item.status === 'running');
    const pct = total ? Math.round((finishedCount / total) * 100) : 0;

    const totalBefore = succeeded.reduce((sum, item) => sum + (Number(item.asset.bytes) || 0), 0);
    const totalAfter = succeeded.reduce((sum, item) => sum + (Number(item.result?.bytes) || 0), 0);
    const totalDelta = formatSizeDelta(totalBefore, totalAfter);
    const remainingKeys = [...failed, ...cancelled].map((item) => assetKey(item.asset));

    return (
      <>
        <div className="flex-1 min-h-0 overflow-y-auto cd-scroll p-6">
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="rounded-xl border border-line bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-foreground">
                    {phase === 'applying'
                      ? (stopping ? 'Stopping after current asset…' : `Overwriting assets in ${profile.label}…`)
                      : failed.length === 0 && cancelled.length === 0
                        ? `Overwrote ${succeeded.length} asset${succeeded.length === 1 ? '' : 's'}`
                        : `Finished with ${succeeded.length} overwritten${failed.length ? `, ${failed.length} failed` : ''}${cancelled.length ? `, ${cancelled.length} cancelled` : ''}`}
                  </h3>
                  <p className="text-xs text-subtle mt-1 tabular-nums">
                    {phase === 'applying' && activeItem
                      ? `Processing ${assetFileName(activeItem.asset)} (${finishedCount + 1} of ${total})`
                      : `${finishedCount} of ${total} processed · ${profile.cloud_name}`}
                  </p>
                </div>
                <span className="text-sm tabular-nums text-foreground">{pct}%</span>
              </div>

              <div
                role="progressbar"
                aria-label="Bulk overwrite progress"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={finishedCount}
                className="h-2 rounded-full bg-fill-strong overflow-hidden"
              >
                <div
                  className="cd-meter-fill"
                  style={{
                    transform: `translateX(${pct - 100}%)`,
                    backgroundColor: failed.length > 0 && phase === 'done'
                      ? (succeeded.length > 0 ? 'rgb(var(--warning))' : 'rgb(var(--danger))')
                      : phase === 'done'
                        ? 'rgb(var(--success))'
                        : 'rgb(var(--brand))',
                  }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <div className="rounded-lg bg-sunken border border-line px-3 py-2">
                  <span className="block text-2xs text-subtle">Overwritten</span>
                  <span className="block text-base tabular-nums text-success mt-0.5">{succeeded.length}</span>
                </div>
                <div className="rounded-lg bg-sunken border border-line px-3 py-2">
                  <span className="block text-2xs text-subtle">Failed</span>
                  <span className={`block text-base font-mono tabular-nums mt-0.5 ${failed.length ? 'text-danger' : 'text-muted-foreground'}`}>
                    {failed.length}
                  </span>
                </div>
                <div className="rounded-lg bg-sunken border border-line px-3 py-2">
                  <span className="block text-2xs text-subtle">{phase === 'applying' ? 'Remaining' : 'Cancelled'}</span>
                  <span className="block text-base tabular-nums text-muted-foreground mt-0.5">
                    {phase === 'applying' ? total - finishedCount : cancelled.length}
                  </span>
                </div>
                <div className="rounded-lg bg-sunken border border-line px-3 py-2">
                  <span className="block text-2xs text-subtle">Total size</span>
                  <span className="block text-xs tabular-nums text-foreground mt-1 truncate">
                    {succeeded.length && totalBefore > 0 && totalAfter > 0
                      ? `${formatBytes(totalBefore)} → ${formatBytes(totalAfter)}${totalDelta ? ` (${totalDelta.label})` : ''}`
                      : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              {runItems.map((item) => {
                const { asset, status, result, error } = item;
                const name = assetFileName(asset);
                const thumbAsset = status === 'done' && result?.secure_url ? { ...asset, ...result } : asset;
                const thumbSrc = buildTransformedUrl(assetUrlParts(thumbAsset, profile), 'w_120,c_limit,q_auto');
                const delta = status === 'done' ? formatSizeDelta(asset.bytes, result?.bytes) : null;
                return (
                  <div
                    key={assetKey(asset)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border ${
                      status === 'error'
                        ? 'border-danger/35 bg-danger/5'
                        : status === 'running'
                          ? 'border-brand/45 bg-brand/5'
                          : 'border-line bg-card'
                    }`}
                  >
                    <img
                      src={thumbSrc}
                      alt=""
                      className="w-10 h-10 rounded-md object-cover bg-sunken border border-line shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground truncate" title={asset.public_id}>{name}</p>
                      {status === 'error' ? (
                        <p className="text-2xs text-danger truncate" title={error}>{error}</p>
                      ) : status === 'done' && result ? (
                        <p className="text-2xs text-subtle tabular-nums truncate">
                          {asset.width && asset.height && result.width && result.height
                            ? `${asset.width}×${asset.height} → ${result.width}×${result.height} · `
                            : ''}
                          {asset.format && result.format && normalizeFormat(asset.format) !== normalizeFormat(result.format)
                            ? `${asset.format.toUpperCase()} → ${result.format.toUpperCase()} · `
                            : ''}
                          {formatBytes(asset.bytes)} → {formatBytes(result.bytes)}
                          {delta && (
                            <span className={delta.diff <= 0 ? 'text-success' : 'text-warning'}>
                              {' '}({delta.label})
                            </span>
                          )}
                        </p>
                      ) : (
                        <p className="text-2xs text-subtle font-mono truncate">{asset.public_id}</p>
                      )}
                    </div>
                    <span className="shrink-0 text-xs font-medium inline-flex items-center gap-1.5">
                      {status === 'queued' && <span className="text-subtle">Queued</span>}
                      {status === 'running' && (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" aria-hidden="true" />
                          <span className="text-brand">Applying…</span>
                        </>
                      )}
                      {status === 'done' && (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                          <span className="text-success">Overwritten</span>
                        </>
                      )}
                      {status === 'error' && (
                        <>
                          <XCircle className="w-3.5 h-3.5 text-danger" aria-hidden="true" />
                          <span className="text-danger">Failed</span>
                        </>
                      )}
                      {status === 'cancelled' && <span className="text-subtle">Cancelled</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-line bg-sunken flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-subtle">
            {phase === 'applying'
              ? 'Keep this window open while assets are being updated.'
              : 'Already-overwritten assets have been updated in your library.'}
          </p>
          <div className="flex items-center gap-2">
            {phase === 'applying' ? (
              <Button
                type="button"
                variant="outline"
                onClick={onStop}
                disabled={stopping}
                className="bg-transparent border-line-strong text-foreground hover:bg-fill-strong gap-1.5"
              >
                <StopCircle className="w-4 h-4 text-warning" aria-hidden="true" />
                {stopping ? 'Stopping…' : 'Stop remaining'}
              </Button>
            ) : (
              <>
                {remainingKeys.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onRetryRemaining(remainingKeys)}
                    className="bg-transparent border-line-strong text-foreground hover:bg-fill-strong gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Review &amp; retry {remainingKeys.length} remaining
                  </Button>
                )}
                <Button type="button" onClick={onDone} className="font-semibold">
                  Done
                </Button>
              </>
            )}
          </div>
        </div>
      </>
    );
  }

  const canConfirm = plan.canApply
    && includedEligible.length > 0
    && previewStats.failedKeys.length === 0
    && previewStats.loading === 0
    && ackChecked
    && confirmText.trim() === CONFIRM_PHRASE;

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto cd-scroll p-6">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Destructive summary banner */}
          <div className="rounded-xl border border-danger/30 bg-danger/5 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-danger/15 border border-danger/30 flex items-center justify-center shrink-0 mt-0.5">
                <ShieldAlert className="w-5 h-5 text-danger" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-foreground">
                  Review before overwriting {includedEligible.length} original asset{includedEligible.length === 1 ? '' : 's'}
                </h3>
                <p className="text-sm text-foreground mt-0.5 leading-relaxed">
                  Target account:{' '}
                  <span className="font-semibold text-foreground">{profile.label}</span>{' '}
                  <span className="font-mono text-xs text-muted-foreground">({profile.cloud_name})</span>.
                  Each checked asset will be replaced in place with CDN cache invalidation. Originals cannot be restored unless Cloudinary backups are enabled.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-lg bg-sunken/80 border border-line px-3 py-2">
              <span className="text-2xs font-medium text-subtle shrink-0">Stored transform</span>
              <code className="flex-1 min-w-0 truncate text-xs font-mono text-brand" title={plan.effectiveDisplayChain || undefined}>
                {plan.effectiveDisplayChain || '—'}
              </code>
              {plan.effectiveDisplayChain && (
                <button
                  type="button"
                  onClick={copyChain}
                  title={copiedChain ? 'Copied!' : 'Copy stored transformation'}
                  aria-label="Copy stored transformation"
                  className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors shrink-0"
                >
                  {copiedChain ? <Check className="cd-pop w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                </button>
              )}
            </div>
          </div>

          {/* Options & view controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-background px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-muted-foreground">Output format</span>
              <div role="group" aria-label="Output format" className="flex rounded-lg bg-fill-strong p-0.5">
                {OUTPUT_FORMAT_OPTIONS.map((opt) => {
                  const active = outputFormat === opt.value;
                  const recommended = opt.value === 'webp' && plan.hasAutoFormat && !plan.lastExplicitFormat;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      title={opt.desc}
                      aria-pressed={active}
                      onClick={() => onOutputFormatChange(opt.value)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                        active ? 'bg-control text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                      {recommended && (
                        <span className="text-2xs font-semibold px-1 py-px rounded bg-brand/20 text-brand">
                          Rec
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {plan.lastExplicitFormat && outputFormat === 'original' && (
                <span className="text-2xs text-subtle font-mono">
                  via f_{plan.lastExplicitFormat}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleCheckerboard}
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
              <div role="group" aria-label="Review layout" className="flex rounded-lg bg-fill-strong p-0.5">
                <button
                  type="button"
                  onClick={() => setLayout('cards')}
                  aria-pressed={layout === 'cards'}
                  title="Side-by-side cards"
                  aria-label="Side-by-side cards"
                  className={`p-1.5 rounded-md transition-colors ${layout === 'cards' ? 'bg-control text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  <Grid2X2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('list')}
                  aria-pressed={layout === 'list'}
                  title="Compact list"
                  aria-label="Compact list"
                  className={`p-1.5 rounded-md transition-colors ${layout === 'list' ? 'bg-control text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Contextual warnings */}
          <div className="space-y-2">
            {!plan.canApply && plan.noopReason && (
              <div role="alert" className="flex items-center gap-2 rounded-lg border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-xs text-danger">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{plan.noopReason}</span>
              </div>
            )}
            {previewStats.failedKeys.length > 0 && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger">
                <span className="flex items-center gap-2">
                  <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {previewStats.failedKeys.length} included preview{previewStats.failedKeys.length === 1 ? '' : 's'} failed to render. Exclude failed assets or adjust the transform before overwriting.
                </span>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onExcludeKeys(previewStats.failedKeys)}
                  className="h-7 text-xs bg-danger-solid hover:bg-danger-solid/90 text-white"
                >
                  Exclude failed ({previewStats.failedKeys.length})
                </Button>
              </div>
            )}
            {plan.strippedAutoFormat && plan.canApply && (
              <div className="flex items-center gap-2 rounded-lg border border-brand/30 bg-brand/10 px-3.5 py-2 text-xs text-brand">
                <Info className="w-4 h-4 shrink-0 text-brand" aria-hidden="true" />
                <span>
                  <code className="font-mono">f_auto</code> only negotiates formats on delivery URLs, so it is omitted when writing files.
                  {outputFormat === 'original' ? ' Keep original preserves each file’s current format, or select WebP/PNG above.' : ` Files will be saved as ${outputFormat.toUpperCase()}.`}
                </span>
              </div>
            )}
            {formatChangeStats.count > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2 text-xs text-warning">
                <AlertTriangle className="w-4 h-4 shrink-0 text-warning" aria-hidden="true" />
                <span>
                  {formatChangeStats.count} asset{formatChangeStats.count === 1 ? '' : 's'} will change format
                  {formatChangeStats.sample ? ` (e.g. ${formatChangeStats.sample})` : ''}. Existing links that hardcode the old file extension may need updating.
                </span>
              </div>
            )}
            {sizeStats.largerCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2 text-xs text-warning">
                <AlertTriangle className="w-4 h-4 shrink-0 text-warning" aria-hidden="true" />
                <span>
                  {sizeStats.largerCount} measured asset{sizeStats.largerCount === 1 ? ' is' : 's are'} larger than {sizeStats.largerCount === 1 ? 'its' : 'their'} original (up to +{sizeStats.maxIncreasePct}%).
                </span>
              </div>
            )}
            {plan.hasBgRemoval && formatChangeStats.jpegKeptCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2 text-xs text-warning">
                <AlertTriangle className="w-4 h-4 shrink-0 text-warning" aria-hidden="true" />
                <span>
                  {formatChangeStats.jpegKeptCount} JPEG asset{formatChangeStats.jpegKeptCount === 1 ? '' : 's'} won&apos;t preserve transparency — switch Output format to PNG or WebP to keep transparent pixels.
                </span>
              </div>
            )}
            {ineligibleAssets.length > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-line bg-fill px-3.5 py-2 text-xs text-muted-foreground">
                <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {ineligibleAssets.length} selected asset{ineligibleAssets.length === 1 ? '' : 's'} use a non-upload delivery type (private/authenticated) and cannot be overwritten in place.
                </span>
              </div>
            )}
          </div>

          {/* Selection & preview verification bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="font-medium text-foreground tabular-nums">
                {includedEligible.length} of {eligibleAssets.length} included
              </span>
              {excludedEligibleCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowExcluded((v) => !v)}
                    className="text-brand hover:text-foreground transition-colors"
                  >
                    {showExcluded ? 'Hide excluded' : `Show ${excludedEligibleCount} excluded`}
                  </button>
                  <button
                    type="button"
                    onClick={onRestoreAll}
                    className="text-subtle hover:text-foreground transition-colors"
                  >
                    Include all
                  </button>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-subtle">
              {includedEligible.length > 0 && plan.canApply && (sizeStats.measuredCount > 0 || sizeStats.loadingCount > 0) && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-card border border-line text-foreground">
                  <span className="font-sans text-2xs text-subtle">Est. total</span>
                  {sizeStats.measuredCount > 0 ? (
                    <>
                      <span>{formatBytes(sizeStats.beforeBytes)} → {formatBytes(sizeStats.afterBytes)}</span>
                      <DeltaPill delta={sizeStats.delta} beforeBytes={sizeStats.beforeBytes} afterBytes={sizeStats.afterBytes} />
                      {sizeStats.delta && sizeStats.delta.diff < 0 && (
                        <span className="font-sans text-2xs text-subtle">
                          (saves {formatBytes(Math.abs(sizeStats.delta.diff))})
                        </span>
                      )}
                    </>
                  ) : null}
                  {sizeStats.loadingCount > 0 && (
                    <Loader2 className="w-3 h-3 animate-spin text-brand" aria-hidden="true" />
                  )}
                  {sizeStats.measuredCount > 0 && sizeStats.measuredCount < includedEligible.length && (
                    <span className="text-2xs text-subtle">
                      {sizeStats.measuredCount}/{includedEligible.length}
                    </span>
                  )}
                </span>
              )}
              <span>
                {includedEligible.length === 0
                  ? 'No assets selected'
                  : previewStats.loading > 0
                    ? `Checking previews… ${previewStats.ready}/${includedEligible.length} ready`
                    : previewStats.failedKeys.length > 0
                      ? `${previewStats.failedKeys.length} failed · ${previewStats.ready}/${includedEligible.length} ready`
                      : previewStats.unloaded > 0
                        ? `${previewStats.ready}/${includedEligible.length} previews loaded (${previewStats.unloaded} not yet loaded)`
                        : `All ${includedEligible.length} previews verified`}
              </span>
            </div>
          </div>

          {/* Asset comparison grid/list */}
          {displayedAssets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line py-14 text-center space-y-2">
              <p className="text-sm text-muted-foreground">All assets are currently excluded from overwrite.</p>
              {eligibleAssets.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={onRestoreAll} className="text-brand hover:text-foreground">
                  Include all {eligibleAssets.length} assets
                </Button>
              )}
            </div>
          ) : (
            <div
              className={layout === 'cards' ? 'grid gap-3' : 'space-y-1.5'}
              style={layout === 'cards' ? { gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' } : undefined}
            >
              {displayedAssets.map((asset) => {
                const key = assetKey(asset);
                return (
                  <ReviewItem
                    key={key}
                    asset={asset}
                    profile={profile}
                    plan={plan}
                    outputFormat={outputFormat}
                    included={!excludedIds.has(key)}
                    checkerboard={checkerboard}
                    layout={layout}
                    eager
                    infoEntry={infoMap[key]?.chain === plan.effectiveDisplayChain ? infoMap[key] : null}
                    onToggle={onToggleAsset}
                    onInspect={onInspect}
                    onPreviewStatus={handlePreviewStatus}
                  />
                );
              })}
            </div>
          )}

          {remainingHidden > 0 && (
            <div className="flex items-center justify-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVisibleCap((c) => c + INITIAL_REVIEW_CAP)}
                className="bg-transparent border-line-strong text-foreground hover:bg-fill-strong"
              >
                Load {Math.min(INITIAL_REVIEW_CAP, remainingHidden)} more ({remainingHidden} remaining)
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setVisibleCap(totalDisplayedPool)}
                className="text-muted-foreground hover:text-foreground hover:bg-fill-strong"
              >
                Load all {totalDisplayedPool}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation gate footer */}
      <div className="px-5 py-3.5 border-t border-line bg-sunken shrink-0">
        <div className="max-w-6xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <label htmlFor={`${uid}-ack`} className="flex items-start gap-2.5 cursor-pointer select-none">
            <Checkbox
              id={`${uid}-ack`}
              checked={ackChecked}
              onCheckedChange={(checked) => setAckChecked(checked === true)}
              disabled={includedEligible.length === 0 || !plan.canApply}
              className="mt-0.5 border-line-strong data-[state=checked]:bg-danger data-[state=checked]:border-danger"
            />
            <span className="text-sm text-foreground leading-snug">
              I understand <span className="font-semibold text-foreground">{includedEligible.length}</span> original asset{includedEligible.length === 1 ? '' : 's'} in{' '}
              <span className="font-mono text-foreground">{profile.cloud_name}</span> will be permanently overwritten
              {previewStats.unloaded > 0 ? ` (${previewStats.unloaded} preview${previewStats.unloaded === 1 ? '' : 's'} not loaded yet)` : ''}.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Input
              aria-label={`Type ${CONFIRM_PHRASE} to confirm overwrite`}
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canConfirm) {
                  e.preventDefault();
                  onConfirmOverwrite();
                }
              }}
              disabled={includedEligible.length === 0 || !plan.canApply}
              placeholder={`Type ${CONFIRM_PHRASE}`}
              spellCheck={false}
              autoComplete="off"
              className={`h-9 w-40 bg-sunken font-mono text-xs text-foreground placeholder:text-subtle ${
                confirmText.trim() === CONFIRM_PHRASE
                  ? 'border-success/70 focus-visible:ring-success'
                  : 'border-line-strong focus-visible:ring-danger'
              }`}
            />
            <Button
              type="button"
              variant="ghost"
              onClick={onBack}
              className="h-9 text-foreground hover:text-foreground hover:bg-fill-strong gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Back
            </Button>
            <Button
              type="button"
              onClick={onConfirmOverwrite}
              disabled={!canConfirm}
              className="h-9 bg-danger-solid hover:bg-danger-solid/90 text-white font-semibold disabled:opacity-35 gap-1.5"
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              Overwrite {includedEligible.length} asset{includedEligible.length === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
