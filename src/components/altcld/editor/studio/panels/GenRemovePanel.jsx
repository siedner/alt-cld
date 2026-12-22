import React from 'react';
import { BoxSelect, TextCursorInput, Trash2 } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';

const inputCls = 'bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand h-9';

export default function GenRemovePanel({ params, onChange }) {
  const mode = params.mode || 'prompt';

  return (
    <div className="space-y-4">
      <div>
        <Label className="text-subtle text-xs mb-2 block">Select by</Label>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onChange({ mode: 'prompt' })}
            className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
              mode === 'prompt'
                ? 'border-brand bg-brand/10 text-foreground'
                : 'border-line text-subtle hover:bg-fill-strong'
            }`}
          >
            <TextCursorInput className="w-3.5 h-3.5" /> Describe
          </button>
          <button
            type="button"
            onClick={() => onChange({ mode: 'region' })}
            className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
              mode === 'region'
                ? 'border-brand bg-brand/10 text-foreground'
                : 'border-line text-subtle hover:bg-fill-strong'
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" /> Draw area
          </button>
        </div>
      </div>

      {mode === 'prompt' ? (
        <div>
          <Label className="text-subtle text-xs mb-1.5 block">What to remove</Label>
          <Input
            value={params.prompt || ''}
            onChange={(e) => onChange({ prompt: e.target.value })}
            placeholder="e.g. the person on the left"
            className={inputCls}
          />
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-2xs leading-relaxed text-subtle">
            Drag on the image to mark an area. Drag the box to move it, or use its handles to resize.
          </p>
          {params.region ? (
            <div className="flex items-center gap-2 rounded-lg border border-line bg-sunken px-3 py-2">
              <span className="min-w-0 flex-1 text-2xs leading-relaxed text-subtle font-mono">
                x {Math.round(params.region.x)} · y {Math.round(params.region.y)}<br />
                {Math.round(params.region.w)} × {Math.round(params.region.h)} px
              </span>
              <button
                type="button"
                onClick={() => onChange({ region: null })}
                title="Clear selected area"
                className="shrink-0 p-1.5 rounded text-subtle hover:bg-fill-strong hover:text-danger"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-brand/50 bg-brand/5 px-3 py-2 text-2xs text-subtle">
              No area selected yet — draw a box on the image.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
