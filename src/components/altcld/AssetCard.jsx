import React, { useState } from 'react';
import { Video, Music, FileText, Link2, Check, Play, ImageOff } from 'lucide-react';
import SelectBox from './SelectBox';
import { formatBytes, aspectRatio, optimizedUrl } from '@/lib/cloudinaryApi';
import { assetKey, isAudioAsset, isImageAsset, isVideoAsset, assetFileName, copyToClipboard } from '@/lib/assetUtils';

function AssetCard({
  asset,
  selected,
  isOpen = false,
  isPriority = false,
  isDragging = false,
  onSelect,
  onOpen,
  onDragStartAsset,
  onDragEndAsset,
}) {
  const name = assetFileName(asset);
  const audio = isAudioAsset(asset);
  const image = isImageAsset(asset);
  const video = isVideoAsset(asset);

  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedName, setCopiedName] = useState(false);
  const [thumbStatus, setThumbStatus] = useState('loading'); // loading | ready | error

  const copyUrl = async (e) => {
    e.stopPropagation();
    const ok = await copyToClipboard(asset.secure_url);
    if (!ok) return;
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1500);
  };

  const copyName = async (e) => {
    e.stopPropagation();
    const ok = await copyToClipboard(asset.public_id);
    if (!ok) return;
    setCopiedName(true);
    setTimeout(() => setCopiedName(false), 1500);
  };

  const ratio = aspectRatio(asset.width, asset.height);
  const thumbSrc = image
    ? optimizedUrl(asset.secure_url, 'f_auto,q_auto,w_400,c_limit')
    : video
      ? optimizedUrl(asset.secure_url, 'so_0,f_auto,q_auto,w_400,c_limit').replace(/\.\w+$/, '.jpg')
      : null;

  return (
    <article
      data-asset-key={assetKey(asset)}
      draggable={!!onDragStartAsset}
      onDragStart={(e) => onDragStartAsset?.(asset, e)}
      onDragEnd={() => onDragEndAsset?.()}
      className={`${isPriority ? '' : 'cd-card-deferred '}group relative transition-opacity duration-150 ${
        isDragging ? 'opacity-45' : ''
      }`}
    >
      {/* Full-card accessible activation layer (avoids nested interactive elements) */}
      <button
        type="button"
        onClick={(e) => onOpen(asset, e)}
        aria-label={`Inspect ${name}`}
        aria-current={isOpen ? 'true' : undefined}
        className="absolute inset-0 z-0 cursor-pointer rounded-xl"
      />

      {/* Selection checkbox */}
      <div
        data-visible={selected ? 'true' : undefined}
        className="cd-hover-reveal cd-select-reveal absolute top-2 left-2 z-10"
        onClick={(e) => { e.stopPropagation(); onSelect(asset, e); }}
      >
        <SelectBox
          checked={selected}
          label={`Select ${name}`}
          className={`w-5 h-5 rounded-md ${selected ? '' : 'bg-black/60 border-white/35'}`}
        />
      </div>

      {/* Copy delivery URL */}
      <button
        type="button"
        onClick={copyUrl}
        title={copiedUrl ? 'Copied!' : 'Copy delivery URL'}
        aria-label={copiedUrl ? `Copied delivery URL for ${name}` : `Copy delivery URL for ${name}`}
        data-visible={copiedUrl ? 'true' : undefined}
        className="cd-hover-reveal cd-hover-only absolute top-2 right-2 z-10 h-7 w-7 flex items-center justify-center rounded-lg bg-black/60 border border-white/10 text-white/85 hover:text-white hover:bg-black/80 transition-colors"
      >
        {copiedUrl ? <Check className="cd-pop w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Link2 className="w-3.5 h-3.5" aria-hidden="true" />}
      </button>

      {/* Thumbnail */}
      <div className={`pointer-events-none aspect-square relative flex items-center justify-center rounded-xl overflow-hidden transition-transform duration-150 group-active:scale-[0.985] ${image && thumbStatus === 'ready' ? 'cd-checker' : 'bg-sunken'} ${
          isOpen || selected ? 'ring-2 ring-brand ring-offset-2 ring-offset-background' : ''
        }`}>
        {(image || video) && thumbSrc ? (
          <>
            {thumbStatus === 'loading' && (
              <div className="absolute inset-0 cd-skeleton" aria-hidden="true" />
            )}
            {thumbStatus === 'error' ? (
              <div className="flex flex-col items-center gap-1.5 text-subtle">
                {video ? <Video className="w-8 h-8" aria-hidden="true" /> : <ImageOff className="w-7 h-7" aria-hidden="true" />}
                <span className="text-2xs uppercase">{asset.format || 'media'}</span>
              </div>
            ) : (
              <img
                src={thumbSrc}
                alt={name}
                draggable={false}
                loading={isPriority ? 'eager' : 'lazy'}
                decoding="async"
                onLoad={() => setThumbStatus('ready')}
                onError={() => setThumbStatus('error')}
                className={`w-full h-full object-cover transition-opacity duration-300 ${
                  thumbStatus === 'ready' ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}
            {video && (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center shadow-lg">
                  <Play className="w-4 h-4 text-white fill-white ml-0.5" aria-hidden="true" />
                </span>
              </div>
            )}
          </>
        ) : audio ? (
          <div className="relative flex flex-col items-center gap-3 w-full px-4">
            <div className="w-14 h-14 rounded-full bg-brand-fill flex items-center justify-center">
              <Music className="w-6 h-6 text-on-brand" aria-hidden="true" />
            </div>
            <div className="flex items-end gap-1 h-3.5" aria-hidden="true">
              {[5, 11, 7, 14, 9, 12, 6].map((h, i) => (
                <span key={i} className="w-1 rounded-full bg-brand/55" style={{ height: `${h}px` }} />
              ))}
            </div>
            <span className="text-2xs uppercase text-muted-foreground">{asset.format}</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <FileText className="w-9 h-9 text-subtle" aria-hidden="true" />
            <span className="text-2xs uppercase">{asset.format || 'file'}</span>
          </div>
        )}
        <div className="absolute inset-0 rounded-xl ring-1 ring-inset ring-line" aria-hidden="true" />
      </div>

      {/* Caption */}
      <div className="relative z-10 px-0.5 pt-2 pointer-events-none">
        <button
          type="button"
          onClick={copyName}
          title={`Copy public ID: ${asset.public_id}`}
          className="pointer-events-auto max-w-full flex items-center gap-1 text-sm font-medium text-left text-foreground hover:text-brand transition-colors"
        >
          <span className="truncate">{name}</span>
          {copiedName && <Check className="cd-pop w-3 h-3 text-success shrink-0" aria-hidden="true" />}
        </button>
        <div className="flex items-center gap-2 text-2xs text-subtle tabular-nums whitespace-nowrap overflow-hidden">
          <span className="uppercase">{asset.format}</span>
          <span>{formatBytes(asset.bytes)}</span>
          {ratio && <span>{ratio}</span>}
        </div>
      </div>
    </article>
  );
}

export default React.memo(AssetCard);
