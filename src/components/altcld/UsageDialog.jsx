import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { cld, formatBytes } from '@/lib/cloudinaryApi';
import { useProfileUsage } from '@/hooks/useAccountUsage';
import { creditColor, formatCreditCount } from '@/lib/usageCache';
import {
  extractAddons,
  extractTransformationBreakdown,
  formatDurationSeconds,
  formatMegapixels,
} from '@/lib/usageDetails';
import AltCldLogo from './AltCldLogo';
import BlurredEmail from './BlurredEmail';
import CopyableCloudName from './CopyableCloudName';
import { HistoryTab, StorageTab, TransformsTab } from './UsageDrilldown';
import Disclosure from './Disclosure';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'history', label: 'History' },
  { id: 'storage', label: 'Storage' },
  { id: 'transforms', label: 'Transforms' },
];

function UsageBar({ label, used, limit, formattedUsed, formattedLimit, sublabel }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <span className="text-sm font-medium text-foreground truncate">
          {label}
          {sublabel && <span className="ml-1.5 text-2xs font-normal text-subtle">{sublabel}</span>}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground shrink-0">
          {formattedUsed}{limit ? ` / ${formattedLimit}` : ''}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
        className="h-1.5 rounded-full bg-fill-strong overflow-hidden"
      >
        {pct !== null && (
          <div
            className="cd-meter-fill"
            style={{ transform: `translateX(${pct - 100}%)`, backgroundColor: creditColor(pct) }}
          />
        )}
      </div>
    </div>
  );
}

const EMPTY_ASYNC = { data: null, loading: false, error: '' };
const EMPTY_TRANSFORMS = { items: null, nextCursor: null, loading: false, error: '' };

