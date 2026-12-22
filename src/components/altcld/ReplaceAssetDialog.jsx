import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Replace, UploadCloud, X, File as FileIcon } from 'lucide-react';
import { formatBytes } from '@/lib/cloudinaryApi';
import { assetFileName } from '@/lib/assetUtils';

export default function ReplaceAssetDialog({ open, onOpenChange, asset, onReplace }) {
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => { if (open) { setFile(null); setDragging(false); } }, [open]);

  if (!asset) return null;

  const name = assetFileName(asset);

  const pickFirst = (fileList) => {
    const picked = fileList?.[0];
    if (picked) setFile(picked);
  };

  const submit = () => {
    if (!file) return;
    onReplace(file);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Replace className="w-4 h-4 text-brand" aria-hidden="true" /> Replace asset
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            The new file overwrites <span className="text-foreground font-medium">{name}</span> in place —
            its public ID and delivery URL stay unchanged.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={(e) => { pickFirst(e.target.files); e.target.value = ''; }}
        />

        {file ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-sunken px-4 py-8">
            <FileIcon className="w-6 h-6 text-brand" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground truncate max-w-full">{file.name}</p>
            <p className="text-xs tabular-nums text-muted-foreground">{formatBytes(file.size)}</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setFile(null)}
              className="gap-1.5 text-muted-foreground hover:text-foreground hover:bg-fill-strong mt-1"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" /> Choose a different file
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); pickFirst(e.dataTransfer.files); }}
            className={`w-full flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-9 cursor-pointer transition-colors ${
              dragging ? 'border-brand bg-brand/10' : 'border-line-strong bg-sunken hover:border-line-strong'
            }`}
          >
            <UploadCloud className="w-6 h-6 text-subtle" aria-hidden="true" />
            <span className="text-sm text-foreground font-medium">Drop a file here, or click to browse</span>
          </button>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="text-foreground hover:text-foreground hover:bg-fill-strong">
            Cancel
          </Button>
          <Button
            type="button"
            onClick={submit}
            disabled={!file}
            className="gap-2 font-semibold"
          >
            <Replace className="w-4 h-4" aria-hidden="true" /> Replace Asset
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
