import { assetFolder } from '@/lib/cloudinaryFolders';
import React, { useState, useImperativeHandle, forwardRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Copy, FolderInput, Trash2, X, Check, Loader2, TextCursorInput, Download, Wand2, MoreHorizontal, CopyPlus } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { loadBulkTransform, preloadOn } from '@/lib/preload';
import MoveDialog from './MoveDialog';
import BulkRenameDialog from './BulkRenameDialog';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { aspectRatio, buildDeliveryUrl, formatBytes } from '@/lib/cloudinaryApi';
import { assetMediaType, assetFileName, isImageAsset, copyToClipboard } from '@/lib/assetUtils';

const menuItemCls = 'rounded-md cursor-pointer text-foreground focus:bg-fill-strong';

// Dialogs opened from a menu wait a tick so the menu releases focus first.
const afterMenuCloses = (fn) => setTimeout(fn, 0);

function BulkActionsBar({ onCopyAccount, selected, profile, folders, onLoadChildren, onClear, onMove, onDelete, onBulkRename, onTransform }, ref) {
  const [copied, setCopied] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);

  const count = selected.length;
  const imageCount = selected.filter(isImageAsset).length;

  const copyUrls = useCallback(async () => {
    if (!selected.length || !profile) return;
    const urls = selected.map((a) => buildDeliveryUrl({
      cloud_name: profile.cloud_name,
      public_id: a.public_id,
      resource_type: a.resource_type,
      format: a.format,
    })).join('\n');
    const ok = await copyToClipboard(urls);
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [selected, profile]);

  const exportCsv = useCallback(() => {
    if (!selected.length || !profile) return;
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      'Name', 'Type', 'Format', 'Dimensions', 'Aspect', 'Size',
      'Folder', 'Created', 'Delivery URL', 'Public ID',
    ];
    const rows = selected.map((a) => {
      const filename = assetFileName(a);
      const type = assetMediaType(a);
      const url = buildDeliveryUrl({
        cloud_name: profile.cloud_name,
        public_id: a.public_id,
        resource_type: a.resource_type,
        format: a.format,
      });
      const dimensions = a.width && a.height ? `${a.width}x${a.height}` : '';
      const folder = assetFolder(a) || 'Root';
      const created = a.created_at ? new Date(a.created_at).toISOString() : '';
      return [
        filename,
        type,
        a.format,
        dimensions,
        aspectRatio(a.width, a.height) || '',
        formatBytes(a.bytes),
        folder,
        created,
        url,
        a.public_id,
      ].map(esc).join(',');
    });
    const csv = [header.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `altcld-assets-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, [selected, profile]);

  useImperativeHandle(ref, () => ({
    copy: () => copyUrls(),
    openMove: () => { if (selected.length) setMoveOpen(true); },
    openRename: () => { if (selected.length) setRenameOpen(true); },
    openDelete: () => { if (selected.length) setConfirmDel(true); },
    openTransform: () => { if (imageCount) onTransform?.(); },
  }), [copyUrls, selected.length, imageCount, onTransform]);

  if (count === 0) return null;

  const doMove = async (target) => {
    setBusy(true);
    await onMove(selected, target);
    setBusy(false);
    setMoveOpen(false);
  };

  const doDelete = async () => {
    setBusy(true);
    await onDelete(selected);
    setBusy(false);
    setConfirmDel(false);
  };

  const btnCls = 'h-8 max-sm:h-10 max-sm:w-10 max-sm:px-0 px-2.5 rounded-lg text-sm font-medium text-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 shrink-0';

  return (
    <>
      <div
        role="region"
        aria-label="Bulk actions"
        className="cd-rise-in absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-max max-w-[calc(100%-1rem)]"
      >
        <div className="cd-float flex items-center gap-1 rounded-xl px-1.5 py-1.5 overflow-x-auto cd-scroll">
          <span className="px-2.5 py-1 rounded-lg bg-brand/15 text-brand text-xs font-semibold tabular-nums whitespace-nowrap shrink-0">
            <span key={count} className="cd-pop inline-block">{count}</span> selected
          </span>
          <div className="w-px h-5 bg-fill-strong mx-0.5 shrink-0" aria-hidden="true" />
          <Button type="button" variant="ghost" size="sm" onClick={copyUrls} title="Copy URLs (C)" className={btnCls}>
            {copied ? <Check className="cd-pop w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />}
            <span className="max-sm:sr-only">{copied ? 'Copied' : 'Copy URLs'}</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setMoveOpen(true)} title="Move selected (M)" className={btnCls}>
            <FolderInput className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" /> <span className="max-sm:sr-only">Move</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onTransform}
            {...preloadOn(loadBulkTransform)}
            disabled={imageCount === 0}
            title={imageCount === 0 ? 'Select at least one image' : 'Apply a transformation to all selected images'}
            className={`${btnCls} disabled:opacity-35`}
          >
            <Wand2 className="w-3.5 h-3.5 text-brand" aria-hidden="true" /> <span className="max-sm:sr-only">Transform</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="sm" title="More actions" className={btnCls}>
                <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" /> <span className="max-sm:sr-only">More</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="center" className="p-1.5">
              <DropdownMenuItem onSelect={() => afterMenuCloses(() => setRenameOpen(true))} className={menuItemCls}>
                <TextCursorInput className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Rename…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => afterMenuCloses(onCopyAccount)} className={menuItemCls}>
                <CopyPlus className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Copy to account…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={exportCsv} className={menuItemCls}>
                <Download className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Export metadata as CSV
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirmDel(true)}
            title="Delete selected (Del)"
            className="h-8 max-sm:h-10 max-sm:w-10 max-sm:px-0 px-2.5 rounded-lg text-sm font-medium text-danger hover:bg-danger/10 hover:text-danger gap-1.5 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> <span className="max-sm:sr-only">Delete</span>
          </Button>
          <div className="w-px h-5 bg-fill-strong mx-0.5 shrink-0" aria-hidden="true" />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClear}
            title="Clear selection (Esc)"
            aria-label="Clear selection"
            className="h-8 w-8 max-sm:h-10 max-sm:w-10 rounded-lg text-muted-foreground hover:text-foreground hover:bg-fill-strong shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <MoveDialog
        open={moveOpen}
        onOpenChange={setMoveOpen}
        folders={folders}
        onLoadChildren={onLoadChildren}
        profileId={profile?.id}
        count={count}
        busy={busy}
        onMove={doMove}
      />

      <BulkRenameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        assets={selected}
        onApply={onBulkRename}
      />

      <AlertDialog open={confirmDel} onOpenChange={setConfirmDel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {count} asset{count > 1 ? 's' : ''}?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This permanently removes the selected assets from Cloudinary. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent border-line text-foreground hover:bg-fill-strong">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); doDelete(); }} disabled={busy} className="bg-danger-solid hover:bg-danger-solid/90 text-white">
              {busy ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" /> : null} Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default forwardRef(BulkActionsBar);