export default function UsageDialog({ open, onOpenChange, profile }) {
  const profileId = profile?.id || null;
  const profileIdRef = useRef(profileId);
  profileIdRef.current = profileId;
  const { usage, generationQuota, loading, refreshing, error, refresh } = useProfileUsage(profile, { enabled: open && Boolean(profileId) });
  const [tab, setTab] = useState('overview');

  const [historyState, setHistoryState] = useState(EMPTY_ASYNC);
  const [storageState, setStorageState] = useState(EMPTY_ASYNC);
  const [transformsState, setTransformsState] = useState(EMPTY_TRANSFORMS);

  useEffect(() => {
    setHistoryState(EMPTY_ASYNC);
    setStorageState(EMPTY_ASYNC);
    setTransformsState(EMPTY_TRANSFORMS);
    setTab('overview');
  }, [profileId]);

  useEffect(() => {
    if (!open) setTab('overview');
  }, [open]);

  const loadHistory = useCallback(async (force = false) => {
    if (!profileId) return;
    const reqProfileId = profileId;
    if (force) refresh();
    setHistoryState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const data = await cld('usageHistory', reqProfileId, { days: 30, refresh: force });
      if (profileIdRef.current !== reqProfileId) return;
      setHistoryState({ data, loading: false, error: '' });
    } catch (e) {
      if (profileIdRef.current !== reqProfileId) return;
      setHistoryState((prev) => ({ ...prev, loading: false, error: e.message || 'Failed to load usage history.' }));
    }
  }, [profileId, refresh]);

  const loadStorage = useCallback(async (force = false) => {
    if (!profileId) return;
    const reqProfileId = profileId;
    if (force) refresh();
    setStorageState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const data = await cld('storageSummary', reqProfileId, { refresh: force });
      if (profileIdRef.current !== reqProfileId) return;
      setStorageState({ data, loading: false, error: '' });
    } catch (e) {
      if (profileIdRef.current !== reqProfileId) return;
      setStorageState((prev) => ({ ...prev, loading: false, error: e.message || 'Failed to load storage summary.' }));
    }
  }, [profileId, refresh]);

  const loadTransforms = useCallback(async (reset = false, cursor = null) => {
    if (!profileId) return;
    const reqProfileId = profileId;
    setTransformsState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const data = await cld('transformations', reqProfileId, {
        max_results: 100,
        ...(cursor ? { next_cursor: cursor } : {}),
      });
      if (profileIdRef.current !== reqProfileId) return;
      const incoming = data.transformations || [];
      setTransformsState((prev) => ({
        items: cursor && !reset && prev.items ? [...prev.items, ...incoming] : incoming,
        nextCursor: data.next_cursor || null,
        loading: false,
        error: '',
      }));
    } catch (e) {
      if (profileIdRef.current !== reqProfileId) return;
      setTransformsState((prev) => ({ ...prev, loading: false, error: e.message || 'Failed to load transformations.' }));
    }
  }, [profileId]);

  const credits = usage?.credits;
  const storage = usage?.storage;
  const bandwidth = usage?.bandwidth;
  const transformations = usage?.transformations;
  const objects = usage?.objects;
  const impressions = usage?.impressions;
  const secondsDelivered = usage?.seconds_delivered;
  const mediaLimits = usage?.media_limits;

  const breakdown = useMemo(() => extractTransformationBreakdown(usage), [usage]);
  const addons = useMemo(() => {
    if (!usage) return [];
    const merged = generationQuota
      ? {
        ...usage,
        image_generation: {
          ...(usage.image_generation || {}),
          ...(generationQuota.usage !== null ? { usage: generationQuota.usage } : {}),
          ...(generationQuota.limit !== null ? { limit: generationQuota.limit } : {}),
        },
      }
      : usage;
    return extractAddons(merged);
  }, [usage, generationQuota]);

  const creditShare = useMemo(() => {
    const segments = [
      { key: 'transformations', label: 'Transformations', value: Number(transformations?.credits_usage) || 0, color: 'rgb(var(--chart-1))' },
      { key: 'bandwidth', label: 'Bandwidth', value: Number(bandwidth?.credits_usage) || 0, color: 'rgb(var(--chart-2))' },
      { key: 'storage', label: 'Storage', value: Number(storage?.credits_usage) || 0, color: 'rgb(var(--chart-3))' },
    ];
    const total = segments.reduce((sum, s) => sum + s.value, 0);
    return {
      total,
      segments: segments.map((s) => ({ ...s, pct: total > 0 ? (s.value / total) * 100 : 0 })),
    };
  }, [transformations, bandwidth, storage]);

  const creditsUsed = Number.isFinite(credits?.usage) ? credits.usage : null;
  const creditsLimit = Number.isFinite(credits?.limit) && credits.limit > 0 ? credits.limit : null;
  const creditsPct = Number.isFinite(credits?.used_percent)
    ? credits.used_percent
    : (creditsUsed !== null && creditsLimit ? (creditsUsed / creditsLimit) * 100 : null);
  const creditsRemaining = creditsUsed !== null && creditsLimit !== null ? creditsLimit - creditsUsed : null;
  const derivedRatio = Number.isFinite(usage?.resources) && usage.resources > 0 && Number.isFinite(usage?.derived_resources)
    ? (usage.derived_resources / usage.resources).toFixed(1)
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[88vh] flex flex-col gap-3">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2.5 pr-7">
            {profile && (
              <AltCldLogo bg={profile.logo_bg} fg={profile.logo_fg} size={30} rounded={7} className="shrink-0" />
            )}
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 min-w-0">
                <span className="truncate">{profile?.label || 'Account usage'}</span>
                {usage?.plan && (
                  <span className="px-1.5 py-px rounded bg-fill border border-line text-2xs font-medium text-foreground shrink-0">
                    {usage.plan}
                  </span>
                )}
              </span>
              {profile?.email && (
                <span className="block mt-0.5 leading-tight">
                  <BlurredEmail
                    email={profile.email}
                    showIcon
                    showCopy
                    resetKey={`${open}-${profileId}`}
                    className="text-xs font-normal text-subtle"
                  />
                </span>
              )}
            </span>
            {profile && (
              <button
                type="button"
                onClick={refresh}
                disabled={loading || refreshing}
                title="Refresh live usage"
                aria-label="Refresh live usage"
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong disabled:opacity-40 transition-colors shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
            )}
          </DialogTitle>
        </DialogHeader>

        {/* Tabs */}
        {profile && (
          <div role="tablist" aria-label="Usage sections" className="flex gap-1 border-b border-line pb-2 shrink-0 overflow-x-auto">
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 ${
                    active
                      ? 'bg-fill-strong text-foreground'
                      : 'text-subtle hover:text-foreground hover:bg-fill'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto cd-scroll pr-1">
          {tab === 'overview' && (
            <>
              {loading && !usage && (
                <div role="status" className="flex items-center justify-center py-12 text-muted-foreground text-sm">
                  <Loader2 className="w-4 h-4 animate-spin text-brand mr-2" aria-hidden="true" /> Loading usage…
                </div>
              )}

              {!loading && error && !usage && (
                <div role="alert" className="flex items-center gap-2 py-8 text-danger text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> {error}
                </div>
              )}

              {usage && (
                <div className="space-y-4 py-1">
                  {error && !refreshing && (
                    <div role="alert" className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">Couldn&apos;t refresh usage — showing cached values.</span>
                    </div>
                  )}

                  {/* Credits card + stacked share */}
                  {credits && (
                    <div className="rounded-xl bg-sunken border border-line p-3.5 space-y-2.5">
                      <UsageBar
                        label="Credits"
                        used={credits.usage}
                        limit={credits.limit}
                        formattedUsed={formatCreditCount(credits.usage)}
                        formattedLimit={creditsLimit ? creditsLimit.toLocaleString() : undefined}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-2xs tabular-nums">
                        <span className="text-subtle">
                          {creditsPct !== null ? `${creditsPct.toFixed(2)}% used` : '—'}
                        </span>
                        {creditsRemaining !== null && (
                          <span className={creditsRemaining < 0 ? 'text-danger font-medium' : creditsPct >= 70 ? 'text-warning' : 'text-muted-foreground'}>
                            {creditsRemaining < 0
                              ? `Over by ${formatCreditCount(Math.abs(creditsRemaining))}`
                              : `${formatCreditCount(creditsRemaining)} remaining`}
                          </span>
                        )}
                      </div>

                      {creditShare.total > 0 && (
                        <div className="pt-2 border-t border-line space-y-2">
                          <div className="h-1.5 rounded-full bg-fill overflow-hidden flex">
                            {creditShare.segments.map((seg) => (
                              seg.value > 0 && (
                                <div
                                  key={seg.key}
                                  title={`${seg.label}: ${formatCreditCount(seg.value)} (${seg.pct.toFixed(1)}%)`}
                                  style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
                                  className="h-full"
                                />
                              )
                            ))}
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-2xs">
                            {creditShare.segments.map((seg) => (
                              <div key={seg.key} className="min-w-0">
                                <span className="flex items-center gap-1.5 text-subtle truncate">
                                  <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} />
                                  <span className="truncate">{seg.label}</span>
                                </span>
                                <span className="block tabular-nums text-foreground mt-0.5 pl-3.5">
                                  {formatCreditCount(seg.value)}
                                  <span className="text-subtle text-2xs ml-1">({Math.round(seg.pct)}%)</span>
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Core quota bars */}
                  <div className="space-y-3">
                    {transformations && (
                      <UsageBar
                        label="Transformations"
                        used={transformations.usage}
                        limit={transformations.limit}
                        formattedUsed={transformations.usage?.toLocaleString() ?? '—'}
                        formattedLimit={transformations.limit?.toLocaleString()}
                      />
                    )}
                    {storage && (
                      <UsageBar
                        label="Storage"
                        used={storage.usage}
                        limit={storage.limit}
                        formattedUsed={formatBytes(storage.usage)}
                        formattedLimit={storage.limit ? formatBytes(storage.limit) : undefined}
                      />
                    )}
                    {bandwidth && (
                      <UsageBar
                        label="Bandwidth"
                        used={bandwidth.usage}
                        limit={bandwidth.limit}
                        formattedUsed={formatBytes(bandwidth.usage)}
                        formattedLimit={bandwidth.limit ? formatBytes(bandwidth.limit) : undefined}
                      />
                    )}
                  </div>

                  {/* Transformation breakdown */}
                  {breakdown.length > 0 && (
                    <div className="rounded-xl bg-sunken border border-line px-3 py-2.5 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-medium text-foreground">Transformation breakdown</span>
                        {usage.last_updated && (
                          <span className="text-2xs text-subtle">
                            Through {usage.last_updated} (excludes today)
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 text-xs text-muted-foreground">
                        {breakdown.map((item) => (
                          <div key={item.key} className="flex justify-between gap-2">
                            <span className="truncate">{item.label}</span>
                            <span className="tabular-nums text-foreground shrink-0">
                              {item.count.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Add-on quotas */}
                  {addons.length > 0 && (
                    <div className="rounded-xl bg-sunken border border-line px-3 py-2.5 space-y-2.5">
                      <span className="block text-xs font-medium text-foreground">Add-on quotas</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {addons.map((addon) => (
                          <UsageBar
                            key={addon.key}
                            label={addon.label}
                            used={addon.usage ?? 0}
                            limit={addon.limit}
                            formattedUsed={addon.usage?.toLocaleString() ?? '—'}
                            formattedLimit={addon.limit?.toLocaleString()}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Delivery & object counts */}
                  <Disclosure title="Objects and delivery" hint={objects?.usage !== undefined ? `${objects.usage.toLocaleString()} objects` : undefined} storageKey="usage_counts">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {[
                        ['Objects', objects?.usage?.toLocaleString()],
                        ['Resources', usage.resources?.toLocaleString()],
                        ['Derived', usage.derived_resources?.toLocaleString(), derivedRatio ? `${derivedRatio}× orig` : null],
                        ['Requests', usage.requests?.toLocaleString()],
                        ['Impressions', impressions?.usage?.toLocaleString()],
                        ['Seconds delivered', Number.isFinite(secondsDelivered?.usage) ? formatDurationSeconds(secondsDelivered.usage) : undefined],
                      ].map(([label, val, hint]) => (
                        <div key={label} className="rounded-lg bg-sunken border border-line px-3 py-2">
                          <span className="block text-2xs text-subtle">{label}</span>
                          <span className="flex items-baseline gap-1.5 mt-0.5">
                            <span className="text-sm tabular-nums text-foreground">{val ?? '—'}</span>
                            {hint && <span className="text-2xs tabular-nums text-subtle">{hint}</span>}
                          </span>
                        </div>
                      ))}
                    </div>
                  </Disclosure>

                  {mediaLimits && (
                    <Disclosure title="Plan file limits" storageKey="usage_limits">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-2xs">
                      {[
                        ['Max image', formatBytes(mediaLimits.image_max_size_bytes)],
                        ['Max video', formatBytes(mediaLimits.video_max_size_bytes)],
                        ['Max raw', formatBytes(mediaLimits.raw_max_size_bytes)],
                        ['Max image px', formatMegapixels(mediaLimits.image_max_px)],
                        ['Max total px', formatMegapixels(mediaLimits.asset_max_total_px)],
                      ].map(([label, val]) => (
                        <div key={label}>
                          <span className="block text-2xs text-subtle">{label}</span>
                          <span className="block tabular-nums text-foreground">{val}</span>
                        </div>
                      ))}
                    </div>
                    </Disclosure>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'history' && profile && (
            <HistoryTab
              profile={profile}
              usage={usage}
              data={historyState.data}
              loading={historyState.loading}
              error={historyState.error}
              onLoad={loadHistory}
            />
          )}

          {tab === 'storage' && profile && (
            <StorageTab
              profile={profile}
              usage={usage}
              data={storageState.data}
              loading={storageState.loading}
              error={storageState.error}
              onLoad={loadStorage}
            />
          )}

          {tab === 'transforms' && profile && (
            <TransformsTab
              profile={profile}
              state={transformsState}
              onLoad={loadTransforms}
            />
          )}
        </div>

        <div className="text-2xs text-subtle flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line shrink-0">
          <CopyableCloudName cloudName={profile?.cloud_name} resetKey={open} className="text-2xs text-subtle" />
          {usage?.last_updated && (
            <span className="shrink-0">
              Daily rollup: {usage.last_updated} · Totals include today (UTC)
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
