import AccountCopy from '@/components/altcld/AccountCopy';
import React, { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';
import { Keyboard, LogOut } from 'lucide-react';
import { profileApi } from '@/api/localClient';
import { cld, checkExisting, uniqueName, buildDeliveryUrl, escapeSearch } from '@/lib/cloudinaryApi';
import { assetFolder, folderExpression } from '@/lib/cloudinaryFolders';
import { assetKey as getAssetKey, assetFileName, isImageAsset } from '@/lib/assetUtils';
import { ASSET_DRAG_MIME, setAssetDragImage } from '@/lib/assetDrag';
import { loadProfileUsage } from '@/lib/usageCache';
import { withViewTransition } from '@/lib/motion';
import { loadAssetTable } from '@/lib/preload';
import CloudSwitcher from '@/components/altcld/CloudSwitcher';
import FolderTree from '@/components/altcld/FolderTree';
import Toolbar from '@/components/altcld/Toolbar';
import AssetContextMenu from '@/components/altcld/AssetContextMenu';
import AssetCard from '@/components/altcld/AssetCard';
import DetailPanel from '@/components/altcld/DetailPanel';
import UploadZone from '@/components/altcld/UploadZone';
import UrlUploadDialog from '@/components/altcld/UrlUploadDialog';
import InvalidateUrlsDialog from '@/components/altcld/InvalidateUrlsDialog';
import BulkActionsBar from '@/components/altcld/BulkActionsBar';
import EditorLauncher from '@/components/altcld/editor/EditorLauncher';
import GenerateLauncher from '@/components/altcld/generate/GenerateLauncher';
import BulkTransformLauncher from '@/components/altcld/BulkTransformLauncher';
import ShortcutsHint from '@/components/altcld/ShortcutsHint';
import MoveDialog from '@/components/altcld/MoveDialog';
import FolderDropDialog from '@/components/altcld/FolderDropDialog';
import ReplaceAssetDialog from '@/components/altcld/ReplaceAssetDialog';
import ConflictDialog from '@/components/altcld/ConflictDialog';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { COMPACT_QUERY, INSPECTOR_OVERLAY_QUERY, TOUCH_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
import ScrollSentinel from '@/components/altcld/ScrollSentinel';
import { AllDisabled, Loading, NoAssets, GridSkeleton, TableSkeleton } from '@/components/altcld/EmptyState';
import CloudProfileDialog from '@/components/altcld/CloudProfileDialog';
import AddAccountDialog from '@/components/altcld/AddAccountDialog';
import Welcome from '@/components/altcld/Welcome';
import ManageAccountsDialog from '@/components/altcld/ManageAccountsDialog';
import CreditIndicator from '@/components/altcld/CreditIndicator';
import ThemeSwitch from '@/components/altcld/ThemeSwitch';
import UsageDialog from '@/components/altcld/UsageDialog';
import { useToast } from '@/components/ui/use-toast';

// Lazy-load AssetTable (@tanstack/react-table) so initial Grid view stays lean.
const AssetTable = lazy(loadAssetTable);

const LOCATION_KEY = 'cd_location';
const sanitizeFolder = (f) => (typeof f === 'string' ? f.replace(/^\/+|\/+$/g, '') : '');
const CARD_SIZE_MIN = 120;
const CARD_SIZE_MAX = 400;
const CARD_SIZE_DEFAULT = 180;

function readInitialLocation() {
  const qs = new URLSearchParams(window.location.search);
  let src;
  if (['cloud', 'folder', 'mode', 'view'].some((k) => qs.has(k))) {
    src = { cloud: qs.get('cloud'), folder: qs.get('folder'), mode: qs.get('mode'), view: qs.get('view') };
  } else {
    try { src = JSON.parse(localStorage.getItem(LOCATION_KEY)) || {}; } catch { src = {}; }
  }
  return {
    cloud: typeof src.cloud === 'string' ? src.cloud : '',
    folder: sanitizeFolder(src.folder),
    mode: src.mode === 'all' ? 'all' : 'folder',
    view: src.view === 'table' ? 'table' : 'grid',
  };
}

export default function Dashboard({ authRequired = false, onLogout } = {}) {
  const { toast } = useToast();
  const initialLocRef = useRef(readInitialLocation());
  const pendingRestoreRef = useRef(true);
  const justAddedRef = useRef(null);
  const [profiles, setProfiles] = useState([]);
  const [activeProfile, setActive] = useState(null);
  const [folderConfig, setFolderConfig] = useState(null);
  const active = useMemo(() => activeProfile && ({
    ...activeProfile,
    folder_mode: folderConfig?.profile === activeProfile ? folderConfig.mode : undefined,
  }), [activeProfile, folderConfig]);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [profileDialog, setProfileDialog] = useState({ open: false, profile: null });
  const [manageAccountsOpen, setManageAccountsOpen] = useState(false);
  const returnToManageRef = useRef(false);
  const [usageProfile, setUsageProfile] = useState(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [folders, setFolders] = useState([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [activeFolder, setActiveFolder] = useState(initialLocRef.current.folder);
  const [viewMode, setViewMode] = useState(initialLocRef.current.mode);

  const [assets, setAssets] = useState([]);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const PAGE_SIZE = 100;

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [formats, setFormats] = useState([]);
  const [dateFilter, setDateFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [openAsset, setOpenAsset] = useState(null);
  const [renameConflict, setRenameConflict] = useState(null);

  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem('cd_sidebar') !== 'closed');
  const isCompact = useMediaQuery(COMPACT_QUERY);
  const inspectorOverlays = useMediaQuery(INSPECTOR_OVERLAY_QUERY);
  const isTouch = useMediaQuery(TOUCH_QUERY);
  // Small screens get a drawer, tracked apart so it never overwrites the desktop preference.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerActive = isCompact && drawerOpen;
  const sidebarRef = useRef(null);
  const [view, setView] = useState(initialLocRef.current.view);
  const [editAsset, setEditAsset] = useState(null);
  const [generateState, setGenerateState] = useState(null);
  const [copyBatch, setCopyBatch] = useState(null);
  const [moveAsset, setMoveAsset] = useState(null);
  const [dropTransfer, setDropTransfer] = useState(null); // { assets, targetFolder }
  const [dropProgress, setDropProgress] = useState(null);
  const [draggingKeys, setDraggingKeys] = useState([]);
  const draggingAssetsRef = useRef([]);
  const [replaceAsset, setReplaceAsset] = useState(null);
  const [urlUploadOpen, setUrlUploadOpen] = useState(false);
  const [bulkTransformSession, setBulkTransformSession] = useState(null);
  const [invalidateOpen, setInvalidateOpen] = useState(false);
  const openUploadRef = useRef(null);
  const uploadToFolderRef = useRef(null);
  const uploadUrlsRef = useRef(null);
  const replaceAssetRef = useRef(null);
  const bulkRef = useRef(null);
  const lastSelectedRef = useRef(null);
  const assetsReqRef = useRef(0);
  const foldersReqRef = useRef(0);

  // ---- Grid card size (Cmd/Ctrl + wheel) + transient HUD ----
  const [cardSize, setCardSize] = useState(() => {
    const v = Number(localStorage.getItem('cd_card_size'));
    return v >= CARD_SIZE_MIN && v <= CARD_SIZE_MAX ? v : CARD_SIZE_DEFAULT;
  });
  const [showZoomHud, setShowZoomHud] = useState(false);
  const zoomHudTimerRef = useRef(null);

  useEffect(() => {
    localStorage.setItem('cd_card_size', String(cardSize));
  }, [cardSize]);

  useEffect(() => () => clearTimeout(zoomHudTimerRef.current), []);

  useEffect(() => {
    localStorage.setItem('cd_sidebar', sidebarOpen ? 'open' : 'closed');
  }, [sidebarOpen]);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const toggleSidebar = useCallback(() => {
    if (isCompact) {
      setDrawerOpen((open) => !open);
      return;
    }
    withViewTransition(sidebarOpen ? 'sidebar-out' : 'sidebar-in', () => setSidebarOpen(!sidebarOpen));
  }, [isCompact, sidebarOpen]);

  // Focus follows the drawer in, and returns to the button that opened it.
  useEffect(() => {
    if (!drawerActive) return undefined;
    const opener = document.activeElement;
    sidebarRef.current?.focus();
    return () => { if (opener instanceof HTMLElement) opener.focus(); };
  }, [drawerActive]);

  const changeView = useCallback((next) => {
    if (next !== view) withViewTransition('view', () => setView(next));
  }, [view]);

  // Opening and closing moves the workspace edge; stepping between assets does not animate.
  const inspectorOpenRef = useRef(false);
  inspectorOpenRef.current = !!openAsset;
  const openInspector = useCallback((asset) => {
    // An overlaying inspector leaves the workspace alone, so there is no edge to move.
    if (inspectorOpenRef.current || inspectorOverlays) setOpenAsset(asset);
    else withViewTransition('inspector-in', () => setOpenAsset(asset));
  }, [inspectorOverlays]);
  const closeInspector = useCallback(() => {
    if (inspectorOverlays) setOpenAsset(null);
    else withViewTransition('inspector-out', () => setOpenAsset(null));
  }, [inspectorOverlays]);

  const flashZoomHud = useCallback(() => {
    setShowZoomHud(true);
    clearTimeout(zoomHudTimerRef.current);
    zoomHudTimerRef.current = setTimeout(() => setShowZoomHud(false), 1600);
  }, []);

  const gridWheelCleanupRef = useRef(null);
  const gridWheelRef = useCallback((el) => {
    gridWheelCleanupRef.current?.();
    gridWheelCleanupRef.current = null;
    if (!el) return;
    const onWheel = (e) => {
      if (!e.metaKey && !e.ctrlKey) return;
      e.preventDefault();
      const step = e.deltaMode === 1 ? e.deltaY * 12 : e.deltaY * 0.5;
      setCardSize((s) => Math.min(CARD_SIZE_MAX, Math.max(CARD_SIZE_MIN, Math.round(s - step))));
      flashZoomHud();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    gridWheelCleanupRef.current = () => el.removeEventListener('wheel', onWheel);
  }, [flashZoomHud]);

  const err = useCallback((e) => {
    toast({ title: 'Error', description: e.message || String(e), variant: 'destructive' });
  }, [toast]);

  const activeObjRef = useRef(null);
  activeObjRef.current = active;

  // Keep page title descriptive for tabs and assistive tech.
  useEffect(() => {
    document.title = active?.label ? `${active.label} — alt.cld` : 'alt.cld';
  }, [active?.label]);

  // ---- Load profiles ----
  const loadProfiles = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoadingProfiles(true);
    const list = await profileApi.list();
    const sorted = [...list].sort((a, b) => {
      const aOrder = Number.isFinite(a.sort_order) ? a.sort_order : Number.MAX_SAFE_INTEGER;
      const bOrder = Number.isFinite(b.sort_order) ? b.sort_order : Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder;
    });
    setProfiles(sorted);
    const enabled = sorted.filter((p) => !p.is_disabled);
    setActive((prev) => {
      if (prev) {
        const updated = enabled.find((p) => p.id === prev.id);
        if (updated) return updated;
      }
      const restored = enabled.find((p) => p.id === initialLocRef.current.cloud);
      return restored || enabled.find((p) => p.is_default) || enabled[0] || null;
    });
    setUsageProfile((curr) => (curr ? enabled.find((p) => p.id === curr.id) || null : null));
    setLoadingProfiles(false);
  }, []);

  const reorderChainRef = useRef(Promise.resolve());
  const reorderSeqRef = useRef(0);

  const reorderProfiles = useCallback((nextProfiles) => {
    const seq = ++reorderSeqRef.current;
    const stamped = nextProfiles.map((profile, index) => ({ ...profile, sort_order: index }));
    const changed = stamped.filter((profile, index) => nextProfiles[index].sort_order !== index);
    setProfiles(stamped);
    if (!changed.length) return Promise.resolve();

    const task = reorderChainRef.current
      .catch(() => {})
      .then(() => Promise.all(
        changed.map((profile) => profileApi.update(profile.id, { sort_order: profile.sort_order })),
      ))
      .catch((e) => {
        if (seq === reorderSeqRef.current) {
          err(e);
          loadProfiles({ silent: true });
        }
      });
    reorderChainRef.current = task;
    return task;
  }, [loadProfiles, err]);

  useEffect(() => { loadProfiles(); }, [loadProfiles]);

  useEffect(() => {
    if (!activeProfile || activeProfile.is_disabled) {
      setFolderConfig(null);
      setAssets([]);
      setFolders([]);
      setOpenAsset(null);
      setSelectedIds([]);
      return undefined;
    }
    let cancelled = false;
    cld('folderMode', activeProfile.id).then((data) => {
      if (!cancelled) setFolderConfig({ profile: activeProfile, mode: data.folder_mode });
    }).catch((e) => { if (!cancelled) err(e); });
    return () => { cancelled = true; };
  }, [activeProfile, err]);

  // ---- Build search expression ----
  const buildExpression = useCallback(() => {
    const parts = [];
    if (viewMode === 'folder') {
      parts.push(folderExpression(activeFolder, active?.folder_mode));
    }
    if (search.trim()) {
      const s = escapeSearch(search);
      parts.push(`(filename:${s}* OR public_id:${s}*)`);
    }
    if (filter === 'image') parts.push('resource_type:image AND NOT (format:mp3 OR format:wav OR format:ogg OR format:m4a OR format:aac OR format:flac)');
    else if (filter === 'video') parts.push('resource_type:video');
    else if (filter === 'audio') parts.push('format:mp3 OR format:wav OR format:ogg OR format:m4a OR format:aac OR format:flac');
    else if (filter === 'raw') parts.push('resource_type:raw');
    if (formats.length) parts.push(formats.map((f) => `format:${f}`).join(' OR '));
    if (dateFilter !== 'all') {
      const days = dateFilter === 'today' ? 1 : dateFilter === 'week' ? 7 : 30;
      const since = Math.floor((Date.now() - days * 24 * 60 * 60 * 1000) / 1000);
      parts.push(`created_at>${since}`);
    }
    return parts.map((p) => `(${p})`).join(' AND ');
  }, [viewMode, activeFolder, active?.folder_mode, search, filter, formats, dateFilter]);

  // ---- Mutation consistency layer ----
  const OP_TTL = 60000;
  const pendingOpsRef = useRef([]);
  const settleTimersRef = useRef([]);
  const loadAssetsRef = useRef(null);

  const inCurrentView = useCallback((asset) => {
    if (viewMode !== 'folder') return true;
    return assetFolder(asset) === activeFolder;
  }, [viewMode, activeFolder]);

  const reconcile = useCallback((list, { firstPage = false } = {}) => {
    const now = Date.now();
    const ops = pendingOpsRef.current.filter((op) => now - op.at < OP_TTL);
    const done = new Set();
    let out = list;
    for (const op of ops) {
      if (op.type === 'remove') {
        const ids = new Set(op.ids);
        if (out.some((a) => ids.has(a.public_id))) out = out.filter((a) => !ids.has(a.public_id));
        else if (firstPage) done.add(op);
      } else if (op.type === 'rename') {
        const hasNew = out.some((a) => a.public_id === op.to);
        const hasOld = out.some((a) => a.public_id === op.from);
        if (hasOld) {
          out = hasNew
            ? out.filter((a) => a.public_id !== op.from)
            : out.map((a) => (a.public_id === op.from ? op.asset : a));
        } else if (hasNew) {
          if (firstPage) done.add(op);
        } else if (firstPage && inCurrentView(op.asset)) {
          out = [op.asset, ...out];
        }
      } else if (op.type === 'upsert') {
        const idx = out.findIndex((a) => a.public_id === op.asset.public_id);
        if (idx !== -1) {
          if ((out[idx].version || 0) >= (op.asset.version || 0) && assetFolder(out[idx]) === assetFolder(op.asset)) { if (firstPage) done.add(op); }
          else out = out.map((a, i) => (i === idx ? { ...a, ...op.asset } : a));
        } else if (firstPage && inCurrentView(op.asset)) {
          out = [op.asset, ...out];
        }
      }
    }
    pendingOpsRef.current = ops.filter((op) => !done.has(op));
    return out.filter(inCurrentView);
  }, [inCurrentView]);

  const scheduleSettle = useCallback(() => {
    settleTimersRef.current.forEach(clearTimeout);
    settleTimersRef.current = [2500, 8000].map((ms) => setTimeout(() => {
      const profile = activeObjRef.current;
      if (profile) loadAssetsRef.current?.(profile, { isRefresh: true });
    }, ms));
  }, []);
  useEffect(() => () => settleTimersRef.current.forEach(clearTimeout), []);

  const addPendingOp = useCallback((op) => {
    pendingOpsRef.current = [...pendingOpsRef.current, { ...op, at: Date.now() }];
    scheduleSettle();
  }, [scheduleSettle]);

  const upsertAsset = useCallback((res) => {
    if (!res?.public_id) return;
    setAssets((prev) => {
      const idx = prev.findIndex((a) => a.public_id === res.public_id);
      if (idx !== -1) return prev.map((a, i) => (i === idx ? { ...a, ...res } : a)).filter(inCurrentView);
      return inCurrentView(res) ? [res, ...prev] : prev;
    });
    setOpenAsset((curr) => (curr && curr.public_id === res.public_id ? { ...curr, ...res } : curr));
    addPendingOp({ type: 'upsert', asset: res });
  }, [inCurrentView, addPendingOp]);

  const removeAssetsLocal = useCallback((publicIds) => {
    const ids = new Set(publicIds);
    setAssets((prev) => prev.filter((a) => !ids.has(a.public_id)));
    addPendingOp({ type: 'remove', ids: [...ids] });
  }, [addPendingOp]);

  const renameAssetLocal = useCallback((asset, newPublicId) => {
    const renamed = {
      ...asset,
      public_id: newPublicId,
      filename: newPublicId.split('/').pop(),
      folder: newPublicId.includes('/') ? newPublicId.split('/').slice(0, -1).join('/') : '',
      secure_url: buildDeliveryUrl({
        cloud_name: activeObjRef.current?.cloud_name,
        public_id: newPublicId,
        resource_type: asset.resource_type,
        format: asset.format,
      }),
    };
    if (inCurrentView(renamed)) {
      setAssets((prev) => prev.map((a) => (a.public_id === asset.public_id ? renamed : a)));
      addPendingOp({ type: 'rename', from: asset.public_id, to: newPublicId, asset: renamed });
    } else {
      setAssets((prev) => prev.filter((a) => a.public_id !== asset.public_id));
      addPendingOp({ type: 'remove', ids: [asset.public_id] });
    }
    return renamed;
  }, [inCurrentView, addPendingOp]);

  // ---- Load folders ----
  const loadFolders = useCallback(async (profile) => {
    if (!profile) return;
    const reqId = ++foldersReqRef.current;
    setLoadingFolders(true);
    try {
      const data = await cld('folders', profile.id);
      if (reqId !== foldersReqRef.current) return;
      setFolders(data.folders || []);
    } catch (e) { if (reqId === foldersReqRef.current) err(e); }
    if (reqId === foldersReqRef.current) setLoadingFolders(false);
  }, [err]);

  // ---- Load assets (first page) ----
  const loadAssets = useCallback(async (profile, { isRefresh } = {}) => {
    if (!profile?.folder_mode) return;
    const reqId = ++assetsReqRef.current;
    isRefresh ? setRefreshing(true) : setLoadingAssets(true);
    try {
      const data = await cld('search', profile.id, {
        expression: buildExpression(),
        max_results: PAGE_SIZE,
        sort_by: [{ created_at: 'desc' }],
      });
      if (reqId !== assetsReqRef.current) return;
      setAssets(reconcile(data.resources || [], { firstPage: true }));
      setNextCursor(data.next_cursor || null);
    } catch (e) { if (reqId === assetsReqRef.current) err(e); }
    if (reqId !== assetsReqRef.current) return;
    isRefresh ? setRefreshing(false) : setLoadingAssets(false);
  }, [buildExpression, reconcile, err]);
  loadAssetsRef.current = loadAssets;

  const loadMore = useCallback(async () => {
    if (!active || !nextCursor || loadingMore) return;
    const reqId = assetsReqRef.current;
    setLoadingMore(true);
    try {
      const data = await cld('search', active.id, {
        expression: buildExpression(),
        max_results: PAGE_SIZE,
        next_cursor: nextCursor,
        sort_by: [{ created_at: 'desc' }],
      });
      if (reqId !== assetsReqRef.current) return;
      const incoming = reconcile(data.resources || []);
      setAssets((prev) => {
        const seen = new Set(prev.map(getAssetKey));
        const fresh = incoming.filter((a) => !seen.has(getAssetKey(a)));
        return [...prev, ...fresh];
      });
      setNextCursor(data.next_cursor || null);
    } catch (e) {
      if (reqId === assetsReqRef.current) err(e);
    } finally {
      if (reqId === assetsReqRef.current) setLoadingMore(false);
    }
  }, [active, nextCursor, loadingMore, buildExpression, reconcile, err]);

  const sentinelRef = useInfiniteScroll({
    onLoadMore: loadMore,
    enabled: !!nextCursor && !loadingMore && !loadingAssets,
  });

  // Reload folders & reset transient state when switching cloud account.
  const activeId = active?.id;
  useEffect(() => {
    const profile = activeObjRef.current;
    if (!profile) return;
    ++assetsReqRef.current;
    setNextCursor(null);
    setLoadingMore(false);
    setRefreshing(false);
    loadFolders(profile);
    setSelectedIds([]);
    setOpenAsset(null);
    pendingOpsRef.current = [];
    settleTimersRef.current.forEach(clearTimeout);
    if (justAddedRef.current === profile.id) {
      // Open on everything: a new account's top level is often empty, with all of it in folders.
      justAddedRef.current = null;
      pendingRestoreRef.current = false;
      setActiveFolder('');
      setViewMode('all');
      return;
    }
    if (pendingRestoreRef.current) {
      pendingRestoreRef.current = false;
      const loc = initialLocRef.current;
      if (!loc.cloud || loc.cloud === profile.id) return;
    }
    setActiveFolder('');
    setViewMode('folder');
  }, [activeId, loadFolders]);

  // Mirror browsing location into URL and localStorage.
  useEffect(() => {
    if (!active) return;
    const qs = new URLSearchParams();
    qs.set('cloud', active.id);
    if (viewMode === 'all') qs.set('mode', 'all');
    else if (activeFolder) qs.set('folder', activeFolder);
    if (view === 'table') qs.set('view', 'table');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${qs}`);
    try {
      localStorage.setItem(LOCATION_KEY, JSON.stringify({ cloud: active.id, folder: activeFolder, mode: viewMode, view }));
    } catch { /* storage full/blocked */ }
  }, [active, activeFolder, viewMode, view]);

  // Reload assets on location or discrete filter change.
  useEffect(() => {
    if (active?.folder_mode) loadAssetsRef.current?.(active);
  }, [active, activeFolder, viewMode, filter, formats, dateFilter]);

  // Debounced search — skip initial mount so we don't duplicate the first search fetch.
  const prevSearchRef = useRef(search);
  useEffect(() => {
    if (prevSearchRef.current === search) return undefined;
    prevSearchRef.current = search;
    const profile = activeObjRef.current;
    if (!profile?.folder_mode) return undefined;
    const t = setTimeout(() => loadAssetsRef.current?.(profile), 350);
    return () => clearTimeout(t);
  }, [search]);

  const assetKey = useCallback((a) => getAssetKey(a), []);

  const availableFormats = useMemo(
    () => [...new Set(assets.map((a) => a.format).filter(Boolean))].sort(),
    [assets],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const visibleAssets = assets;
  const selectedAssets = useMemo(
    () => visibleAssets.filter((a) => selectedSet.has(assetKey(a))),
    [visibleAssets, selectedSet, assetKey],
  );
  const selectedImages = useMemo(
    () => selectedAssets.filter(isImageAsset),
    [selectedAssets],
  );

  const hasActiveFilters = filter !== 'all' || dateFilter !== 'all' || formats.length > 0 || search.trim().length > 0;
  const resetFilters = useCallback(() => {
    setSearch('');
    setFilter('all');
    setDateFilter('all');
    setFormats([]);
  }, []);

  // Inspector prev/next helpers
  const openAssetKey = openAsset ? assetKey(openAsset) : null;
  const openIndex = useMemo(
    () => (openAssetKey ? visibleAssets.findIndex((a) => assetKey(a) === openAssetKey) : -1),
    [visibleAssets, openAssetKey, assetKey],
  );
  const goPrevAsset = useCallback(() => {
    if (openIndex > 0) setOpenAsset(visibleAssets[openIndex - 1]);
  }, [openIndex, visibleAssets]);
  const goNextAsset = useCallback(() => {
    if (openIndex >= 0 && openIndex < visibleAssets.length - 1) setOpenAsset(visibleAssets[openIndex + 1]);
  }, [openIndex, visibleAssets]);

  // ---- Selection ----
  const assetsRef = useRef(assets);
  assetsRef.current = assets;

  const toggleSelect = useCallback((a, e, order) => {
    if (a === '__all__') {
      const allKeys = assetsRef.current.map((x) => assetKey(x));
      setSelectedIds((ids) => {
        const allOn = allKeys.length > 0 && allKeys.every((k) => ids.includes(k));
        return allOn ? [] : allKeys;
      });
      return;
    }
    const keys = order && order.length ? order : assetsRef.current.map((x) => assetKey(x));
    const k = assetKey(a);
    const idx = keys.indexOf(k);

    if (e?.shiftKey && lastSelectedRef.current != null) {
      const prevIdx = keys.indexOf(lastSelectedRef.current);
      if (prevIdx !== -1 && idx !== -1) {
        const [start, end] = [Math.min(prevIdx, idx), Math.max(prevIdx, idx)];
        const rangeKeys = keys.slice(start, end + 1);
        setSelectedIds((ids) => {
          const set = new Set(ids);
          const turnOn = !set.has(k);
          rangeKeys.forEach((rk) => (turnOn ? set.add(rk) : set.delete(rk)));
          return Array.from(set);
        });
        lastSelectedRef.current = k;
        return;
      }
    }

    lastSelectedRef.current = k;
    setSelectedIds((ids) => (ids.includes(k) ? ids.filter((x) => x !== k) : [...ids, k]));
  }, [assetKey]);

  const anyOverlayOpen = !!(editAsset || generateState || bulkTransformSession || profileDialog.open || manageAccountsOpen || usageProfile || urlUploadOpen || invalidateOpen || moveAsset || replaceAsset || renameConflict || copyBatch || dropTransfer);

  // ---- Keyboard shortcuts ----
  useEffect(() => {
    const onKey = (e) => {
      if (anyOverlayOpen) return;
      const tag = e.target?.tagName;
      const editable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      const mod = e.metaKey || e.ctrlKey;

      if (!editable) {
        const k = e.key.toLowerCase();
        if (mod && k === 'r') { e.preventDefault(); loadAssets(active, { isRefresh: true }); return; }
        if (mod && k === 'b') { e.preventDefault(); toggleSidebar(); return; }
        if (!mod && !e.altKey && k === '1') { e.preventDefault(); changeView('grid'); return; }
        if (!mod && !e.altKey && k === '2') { e.preventDefault(); changeView('table'); return; }
        if (!mod && !e.altKey && openAsset) {
          if (e.key === 'ArrowLeft') { e.preventDefault(); goPrevAsset(); return; }
          if (e.key === 'ArrowRight') { e.preventDefault(); goNextAsset(); return; }
        }
      }

      if (editable || mod || e.altKey) {
        if (mod && e.key.toLowerCase() === 'a' && !editable) {
          e.preventDefault();
          setSelectedIds(visibleAssets.map((a) => assetKey(a)));
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (shortcutsOpen) return;
        if (drawerActive) { closeDrawer(); return; }
        if (openAsset) { closeInspector(); return; }
        if (selectedIds.length) { setSelectedIds([]); return; }
        return;
      }
      if (key === 'a') { e.preventDefault(); setSelectedIds(visibleAssets.map((a) => assetKey(a))); return; }
      if (selectedIds.length === 0) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); bulkRef.current?.openDelete(); }
      else if (key === 'm') { e.preventDefault(); bulkRef.current?.openMove(); }
      else if (key === 'c') { e.preventDefault(); bulkRef.current?.copy(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visibleAssets, selectedIds, active, loadAssets, assetKey, openAsset, goPrevAsset, goNextAsset, shortcutsOpen, anyOverlayOpen, toggleSidebar, changeView, closeInspector, drawerActive, closeDrawer]);

  // ---- Operations ----
  const handleUploaded = (result) => upsertAsset(result);

  const resolveRenameConflicts = useCallback(async (items) => {
    const noop = items.filter((i) => i.newPublicId === i.asset.public_id);
    const real = items.filter((i) => i.newPublicId !== i.asset.public_id);
    if (!real.length) return items.map((i) => ({ ...i, action: 'skip' }));

    const fromIds = new Set(real.map((i) => i.asset.public_id));
    const targets = real.map((i) => ({ public_id: i.newPublicId, resource_type: i.asset.resource_type || 'image' }));
    let existing = [];
    try {
      existing = await checkExisting(active.id, targets);
    } catch {
      err(new Error('Could not verify name collisions — try again.'));
      return null;
    }
    const existingSet = new Set(existing.map((e) => e.public_id).filter((id) => !fromIds.has(id)));
    const conflicts = real.filter((i) => existingSet.has(i.newPublicId));

    if (!conflicts.length) {
      return [...noop.map((i) => ({ ...i, action: 'skip' })), ...real.map((i) => ({ ...i, action: 'rename' }))];
    }

    const taken = new Set(existingSet);
    const conflictPreview = conflicts.map((c) => {
      const keepId = uniqueName(c.newPublicId, taken);
      taken.add(keepId);
      return { publicId: c.newPublicId, name: c.asset.public_id.split('/').pop(), keepId, _item: c };
    });

    const { choice } = await new Promise((resolve) => {
      setRenameConflict({ conflicts: conflictPreview, total: items.length, resolve: (ch) => resolve({ choice: ch }) });
    });
    setRenameConflict(null);
    if (!choice) return null;

    const keepMap = new Map(conflictPreview.map((c) => [c._item, c.keepId]));
    const resolvedReal = real.map((i) => {
      if (!existingSet.has(i.newPublicId)) return { ...i, action: 'rename' };
      if (choice === 'replace') return { ...i, action: 'rename' };
      if (choice === 'keep') return { ...i, action: 'rename', newPublicId: keepMap.get(i) };
      return { ...i, action: 'skip' };
    });
    return [...noop.map((i) => ({ ...i, action: 'skip' })), ...resolvedReal];
  }, [active, err]);

  const handleRename = async (asset, newPublicId) => {
    try {
      const plan = await resolveRenameConflicts([{ asset, newPublicId }]);
      if (!plan) return;
      const item = plan[0];
      if (item.action === 'skip') return;
      await cld('rename', active.id, {
        from_public_id: asset.public_id,
        to_public_id: item.newPublicId,
        resource_type: asset.resource_type,
      });
      toast({ title: 'Renamed', description: item.newPublicId });
      const renamed = renameAssetLocal(asset, item.newPublicId);
      setOpenAsset((o) => (o && o.public_id === asset.public_id ? renamed : o));
    } catch (e) { err(e); }
  };

  const handleBulkRename = async (renames) => {
    const plan = await resolveRenameConflicts(renames.map((r) => ({ asset: r.asset, newPublicId: r.newPublicId })));
    if (!plan) return;
    const toApply = plan.filter((i) => i.action === 'rename');
    let succeeded = 0;
    const failures = [];
    for (const item of toApply) {
      try {
        await cld('rename', active.id, {
          from_public_id: item.asset.public_id,
          to_public_id: item.newPublicId,
          resource_type: item.asset.resource_type,
        });
        renameAssetLocal(item.asset, item.newPublicId);
        succeeded++;
      } catch {
        failures.push(item.asset.public_id.split('/').pop());
      }
    }
    if (succeeded) toast({ title: 'Renamed', description: `${succeeded} file(s)` });
    if (failures.length) err(new Error(`Failed to rename: ${failures.join(', ')}`));
    setSelectedIds([]);
  };

  const handleMove = async (assetsToMove, targetFolder) => {
    if (active.folder_mode === 'dynamic') {
      let succeeded = 0;
      const failures = [];
      for (const asset of assetsToMove) {
        if (assetFolder(asset) === targetFolder) continue;
        try {
          const result = await cld('move', active.id, {
            public_id: asset.public_id, resource_type: asset.resource_type,
            type: asset.type, folder: targetFolder,
          });
          upsertAsset({ ...asset, ...result, asset_folder: targetFolder });
          succeeded++;
        } catch (e) { failures.push(`${asset.public_id}: ${e.message}`); }
      }
      if (succeeded) toast({ title: 'Moved', description: `${succeeded} asset(s) → ${targetFolder || 'Root'}` });
      if (failures.length) err(new Error(`Failed to move: ${failures.join(', ')}`));
      setSelectedIds([]);
      setOpenAsset(null);
      await loadFolders(active);
      return;
    }
    const items = assetsToMove.map((a) => {
      const filename = a.public_id.split('/').pop();
      const newId = targetFolder ? `${targetFolder}/${filename}` : filename;
      return { asset: a, newPublicId: newId };
    });
    const plan = await resolveRenameConflicts(items);
    if (!plan) return;
    const toApply = plan.filter((i) => i.action === 'rename');
    let succeeded = 0;
    const failures = [];
    for (const item of toApply) {
      try {
        await cld('rename', active.id, {
          from_public_id: item.asset.public_id,
          to_public_id: item.newPublicId,
          resource_type: item.asset.resource_type,
        });
        renameAssetLocal(item.asset, item.newPublicId);
        succeeded++;
      } catch {
        failures.push(item.asset.public_id.split('/').pop());
      }
    }
    if (succeeded) toast({ title: 'Moved', description: `${succeeded} asset(s) → ${targetFolder || 'Root'}` });
    if (failures.length) err(new Error(`Failed to move: ${failures.join(', ')}`));
    setSelectedIds([]);
    setOpenAsset(null);
    await loadFolders(active);
  };

  const handleCopyToFolder = async (assetsToCopy, targetFolder) => {
    let succeeded = 0;
    const failures = [];
    for (let i = 0; i < assetsToCopy.length; i += 1) {
      const asset = assetsToCopy[i];
      setDropProgress(
        assetsToCopy.length > 1
          ? `Copying ${i + 1} of ${assetsToCopy.length} (${assetFileName(asset)})…`
          : `Copying ${assetFileName(asset)}…`,
      );
      try {
        if (!asset.asset_id) throw new Error('Asset ID unavailable.');
        const result = await cld('copyToFolder', active.id, {
          assetId: asset.asset_id,
          folder: targetFolder,
        });
        upsertAsset(active.folder_mode === 'dynamic' ? { ...result, asset_folder: targetFolder } : result);
        succeeded += 1;
      } catch (e) {
        failures.push(`${assetFileName(asset)}: ${e.message}`);
      }
    }
    setDropProgress(null);
    if (succeeded) {
      toast({ title: 'Copied', description: `${succeeded} asset(s) → ${targetFolder || 'Root'}` });
    }
    if (failures.length) {
      err(new Error(`Failed to copy: ${failures.join(', ')}`));
    }
    setSelectedIds([]);
    await loadFolders(active);
  };

  const draggingSet = useMemo(() => new Set(draggingKeys), [draggingKeys]);
  const selectedSetRef = useRef(selectedSet);
  selectedSetRef.current = selectedSet;
  const selectedAssetsRef = useRef(selectedAssets);
  selectedAssetsRef.current = selectedAssets;

  const handleAssetDragStart = useCallback((asset, e) => {
    const key = assetKey(asset);
    const batch = selectedSetRef.current.has(key) && selectedAssetsRef.current.length > 0
      ? selectedAssetsRef.current
      : [asset];
    const keys = batch.map((a) => assetKey(a));
    draggingAssetsRef.current = batch;
    setDraggingKeys(keys);
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData(ASSET_DRAG_MIME, JSON.stringify(keys));
    e.dataTransfer.setData('text/plain', batch.map((a) => a.public_id).join('\n'));
    setAssetDragImage(e.dataTransfer, { label: assetFileName(batch[0]), count: batch.length });
  }, [assetKey]);

  const handleAssetDragEnd = useCallback(() => {
    draggingAssetsRef.current = [];
    setDraggingKeys([]);
  }, []);

  const handleDropAssetsOnFolder = useCallback((targetFolder, droppedKeys = []) => {
    const keySet = new Set(droppedKeys);
    let dropped = draggingAssetsRef.current;
    if (!dropped.length && keySet.size > 0) {
      dropped = assetsRef.current.filter((a) => keySet.has(assetKey(a)));
    }
    draggingAssetsRef.current = [];
    setDraggingKeys([]);
    if (!dropped.length) return;
    setDropTransfer({ assets: dropped, targetFolder });
  }, [assetKey]);

  const handleConfirmDropTransfer = async (action) => {
    const transfer = dropTransfer;
    if (!transfer) return;
    if (action === 'move') {
      // Close before moving so fixed-mode ConflictDialog can open cleanly.
      setDropTransfer(null);
      await handleMove(transfer.assets, transfer.targetFolder);
      return;
    }
    await handleCopyToFolder(transfer.assets, transfer.targetFolder);
    setDropTransfer(null);
  };

  const handleReplaceAsset = (asset, file) => {
    replaceAssetRef.current?.(asset, file);
  };

  const handleDelete = async (assetsToDelete) => {
    const groups = {};
    assetsToDelete.forEach((a) => {
      const rt = a.resource_type || 'image';
      (groups[rt] = groups[rt] || []).push(a.public_id);
    });
    let succeeded = 0;
    const failures = [];
    for (const [rt, ids] of Object.entries(groups)) {
      try {
        await cld('delete', active.id, { public_ids: ids, resource_type: rt });
        removeAssetsLocal(ids);
        succeeded += ids.length;
      } catch {
        failures.push(`${ids.length} ${rt}(s)`);
      }
    }
    if (succeeded) toast({ title: 'Deleted', description: `${succeeded} asset(s)` });
    if (failures.length) err(new Error(`Failed to delete: ${failures.join(', ')}`));
    setSelectedIds([]);
    setOpenAsset(null);
  };

  const handleDeleteRef = useRef(handleDelete);
  handleDeleteRef.current = handleDelete;
  const onCardOpen = useCallback((asset, e) => {
    if (e?.shiftKey) toggleSelect(asset, e); else openInspector(asset);
  }, [toggleSelect, openInspector]);
  const onTableOpen = useCallback((asset, e, order) => {
    if (e?.shiftKey) toggleSelect(asset, e, order); else openInspector(asset);
  }, [toggleSelect, openInspector]);
  const onCardEdit = useCallback((asset) => setEditAsset(asset), []);
  const onCardGenerate = useCallback((asset) => setGenerateState({ reference: asset }), []);
  const onCardMove = useCallback((asset) => setMoveAsset(asset), []);
  const onCardDelete = useCallback((asset) => handleDeleteRef.current([asset]), []);
  const onCardReplace = useCallback((asset) => setReplaceAsset(asset), []);
  const onCardOpenFolder = useCallback((folder) => { setActiveFolder(folder); setViewMode('folder'); setSelectedIds([]); }, []);

  const handleCreateFolder = async (path) => {
    try {
      await cld('createFolder', active.id, { folder: path });
      await loadFolders(active);
      toast({ title: 'Folder created', description: path });
    } catch (e) { err(e); }
  };

  const loadSubfolders = useCallback(async (path) => {
    const data = await cld('folders', activeId, { folder: path });
    return data.folders || [];
  }, [activeId]);

  const handleDeleteFolder = async (path) => {
    try {
      await cld('deleteFolder', active.id, { folder: path });
      await loadFolders(active);
      if (activeFolder === path) setActiveFolder('');
      toast({ title: 'Folder deleted', description: path });
    } catch (e) {
      err(new Error(`${e.message} — folder may not be empty.`));
    }
  };

  const handleInvalidateUrls = async (urls) => {
    return cld('invalidateUrls', active.id, { urls });
  };

  const switchProfile = async (p) => {
    if (!p || p.is_disabled) return;
    closeDrawer();
    setActive(p);
    setAssets([]);
    setFolders([]);
    if (!p.is_default) {
      try {
        await profileApi.setDefault(p.id);
        setProfiles((current) => current.map((profile) => ({ ...profile, is_default: profile.id === p.id })));
      } catch { /* ignore */ }
    }
  };

  const disabledProfileCount = useMemo(() => profiles.filter((p) => p.is_disabled).length, [profiles]);

  const openProfileDialog = useCallback((profile = null, { returnToManage = false } = {}) => {
    returnToManageRef.current = returnToManage;
    if (returnToManage) setManageAccountsOpen(false);
    setTimeout(() => setProfileDialog({ open: true, profile }), returnToManage ? 0 : 0);
  }, []);

  const handleAccountConnected = async (profile) => {
    justAddedRef.current = profile.id;
    returnToManageRef.current = false;
    setProfileDialog({ open: false, profile: null });
    await loadProfiles({ silent: true });
    await switchProfile(profile);
  };

  const handleProfileDialogOpenChange = useCallback((open) => {
    setProfileDialog((prev) => ({ ...prev, open }));
    if (!open && returnToManageRef.current) {
      returnToManageRef.current = false;
      setTimeout(() => setManageAccountsOpen(true), 0);
    }
  }, []);

  // ---- Render ----
  if (loadingProfiles) {
    return <div className="fixed inset-0 flex items-center justify-center"><Loading label="Connecting…" /></div>;
  }

  const signOutButton = authRequired && onLogout && (
    <button
      type="button"
      onClick={onLogout}
      title="Sign out"
      aria-label="Sign out"
      className="flex items-center justify-center w-8 h-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors"
    >
      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );

  if (!profiles.length) return <Welcome onConnected={handleAccountConnected} footer={signOutButton} />;

  return (
    <div className="fixed inset-0 flex flex-col">
      <a href="#main-content" className="cd-skip-link">Skip to assets</a>

      {active?.folder_mode && (
        <UploadZone
          profile={active}
          folder={activeFolder}
          onUploaded={handleUploaded}
          registerOpen={(fn) => { openUploadRef.current = fn; }}
          registerUpload={(fn) => { uploadToFolderRef.current = fn; }}
          registerUploadUrls={(fn) => { uploadUrlsRef.current = fn; }}
          registerReplace={(fn) => { replaceAssetRef.current = fn; }}
        />
      )}

      <div className={`flex flex-1 min-h-0 gap-2 p-2 max-sm:p-0 ${sidebarOpen ? 'lg:pl-0' : ''}`}>
        {drawerActive && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close sidebar"
            onClick={closeDrawer}
            className="fixed inset-0 z-40 bg-scrim/40 animate-in fade-in-0"
          />
        )}
        {/* Sidebar — stays mounted while collapsed, so expanded folders survive */}
        <aside
          ref={sidebarRef}
          tabIndex={-1}
          aria-label="Workspace sidebar"
          className={`cd-vt-sidebar cd-drawer flex w-[256px] shrink-0 flex-col gap-3 px-3 py-2 outline-none ${sidebarOpen ? '' : 'lg:hidden'}`}
          data-open={drawerOpen}
        >
          <CloudSwitcher
            profiles={profiles}
            activeProfile={active}
            onSwitch={switchProfile}
            onReorder={reorderProfiles}
            onOpenUsage={(p) => { closeDrawer(); setUsageProfile(p); }}
            onAddAccount={() => { closeDrawer(); openProfileDialog(null); }}
            onEditAccount={(p) => { closeDrawer(); openProfileDialog(p); }}
            onManageAccounts={() => { closeDrawer(); setManageAccountsOpen(true); }}
          />
          {active && (
            <div className="flex-1 min-h-0">
              <FolderTree
                key={active.id}
                folders={folders}
                activeFolder={activeFolder}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                onSelect={(f) => { closeDrawer(); setActiveFolder(f); setViewMode('folder'); setSelectedIds([]); setFormats([]); }}
                onCreateFolder={handleCreateFolder}
                onDeleteFolder={handleDeleteFolder}
                onLoadChildren={loadSubfolders}
                onDropFiles={(f, files) => uploadToFolderRef.current?.(files, f)}
                onDropAssets={handleDropAssetsOnFolder}
                isDraggingAssets={draggingKeys.length > 0}
                loading={loadingFolders}
                filter={filter}
                onFilter={setFilter}
                formats={formats}
                onFormats={setFormats}
                availableFormats={availableFormats}
              />
            </div>
          )}
          {active && (
            <div className="shrink-0 space-y-1">
              <CreditIndicator profile={active} onOpen={() => { closeDrawer(); setUsageProfile(active); }} />
              <div className="flex items-center justify-between pr-1">
                <button
                  type="button"
                  onClick={() => setShortcutsOpen((v) => !v)}
                  aria-expanded={shortcutsOpen}
                  title="Keyboard shortcuts (?)"
                  className="cd-hover-only flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors"
                >
                  <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                  Shortcuts
                </button>
                <div className="ml-auto flex items-center gap-1">
                  <ThemeSwitch />
                  {signOutButton}
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Main */}
        <main
          id="main-content"
          {...(drawerActive ? { inert: '' } : {})}
          className="cd-sheet cd-vt-workspace relative flex-1 min-w-0 flex flex-col max-sm:rounded-none max-sm:border-0"
        >
          {!active ? (
            <AllDisabled
              onAdd={() => openProfileDialog(null)}
              disabledCount={disabledProfileCount}
              onManageAccounts={() => setManageAccountsOpen(true)}
            />
          ) : (
            <>
              <Toolbar
                sidebarOpen={isCompact ? drawerOpen : sidebarOpen}
                onToggleSidebar={toggleSidebar}
                search={search}
                onSearch={setSearch}
                filter={filter}
                onFilter={setFilter}
                dateFilter={dateFilter}
                onDateFilter={setDateFilter}
                formats={formats}
                onClearFormats={() => setFormats([])}
                onResetFilters={resetFilters}
                viewMode={viewMode}
                activeFolder={activeFolder}
                onSelectFolder={(f) => { setActiveFolder(f); setViewMode('folder'); setSelectedIds([]); }}
                onUpload={() => openUploadRef.current?.()}
                onUploadUrl={() => setUrlUploadOpen(true)}
                onInvalidateUrls={() => setInvalidateOpen(true)}
                onRefresh={() => loadAssets(active, { isRefresh: true })}
                refreshing={refreshing}
                count={visibleAssets.length}
                hasMore={!!nextCursor}
                view={view}
                onView={changeView}
                onGenerate={() => setGenerateState({ reference: null })}
                inspectorOpen={!!openAsset && !inspectorOverlays}
              />
              {loadingAssets ? (
                view === 'grid' ? <GridSkeleton cardSize={cardSize} /> : <TableSkeleton />
              ) : visibleAssets.length === 0 ? (
                <NoAssets
                  onUpload={() => openUploadRef.current?.()}
                  hasFilters={hasActiveFilters}
                  onResetFilters={resetFilters}
                  folderCount={viewMode === 'folder' && !activeFolder ? folders.length : 0}
                  onShowAll={() => setViewMode('all')}
                />
              ) : view === 'grid' ? (
                <div ref={gridWheelRef} className="flex-1 overflow-y-auto cd-scroll p-5 max-sm:p-3">
                  <AssetContextMenu
                    assets={visibleAssets}
                    profile={active}
                    onEdit={onCardEdit}
                    onMove={onCardMove}
                    onDelete={onCardDelete}
                    onOpenFolder={onCardOpenFolder}
                    onReplace={onCardReplace}
                    onGenerate={onCardGenerate}
                  >
                    <div
                      className="cd-asset-grid"
                      data-selecting={selectedIds.length > 0}
                      style={{ '--card-size': `${cardSize}px` }}
                    >
                      {visibleAssets.map((a, idx) => {
                        const key = assetKey(a);
                        return (
                          <AssetCard
                            key={key}
                            asset={a}
                            selected={selectedSet.has(key)}
                            isOpen={openAssetKey === key}
                            isPriority={idx < 8}
                            isDragging={draggingSet.has(key)}
                            onSelect={toggleSelect}
                            onOpen={onCardOpen}
                            onDragStartAsset={isTouch ? undefined : handleAssetDragStart}
                            onDragEndAsset={handleAssetDragEnd}
                          />
                        );
                      })}
                    </div>
                  </AssetContextMenu>
                  <ScrollSentinel ref={sentinelRef} loading={loadingMore} hasMore={!!nextCursor} count={visibleAssets.length} />
                </div>
              ) : (
                <Suspense fallback={<TableSkeleton />}>
                  <AssetTable
                    assets={visibleAssets}
                    selectedIds={selectedIds}
                    selectedSet={selectedSet}
                    draggingSet={draggingSet}
                    openAssetKey={openAssetKey}
                    compact={!!openAsset && !inspectorOverlays}
                    profile={active}
                    onSelect={toggleSelect}
                    onOpen={onTableOpen}
                    onRename={handleRename}
                    onEdit={onCardEdit}
                    onMove={onCardMove}
                    onDelete={onCardDelete}
                    onOpenFolder={onCardOpenFolder}
                    onReplace={onCardReplace}
                    onGenerate={onCardGenerate}
                    onDragStartAsset={isTouch ? undefined : handleAssetDragStart}
                    onDragEndAsset={handleAssetDragEnd}
                    footer={<ScrollSentinel ref={sentinelRef} loading={loadingMore} hasMore={!!nextCursor} count={visibleAssets.length} />}
                  />
                </Suspense>
              )}

              <BulkActionsBar onCopyAccount={() => setCopyBatch({ source: active, assets: selectedAssets })}
                ref={bulkRef}
                selected={selectedAssets}
                profile={active}
                folders={folders}
                onLoadChildren={loadSubfolders}
                onClear={() => setSelectedIds([])}
                onMove={handleMove}
                onDelete={handleDelete}
                onBulkRename={handleBulkRename}
                onTransform={() => {
                  if (selectedImages.length) {
                    setBulkTransformSession({
                      assets: selectedImages,
                      excludedCount: selectedAssets.length - selectedImages.length,
                    });
                  }
                }}
              />

              {/* Transient grid card-size HUD */}
              {showZoomHud && view === 'grid' && (
                <div className="cd-float pointer-events-auto absolute bottom-4 right-4 z-20 flex items-center gap-2 rounded-full px-3 py-1.5 text-xs tabular-nums text-foreground">
                  <span>Grid · {cardSize}px</span>
                  {cardSize !== CARD_SIZE_DEFAULT && (
                    <button
                      type="button"
                      onClick={() => { setCardSize(CARD_SIZE_DEFAULT); flashZoomHud(); }}
                      className="text-brand hover:text-foreground transition-colors"
                    >
                      Reset
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </main>

        {/* Detail panel */}
        {openAsset && active && (
          <DetailPanel onCopyAccount={() => setCopyBatch({ source: active, assets: [openAsset] })}
            asset={openAsset}
            profile={active}
            folders={folders}
            onLoadChildren={loadSubfolders}
            onClose={closeInspector}
            onRename={handleRename}
            onMove={handleMove}
            onDelete={handleDelete}
            onEdit={onCardEdit}
            onGenerate={onCardGenerate}
            onReplace={handleReplaceAsset}
            onPrev={goPrevAsset}
            onNext={goNextAsset}
            hasPrev={openIndex > 0}
            hasNext={openIndex >= 0 && openIndex < visibleAssets.length - 1}
          />
        )}
      </div>

      {copyBatch && <AccountCopy {...copyBatch} profiles={profiles} close={() => setCopyBatch(null)} />}
      {bulkTransformSession && active && (
        <BulkTransformLauncher
          assets={bulkTransformSession.assets}
          profile={active}
          excludedCount={bulkTransformSession.excludedCount}
          onAssetSaved={(result) => { if (result?.public_id) upsertAsset(result); }}
          onCompleted={() => { if (active) loadProfileUsage(active, { force: true }); }}
          onClose={() => setBulkTransformSession(null)}
        />
      )}

      {active && <ShortcutsHint open={shortcutsOpen} onOpenChange={setShortcutsOpen} />}

      {editAsset && active && (
        <EditorLauncher
          asset={editAsset}
          profile={active}
          onClose={() => setEditAsset(null)}
          onSaved={(result) => { if (result?.public_id) upsertAsset(result); else scheduleSettle(); }}
        />
      )}

      {generateState && active && (
        <GenerateLauncher
          profile={active}
          profiles={profiles}
          folder={activeFolder}
          initialReference={generateState.reference}
          onSwitchProfile={switchProfile}
          onOpenUsage={setUsageProfile}
          onClose={() => setGenerateState(null)}
          onGenerated={(result) => { if (result?.public_id) upsertAsset(result); }}
          onEditAsset={(asset) => { setGenerateState(null); setEditAsset(asset); }}
        />
      )}

      <UrlUploadDialog
        open={urlUploadOpen}
        onOpenChange={setUrlUploadOpen}
        folder={activeFolder}
        onUpload={(urls) => uploadUrlsRef.current?.(urls, activeFolder)}
      />

      <InvalidateUrlsDialog
        open={invalidateOpen}
        onOpenChange={setInvalidateOpen}
        onInvalidate={handleInvalidateUrls}
      />

      <AddAccountDialog
        open={profileDialog.open && !profileDialog.profile}
        onOpenChange={handleProfileDialogOpenChange}
        onConnected={handleAccountConnected}
      />

      <CloudProfileDialog
        open={profileDialog.open && Boolean(profileDialog.profile)}
        onOpenChange={handleProfileDialogOpenChange}
        profile={profileDialog.profile}
        onSaved={() => loadProfiles({ silent: true })}
      />

      <ManageAccountsDialog
        open={manageAccountsOpen}
        onOpenChange={setManageAccountsOpen}
        profiles={profiles}
        activeProfile={active}
        onProfilesChanged={() => loadProfiles({ silent: true })}
        onAdd={() => openProfileDialog(null, { returnToManage: true })}
        onEdit={(p) => openProfileDialog(p, { returnToManage: true })}
        onOpenUsage={(p) => {
          setManageAccountsOpen(false);
          setTimeout(() => setUsageProfile(p), 0);
        }}
      />

      <UsageDialog
        open={!!usageProfile}
        onOpenChange={(open) => { if (!open) setUsageProfile(null); }}
        profile={usageProfile}
      />

      <MoveDialog
        open={!!moveAsset}
        onOpenChange={(o) => { if (!o) setMoveAsset(null); }}
        folders={folders}
        onLoadChildren={loadSubfolders}
        profileId={active?.id}
        count={1}
        busy={false}
        onMove={async (target) => { const a = moveAsset; setMoveAsset(null); if (a) await handleMove([a], target); }}
      />

      <FolderDropDialog
        open={!!dropTransfer}
        assets={dropTransfer?.assets || []}
        targetFolder={dropTransfer?.targetFolder || ''}
        folderMode={active?.folder_mode}
        progress={dropProgress}
        onConfirm={handleConfirmDropTransfer}
        onCancel={() => { if (!dropProgress) setDropTransfer(null); }}
      />

      <ReplaceAssetDialog
        open={!!replaceAsset}
        asset={replaceAsset}
        onOpenChange={(o) => { if (!o) setReplaceAsset(null); }}
        onReplace={(file) => { const a = replaceAsset; setReplaceAsset(null); handleReplaceAsset(a, file); }}
      />

      <ConflictDialog
        open={!!renameConflict}
        conflicts={renameConflict?.conflicts || []}
        totalCount={renameConflict?.total || 0}
        onResolve={(choice) => renameConflict?.resolve(choice)}
        onCancel={() => renameConflict?.resolve(null)}
      />
    </div>
  );
}
