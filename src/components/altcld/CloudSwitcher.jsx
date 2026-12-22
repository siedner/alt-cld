import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Cloud, ChevronsUpDown, Plus, Check, Settings, BarChart2, GripVertical,
  RefreshCw, AlertTriangle, SlidersHorizontal,
} from 'lucide-react';
import AltCldLogo from './AltCldLogo';
import BlurredEmail from './BlurredEmail';
import CopyableCloudName from './CopyableCloudName';
import { useAccountsUsage } from '@/hooks/useAccountUsage';
import { creditColor, extractCreditStats, formatCreditCount, formatCreditTooltip } from '@/lib/usageCache';

const SCROLL_EDGE_PX = 44;
const MAX_SCROLL_SPEED_PX = 11;

export function AccountCreditBadge({ entry }) {
  const status = entry?.status || 'idle';
  const stats = extractCreditStats(entry?.data);

  if (status === 'loading' || (status === 'idle' && !stats)) {
    return (
      <span className="flex flex-col items-end gap-1 w-11" aria-label="Loading credits">
        <span className="block h-2.5 w-8 rounded cd-skeleton" />
        <span className="block h-1 w-11 rounded-full bg-fill overflow-hidden">
          <span className="block h-full w-1/2 rounded-full cd-skeleton" />
        </span>
      </span>
    );
  }

  if (status === 'error' && !stats) {
    return (
      <span
        className="flex items-center gap-1 text-2xs text-danger/85"
        title={entry?.error ? `Credits unavailable: ${entry.error}` : 'Credits unavailable'}
      >
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
      </span>
    );
  }

  if (!stats) {
    return (
      <span className="text-2xs tabular-nums text-subtle" title="Credit usage unavailable">
        —
      </span>
    );
  }

  const tooltip = formatCreditTooltip(stats) || undefined;
  if (stats.percent === null) {
    return (
      <span className="text-2xs tabular-nums text-muted-foreground" title={tooltip}>
        {formatCreditCount(stats.usage)}
      </span>
    );
  }

  const width = Math.min(100, Math.max(0, stats.percent));
  const color = creditColor(stats.percent);
  const textClass = stats.percent >= 90
    ? 'text-danger'
    : stats.percent >= 70
      ? 'text-warning'
      : 'text-muted-foreground';

  return (
    <span className="flex flex-col items-end gap-1 w-11" title={tooltip} aria-label={tooltip || `${stats.percent.toFixed(1)}% credits used`}>
      <span className={`text-2xs tabular-nums leading-none ${textClass}`}>
        {stats.percent.toFixed(1)}%
      </span>
      <span className="block h-1 w-11 rounded-full bg-fill-strong overflow-hidden" aria-hidden="true">
        <span
          className="cd-meter-fill"
          style={{ transform: `translateX(${width - 100}%)`, backgroundColor: color }}
        />
      </span>
    </span>
  );
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export default function CloudSwitcher({
  profiles,
  activeProfile,
  onSwitch,
  onReorder,
  onOpenUsage,
  onAddAccount,
  onEditAccount,
  onManageAccounts,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragActive, setDragActive] = useState(null);
  const [previewIds, setPreviewIds] = useState(null);

  const listRef = useRef(null);
  const rowRefs = useRef(new Map());
  const overlayRef = useRef(null);
  const dragSessionRef = useRef(null);
  const prevTopsRef = useRef(null);
  const suppressClickUntilRef = useRef(0);

  const enabledProfiles = useMemo(() => profiles.filter((p) => !p.is_disabled), [profiles]);
  const disabledProfiles = useMemo(() => profiles.filter((p) => p.is_disabled), [profiles]);
  const disabledCount = disabledProfiles.length;

  const enabledById = useMemo(
    () => new Map(enabledProfiles.map((p) => [p.id, p])),
    [enabledProfiles],
  );

  const displayedProfiles = useMemo(() => {
    if (!previewIds) return enabledProfiles;
    const ordered = previewIds.map((id) => enabledById.get(id)).filter(Boolean);
    return ordered.length === enabledProfiles.length ? ordered : enabledProfiles;
  }, [previewIds, enabledProfiles, enabledById]);

  const enabledProfilesRef = useRef(enabledProfiles);
  enabledProfilesRef.current = enabledProfiles;
  const disabledProfilesRef = useRef(disabledProfiles);
  disabledProfilesRef.current = disabledProfiles;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  // Never poll Cloudinary usage for disabled accounts.
  const { byId: usageById, anyLoading: loadingCredits, refreshAll: refreshCredits } = useAccountsUsage(enabledProfiles, {
    enabled: menuOpen && enabledProfiles.length > 0,
  });

  // Close the menu before opening a dialog so Radix focus/pointer guards don't collide.
  const afterMenuCloses = (fn) => { setMenuOpen(false); setTimeout(fn, 0); };

  // Smooth FLIP animation for sibling rows whenever the live drag order shifts.
  useLayoutEffect(() => {
    const prevTops = prevTopsRef.current;
    if (!prevTops) return;
    prevTopsRef.current = null;

    const draggedId = dragSessionRef.current?.id;
    const moved = [];
    for (const [id, prevTop] of prevTops) {
      if (id === draggedId) continue;
      const el = rowRefs.current.get(id);
      if (!el) continue;
      const delta = prevTop - el.offsetTop;
      if (Math.abs(delta) > 0.5) {
        el.style.transition = 'none';
        el.style.transform = `translate3d(0, ${delta}px, 0)`;
        moved.push(el);
      }
    }
    if (!moved.length) return;
    // Commit starting transforms before releasing into the smooth slide.
    moved[0].getBoundingClientRect();
    for (const el of moved) {
      el.style.transition = 'transform 160ms cubic-bezier(0.2, 0, 0, 1)';
      el.style.transform = '';
    }
  }, [previewIds]);

  const computeTopOf = (session, ids, index) => {
    let top = session.baseOffsetTop;
    for (let i = 0; i < index; i += 1) {
      top += (session.heightsById.get(ids[i]) ?? session.rowHeight) + session.gap;
    }
    return top;
  };

  const updateOrderFromPointer = useCallback((session) => {
    const listEl = listRef.current;
    if (!listEl || !session.active) return;

    const listRect = listEl.getBoundingClientRect();
    const minTop = listRect.top - 10;
    const maxTop = Math.max(minTop, listRect.bottom - session.rowHeight + 10);
    const overlayTop = clamp(session.currentY - session.grabOffsetY, minTop, maxTop);
    if (overlayRef.current) {
      overlayRef.current.style.transform = `translate3d(0, ${overlayTop}px, 0)`;
    }

    const dragCenterY = (session.currentY - session.grabOffsetY - listRect.top)
      + listEl.scrollTop
      + session.rowHeight / 2;

    const ids = session.orderIds;
    let k = ids.indexOf(session.id);
    if (k < 0) return;

    let changed = false;
    while (k > 0) {
      const prevId = ids[k - 1];
      const prevHeight = session.heightsById.get(prevId) ?? session.rowHeight;
      const prevMid = computeTopOf(session, ids, k - 1) + prevHeight / 2;
      if (dragCenterY < prevMid) {
        [ids[k - 1], ids[k]] = [ids[k], ids[k - 1]];
        k -= 1;
        changed = true;
      } else {
        break;
      }
    }
    while (k < ids.length - 1) {
      const nextId = ids[k + 1];
      const nextHeight = session.heightsById.get(nextId) ?? session.rowHeight;
      const nextMid = computeTopOf(session, ids, k + 1) + nextHeight / 2;
      if (dragCenterY > nextMid) {
        [ids[k], ids[k + 1]] = [ids[k + 1], ids[k]];
        k += 1;
        changed = true;
      } else {
        break;
      }
    }

    if (changed) {
      const tops = new Map();
      for (const [id, el] of rowRefs.current) {
        if (el) tops.set(id, el.offsetTop);
      }
      prevTopsRef.current = tops;
      setPreviewIds([...ids]);
    }
  }, []);

  const cleanupDragVisuals = useCallback((session) => {
    if (session?.rafId) {
      cancelAnimationFrame(session.rafId);
      session.rafId = null;
    }
    if (session?.cleanupListeners) {
      session.cleanupListeners();
      session.cleanupListeners = null;
    }
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    for (const el of rowRefs.current.values()) {
      if (el) {
        el.style.transition = '';
        el.style.transform = '';
      }
    }
  }, []);

  const finishDrag = useCallback((commit) => {
    const session = dragSessionRef.current;
    if (!session) return;
    dragSessionRef.current = null;
    cleanupDragVisuals(session);

    if (session.active) {
      suppressClickUntilRef.current = performance.now() + 260;
      if (commit) {
        const orderChanged = session.orderIds.some((id, idx) => id !== session.initialIds[idx]);
        if (orderChanged) {
          const map = new Map(enabledProfilesRef.current.map((p) => [p.id, p]));
          const nextEnabled = session.orderIds.map((id) => map.get(id)).filter(Boolean);
          if (nextEnabled.length === enabledProfilesRef.current.length) {
            onReorderRef.current?.([...nextEnabled, ...disabledProfilesRef.current]);
          }
        }
      }
    }
    setDragActive(null);
    setPreviewIds(null);
  }, [cleanupDragVisuals]);

  useEffect(() => () => {
    if (dragSessionRef.current) {
      cleanupDragVisuals(dragSessionRef.current);
      dragSessionRef.current = null;
    }
  }, [cleanupDragVisuals]);

  useEffect(() => {
    if (!menuOpen && dragSessionRef.current) {
      finishDrag(false);
    }
  }, [menuOpen, finishDrag]);

  const startAutoScrollLoop = useCallback((session) => {
    session.lastFrameTime = performance.now();
    const tick = (now) => {
      if (dragSessionRef.current !== session || !session.active) return;
      const listEl = listRef.current;
      if (listEl) {
        const dtScale = Math.min(2.5, Math.max(0.5, (now - session.lastFrameTime) / 16.67));
        session.lastFrameTime = now;

        const rect = listEl.getBoundingClientRect();
        const distTop = session.currentY - rect.top;
        const distBottom = rect.bottom - session.currentY;
        let delta = 0;
        if (distTop < SCROLL_EDGE_PX && listEl.scrollTop > 0) {
          const intensity = clamp((SCROLL_EDGE_PX - distTop) / SCROLL_EDGE_PX, 0, 1);
          delta = -Math.max(1.5, intensity * intensity * MAX_SCROLL_SPEED_PX) * dtScale;
        } else if (distBottom < SCROLL_EDGE_PX && listEl.scrollTop + listEl.clientHeight < listEl.scrollHeight) {
          const intensity = clamp((SCROLL_EDGE_PX - distBottom) / SCROLL_EDGE_PX, 0, 1);
          delta = Math.max(1.5, intensity * intensity * MAX_SCROLL_SPEED_PX) * dtScale;
        }
        if (delta !== 0) {
          const before = listEl.scrollTop;
          listEl.scrollTop += delta;
          if (listEl.scrollTop !== before) {
            updateOrderFromPointer(session);
          }
        }
      }
      session.rafId = requestAnimationFrame(tick);
    };
    session.rafId = requestAnimationFrame(tick);
  }, [updateOrderFromPointer]);

  const activateDrag = useCallback((session, clientY) => {
    const listEl = listRef.current;
    const rowEl = session.rowEl;
    if (!listEl || !rowEl) return;

    const listRect = listEl.getBoundingClientRect();
    const rowRect = rowEl.getBoundingClientRect();
    const currentEnabled = enabledProfilesRef.current;
    const initialIds = currentEnabled.map((p) => p.id);

    const heightsById = new Map();
    for (const p of currentEnabled) {
      const el = rowRefs.current.get(p.id);
      if (el) heightsById.set(p.id, el.offsetHeight);
    }

    const firstEl = rowRefs.current.get(initialIds[0]);
    const secondEl = initialIds.length > 1 ? rowRefs.current.get(initialIds[1]) : null;
    const baseOffsetTop = firstEl ? firstEl.offsetTop : 0;
    const measuredGap = firstEl && secondEl
      ? Math.max(0, secondEl.offsetTop - (firstEl.offsetTop + firstEl.offsetHeight))
      : 2;

    session.active = true;
    session.currentY = clientY;
    session.grabOffsetY = session.startY - rowRect.top;
    session.rowHeight = rowRect.height;
    session.heightsById = heightsById;
    session.baseOffsetTop = baseOffsetTop;
    session.gap = measuredGap;
    session.initialIds = initialIds;
    session.orderIds = [...initialIds];

    const minTop = listRect.top - 10;
    const maxTop = Math.max(minTop, listRect.bottom - rowRect.height + 10);
    const initialTop = clamp(clientY - session.grabOffsetY, minTop, maxTop);

    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';

    setPreviewIds([...initialIds]);
    setDragActive({
      id: session.id,
      profile: session.profile,
      left: rowRect.left,
      width: rowRect.width,
      height: rowRect.height,
      initialTop,
    });

    startAutoScrollLoop(session);
  }, [startAutoScrollLoop]);

  const beginPointerTracking = useCallback((e, profile, fromHandle) => {
    if (e.button !== 0) return;
    if (enabledProfilesRef.current.length < 2) return;
    if (!fromHandle) {
      // Allow row-body drag only with mouse so touch scrolls the list naturally.
      if (e.pointerType !== 'mouse') return;
      if (e.target instanceof Element && e.target.closest('button, a, input, [data-no-drag]')) return;
    }

    const rowEl = rowRefs.current.get(profile.id);
    if (!rowEl) return;

    if (fromHandle) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (dragSessionRef.current) finishDrag(false);

    const session = {
      pointerId: e.pointerId,
      id: profile.id,
      profile,
      rowEl,
      startX: e.clientX,
      startY: e.clientY,
      currentY: e.clientY,
      threshold: fromHandle ? 3 : 6,
      active: false,
      grabOffsetY: 0,
      rowHeight: 0,
      heightsById: new Map(),
      baseOffsetTop: 0,
      gap: 2,
      initialIds: [],
      orderIds: [],
      rafId: null,
      lastFrameTime: 0,
      cleanupListeners: null,
    };

    const onPointerMove = (moveEvent) => {
      if (moveEvent.pointerId !== session.pointerId) return;
      if (!session.active) {
        const dist = Math.hypot(moveEvent.clientX - session.startX, moveEvent.clientY - session.startY);
        if (dist < session.threshold) return;
        activateDrag(session, moveEvent.clientY);
      }
      moveEvent.preventDefault();
      session.currentY = moveEvent.clientY;
      updateOrderFromPointer(session);
    };

    const onPointerUp = (upEvent) => {
      if (upEvent.pointerId !== session.pointerId) return;
      finishDrag(true);
    };

    const onPointerCancel = (cancelEvent) => {
      if (cancelEvent.pointerId !== session.pointerId) return;
      finishDrag(false);
    };

    const onKeyDown = (keyEvent) => {
      if (keyEvent.key === 'Escape' && session.active) {
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        finishDrag(false);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown, true);

    session.cleanupListeners = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown, true);
    };

    dragSessionRef.current = session;
  }, [activateDrag, finishDrag, updateOrderFromPointer]);

  const moveByKeyboard = useCallback((profileId, direction) => {
    const idx = enabledProfiles.findIndex((p) => p.id === profileId);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= enabledProfiles.length) return;
    const nextEnabled = [...enabledProfiles];
    const [moved] = nextEnabled.splice(idx, 1);
    nextEnabled.splice(target, 0, moved);
    onReorder?.([...nextEnabled, ...disabledProfiles]);
  }, [enabledProfiles, disabledProfiles, onReorder]);

  const handleRowClick = (profile) => {
    if (performance.now() < suppressClickUntilRef.current || dragSessionRef.current?.active) return;
    onSwitch(profile);
    setMenuOpen(false);
  };

  const handleOpenChange = (nextOpen) => {
    if (!nextOpen && dragSessionRef.current?.active) return;
    setMenuOpen(nextOpen);
  };

  const isDragging = Boolean(dragActive);
  const canReorder = enabledProfiles.length > 1;

  return (
    <DropdownMenu open={menuOpen} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={activeProfile ? `Switch cloud account, current: ${activeProfile.label}` : 'Manage cloud accounts'}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-fill-strong transition-colors text-left"
        >
          {activeProfile ? (
            <AltCldLogo bg={activeProfile.logo_bg} fg={activeProfile.logo_fg} size={32} rounded={8} className="shrink-0 shadow-sm" />
          ) : (
            <span className="w-8 h-8 rounded-lg bg-brand/15 border border-brand/25 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4 text-brand" aria-hidden="true" />
            </span>
          )}
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-foreground truncate leading-tight">
              {activeProfile?.label || (disabledCount > 0 ? 'No active cloud' : 'No cloud')}
            </span>
            <span className="block text-2xs text-subtle font-mono truncate mt-0.5 leading-tight">
              {activeProfile?.cloud_name || (disabledCount > 0 ? `${disabledCount} disabled` : 'Add an account')}
            </span>
          </span>
          <ChevronsUpDown className="w-3.5 h-3.5 text-subtle shrink-0" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-72 p-1.5"
        onPointerDownOutside={(e) => { if (dragSessionRef.current?.active) e.preventDefault(); }}
        onInteractOutside={(e) => { if (dragSessionRef.current?.active) e.preventDefault(); }}
        onEscapeKeyDown={(e) => {
          if (dragSessionRef.current?.active) {
            e.preventDefault();
            finishDrag(false);
          }
        }}
      >
        {enabledProfiles.length > 0 && (
          <div className="flex items-center justify-between px-2 pt-0.5 pb-1.5 text-xs font-medium text-subtle">
            <span>Accounts</span>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); refreshCredits(); }}
              disabled={loadingCredits}
              title="Refresh credits for active accounts"
              aria-label="Refresh credits for active accounts"
              className="inline-flex items-center gap-1 font-medium text-subtle hover:text-foreground disabled:opacity-50 transition-colors rounded px-1 py-0.5 hover:bg-fill"
            >
              <RefreshCw className={`w-3 h-3 ${loadingCredits ? 'animate-spin' : ''}`} aria-hidden="true" />
              Credits
            </button>
          </div>
        )}
        <div
          ref={listRef}
          role="listbox"
          aria-label="Cloud accounts"
          className="relative max-h-[min(66vh,460px)] overflow-y-auto cd-scroll space-y-0.5 select-none"
        >
          {displayedProfiles.map((p) => {
            const isActive = activeProfile?.id === p.id;
            const isPlaceholder = dragActive?.id === p.id;
            const showEmail = Boolean(p.email && p.email.trim().toLowerCase() !== (p.label || '').trim().toLowerCase());
            return (
              <div
                key={p.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(p.id, el);
                  else rowRefs.current.delete(p.id);
                }}
                role="option"
                aria-selected={isActive}
                tabIndex={0}
                onPointerDown={(e) => beginPointerTracking(e, p, false)}
                onClick={() => handleRowClick(p)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleRowClick(p);
                  } else if (e.altKey && e.key === 'ArrowUp') {
                    e.preventDefault();
                    moveByKeyboard(p.id, -1);
                  } else if (e.altKey && e.key === 'ArrowDown') {
                    e.preventDefault();
                    moveByKeyboard(p.id, 1);
                  }
                }}
                className={`group relative flex items-center gap-2 rounded-lg px-2 py-2 outline-none transition-colors ${
                  isPlaceholder
                    ? 'bg-brand/5 border border-dashed border-brand/45'
                    : `border border-transparent cursor-pointer ${
                      isActive ? 'bg-brand/10' : ''
                    } ${!isDragging ? 'hover:bg-fill-strong focus-visible:bg-fill-strong' : ''}`
                }`}
              >
                <div className={`flex items-center gap-2 w-full min-w-0 ${isPlaceholder ? 'opacity-0 pointer-events-none' : ''}`}>
                  <button
                    type="button"
                    disabled={!canReorder}
                    title={canReorder ? 'Drag to reorder (or Alt+↑/↓)' : undefined}
                    aria-label={`Reorder ${p.label}`}
                    onPointerDown={(e) => beginPointerTracking(e, p, true)}
                    onClick={(e) => e.stopPropagation()}
                    className={`self-stretch flex items-center justify-center px-1 -ml-1.5 -my-1 rounded-md touch-none shrink-0 transition-colors ${
                      canReorder
                        ? 'cursor-grab active:cursor-grabbing text-subtle group-hover:text-muted-foreground hover:!text-foreground'
                        : 'opacity-25 cursor-default text-subtle'
                    }`}
                  >
                    <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <AltCldLogo bg={p.logo_bg} fg={p.logo_fg} size={30} rounded={7} className="shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-1 min-w-0">
                      <span className="text-sm font-medium text-foreground truncate leading-tight">{p.label}</span>
                      {isActive && <Check className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />}
                    </span>
                    <span className="block mt-0.5 leading-tight">
                      <CopyableCloudName
                        cloudName={p.cloud_name}
                        stopPropagation
                        resetKey={menuOpen}
                        className="text-2xs text-subtle"
                      />
                    </span>
                    {showEmail && (
                      <span className="block mt-0.5 leading-tight">
                        <BlurredEmail
                          email={p.email}
                          stopPropagation
                          resetKey={menuOpen}
                          className="text-2xs text-subtle"
                        />
                      </span>
                    )}
                  </span>
                  <span className="relative shrink-0 flex items-center justify-end gap-1.5 min-w-[50px]">
                    <span className={`${isDragging ? '' : 'cd-hover-swap-base'} flex items-center justify-end`}>
                      <AccountCreditBadge entry={usageById[p.id]} />
                    </span>
                    {!isDragging && (
                      <span className="cd-hover-only cd-hover-reveal cd-hover-swap-actions flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          title="Account usage"
                          aria-label={`View usage for ${p.label}`}
                          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors"
                          onClick={(e) => { e.stopPropagation(); afterMenuCloses(() => onOpenUsage?.(p)); }}
                        >
                          <BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          title="Edit account"
                          aria-label={`Edit ${p.label}`}
                          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors"
                          onClick={(e) => { e.stopPropagation(); afterMenuCloses(() => onEditAccount?.(p)); }}
                        >
                          <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </span>
                    )}
                  </span>
                </div>
              </div>
            );
          })}
          {enabledProfiles.length === 0 && disabledCount > 0 && (
            <p className="px-2.5 py-2 text-xs text-subtle">
              All {disabledCount} saved account{disabledCount === 1 ? ' is' : 's are'} disabled.
            </p>
          )}
        </div>
        {profiles.length > 0 && <DropdownMenuSeparator className="bg-fill-strong my-1.5" />}
        {activeProfile && (
          <DropdownMenuItem
            onClick={() => afterMenuCloses(() => onOpenUsage?.(activeProfile))}
            className="rounded-lg cursor-pointer text-foreground focus:bg-fill-strong focus:text-foreground"
          >
            <BarChart2 className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Account usage
          </DropdownMenuItem>
        )}
        {profiles.length > 0 && (
          <DropdownMenuItem
            onClick={() => afterMenuCloses(() => onManageAccounts?.())}
            className="rounded-lg cursor-pointer text-foreground focus:bg-fill-strong focus:text-foreground"
          >
            <SlidersHorizontal className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <span className="flex-1">Manage accounts</span>
            {disabledCount > 0 && (
              <span className="px-1.5 py-px rounded bg-fill-strong text-2xs tabular-nums text-subtle">
                {disabledCount} off
              </span>
            )}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() => afterMenuCloses(() => onAddAccount?.())}
          className="rounded-lg cursor-pointer focus:bg-brand/15 text-brand focus:text-brand"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Add cloud account
        </DropdownMenuItem>
      </DropdownMenuContent>

      {dragActive && createPortal(
        <div
          ref={overlayRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: 0,
            left: dragActive.left,
            width: dragActive.width,
            minHeight: dragActive.height,
            transform: `translate3d(0, ${dragActive.initialTop}px, 0)`,
            zIndex: 60,
          }}
          className="pointer-events-none flex items-center gap-2 rounded-lg px-2 py-2 bg-popover border border-brand/65 shadow-xl ring-1 ring-brand/25"
        >
          <span className="flex items-center justify-center px-1 -ml-1.5 text-brand shrink-0">
            <GripVertical className="w-3.5 h-3.5" />
          </span>
          <AltCldLogo bg={dragActive.profile.logo_bg} fg={dragActive.profile.logo_fg} size={30} rounded={7} className="shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-1 min-w-0">
              <span className="text-sm font-medium text-foreground truncate leading-tight">{dragActive.profile.label}</span>
              {activeProfile?.id === dragActive.profile.id && (
                <Check className="w-3.5 h-3.5 text-brand shrink-0" />
              )}
            </span>
            <span className="block text-2xs text-muted-foreground font-mono truncate mt-0.5 leading-tight">
              {dragActive.profile.cloud_name}
            </span>
            {Boolean(dragActive.profile.email && dragActive.profile.email.trim().toLowerCase() !== (dragActive.profile.label || '').trim().toLowerCase()) && (
              <span className="block text-2xs text-subtle blur-[5px] truncate mt-0.5 leading-tight select-none">
                {dragActive.profile.email}
              </span>
            )}
          </span>
          <span className="shrink-0 flex items-center justify-end min-w-[50px]">
            <AccountCreditBadge entry={usageById[dragActive.profile.id]} />
          </span>
        </div>,
        document.body,
      )}
    </DropdownMenu>
  );
}
