import React, { useState, useEffect } from 'react';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Replace, Copy, SkipForward, Check } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';

const OPTIONS = [
  {
    value: 'replace',
    label: 'Replace existing',
    desc: 'Overwrite the current asset with the new one. The old version is permanently replaced.',
    icon: Replace,
    tone: 'text-danger',
  },
  {
    value: 'keep',
    label: 'Keep both',
    desc: 'Upload as a new file with a numbered name (e.g. photo-1). Nothing is overwritten.',
    icon: Copy,
    tone: 'text-success',
  },
  {
    value: 'skip',
    label: 'Skip conflicts',
    desc: 'Don’t upload the conflicting files. Non-conflicting files still upload.',
    icon: SkipForward,
    tone: 'text-muted-foreground',
  },
];

function ConflictRow({ item, choice }) {
  let resultLabel = item.publicId;
  let resultTone = 'text-foreground';
  if (choice === 'replace') { resultLabel = `${item.publicId} (overwritten)`; resultTone = 'text-danger'; }
  else if (choice === 'keep') { resultLabel = item.keepId; resultTone = 'text-success'; }
  else if (choice === 'skip') { resultLabel = 'Skipped'; resultTone = 'text-subtle line-through'; }

  return (
    <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-sunken border border-line">
      <AlertTriangle className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-foreground truncate font-medium">{item.name}</p>
        <p className={`text-2xs font-mono truncate ${resultTone}`}>{resultLabel}</p>
      </div>
    </div>
  );
}

export default function ConflictDialog({ open, conflicts, totalCount, onResolve, onCancel }) {
  const [choice, setChoice] = useState('keep');
  const [invalidate, setInvalidate] = useState(true);

  useEffect(() => { if (open) { setChoice('keep'); setInvalidate(true); } }, [open]);

  const conflictCount = conflicts.length;
  const cleanCount = totalCount - conflictCount;

  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <AlertDialogContent className="max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2.5">
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-warning/15 border border-warning/25">
              <AlertTriangle className="w-4 h-4 text-warning" aria-hidden="true" />
            </span>
            {conflictCount} file{conflictCount === 1 ? '' : 's'} already exist
          </AlertDialogTitle>
          <AlertDialogDescription className="text-muted-foreground">
            {conflictCount} of {totalCount} file{totalCount === 1 ? '' : 's'} would overwrite an existing asset.
            Choose how to handle all conflicting files.
            {cleanCount > 0 && (
              <span className="block mt-1 text-success">
                {cleanCount} non-conflicting file{cleanCount === 1 ? '' : 's'} will upload normally.
              </span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2" role="radiogroup" aria-label="Conflict resolution">
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = choice === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setChoice(opt.value)}
                className={`w-full flex items-start gap-3 text-left p-3 rounded-xl border transition-colors ${
                  selected ? 'border-brand bg-brand/10' : 'border-line hover:border-line-strong bg-sunken'
                }`}
              >
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${opt.tone}`} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{opt.label}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-brand" aria-hidden="true" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{opt.desc}</p>
                </div>
              </button>
            );
          })}
        </div>

        {choice === 'replace' && (
          <label className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl border border-line bg-sunken cursor-pointer">
            <Checkbox
              checked={invalidate}
              onCheckedChange={(v) => setInvalidate(!!v)}
              className="mt-0.5 border-line-strong data-[state=checked]:bg-brand-fill data-[state=checked]:text-on-brand data-[state=checked]:border-brand"
            />
            <div className="min-w-0">
              <span className="text-sm font-medium text-foreground">Invalidate CDN cache</span>
              <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                Purges cached copies on Cloudinary’s CDN so viewers see the updated file right away.
              </p>
            </div>
          </label>
        )}

        <div className="max-h-44 overflow-y-auto cd-scroll space-y-1.5 pr-1">
          {conflicts.map((c) => (
            <ConflictRow key={c.publicId} item={c} choice={choice} />
          ))}
        </div>

        <AlertDialogFooter>
          <Button type="button" variant="ghost" onClick={onCancel} className="text-foreground hover:text-foreground hover:bg-fill-strong">
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => onResolve(choice, choice === 'replace' ? invalidate : false)}
            className="font-semibold"
          >
            {choice === 'replace' && 'Replace & Upload'}
            {choice === 'keep' && 'Keep Both & Upload'}
            {choice === 'skip' && (cleanCount > 0 ? `Upload ${cleanCount} & Skip Rest` : 'Skip All')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
