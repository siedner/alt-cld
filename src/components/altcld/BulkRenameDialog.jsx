import React, { useState, useMemo, useEffect, useId } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ArrowRight, Loader2 } from 'lucide-react';

function splitId(publicId) {
  if (publicId.includes('/')) {
    const parts = publicId.split('/');
    return { parent: parts.slice(0, -1).join('/') + '/', name: parts.pop() };
  }
  return { parent: '', name: publicId };
}

function applyRename(name, idx, opts) {
  let out = name;
  if (opts.find) {
    out = opts.replaceAll
      ? out.split(opts.find).join(opts.replace)
      : out.replace(opts.find, opts.replace);
  }
  out = `${opts.prefix}${out}${opts.suffix}`;
  if (opts.numbering) {
    const num = String(opts.startAt + idx).padStart(opts.padding, '0');
    out = `${out}${opts.numberSep}${num}`;
  }
  return out;
}

const inputCls = 'bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand';

export default function BulkRenameDialog({ open, onOpenChange, assets, onApply }) {
  const uid = useId();
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [replaceAll, setReplaceAll] = useState(true);
  const [numbering, setNumbering] = useState(false);
  const [startAt, setStartAt] = useState(1);
  const [padding, setPadding] = useState(2);
  const [numberSep, setNumberSep] = useState('-');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPrefix('');
    setSuffix('');
    setFind('');
    setReplace('');
    setReplaceAll(true);
    setNumbering(false);
    setStartAt(1);
    setPadding(2);
    setNumberSep('-');
    setBusy(false);
  }, [open]);

  const renames = useMemo(() => {
    const opts = {
      prefix,
      suffix,
      find,
      replace,
      replaceAll,
      numbering,
      startAt: Number(startAt) || 0,
      padding: Number(padding) || 0,
      numberSep,
    };
    return assets.map((a, i) => {
      const { parent, name } = splitId(a.public_id);
      const newName = applyRename(name, i, opts);
      return { asset: a, from: name, to: newName, newPublicId: `${parent}${newName}` };
    });
  }, [assets, prefix, suffix, find, replace, replaceAll, numbering, startAt, padding, numberSep]);

  const changedCount = renames.filter((r) => r.from !== r.to).length;

  const handleApply = async () => {
    setBusy(true);
    await onApply(renames.filter((r) => r.from !== r.to));
    setBusy(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Bulk rename {assets.length} file{assets.length > 1 ? 's' : ''}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 max-h-[60vh] overflow-y-auto cd-scroll pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-prefix`} className="text-xs text-muted-foreground">Prefix</Label>
              <Input id={`${uid}-prefix`} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="e.g. hero_" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-suffix`} className="text-xs text-muted-foreground">Suffix</Label>
              <Input id={`${uid}-suffix`} value={suffix} onChange={(e) => setSuffix(e.target.value)} placeholder="e.g. _final" className={inputCls} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor={`${uid}-find`} className="text-xs text-muted-foreground">Find &amp; replace</Label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                Replace all
                <Switch checked={replaceAll} onCheckedChange={setReplaceAll} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input id={`${uid}-find`} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find" className={inputCls} />
              <Input aria-label="Replace with" value={replace} onChange={(e) => setReplace(e.target.value)} placeholder="Replace with" className={inputCls} />
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs text-muted-foreground">Append sequential number</span>
              <Switch checked={numbering} onCheckedChange={setNumbering} />
            </label>
            {numbering && (
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-start`} className="text-2xs text-muted-foreground">Start at</Label>
                  <Input id={`${uid}-start`} type="number" value={startAt} onChange={(e) => setStartAt(e.target.value)} className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-digits`} className="text-2xs text-muted-foreground">Digits</Label>
                  <Input id={`${uid}-digits`} type="number" min={1} max={6} value={padding} onChange={(e) => setPadding(e.target.value)} className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-sep`} className="text-2xs text-muted-foreground">Separator</Label>
                  <Input id={`${uid}-sep`} value={numberSep} onChange={(e) => setNumberSep(e.target.value)} placeholder="-" className={inputCls} />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Preview</p>
            <div className="rounded-lg border border-line bg-sunken divide-y divide-line">
              {renames.slice(0, 6).map((r, i) => (
                <div key={i} className="flex items-center gap-2 px-3 py-2 text-xs font-mono">
                  <span className="text-subtle truncate flex-1 text-right">{r.from}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-subtle shrink-0" aria-hidden="true" />
                  <span className={`truncate flex-1 ${r.from !== r.to ? 'text-foreground' : 'text-subtle'}`}>{r.to}</span>
                </div>
              ))}
              {renames.length > 6 && (
                <div className="px-3 py-2 text-2xs text-subtle text-center tabular-nums">
                  + {renames.length - 6} more
                </div>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="text-foreground hover:text-foreground hover:bg-fill-strong">
            Cancel
          </Button>
          <Button type="button" onClick={handleApply} disabled={busy || changedCount === 0} className="font-semibold">
            {busy ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" /> : null}
            Rename {changedCount} file{changedCount !== 1 ? 's' : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
