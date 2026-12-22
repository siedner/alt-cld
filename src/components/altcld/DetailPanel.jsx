import { assetFolder } from '@/lib/cloudinaryFolders';
import React, { useState, useEffect, useRef, useId } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  X, Copy, Check, Download, Trash2, Loader2, Music, FileText, FolderInput, Crop as CropIcon, Replace,
  ChevronLeft, ChevronRight, Sparkles, ImageOff, ExternalLink, Minus, Plus,
} from 'lucide-react';
import MoveDialog from './MoveDialog';
import ReplaceAssetDialog from './ReplaceAssetDialog';
import Disclosure from './Disclosure';
import { loadGenerator, loadStudio, preloadOn } from '@/lib/preload';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { buildDeliveryUrl, buildDownloadUrl, formatBytes, optimizedUrl, aspectRatio } from '@/lib/cloudinaryApi';
import { isAudioAsset, isImageAsset, isVideoAsset, assetMediaType, assetFileName, copyToClipboard } from '@/lib/assetUtils';

const inputCls = 'h-8 bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand text-sm';
const actionBtnCls = 'w-full min-w-0 h-8 px-2 gap-1.5 text-xs font-medium bg-card border-line text-foreground hover:bg-fill-strong hover:border-line-strong hover:text-foreground';

function MetaItem({ label, value, capitalize = false }) {
  if (!value) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-subtle shrink-0">{label}</dt>
      <dd className={`text-foreground truncate tabular-nums ${capitalize ? 'capitalize' : ''}`} title={value}>{value}</dd>
    </div>
  );
}

function boundedPan(image, zoom, x, y) {
  const clamp = (offset, size, viewport) => {
    const limit = Math.max(0, (size * zoom - viewport) / 2);
    return Math.max(-limit, Math.min(limit, offset));
  };
  return {
    x: clamp(x, image.offsetWidth, image.parentElement.clientWidth),
    y: clamp(y, image.offsetHeight, image.parentElement.clientHeight),
  };
}

function CopyRow({ label, value }) {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const ok = await copyToClipboard(value);
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div>
      <Label htmlFor={id} className="text-muted-foreground text-2xs font-medium">{label}</Label>
      <div className="flex gap-1.5 mt-1">
        <Input id={id} readOnly value={value} className={`${inputCls} font-mono text-xs text-foreground`} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={copy}
          title={copied ? 'Copied!' : `Copy ${label.toLowerCase()}`}
          aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
          className="h-8 w-8 bg-card border-line hover:bg-fill-strong hover:border-line-strong shrink-0"
        >
          {copied ? <Check className="cd-pop w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5 text-foreground" aria-hidden="true" />}
        </Button>
      </div>
    </div>
  );
}

