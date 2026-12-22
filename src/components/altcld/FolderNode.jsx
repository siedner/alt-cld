import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Folder, FolderOpen, Loader2, ChevronRight } from 'lucide-react';
import {
  ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuSeparator,
} from '@/components/ui/context-menu';
import { isInternalAssetDrag, isExternalFileDrag, readDraggedAssetKeys } from '@/lib/assetDrag';

const EXPAND_HOVER_MS = 750;

export default function FolderNode({
  node,
  depth,
  activeFolder,
  expandedSet,
  onToggleExpand,
  onExpand,
  childrenMap,
  loadingSet,
  onSelect,
  onLoadChildren,
  onCreateFolder,
  onDeleteFolder,
  onDropFiles,
  onDropAssets,
  refreshKey,
}) {
  const isActive = activeFolder === node.path;
  const isExpanded = expandedSet.has(node.path);
  const isLoading = loadingSet.has(node.path);
  const children = childrenMap[node.path];
  const hasLoadedChildren = children !== undefined;
  const knownEmpty = hasLoadedChildren && children.length === 0;

  const [dropHover, setDropHover] = useState(false);
  const [expandingSoon, setExpandingSoon] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const dragDepthRef = useRef(0);
  const expandTimerRef = useRef(null);

  const cancelExpandTimer = useCallback(() => {
    if (expandTimerRef.current) {
      clearTimeout(expandTimerRef.current);
      expandTimerRef.current = null;
    }
    setExpandingSoon(false);
  }, []);

  const clearDragState = useCallback(() => {
    dragDepthRef.current = 0;
    setDropHover(false);
    cancelExpandTimer();
  }, [cancelExpandTimer]);

  useEffect(() => {
    if (isExpanded) {
      onLoadChildren(node.path);
      cancelExpandTimer();
    }
  }, [isExpanded, refreshKey, node.path, onLoadChildren, cancelExpandTimer]);

  useEffect(() => {
    window.addEventListener('dragend', clearDragState);
    return () => {
      window.removeEventListener('dragend', clearDragState);
      cancelExpandTimer();
    };
  }, [clearDragState, cancelExpandTimer]);

  const toggle = useCallback((e) => {
    e.stopPropagation();
    onToggleExpand(node.path);
  }, [node.path, onToggleExpand]);

  const canAcceptDrag = (dt) => (
    (!!onDropAssets && isInternalAssetDrag(dt))
    || (!!onDropFiles && isExternalFileDrag(dt))
  );

  const dropProps = {
    onDragEnter: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepthRef.current += 1;
      if (dragDepthRef.current === 1) {
        setDropHover(true);
        if (!isExpanded && !knownEmpty && !expandTimerRef.current) {
          setExpandingSoon(true);
          expandTimerRef.current = setTimeout(() => {
            expandTimerRef.current = null;
            setExpandingSoon(false);
            onExpand(node.path);
          }, EXPAND_HOVER_MS);
        }
      }
    },
    onDragOver: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = isInternalAssetDrag(e.dataTransfer) ? 'move' : 'copy';
      if (!dropHover) setDropHover(true);
    },
    onDragLeave: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.stopPropagation();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0 || (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget))) {
        clearDragState();
      }
    },
    onDrop: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      const internal = isInternalAssetDrag(e.dataTransfer);
      const keys = internal ? readDraggedAssetKeys(e.dataTransfer) : [];
      const files = !internal ? e.dataTransfer.files : null;
      clearDragState();
      if (internal) {
        onDropAssets?.(node.path, keys);
      } else if (files?.length) {
        onDropFiles?.(node.path, files);
      }
    },
  };

  const submitNew = async () => {
    const name = newName.trim();
    setCreating(false);
    setNewName('');
    if (!name) return;
    if (!isExpanded) onExpand(node.path);
    await onCreateFolder(`${node.path}/${name}`);
  };

  const startCreate = () => {
    if (!isExpanded) onExpand(node.path);
    setCreating(true);
  };

  const indent = { paddingLeft: `${depth * 14 + 6}px` };

  return (
    <div>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            {...dropProps}
            style={indent}
            className={`relative overflow-hidden group w-full flex items-center gap-1 pr-2 rounded-lg text-sm transition-colors ${
              dropHover
                ? 'bg-brand/20 ring-1 ring-inset ring-brand/75 text-foreground'
                : isActive
                  ? 'bg-fill-strong text-foreground'
                  : 'text-foreground hover:bg-fill hover:text-foreground'
            }`}
          >
            <button
              type="button"
              onClick={toggle}
              title={isExpanded ? 'Collapse' : 'Expand'}
              aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${node.name}`}
              aria-expanded={isExpanded}
              className={`p-1 rounded-md hover:bg-fill-strong shrink-0 transition-colors ${
                expandingSoon ? 'text-brand' : 'text-subtle hover:text-foreground'
              }`}
            >
              <ChevronRight className={`w-3.5 h-3.5 transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onSelect(node.path)}
              aria-current={isActive ? 'location' : undefined}
              className="flex-1 min-w-0 flex items-center gap-2 py-1.5 text-left font-medium"
            >
              {isActive || isExpanded ? (
                <FolderOpen
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    dropHover || isActive ? 'text-brand' : 'text-subtle group-hover:text-muted-foreground'
                  }`}
                  aria-hidden="true"
                />
              ) : (
                <Folder
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    dropHover || isActive ? 'text-brand' : 'text-subtle group-hover:text-muted-foreground'
                  }`}
                  aria-hidden="true"
                />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {dropHover && (
              <span className="pointer-events-none text-2xs font-medium text-brand shrink-0">
                Drop
              </span>
            )}
            {expandingSoon && (
              <span
                aria-hidden="true"
                style={{ '--cd-expand-ms': `${EXPAND_HOVER_MS}ms` }}
                className="cd-expand-progress pointer-events-none absolute inset-x-1 bottom-0 h-[2px] rounded-full bg-brand-fill"
              />
            )}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="p-1.5">
          <ContextMenuItem onClick={startCreate} className="rounded-md cursor-pointer focus:bg-fill-strong">
            New subfolder
          </ContextMenuItem>
          <ContextMenuSeparator className="bg-fill-strong" />
          <ContextMenuItem
            onClick={() => onDeleteFolder(node.path)}
            className="rounded-md text-danger focus:bg-danger/10 focus:text-danger cursor-pointer"
          >
            Delete folder
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {creating && (
        <div style={{ paddingLeft: `${(depth + 1) * 14 + 8}px` }} className="pr-1 py-1">
          <input
            autoFocus
            aria-label={`New subfolder inside ${node.name}`}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') submitNew();
              if (e.key === 'Escape') { setCreating(false); setNewName(''); }
            }}
            onBlur={submitNew}
            placeholder="Subfolder name"
            className="w-full px-2.5 py-1.5 text-sm rounded-lg bg-sunken border border-brand/60 text-foreground placeholder:text-subtle outline-none focus:ring-1 focus:ring-brand"
          />
        </div>
      )}

      {isExpanded && (
        <div className="cd-reveal relative">
          {isLoading && !hasLoadedChildren ? (
            <div style={{ paddingLeft: `${(depth + 1) * 14 + 12}px` }} className="flex items-center gap-2 py-1.5 text-muted-foreground text-xs">
              <Loader2 className="w-3 h-3 animate-spin text-brand" aria-hidden="true" /> Loading…
            </div>
          ) : knownEmpty ? (
            <div style={{ paddingLeft: `${(depth + 1) * 14 + 12}px` }} className="py-1.5 text-subtle text-xs">
              Empty folder
            </div>
          ) : (
            (children || []).map((child) => (
              <FolderNode
                key={child.path}
                node={child}
                depth={depth + 1}
                activeFolder={activeFolder}
                expandedSet={expandedSet}
                onToggleExpand={onToggleExpand}
                onExpand={onExpand}
                childrenMap={childrenMap}
                loadingSet={loadingSet}
                onSelect={onSelect}
                onLoadChildren={onLoadChildren}
                onCreateFolder={onCreateFolder}
                onDeleteFolder={onDeleteFolder}
                onDropFiles={onDropFiles}
                onDropAssets={onDropAssets}
                refreshKey={refreshKey}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
