import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Link2, UploadCloud } from 'lucide-react';

function parseUrls(text) {
  return text
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\//i.test(s));
}

export default function UrlUploadDialog({ open, onOpenChange, folder, onUpload }) {
  const [text, setText] = useState('');

  useEffect(() => { if (open) setText(''); }, [open]);

  const urls = parseUrls(text);

  const submit = () => {
    if (!urls.length) return;
    onUpload(urls);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-brand" aria-hidden="true" /> Upload from URL
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Paste one or more asset URLs — one per line. They’ll be fetched into
            {folder ? <span className="font-mono text-foreground"> /{folder}</span> : ' Root'}.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          autoFocus
          aria-label="Asset URLs to upload"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'https://example.com/photo.jpg\nhttps://example.com/clip.mp4'}
          rows={6}
          className="bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand font-mono text-sm resize-y"
        />

        <DialogFooter className="items-center sm:justify-between gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            {urls.length} valid URL{urls.length === 1 ? '' : 's'}
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="text-foreground hover:text-foreground hover:bg-fill-strong">
              Cancel
            </Button>
            <Button
              type="button"
              onClick={submit}
              disabled={!urls.length}
              className="gap-2 font-semibold"
            >
              <UploadCloud className="w-4 h-4" aria-hidden="true" /> Upload {urls.length || ''}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