export default function DetailPanel({
  asset,
  profile,
  folders,
  onLoadChildren,
  onClose,
  onRename,
  onMove, onCopyAccount,
  onDelete,
  onEdit,
  onGenerate,
  onReplace,
  onPrev,
  onNext,
  hasPrev = false,
  hasNext = false,
}) {
  const [name, setName] = useState('');
  const [moveOpen, setMoveOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [previewState, setPreviewState] = useState('loading'); // loading | ready | error
  const imageRef = useRef(null);
  const drag = useRef(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [copyLabel, setCopyLabel] = useState('Copy URL');
  useEffect(() => {
    const image = imageRef.current;
    if (!image || zoom === 1) setPan({ x: 0, y: 0 });
    else setPan(previous => boundedPan(image, zoom, previous.x, previous.y));
  }, [zoom]);
  useEffect(() => {
    if (copyLabel === 'Copy URL') return;
    const timer = setTimeout(() => setCopyLabel('Copy URL'), 1800);
    return () => clearTimeout(timer);
  }, [copyLabel]);
  const previewRef = useRef(null);

  useEffect(() => {
    if (!asset) return;
    setName(assetFileName(asset));
    setZoom(1);
    setCopyLabel('Copy URL');
    setPreviewState('loading');
  }, [asset]);

  const isAudio = isAudioAsset(asset);
  const isImage = isImageAsset(asset);
  const isVideo = isVideoAsset(asset);

  const isImageRef = useRef(isImage);
  isImageRef.current = isImage;

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (!isImageRef.current) return;
      if (!e.metaKey && !e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      const step = e.deltaMode === 1 ? e.deltaY * 0.08 : e.deltaY * 0.01;
      setZoom((z) => Math.min(6, Math.max(1, z - step)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  if (!asset) return null;

  const currentFileName = assetFileName(asset);
  const urlParts = {
    cloud_name: profile.cloud_name,
    public_id: asset.public_id,
    resource_type: asset.resource_type,
    format: asset.format,
  };
  const deliveryUrl = asset.secure_url || buildDeliveryUrl(urlParts);
  const downloadUrl = buildDownloadUrl(urlParts);
  const previewSrc = isImage ? optimizedUrl(asset.secure_url, 'f_auto,q_auto,w_1800,c_limit') : '';

  const handleRename = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === currentFileName) return;
    const parent = asset.public_id.includes('/') ? asset.public_id.split('/').slice(0, -1).join('/') + '/' : '';
    const newId = `${parent}${trimmed}`;
    if (newId === asset.public_id) return;
    setBusy(true);
    await onRename(asset, newId);
    setBusy(false);
  };

  const handleMove = async (target) => {
    setBusy(true);
    await onMove([asset], target);
    setBusy(false);
    setMoveOpen(false);
  };

  const mediaType = assetMediaType(asset);
  const folderPath = assetFolder(asset) || 'Root';
  const createdLabel = asset.created_at
    ? new Date(asset.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : null;
  const dimensions = asset.width && asset.height ? `${asset.width} × ${asset.height}` : null;
  const ratio = aspectRatio(asset.width, asset.height);

  return (
    <aside
      aria-label="Asset inspector"
      className="cd-sheet cd-vt-inspector fixed xl:relative inset-0 sm:inset-y-2 sm:left-auto sm:right-2 xl:inset-auto z-30 sm:w-[380px] max-sm:rounded-none max-sm:border-0 max-xl:animate-in max-xl:fade-in-0 max-xl:slide-in-from-right-8 shrink-0 flex flex-col"
    >
      {/* Header — aligned to the toolbar height */}
      <div className="flex items-center gap-2.5 px-4 h-[53px] border-b border-line shrink-0">
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-semibold text-foreground truncate leading-tight" title={currentFileName}>
            {currentFileName}
          </h2>
          <p className="flex gap-2 text-2xs text-subtle tabular-nums mt-0.5 leading-tight">
            <span className="uppercase">{asset.format}</span>
            <span>{formatBytes(asset.bytes)}</span>
            {ratio && <span>{ratio}</span>}
          </p>
        </div>
        {(onPrev || onNext) && (
          <div className="flex items-center gap-0.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onPrev}
              disabled={!hasPrev}
              title="Previous asset (←)"
              aria-label="Previous asset"
              className="h-7 w-7 max-xl:h-10 max-xl:w-10 text-muted-foreground hover:text-foreground hover:bg-fill-strong disabled:opacity-30"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onNext}
              disabled={!hasNext}
              title="Next asset (→)"
              aria-label="Next asset"
              className="h-7 w-7 max-xl:h-10 max-xl:w-10 text-muted-foreground hover:text-foreground hover:bg-fill-strong disabled:opacity-30"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          title="Close inspector (Esc)"
          aria-label="Close inspector"
          className="h-7 w-7 max-xl:h-10 max-xl:w-10 text-muted-foreground hover:text-foreground hover:bg-fill-strong shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto cd-scroll p-4 pb-6 space-y-5">
        {/* Preview */}
        <div
          ref={previewRef}
          className={`relative rounded-xl overflow-hidden border border-line flex items-center justify-center min-h-[176px] ${
            isImage ? 'cd-checker' : 'bg-sunken'
          }`}
        >
          {isImage && (
            <>
              {previewState === 'loading' && (
                <div className="absolute inset-0 cd-skeleton flex items-center justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-brand" aria-hidden="true" />
                </div>
              )}
              {previewState === 'error' ? (
                <div className="flex flex-col items-center gap-2 py-12 text-subtle">
                  <ImageOff className="w-8 h-8" aria-hidden="true" />
                  <span className="text-xs">Preview unavailable</span>
                </div>
              ) : (
                <img
                  key={previewSrc}
                  src={previewSrc}
                  alt={currentFileName}
                  onLoad={() => setPreviewState('ready')}
                  onError={() => setPreviewState('error')}
                  ref={imageRef}
                  draggable={false}
                  onDoubleClick={() => setZoom(zoom === 1 ? 2 : 1)}
                  onPointerDown={e => {
                    if (zoom <= 1 || e.button !== 0) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
                  }}
                  onLostPointerCapture={() => { drag.current = null; }}
                  onPointerMove={e => {
                    if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    setPan(boundedPan(e.currentTarget, zoom, e.clientX - drag.current.x, e.clientY - drag.current.y));
                  }}
                  className={`max-w-full max-h-72 object-contain select-none transition-opacity duration-200 ${
                    previewState === 'ready' ? 'opacity-100' : 'opacity-0'
                  }`}
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    touchAction: zoom > 1 ? 'none' : 'auto',
                    
                    cursor: zoom > 1 ? 'grab' : 'zoom-in',
                  }}
                />
              )}
            </>
          )}
          {isVideo && (
            <video
              key={asset.asset_id || asset.public_id}
              src={asset.secure_url}
              controls
              preload="metadata"
              className="w-full max-h-60 bg-sunken"
            />
          )}
          {isAudio && (
            <div className="w-full p-6 flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-brand-fill flex items-center justify-center">
                <Music className="w-7 h-7 text-on-brand" aria-hidden="true" />
              </div>
              <div className="text-center max-w-full">
                <p className="text-sm font-medium text-foreground truncate max-w-[280px]">{currentFileName}</p>
                <p className="text-2xs text-subtle mt-0.5"><span className="uppercase">{asset.format}</span> {formatBytes(asset.bytes)}</p>
              </div>
              <audio
                key={asset.asset_id || asset.public_id || asset.secure_url}
                src={asset.secure_url}
                controls
                className="w-full max-w-[300px]"
              />
            </div>
          )}
          {!isImage && !isVideo && !isAudio && (
            <div className="flex flex-col items-center gap-2 text-subtle py-10 w-full">
              <FileText className="w-10 h-10 text-subtle" aria-hidden="true" />
              <span className="text-2xs uppercase">{asset.format || 'file'}</span>
            </div>
          )}
        </div>

        <div className="preview-tools flex items-center gap-1 -mt-3 text-xs text-muted-foreground">
          {isImage && <>
            <button title="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(Math.max(1, zoom - .5))}><Minus size={15} /></button>
            <button title="Reset zoom and position" className="tabular-nums" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
            <button title="Zoom in, then drag to pan" disabled={zoom >= 6} onClick={() => setZoom(Math.min(6, zoom + .5))}><Plus size={15} /></button>
          </>}
          <button className="ml-auto" onClick={async () => setCopyLabel(await copyToClipboard(deliveryUrl) ? 'Copied' : 'Copy failed')}><Copy size={14}/>{copyLabel}</button>
          <a href={deliveryUrl} target="_blank" rel="noopener noreferrer" aria-label="Open original in new tab" title="Open original in new tab"><ExternalLink size={15}/></a>
        </div>

        {/* Studio / AI Actions */}
        {(isImage || isVideo) && (
          <div className={isImage && onGenerate ? 'grid grid-cols-2 gap-2' : ''}>
            <Button
              type="button"
              onClick={() => onEdit?.(asset)}
              {...preloadOn(loadStudio)}
              className="w-full h-9 font-semibold text-sm gap-1.5"
            >
              <CropIcon className="w-3.5 h-3.5" aria-hidden="true" /> Edit in Studio
            </Button>
            {isImage && onGenerate && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onGenerate(asset)}
                {...preloadOn(loadGenerator)}
                className="w-full h-9 bg-card border-line text-foreground hover:bg-fill-strong hover:border-line-strong font-medium text-sm gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-brand" aria-hidden="true" /> Generate
              </Button>
            )}
          </div>
        )}

        <Button variant="outline" className={`${actionBtnCls} !mt-2`} onClick={onCopyAccount}><Copy size={14}/>Copy to account</Button>

        {/* Details */}
        <div className="space-y-2">
          <Disclosure title="Details" hint={dimensions || mediaType} storageKey="inspector_details" defaultOpen>
            <dl className="divide-y divide-line">
              <MetaItem label="Dimensions" value={dimensions || ratio} />
              <MetaItem label="Folder" value={folderPath} />
              <MetaItem label="Created" value={createdLabel} />
              <MetaItem label="Type" value={mediaType} capitalize />
            </dl>
          </Disclosure>

          {/* Rename */}
          <Disclosure title="Rename">
            <div className="flex gap-1.5">
              <Input
                autoFocus
                aria-label="File name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === 'Enter' && !busy) {
                    e.preventDefault();
                    handleRename();
                  }
                }}
                className={inputCls}
              />
              <Button
                type="button"
                onClick={handleRename}
                disabled={busy || !name.trim() || name.trim() === currentFileName}
                className="h-8 px-3 bg-brand-fill hover:bg-brand-fill-hover text-on-brand text-sm font-medium shrink-0 disabled:opacity-35"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : 'Rename'}
              </Button>
            </div>
          </Disclosure>

          {/* Links */}
          <Disclosure title="Links" hint="Delivery URL, public ID" storageKey="inspector_links">
            <div className="space-y-3">
            <CopyRow label="Delivery URL" value={deliveryUrl} />
            <CopyRow label="Public ID" value={asset.public_id} />
            </div>
          </Disclosure>
        </div>
      </div>

      {/* Action footer */}
      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,0.88fr)_minmax(0,1.02fr)_auto_auto] items-center gap-1.5 px-3.5 py-2.5 border-t border-line shrink-0">
        <Button asChild variant="outline" className={actionBtnCls}>
          <a href={downloadUrl} download target="_blank" rel="noreferrer" title="Download asset">
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Download</span>
          </a>
        </Button>
        <Button type="button" variant="outline" onClick={() => setMoveOpen(true)} className={actionBtnCls} title="Move to folder…">
          <FolderInput className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Move</span>
        </Button>
        <Button type="button" variant="outline" onClick={() => setReplaceOpen(true)} className={actionBtnCls} title="Replace asset file">
          <Replace className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Replace</span>
        </Button>
        <div className="w-px h-5 bg-line" aria-hidden="true" />
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => setConfirmDel(true)}
          title="Delete asset"
          aria-label={`Delete ${currentFileName}`}
          className="h-8 w-8 shrink-0 bg-transparent border-line text-danger hover:bg-danger/10 hover:text-danger hover:border-danger/35"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </Button>
      </div>

      <MoveDialog open={moveOpen} onOpenChange={setMoveOpen} folders={folders} onLoadChildren={onLoadChildren} profileId={profile?.id} count={1} busy={busy} onMove={handleMove} />

      <ReplaceAssetDialog
        open={replaceOpen}
        asset={asset}
        onOpenChange={setReplaceOpen}
        onReplace={(file) => { onReplace(asset, file); setReplaceOpen(false); }}
      />

      <AlertDialog open={confirmDel} onOpenChange={setConfirmDel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete asset?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This permanently removes “{currentFileName}” from Cloudinary. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent border-line text-foreground hover:bg-fill-strong">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); onDelete([asset]); }} className="bg-danger-solid hover:bg-danger-solid/90 text-white">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </aside>
  );
}
