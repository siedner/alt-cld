import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Eraser, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';

function parseUrls(text) {
  return text
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\//i.test(s));
}

export default function InvalidateUrlsDialog({ open, onOpenChange, onInvalidate }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);

  useEffect(() => { if (open) { setText(''); setResults(null); setBusy(false); } }, [open]);

  const urls = parseUrls(text);

  const submit = async () => {
    if (!urls.length) return;
    setBusy(true);
    try {
      const data = await onInvalidate(urls);
      setResults(data?.results || []);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Eraser className="w-4 h-4 text-brand" aria-hidden="true" /> Invalidate CDN URLs
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Paste one or more Cloudinary delivery URLs — transformation URLs are supported. Purges the CDN cache immediately.
          </DialogDescription>
        </DialogHeader>

        {!results ? (
          <>
            <Textarea
              autoFocus
              aria-label="Cloudinary delivery URLs to invalidate"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'https://res.cloudinary.com/demo/image/upload/v1/samples/photo.jpg\nhttps://res.cloudinary.com/demo/image/upload/c_fill,w_300/v1/samples/photo.jpg'}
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
                  disabled={!urls.length || busy}
                  className="gap-2 font-semibold"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Eraser className="w-4 h-4" aria-hidden="true" />}
                  Invalidate {urls.length || ''}
                </Button>
              </div>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="max-h-64 overflow-y-auto cd-scroll space-y-1.5 pr-1">
              {results.map((r, i) => (
                <div key={i} className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-sunken border border-line">
                  {r.success ? (
                    <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-mono text-foreground truncate">{r.url}</p>
                    {!r.success && <p className="text-2xs text-danger mt-0.5">{r.error}</p>}
                  </div>
                </div>
              ))}
            </div>
            <DialogFooter className="items-center sm:justify-between gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">
                {results.filter((r) => r.success).length} of {results.length} invalidated
              </span>
              <Button type="button" onClick={() => onOpenChange(false)} className="font-semibold">
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
