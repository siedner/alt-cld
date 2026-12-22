import { assetFolder } from '@/lib/cloudinaryFolders';
import React, { useState } from 'react';
import {
  ContextMenu, ContextMenuTrigger, ContextMenuContent,
  ContextMenuItem, ContextMenuSeparator, ContextMenuLabel,
} from '@/components/ui/context-menu';
import {
  Download, Link2, Copy, Crop, ExternalLink, FolderOpen, FolderInput, Trash2, Replace, Sparkles,
} from 'lucide-react';
import { buildDeliveryUrl, buildDownloadUrl } from '@/lib/cloudinaryApi';
import { assetKey, isImageAsset, isVideoAsset, assetFileName, copyToClipboard } from '@/lib/assetUtils';
import { toast } from '@/components/ui/use-toast';

const itemCls = 'gap-2 rounded-md text-sm text-foreground focus:bg-fill-strong focus:text-foreground cursor-pointer';

function MenuItems({ asset, profile, onEdit, onMove, onDelete, onOpenFolder, onReplace, onGenerate }) {
  const isImage = isImageAsset(asset);
  const isEditable = isImage || isVideoAsset(asset);
  const folder = assetFolder(asset);
  const name = assetFileName(asset);
  const deliveryUrl = profile
    ? buildDeliveryUrl({
        cloud_name: profile.cloud_name,
        public_id: asset.public_id,
        resource_type: asset.resource_type,
        format: asset.format,
      })
    : asset.secure_url;

  const copy = async (text, label) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      toast({ title: `${label} copied`, description: text });
    } else {
      toast({ title: 'Copy failed', description: 'Clipboard is unavailable.', variant: 'destructive' });
    }
  };

  const download = () => {
    const a = document.createElement('a');
    a.href = profile
      ? buildDownloadUrl({
          cloud_name: profile.cloud_name,
          public_id: asset.public_id,
          resource_type: asset.resource_type,
          format: asset.format,
        })
      : asset.secure_url;
    a.download = name;
    a.target = '_blank';
    a.rel = 'noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <>
      <ContextMenuLabel className="text-xs font-medium text-subtle truncate px-2 py-1">
        {name}
      </ContextMenuLabel>
      <ContextMenuSeparator className="bg-fill-strong" />

      <ContextMenuItem className={itemCls} onClick={download}>
        <Download className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Download
      </ContextMenuItem>
      <ContextMenuItem className={itemCls} onClick={() => copy(deliveryUrl, 'Delivery URL')}>
        <Link2 className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Copy delivery URL
      </ContextMenuItem>
      <ContextMenuItem className={itemCls} onClick={() => copy(asset.public_id, 'Public ID')}>
        <Copy className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Copy public ID
      </ContextMenuItem>
      <ContextMenuItem className={itemCls} onClick={() => window.open(deliveryUrl, '_blank', 'noopener,noreferrer')}>
        <ExternalLink className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Open in new tab
      </ContextMenuItem>

      {isEditable && (
        <>
          <ContextMenuSeparator className="bg-fill-strong" />
          <ContextMenuItem className={itemCls} onClick={() => onEdit?.(asset)}>
            <Crop className="w-4 h-4 text-brand" aria-hidden="true" /> Edit in Studio
          </ContextMenuItem>
        </>
      )}
      {isImage && (
        <ContextMenuItem className={itemCls} onClick={() => onGenerate?.(asset)}>
          <Sparkles className="w-4 h-4 text-brand" aria-hidden="true" /> Generate with this image
        </ContextMenuItem>
      )}

      <ContextMenuSeparator className="bg-fill-strong" />
      <ContextMenuItem className={itemCls} onClick={() => onOpenFolder?.(folder)}>
        <FolderOpen className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Go to containing folder
      </ContextMenuItem>
      <ContextMenuItem className={itemCls} onClick={() => onMove?.(asset)}>
        <FolderInput className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Move to…
      </ContextMenuItem>
      <ContextMenuItem className={itemCls} onClick={() => onReplace?.(asset)}>
        <Replace className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Replace asset…
      </ContextMenuItem>

      <ContextMenuSeparator className="bg-fill-strong" />
      <ContextMenuItem
        className="gap-2 rounded-md text-sm text-danger focus:bg-danger/10 focus:text-danger cursor-pointer"
        onClick={() => onDelete?.(asset)}
      >
        <Trash2 className="w-4 h-4" aria-hidden="true" /> Delete
      </ContextMenuItem>
    </>
  );
}

// One menu for a whole grid or table. Elements marked data-asset-key are its targets;
// anywhere else inside keeps the browser's own menu.
export default function AssetContextMenu({ assets, children, ...menu }) {
  const [asset, setAsset] = useState(null);

  const targetOf = (e) => {
    const key = e.target.closest?.('[data-asset-key]')?.dataset.assetKey;
    return key ? assets.find((a) => assetKey(a) === key) : null;
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger
        asChild
        onPointerDownCapture={(e) => { if (e.pointerType !== 'mouse') setAsset(targetOf(e) || null); }}
        onContextMenuCapture={(e) => {
          const target = targetOf(e);
          if (target) setAsset(target);
          else e.stopPropagation();
        }}
      >
        {children}
      </ContextMenuTrigger>
      {asset && (
        <ContextMenuContent className="w-56 p-1.5">
          <MenuItems asset={asset} {...menu} />
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}
