import React, { useState } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GripVertical, Loader2, Pencil, Plus, Save, X } from 'lucide-react';
import { opDef } from './registry';
import WebOptimizationPanel from './WebOptimizationPanel';

// Studio sidebar — the op pipeline. Top section lists the applied ops in
// pipeline order (drag to re-sequence — Cloudinary applies components
// sequentially, so order changes the result); bottom section adds new ops.
export default function OpsSidebar({
  ops,
  pendingId,
  availableOps,
  onAdd,
  onRemove,
  onReorder,
  onEdit,
  onParamsChange,
  isInteractiveOp,
  asset,
  profile,
  saveMode,
  onSaveModeChange,
  saveName,
  onSaveNameChange,
  savePlaceholder,
  saving,
  canSave,
  pendingHint,
  onSave,
  optimization,
  onOptimizationChange,
  previewBackground,
  onPreviewBackgroundChange,
  outputSummary,
}) {
  const activeTypes = new Set(ops.map((o) => o.type));
  const [browsing, setBrowsing] = useState(false);
  const showAddable = ops.length === 0 || browsing;
  const addable = availableOps.filter((d) => !activeTypes.has(d.type));

  const handleDragEnd = (result) => {
    if (!result.destination || result.destination.index === result.source.index) return;
    onReorder(result.source.index, result.destination.index);
  };

  return (
    <aside className="w-80 shrink-0 border-l max-md:w-full max-md:flex-1 max-md:min-h-0 max-md:border-l-0 max-md:border-t border-line bg-background flex flex-col">
      <div className="flex-1 overflow-y-auto cd-scroll p-4 space-y-4">
        {/* Applied pipeline, in emission order */}
        <div>
          <Label className="text-subtle text-xs font-medium block px-1 mb-2">Pipeline</Label>
          {ops.length === 0 ? (
            <p className="px-1 text-xs text-subtle leading-relaxed">
              No operations yet — add one below. Drag to reorder; operations run top to bottom.
            </p>
          ) : (
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="pipeline">
                {(dropProvided) => (
                  <div ref={dropProvided.innerRef} {...dropProvided.droppableProps} className="space-y-2">
                    {ops.map((op, index) => {
                      const def = opDef(op.type);
                      const Icon = def.icon;
                      const Panel = def.Panel;
                      const pending = op.id === pendingId;
                      return (
                        <Draggable key={op.id} draggableId={op.id} index={index}>
                          {(dragProvided, snapshot) => (
                            <div
                              ref={dragProvided.innerRef}
                              {...dragProvided.draggableProps}
                              className={`rounded-xl border transition-colors bg-card ${
                                pending
                                  ? 'border-warning/70 bg-warning/5'
                                  : snapshot.isDragging
                                    ? 'border-brand shadow-xl'
                                    : 'border-brand/45 bg-brand/5'
                              }`}
                            >
                              <div className="flex items-center gap-2 px-2 py-2.5">
                                <span
                                  {...dragProvided.dragHandleProps}
                                  className="shrink-0 text-subtle hover:text-foreground cursor-grab active:cursor-grabbing"
                                  title="Drag to reorder"
                                  aria-label={`Reorder ${def.label}`}
                                >
                                  <GripVertical className="w-4 h-4" aria-hidden="true" />
                                </span>
                                <Icon className="w-4 h-4 shrink-0 text-brand" aria-hidden="true" />
                                <span className="flex-1 min-w-0">
                                  <span className="block text-sm font-medium text-foreground truncate">{def.label}</span>
                                  {pending && (
                                    <span className="block text-2xs text-warning">editing — confirm on canvas</span>
                                  )}
                                </span>
                                {!pending && isInteractiveOp(op) && (
                                  <button
                                    type="button"
                                    onClick={() => onEdit(op.id)}
                                    title="Edit on canvas"
                                    aria-label={`Edit ${def.label} on canvas`}
                                    className="shrink-0 p-1 rounded-md text-muted-foreground hover:bg-fill-strong hover:text-foreground transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onRemove(op.id)}
                                  title="Remove"
                                  aria-label={`Remove ${def.label}`}
                                  className="shrink-0 p-1 rounded-md text-muted-foreground hover:bg-danger/10 hover:text-danger transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                              {Panel && (
                                <div className="px-3 pb-3 pt-2 border-t border-line">
                                  <Panel
                                    params={op.params}
                                    onChange={(patch) => onParamsChange(op.type, patch)}
                                    asset={asset}
                                    profile={profile}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </Draggable>
                      );
                    })}
                    {dropProvided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          )}
        </div>

        {/* Available operations */}
        {addable.length > 0 && (
          <div>
            {ops.length === 0 ? (
              <Label className="text-subtle text-xs font-medium block px-1 mb-2">Add operation</Label>
            ) : (
              <button
                type="button"
                onClick={() => setBrowsing((v) => !v)}
                aria-expanded={browsing}
                className="w-full flex items-center justify-center gap-1.5 mb-2 px-3 py-2 rounded-xl border border-dashed border-line-strong text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-fill transition-colors"
              >
                <Plus className={`w-4 h-4 transition-transform duration-150 ${browsing ? 'rotate-45' : ''}`} aria-hidden="true" />
                {browsing ? 'Close' : 'Add operation'}
              </button>
            )}
            {showAddable && <div className="cd-reveal space-y-1.5">
              {addable.map((def) => {
                const Icon = def.icon;
                return (
                  <button
                    key={def.type}
                    type="button"
                    onClick={() => { setBrowsing(false); onAdd(def.type); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left rounded-xl border border-line bg-card hover:bg-fill hover:border-line-strong transition-colors"
                  >
                    <Icon className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium text-foreground">{def.label}</span>
                      <span className="block text-2xs text-subtle truncate">{def.desc}</span>
                    </span>
                    <Plus className="w-4 h-4 shrink-0 text-subtle" aria-hidden="true" />
                  </button>
                );
              })}
            </div>}
          </div>
        )}
        {optimization && <WebOptimizationPanel value={optimization} onChange={onOptimizationChange} ops={ops} previewBackground={previewBackground} onPreviewBackgroundChange={onPreviewBackgroundChange} />}
      </div>

      {/* Save bar */}
      <div className="border-t border-line p-4 max-md:p-3 space-y-3 max-md:space-y-2 bg-sunken/80 shrink-0">
        <div role="group" aria-label="Save mode" className="flex gap-1.5">
          <button
            type="button"
            onClick={() => onSaveModeChange('overwrite')}
            aria-pressed={saveMode === 'overwrite'}
            className={`flex-1 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
              saveMode === 'overwrite' ? 'border-brand bg-brand/10 text-foreground' : 'border-line text-muted-foreground hover:bg-fill hover:text-foreground'
            }`}
          >
            Overwrite
          </button>
          <button
            type="button"
            onClick={() => onSaveModeChange('copy')}
            aria-pressed={saveMode === 'copy'}
            className={`flex-1 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
              saveMode === 'copy' ? 'border-brand bg-brand/10 text-foreground' : 'border-line text-muted-foreground hover:bg-fill hover:text-foreground'
            }`}
          >
            Save as copy
          </button>
        </div>
        {saveMode === 'copy' && (
          <Input
            aria-label="New asset name"
            value={saveName}
            onChange={(e) => onSaveNameChange(e.target.value)}
            placeholder={savePlaceholder}
            className="bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand h-9"
          />
        )}
        {outputSummary && <p className="text-2xs text-muted-foreground leading-snug">{outputSummary}</p>}
        {pendingHint && <p className="text-2xs text-warning px-1">{pendingHint}</p>}
        <Button
          type="button"
          onClick={onSave}
          disabled={!canSave}
          className="w-full font-semibold disabled:opacity-40 gap-2"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
          {saveMode === 'overwrite' ? 'Apply & overwrite' : 'Save as new asset'}
        </Button>
      </div>
    </aside>
  );
}
