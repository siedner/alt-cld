import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, Link2, Loader2, ImagePlus } from 'lucide-react';
import { cld, escapeSearch, optimizedUrl } from '@/lib/cloudinaryApi';

// Picker for reference images: browse/search the current cloud's image
// library (sent as managed-asset references by asset_id) or add an external
// HTTPS URL. Selecting calls onPick once and closes.
export default function ReferencePicker({ open, onOpenChange, profile, onPick }) {
  const [search, setSearch] = useState('');
  const [url, setUrl] = useState('');
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const reqRef = useRef(0);

  const load = useCallback(async (term) => {
    if (!profile) return;
    const reqId = ++reqRef.current;
    setLoading(true);
    setError(null);
    try {
      const s = escapeSearch(term);
      const expression = s
        ? `(resource_type:image AND NOT (format:mp3 OR format:wav OR format:ogg OR format:m4a OR format:aac OR format:flac)) AND (filename:${s}* OR public_id:${s}*)`
        : '(resource_type:image AND NOT (format:mp3 OR format:wav OR format:ogg OR format:m4a OR format:aac OR format:flac))';
      const data = await cld('search', profile.id, {
        expression,
        max_results: 60,
        sort_by: [{ created_at: 'desc' }],
      });
      if (reqId !== reqRef.current) return;
      setImages(data.resources || []);
    } catch (e) {
      if (reqId === reqRef.current) setError(e.message);
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setUrl('');
    load('');
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => load(search), 350);
    return () => clearTimeout(t);
  }, [search, open, load]);

  const pickAsset = (asset) => {
    onPick({ kind: 'asset', asset_id: asset.asset_id, thumb: asset.secure_url, label: asset.public_id.split('/').pop() });
    onOpenChange(false);
  };

  const addUrl = () => {
    const u = url.trim();
    if (!/^https:\/\//i.test(u)) return;
    onPick({ kind: 'url', url: u, thumb: u, label: u.split('/').pop().split('?')[0] || u });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ImagePlus className="w-4 h-4 text-brand" aria-hidden="true" /> Add reference image
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Pick an image from this cloud, or reference an external HTTPS URL.
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2">
          <Input
            aria-label="External reference image HTTPS URL"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') addUrl(); }}
            placeholder="https://example.com/reference.png"
            className="bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand font-mono text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={addUrl}
            disabled={!/^https:\/\//i.test(url.trim())}
            className="gap-1.5 bg-card border-line text-foreground hover:bg-fill-strong shrink-0"
          >
            <Link2 className="w-4 h-4" aria-hidden="true" /> Add URL
          </Button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-subtle" aria-hidden="true" />
          <Input
            aria-label="Search library images"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search library…"
            className="pl-9 bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand"
          />
        </div>

        <div className="h-[340px] overflow-y-auto cd-scroll rounded-xl border border-line bg-sunken p-2">
          {loading ? (
            <div role="status" className="h-full flex items-center justify-center text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-brand" aria-hidden="true" />
            </div>
          ) : error ? (
            <div role="alert" className="h-full flex items-center justify-center text-danger text-sm px-4 text-center">{error}</div>
          ) : images.length === 0 ? (
            <div className="h-full flex items-center justify-center text-subtle text-sm">No images found</div>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {images.map((asset) => (
                <button
                  key={asset.asset_id || asset.public_id}
                  type="button"
                  onClick={() => pickAsset(asset)}
                  title={asset.public_id}
                  className="group relative aspect-square overflow-hidden rounded-lg border border-line hover:border-brand transition-colors"
                >
                  <img
                    src={optimizedUrl(asset.secure_url, 'c_fill,w_200,h_200,g_auto,f_auto,q_auto')}
                    alt={asset.public_id}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  <span className="cd-hover-reveal absolute inset-x-0 bottom-0 px-1.5 py-1 text-2xs text-left text-white bg-black/75 truncate">
                    {asset.public_id.split('/').pop()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
