import React, { useEffect, useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ChevronRight, Folder, FolderOpen, Layers, Loader2, FolderInput } from 'lucide-react';

function DestinationFolder({ node, depth, target, onSelect, onLoadChildren, busy }) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!expanded || children !== null) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.resolve().then(() => onLoadChildren(node.path)).then((data) => {
      if (!cancelled) setChildren(data || []);
    }).catch((err) => {
      if (!cancelled) setError(err.message || 'Could not load subfolders.');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [expanded, children, node.path, onLoadChildren, attempt]);

  const selected = target === node.path;
  const FolderIcon = expanded ? FolderOpen : Folder;

  return (
    <div>
      <div
        style={{ paddingLeft: `${depth * 16 + 4}px` }}
        className={`flex items-center rounded-lg text-sm transition-colors ${
          selected ? 'bg-brand/15 text-brand' : 'text-foreground hover:bg-fill'
        }`}
      >
        <button
          type="button"
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${node.path}`}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          disabled={busy}
          className="p-1.5 rounded-md hover:bg-fill-strong shrink-0 text-subtle"
        >
          <ChevronRight className={`w-3.5 h-3.5 transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={node.path}
          aria-pressed={selected}
          disabled={busy}
          onClick={() => { onSelect(node.path); setExpanded(true); }}
          className="min-w-0 flex-1 flex items-center gap-2 py-2 pr-2.5 text-left font-medium"
        >
          <FolderIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{node.name || node.path.split('/').pop()}</span>
        </button>
      </div>
      {expanded && (
        <div role="group" aria-label={`Subfolders of ${node.path}`}>
          {loading && (
            <div role="status" style={{ paddingLeft: `${(depth + 1) * 16 + 10}px` }} className="flex items-center gap-2 py-2 text-muted-foreground text-xs">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" aria-hidden="true" /> Loading subfolders…
            </div>
          )}
          {error && (
            <div role="alert" style={{ paddingLeft: `${(depth + 1) * 16 + 10}px` }} className="py-2 text-xs text-foreground">
              {error}{' '}
              <button type="button" onClick={() => setAttempt((value) => value + 1)} className="text-brand underline">Retry</button>
            </div>
          )}
          {children?.length === 0 && (
            <div style={{ paddingLeft: `${(depth + 1) * 16 + 10}px` }} className="py-1.5 text-xs text-subtle">No subfolders</div>
          )}
          {children?.map((child) => (
            <DestinationFolder key={child.path} node={child} depth={depth + 1} target={target} onSelect={onSelect} onLoadChildren={onLoadChildren} busy={busy} />
          ))}
        </div>
      )}
    </div>
  );
}

function MoveDestinationPicker({ folders, onLoadChildren, onOpenChange, busy, onMove }) {
  const [target, setTarget] = useState('');

  return (
    <>
      <div className="max-h-72 overflow-y-auto cd-scroll space-y-0.5 py-1 rounded-xl bg-sunken border border-line p-1.5" role="group" aria-label="Destination folder">
        <button
          type="button"
          onClick={() => setTarget('')}
          aria-pressed={target === ''}
          disabled={busy}
          className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
            target === '' ? 'bg-brand/15 text-brand' : 'text-foreground hover:bg-fill'
          }`}
        >
          <Layers className="w-4 h-4" aria-hidden="true" /> Root
        </button>
        {folders.map((folder) => (
          <DestinationFolder key={folder.path} node={folder} depth={0} target={target} onSelect={setTarget} onLoadChildren={onLoadChildren} busy={busy} />
        ))}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="text-foreground hover:text-foreground hover:bg-fill-strong">
          Cancel
        </Button>
        <Button type="button" onClick={() => onMove(target)} disabled={busy} className="font-semibold">
          {busy ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" /> : <FolderInput className="w-4 h-4 mr-1.5" aria-hidden="true" />}
          Move to {target ? `/${target}` : 'Root'}
        </Button>
      </DialogFooter>
    </>
  );
}

export default function MoveDialog({ open, onOpenChange, folders, onLoadChildren, profileId, count, busy, onMove }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Move {count} asset{count > 1 ? 's' : ''}</DialogTitle>
        </DialogHeader>
        {open && <MoveDestinationPicker key={profileId} folders={folders} onLoadChildren={onLoadChildren} onOpenChange={onOpenChange} busy={busy} onMove={onMove} />}
      </DialogContent>
    </Dialog>
  );
}
