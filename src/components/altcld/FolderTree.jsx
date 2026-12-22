import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Plus, Loader2, Layers, Folder } from 'lucide-react';
import FolderNode from './FolderNode';
import AssetFilters from './AssetFilters';
import { isInternalAssetDrag, isExternalFileDrag, readDraggedAssetKeys } from '@/lib/assetDrag';
import SegmentThumb from './SegmentThumb';

const TAB_SWITCH_HOVER_MS = 450;
const AUTO_SCROLL_EDGE_PX = 36;
const AUTO_SCROLL_MAX_PX = 9;

export default function FolderTree({
  folders,
  activeFolder,
  viewMode,
  onViewModeChange,
  onSelect,
  onCreateFolder,
  onDeleteFolder,
  onDropFiles,
  onDropAssets,
  isDraggingAssets = false,
  onLoadChildren,
  loading,
  filter,
  onFilter,
  formats,
  onFormats,
  availableFormats,
}) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [rootDrop, setRootDrop] = useState(false);
  const [tabHover, setTabHover] = useState(false);

  const [expandedSet, setExpandedSet] = useState(() => new Set());
  const [childrenMap, setChildrenMap] = useState({});
  const [loadingSet, setLoadingSet] = useState(() => new Set());
  const [refreshKey, setRefreshKey] = useState(0);

  const inflightRef = useRef(new Set());
  const rootDragDepthRef = useRef(0);
  const tabTimerRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const scrollVelRef = useRef(0);
  const scrollRafRef = useRef(null);

  const stopAutoScroll = useCallback(() => {
    scrollVelRef.current = 0;
    if (scrollRafRef.current) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
  }, []);

  const clearDragOverlays = useCallback(() => {
    rootDragDepthRef.current = 0;
    setRootDrop(false);
    setTabHover(false);
    if (tabTimerRef.current) {
      clearTimeout(tabTimerRef.current);
      tabTimerRef.current = null;
    }
    stopAutoScroll();
  }, [stopAutoScroll]);

  useEffect(() => {
    window.addEventListener('dragend', clearDragOverlays);
    return () => {
      window.removeEventListener('dragend', clearDragOverlays);
      clearDragOverlays();
    };
  }, [clearDragOverlays]);

  useEffect(() => {
    if (!activeFolder || !activeFolder.includes('/')) return;
    const segs = activeFolder.split('/');
    const ancestors = segs.slice(0, -1).map((_, i) => segs.slice(0, i + 1).join('/'));
    setExpandedSet((prev) => {
      if (ancestors.every((a) => prev.has(a))) return prev;
      const next = new Set(prev);
      ancestors.forEach((a) => next.add(a));
      return next;
    });
  }, [activeFolder]);

  const toggleExpand = useCallback((path) => {
    setExpandedSet((prev) => {
      const next = new Set(prev);
      next.has(path) ? next.delete(path) : next.add(path);
      return next;
    });
  }, []);

  const expandFolder = useCallback((path) => {
    setExpandedSet((prev) => {
      if (prev.has(path)) return prev;
      const next = new Set(prev);
      next.add(path);
      return next;
    });
  }, []);

  const loadChildren = useCallback(async (path) => {
    if (childrenMap[path] !== undefined || inflightRef.current.has(path)) return;
    inflightRef.current.add(path);
    setLoadingSet((prev) => new Set(prev).add(path));
    try {
      const data = await onLoadChildren(path);
      setChildrenMap((prev) => ({ ...prev, [path]: data || [] }));
    } finally {
      inflightRef.current.delete(path);
      setLoadingSet((prev) => { const n = new Set(prev); n.delete(path); return n; });
    }
  }, [childrenMap, onLoadChildren]);

  const invalidate = useCallback((parentPath) => {
    setChildrenMap((prev) => {
      const next = { ...prev };
      delete next[parentPath];
      return next;
    });
    setRefreshKey((k) => k + 1);
  }, []);

  const parentOf = (path) => (path.includes('/') ? path.split('/').slice(0, -1).join('/') : '');

  const handleCreate = useCallback(async (fullPath) => {
    await onCreateFolder(fullPath);
    const parent = parentOf(fullPath);
    if (parent === '') setRefreshKey((k) => k + 1);
    else invalidate(parent);
  }, [onCreateFolder, invalidate]);

  const handleDelete = useCallback(async (path) => {
    await onDeleteFolder(path);
    const parent = parentOf(path);
    setExpandedSet((prev) => { const n = new Set(prev); n.delete(path); return n; });
    setChildrenMap((prev) => { const n = { ...prev }; delete n[path]; return n; });
    if (parent === '') setRefreshKey((k) => k + 1);
    else invalidate(parent);
  }, [onDeleteFolder, invalidate]);

  const submitNew = async () => {
    const name = newName.trim();
    setNewName('');
    setCreating(false);
    if (name) await handleCreate(name);
  };

  const canAcceptDrag = (dt) => (
    (!!onDropAssets && isInternalAssetDrag(dt))
    || (!!onDropFiles && isExternalFileDrag(dt))
  );

  const rootDropProps = {
    onDragEnter: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      rootDragDepthRef.current += 1;
      if (rootDragDepthRef.current === 1) setRootDrop(true);
    },
    onDragOver: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = isInternalAssetDrag(e.dataTransfer) ? 'move' : 'copy';
      if (!rootDrop) setRootDrop(true);
    },
    onDragLeave: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.stopPropagation();
      rootDragDepthRef.current = Math.max(0, rootDragDepthRef.current - 1);
      if (rootDragDepthRef.current === 0 || (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget))) {
        rootDragDepthRef.current = 0;
        setRootDrop(false);
      }
    },
    onDrop: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      const internal = isInternalAssetDrag(e.dataTransfer);
      const keys = internal ? readDraggedAssetKeys(e.dataTransfer) : [];
      const files = !internal ? e.dataTransfer.files : null;
      clearDragOverlays();
      if (internal) {
        onDropAssets?.('', keys);
      } else if (files?.length) {
        onDropFiles?.('', files);
      }
    },
  };

  const handleTreeDragOver = (e) => {
    if (!canAcceptDrag(e.dataTransfer)) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let velocity = 0;
    if (e.clientY - rect.top < AUTO_SCROLL_EDGE_PX) {
      const ratio = 1 - Math.max(0, e.clientY - rect.top) / AUTO_SCROLL_EDGE_PX;
      velocity = -Math.ceil(ratio * AUTO_SCROLL_MAX_PX);
    } else if (rect.bottom - e.clientY < AUTO_SCROLL_EDGE_PX) {
      const ratio = 1 - Math.max(0, rect.bottom - e.clientY) / AUTO_SCROLL_EDGE_PX;
      velocity = Math.ceil(ratio * AUTO_SCROLL_MAX_PX);
    }
    scrollVelRef.current = velocity;
    if (velocity !== 0 && !scrollRafRef.current) {
      const step = () => {
        if (!scrollVelRef.current || !scrollContainerRef.current) {
          scrollRafRef.current = null;
          return;
        }
        scrollContainerRef.current.scrollTop += scrollVelRef.current;
        scrollRafRef.current = requestAnimationFrame(step);
      };
      scrollRafRef.current = requestAnimationFrame(step);
    } else if (velocity === 0) {
      stopAutoScroll();
    }
  };

  const handleTreeDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) stopAutoScroll();
  };

  const isFolderMode = viewMode === 'folder';

  const foldersTabDropProps = !isFolderMode ? {
    onDragEnter: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
      setTabHover(true);
      if (!tabTimerRef.current) {
        tabTimerRef.current = setTimeout(() => {
          tabTimerRef.current = null;
          setTabHover(false);
          onViewModeChange('folder');
        }, TAB_SWITCH_HOVER_MS);
      }
    },
    onDragOver: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
    },
    onDragLeave: (e) => {
      if (e.currentTarget.contains(e.relatedTarget)) return;
      setTabHover(false);
      if (tabTimerRef.current) {
        clearTimeout(tabTimerRef.current);
        tabTimerRef.current = null;
      }
    },
    onDrop: (e) => {
      if (!canAcceptDrag(e.dataTransfer)) return;
      e.preventDefault();
      clearDragOverlays();
      onViewModeChange('folder');
    },
  } : {};

  return (
    <nav aria-label="Library navigation" className="flex flex-col h-full">
      {/* Folder view / All assets segmented toggle */}
      <div role="group" aria-label="Browse mode" className="cd-segments mb-4 bg-fill-strong">
        <SegmentThumb index={isFolderMode ? 0 : 1} count={2} />
        <button
          type="button"
          onClick={() => onViewModeChange('folder')}
          aria-pressed={isFolderMode}
          {...foldersTabDropProps}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors ${
            tabHover
              ? 'bg-brand/25 ring-1 ring-brand text-foreground'
              : isFolderMode
                ? 'text-foreground'
                : 'text-subtle hover:text-foreground'
          }`}
        >
          <Folder className="w-3.5 h-3.5" aria-hidden="true" /> Folders
        </button>
        <button
          type="button"
          onClick={() => onViewModeChange('all')}
          aria-pressed={!isFolderMode}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors ${
            !isFolderMode ? 'text-foreground' : 'text-subtle hover:text-foreground'
          }`}
        >
          <Layers className="w-3.5 h-3.5" aria-hidden="true" /> All Assets
        </button>
      </div>

      {!isFolderMode ? (
        <AssetFilters
          filter={filter}
          onFilter={onFilter}
          formats={formats}
          onFormats={onFormats}
          availableFormats={availableFormats}
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-2 mb-1.5 gap-2">
            <span className="text-xs font-medium text-subtle">Folders</span>
            {isDraggingAssets ? (
              <span className="text-2xs font-medium text-brand truncate">Drop to move / copy</span>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="p-1 rounded-md hover:bg-fill-strong text-subtle hover:text-foreground transition-colors"
                title="New folder"
                aria-label="Create new root folder"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div
            ref={scrollContainerRef}
            onDragOver={handleTreeDragOver}
            onDragLeave={handleTreeDragLeave}
            onDrop={stopAutoScroll}
            className="flex-1 overflow-y-auto cd-scroll space-y-0.5 pr-0.5"
          >
            <button
              type="button"
              onClick={() => onSelect('')}
              aria-current={activeFolder === '' ? 'location' : undefined}
              {...rootDropProps}
              className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                rootDrop
                  ? 'bg-brand/20 ring-1 ring-inset ring-brand/75 text-foreground'
                  : activeFolder === ''
                    ? 'bg-fill-strong text-foreground'
                    : 'text-foreground hover:bg-fill hover:text-foreground'
              }`}
            >
              <Folder
                className={`w-4 h-4 shrink-0 transition-colors ${
                  rootDrop || activeFolder === '' ? 'text-brand' : 'text-subtle group-hover:text-muted-foreground'
                }`}
                aria-hidden="true"
              />
              <span className="flex-1 text-left truncate">Root</span>
              {rootDrop && (
                <span className="pointer-events-none text-2xs font-medium text-brand shrink-0">
                  Drop
                </span>
              )}
            </button>

            {loading ? (
              <div className="flex items-center gap-2 px-2.5 py-2 text-muted-foreground text-xs">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" aria-hidden="true" /> Loading folders…
              </div>
            ) : (
              folders.map((f) => (
                <FolderNode
                  key={f.path}
                  node={f}
                  depth={0}
                  activeFolder={activeFolder}
                  expandedSet={expandedSet}
                  onToggleExpand={toggleExpand}
                  onExpand={expandFolder}
                  childrenMap={childrenMap}
                  loadingSet={loadingSet}
                  onSelect={onSelect}
                  onLoadChildren={loadChildren}
                  onCreateFolder={handleCreate}
                  onDeleteFolder={handleDelete}
                  onDropFiles={onDropFiles}
                  onDropAssets={onDropAssets}
                  refreshKey={refreshKey}
                />
              ))
            )}

            {!loading && folders.length === 0 && !creating && (
              <div className="px-2.5 py-2 text-subtle text-xs">No folders yet</div>
            )}

            {creating && (
              <div className="px-1 py-1">
                <input
                  autoFocus
                  aria-label="New folder name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Enter') submitNew();
                    if (e.key === 'Escape') { setCreating(false); setNewName(''); }
                  }}
                  onBlur={submitNew}
                  placeholder="Folder name"
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg bg-sunken border border-brand/60 text-foreground placeholder:text-subtle outline-none focus:ring-1 focus:ring-brand"
                />
              </div>
            )}
          </div>
        </>
      )}
    </nav>
  );
}
