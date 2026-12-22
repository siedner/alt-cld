import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Check, Copy, FolderInput, Loader2, Folder } from 'lucide-react';
import { assetFolder } from '@/lib/cloudinaryFolders';
import { assetFileName, assetKey } from '@/lib/assetUtils';

const OPTIONS = [
  {
    value: 'move',
    label: 'Move',
    desc: 'Transfer from the current folder to the destination.',
    icon: FolderInput,
    tone: 'text-warning',
  },
  {
    value: 'copy',
    label: 'Copy',
    desc: 'Create an independent duplicate and keep the original untouched.',
    icon: Copy,
    tone: 'text-brand',
  },
];

export default function FolderDropDialog({
  open,
  assets = [],
  targetFolder = '',
  folderMode = 'fixed',
  progress = null,
  onConfirm,
  onCancel,
}) {
  const [action, setAction] = useState('move');

  useEffect(() => {
    if (open) setAction('move');
  }, [open, targetFolder, assets]);

  const count = assets.length;
  const destLabel = targetFolder ? `/${targetFolder}` : 'Root';

  const { movableCount, alreadyInDestCount, nonPublicCount } = useMemo(() => {
    let movable = 0;
    let already = 0;
    let nonPublic = 0;
    for (const a of assets) {
      if (assetFolder(a) === targetFolder) already += 1;
      else movable += 1;
      if (a.type && a.type !== 'upload') nonPublic += 1;
    }
    return { movableCount: movable, alreadyInDestCount: already, nonPublicCount: nonPublic };
  }, [assets, targetFolder]);

  const busy = !!progress;
  const moveDisabled = action === 'move' && movableCount === 0;
  const copyDisabled = action === 'copy' && count > 0 && nonPublicCount === count;
  const confirmDisabled = busy || count === 0 || moveDisabled || copyDisabled;

  const isDynamic = folderMode === 'dynamic';

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !busy) onCancel(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-brand/15 border border-brand/25 shrink-0">
              <Folder className="w-4 h-4 text-brand" aria-hidden="true" />
            </span>
            <span className="truncate">
              {count === 1 ? `Drop “${assetFileName(assets[0])}”` : `Drop ${count} assets`}
            </span>
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Destination:{' '}
            <span className="font-mono text-foreground bg-fill px-1.5 py-0.5 rounded text-xs">
              {destLabel}
            </span>
          </DialogDescription>
        </DialogHeader>

        {/* Action selector — Move is default */}
        <div className="space-y-2" role="radiogroup" aria-label="Drop action">
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = action === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={busy}
                onClick={() => setAction(opt.value)}
                className={`w-full flex items-start gap-3 text-left p-3 rounded-xl border transition-colors ${
                  selected
                    ? 'border-brand bg-brand/10'
                    : 'border-line hover:border-line-strong bg-sunken'
                } ${busy ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${opt.tone}`} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{opt.label}</span>
                    {opt.value === 'move' && (
                      <span className="text-2xs font-medium px-1.5 py-0.5 rounded bg-fill-strong text-muted-foreground">
                        Default
                      </span>
                    )}
                    {selected && <Check className="w-3.5 h-3.5 text-brand ml-auto" aria-hidden="true" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{opt.desc}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Contextual warning when Move is selected */}
        {action === 'move' && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-warning/35 bg-warning/10 text-warning"
          >
            <AlertTriangle className="w-4 h-4 text-warning mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-xs leading-relaxed">
              {movableCount === 0 ? (
                <p>
                  {count === 1 ? 'This asset is' : 'All selected assets are'} already in{' '}
                  <span className="font-mono text-foreground">{destLabel}</span>. Switch to <strong>Copy</strong> to create a duplicate here.
                </p>
              ) : isDynamic ? (
                <>
                  <p className="font-semibold text-warning">Heads up: moving removes {count === 1 ? 'this asset' : 'these assets'} from their current folder.</p>
                  <p className="mt-0.5 text-warning/85">
                    Any folder views or queries expecting them in their previous folder will no longer include them (delivery URLs stay unchanged). Choose <strong>Copy</strong> to keep the originals in place.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-warning">Warning: moving changes public IDs and delivery URLs.</p>
                  <p className="mt-0.5 text-warning/85">
                    Existing embeds or links pointing to the old URL{count > 1 ? 's' : ''} will break once moved. Choose <strong>Copy</strong> instead if you need existing URLs to keep working.
                  </p>
                </>
              )}
              {movableCount > 0 && alreadyInDestCount > 0 && (
                <p className="mt-1.5 text-xs text-warning/80">
                  {alreadyInDestCount} already in <span className="font-mono">{destLabel}</span> will be skipped; {movableCount} will be moved.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Contextual info when Copy is selected */}
        {action === 'copy' && (
          <div className="px-3.5 py-2.5 rounded-xl border border-line bg-sunken text-xs text-muted-foreground leading-relaxed">
            Originals remain untouched in their current folder. If a matching name already exists, the copy is safely numbered (<span className="font-mono text-foreground">-copy</span>) so nothing is overwritten.
            {nonPublicCount > 0 && (
              <p className="mt-1.5 text-warning">
                {nonPublicCount} selected asset{nonPublicCount === 1 ? ' is' : 's are'} not public uploads and cannot be copied.
              </p>
            )}
          </div>
        )}

        {/* Compact preview list when dropping multiple items */}
        {count > 1 && (
          <div className="max-h-32 overflow-y-auto cd-scroll rounded-xl border border-line bg-sunken divide-y divide-line">
            {assets.map((asset) => {
              const from = assetFolder(asset);
              return (
                <div key={assetKey(asset)} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                  <span className="text-foreground truncate font-medium">{assetFileName(asset)}</span>
                  <span className="text-2xs font-mono text-subtle shrink-0">
                    {from ? `/${from}` : 'Root'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {busy && (
          <div role="status" className="flex items-center gap-2 text-sm text-brand">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            <span>{progress}</span>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={onCancel}
            className="text-foreground hover:text-foreground hover:bg-fill-strong"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={confirmDisabled}
            onClick={() => onConfirm(action)}
            className="font-semibold"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" />
            ) : action === 'move' ? (
              <FolderInput className="w-4 h-4 mr-1.5" aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4 mr-1.5" aria-hidden="true" />
            )}
            {action === 'move'
              ? `Move ${movableCount > 1 ? `${movableCount} assets ` : ''}to ${destLabel}`
              : `Copy ${count > 1 ? `${count} assets ` : ''}to ${destLabel}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
