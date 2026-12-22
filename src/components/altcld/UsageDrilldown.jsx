import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertTriangle, Check, ChevronDown, ChevronRight, Copy, ExternalLink,
  FileText, Image as ImageIcon, Loader2, Music, RefreshCw, Search, Video,
} from 'lucide-react';
import { cld, formatBytes, optimizedUrl } from '@/lib/cloudinaryApi';
import { assetFileName, copyToClipboard, isImageAsset } from '@/lib/assetUtils';
import { formatUsageKeyLabel, summarizeHistory } from '@/lib/usageDetails';

const UsageHistoryChart = lazy(() => import('./UsageHistoryChart'));

const METRICS = [
  { id: 'credits', label: 'Credits' },
  { id: 'transformations', label: 'Transforms' },
  { id: 'bandwidth', label: 'Bandwidth' },
  { id: 'impressions', label: 'Impressions' },
  { id: 'storage', label: 'Storage' },
];

function signed(value, formatter) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return formatter(0);
  return `${value > 0 ? '+' : '−'}${formatter(Math.abs(value))}`;
}

export function HistoryTab({ profile, usage, data, loading, error, onLoad }) {
  const [range, setRange] = useState(30); // 7 | 30
  const [metric, setMetric] = useState('credits');

  useEffect(() => {
    if (!data && !loading && !error && profile?.id) onLoad(false);
  }, [data, loading, error, profile?.id, onLoad]);

  const fullDays = useMemo(() => data?.days || [], [data]);
  const visibleDays = useMemo(
    () => (range === 7 ? fullDays.slice(-7) : fullDays),
    [fullDays, range],
  );
  const fullSummary = useMemo(() => summarizeHistory(fullDays, usage), [fullDays, usage]);
  const windowSummary = useMemo(() => summarizeHistory(visibleDays, null), [visibleDays]);
  const activeRows = useMemo(
    () => [...visibleDays]
      .reverse()
      .filter((d) => !d.error && ((d.transformations || 0) > 0 || (d.bandwidth_bytes || 0) > 0 || (d.impressions || 0) > 0)),
    [visibleDays],
  );

  if (loading && !data) {
    return (
      <div role="status" className="flex flex-col items-center justify-center py-12 gap-2 text-muted-foreground text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-brand" aria-hidden="true" />
        <span>Loading 30-day UTC snapshots…</span>
        <span className="text-2xs text-subtle">Finalized past days are cached for 24 hours.</span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger space-y-2">
        <p className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> {error}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => onLoad(true)} className="h-7 bg-transparent border-line-strong text-foreground">
          Retry
        </Button>
      </div>
    );
  }

  const delta = fullSummary.todayDelta;

  return (
    <div className="space-y-4">
      {(data?.failed_days > 0 || error) && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>
            {data?.rate_limited
              ? 'Cloudinary Admin API rate limit reached — showing loaded days only.'
              : error || `${data.failed_days} day snapshot${data.failed_days === 1 ? '' : 's'} failed to load.`}
          </span>
        </div>
      )}

      {/* Through yesterday vs Today (live UTC) */}
      {fullSummary.validCount >= 28 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-sunken border border-line px-3 py-2.5">
            <span className="block text-2xs text-subtle">
              Through {fullSummary.latestDate || 'yesterday'} (30d)
            </span>
            <span className="block text-lg tabular-nums font-semibold text-foreground mt-0.5">
              {fullSummary.completed.credits.toFixed(2)} cr
            </span>
            <span className="block text-2xs text-subtle tabular-nums mt-0.5">
              {fullSummary.completed.transformations.toLocaleString()} tx · {formatBytes(fullSummary.completed.bandwidthBytes)}
            </span>
          </div>
          <div className={`rounded-xl border px-3 py-2.5 ${
            delta && delta.credits > 1
              ? 'bg-brand/5 border-brand/30'
              : 'bg-sunken border-line'
          }`}>
            <span className="block text-2xs text-subtle">Today (live UTC delta)</span>
            <span className="block text-lg tabular-nums font-semibold text-foreground mt-0.5">
              {delta ? `${signed(delta.credits, (v) => v.toFixed(2))} cr` : '—'}
            </span>
            <span className="block text-2xs text-subtle tabular-nums mt-0.5">
              {delta
                ? `${signed(delta.transformations, (v) => Math.round(v).toLocaleString())} tx · ${signed(delta.bandwidthBytes, formatBytes)}`
                : 'Unavailable (incomplete 30d)'}
            </span>
          </div>
          <div className="rounded-xl bg-sunken border border-line px-3 py-2.5">
            <span className="block text-2xs text-subtle">Peak activity day ({range}d)</span>
            <span className="block text-lg tabular-nums font-semibold text-foreground mt-0.5">
              {windowSummary.peakDay ? `${windowSummary.peakDay.activityCredits.toFixed(2)} cr` : '0.00 cr'}
            </span>
            <span className="block text-2xs text-subtle tabular-nums mt-0.5">
              {windowSummary.peakDay
                ? `${windowSummary.peakDay.date} · ${windowSummary.activeDays} active day${windowSummary.activeDays === 1 ? '' : 's'}`
                : 'No activity in window'}
            </span>
          </div>
        </div>
      )}

      {delta && (delta.impressions > 0 || delta.requests > 0 || delta.objects !== 0 || delta.storageBytes !== 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 rounded-lg bg-sunken border border-line text-2xs tabular-nums text-muted-foreground">
          <span className="font-sans text-subtle">Today UTC:</span>
          <span>Impressions {signed(delta.impressions, (v) => Math.round(v).toLocaleString())}</span>
          <span>Requests {signed(delta.requests, (v) => Math.round(v).toLocaleString())}</span>
          <span>Objects {signed(delta.objects, (v) => Math.round(v).toLocaleString())}</span>
          <span>Storage {signed(delta.storageBytes, formatBytes)}</span>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Chart metric" className="flex flex-wrap rounded-lg bg-fill-strong p-0.5">
          {METRICS.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={metric === m.id}
              onClick={() => setMetric(m.id)}
              className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                metric === m.id ? 'bg-control text-foreground shadow-sm' : 'text-subtle hover:text-foreground'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <div role="group" aria-label="Date range" className="flex rounded-lg bg-fill-strong p-0.5">
            {[7, 30].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={range === d}
                onClick={() => setRange(d)}
                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                  range === d ? 'bg-control text-foreground shadow-sm' : 'text-subtle hover:text-foreground'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onLoad(true)}
            disabled={loading}
            title="Refresh yesterday's snapshot"
            aria-label="Refresh usage history"
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong disabled:opacity-40 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Chart */}
      <div className="rounded-xl border border-line bg-sunken p-3">
        <Suspense fallback={<div className="h-[190px] flex items-center justify-center text-subtle text-xs"><Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading chart…</div>}>
          <UsageHistoryChart days={visibleDays} metric={metric} />
        </Suspense>
        {metric === 'credits' && (
          <div className="flex flex-wrap items-center gap-4 pt-2 mt-1 border-t border-line text-2xs text-subtle">
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-chart-1" /> Transformations</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-chart-2" /> Bandwidth</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-chart-3" /> Storage (daily snapshot)</span>
          </div>
        )}
      </div>

      {/* Active days list */}
      <div className="space-y-1.5">
        <p className="text-2xs font-medium text-subtle">
          Active finalized days ({activeRows.length} of {visibleDays.length})
        </p>
        {activeRows.length === 0 ? (
          <p className="text-xs text-subtle px-3 py-4 rounded-lg border border-dashed border-line text-center">
            No transformations, bandwidth, or impressions recorded in these {range} completed UTC days.
          </p>
        ) : (
          <div className="rounded-xl border border-line bg-sunken divide-y divide-line max-h-52 overflow-y-auto cd-scroll">
            {activeRows.map((d) => {
              const bd = Object.entries(d.breakdown || {}).filter(([k, v]) => k !== 'transformation' && Number(v) > 0);
              const actCredits = (d.transformations_credits || 0) + (d.bandwidth_credits || 0);
              return (
                <div key={d.date} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-2xs tabular-nums">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-foreground">{d.date}</span>
                    {bd.map(([k, v]) => (
                      <span key={k} className="font-sans px-1.5 py-px rounded bg-brand/10 border border-brand/25 text-2xs text-brand">
                        {formatUsageKeyLabel(k)}: {Number(v).toLocaleString()}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 text-muted-foreground">
                    <span>{(d.transformations || 0).toLocaleString()} tx</span>
                    <span>{formatBytes(d.bandwidth_bytes || 0)}</span>
                    <span className="text-foreground w-14 text-right">+{actCredits.toFixed(2)} cr</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const TYPE_META = {
  image: { label: 'Images', icon: ImageIcon, color: 'rgb(var(--chart-1))' },
  video: { label: 'Videos', icon: Video, color: 'rgb(var(--chart-3))' },
  audio: { label: 'Audio', icon: Music, color: 'rgb(var(--chart-2))' },
  raw: { label: 'Raw files', icon: FileText, color: 'rgb(var(--chart-4))' },
};

export function StorageTab({ profile, usage, data, loading, error, onLoad }) {
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    if (!data && !loading && !error && profile?.id) onLoad(false);
  }, [data, loading, error, profile?.id, onLoad]);

  if (loading && !data) {
    return (
      <div role="status" className="flex items-center justify-center py-12 text-muted-foreground text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-brand mr-2" aria-hidden="true" /> Analyzing storage…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger space-y-2">
        <p className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> {error}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => onLoad(true)} className="h-7 bg-transparent border-line-strong text-foreground">
          Retry
        </Button>
      </div>
    );
  }

  if (!data) return null;

  const totalManagedBytes = Number(usage?.storage?.usage) || 0;
  const originalsBytes = data.sampled_bytes || 0;
  const derivedBytes = data.is_complete && totalManagedBytes > 0
    ? Math.max(0, totalManagedBytes - originalsBytes)
    : null;
  const origPct = derivedBytes !== null && totalManagedBytes > 0
    ? Math.min(100, Math.round((originalsBytes / totalManagedBytes) * 100))
    : null;
  const maxTypeBytes = Math.max(1, ...(data.by_type || []).map((t) => t.bytes));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 text-xs text-subtle">
        <span>
          {data.is_complete
            ? `All ${data.total_count.toLocaleString()} original assets indexed`
            : `Top ${data.sampled_count.toLocaleString()} largest of ${data.total_count.toLocaleString()} original assets`}
        </span>
        <button
          type="button"
          onClick={() => onLoad(true)}
          disabled={loading}
          title="Refresh storage breakdown"
          aria-label="Refresh storage breakdown"
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong disabled:opacity-40 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {/* Originals vs derived/cached storage */}
      {derivedBytes !== null && (
        <div className="rounded-xl border border-line bg-sunken p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-foreground">Originals vs derived cache</span>
            <span className="tabular-nums text-muted-foreground">{formatBytes(totalManagedBytes)}</span>
          </div>
          <div className="h-2 rounded-full bg-fill-strong overflow-hidden flex">
            <div style={{ width: `${origPct}%` }} className="h-full bg-chart-1" />
            <div style={{ width: `${100 - origPct}%` }} className="h-full bg-chart-3" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-2xs tabular-nums text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-sm bg-chart-1" />
              Originals: {formatBytes(originalsBytes)} ({origPct}%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-sm bg-chart-3" />
              Derived / other: {formatBytes(derivedBytes)} ({100 - origPct}%)
            </span>
          </div>
        </div>
      )}

      {/* By media type */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-line bg-sunken p-3 space-y-2.5">
          <p className="text-2xs font-medium text-subtle">By media type</p>
          {data.by_type.length === 0 ? (
            <p className="text-xs text-subtle">No assets.</p>
          ) : data.by_type.map((entry) => {
            const meta = TYPE_META[entry.type] || TYPE_META.raw;
            const Icon = meta.icon;
            const pct = Math.max(2, Math.round((entry.bytes / maxTypeBytes) * 100));
            return (
              <div key={entry.type} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-foreground">
                    <Icon className="w-3.5 h-3.5 text-subtle" aria-hidden="true" />
                    {meta.label}
                    <span className="text-2xs tabular-nums text-subtle">({entry.count})</span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">{formatBytes(entry.bytes)}</span>
                </div>
                <div className="h-1 rounded-full bg-fill overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: meta.color }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-line bg-sunken p-3 space-y-1.5">
          <p className="text-2xs font-medium text-subtle">Top formats</p>
          {data.by_format.length === 0 ? (
            <p className="text-xs text-subtle">No assets.</p>
          ) : (
            <div className="space-y-1 max-h-40 overflow-y-auto cd-scroll pr-1">
              {data.by_format.map((entry) => (
                <div key={entry.format} className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="px-1.5 py-px rounded bg-fill border border-line uppercase text-2xs text-foreground">
                      {entry.format}
                    </span>
                    <span className="text-2xs tabular-nums text-subtle">{entry.count}</span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">{formatBytes(entry.bytes)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Largest originals */}
      <div className="space-y-1.5">
        <p className="text-2xs font-medium text-subtle">Largest original assets</p>
        {data.largest.length === 0 ? (
          <p className="text-xs text-subtle px-3 py-4 rounded-lg border border-dashed border-line text-center">
            No original assets found.
          </p>
        ) : (
          <div className="rounded-xl border border-line bg-sunken divide-y divide-line max-h-60 overflow-y-auto cd-scroll">
            {data.largest.map((asset) => {
              const name = assetFileName(asset);
              const isImg = isImageAsset(asset) && asset.secure_url;
              return (
                <div key={asset.public_id} className="flex items-center gap-2.5 px-3 py-2 text-xs">
                  {isImg ? (
                    <img
                      src={optimizedUrl(asset.secure_url, 'f_auto,q_auto,w_64,c_limit')}
                      alt=""
                      loading="lazy"
                      className="w-7 h-7 rounded object-cover bg-card border border-line shrink-0"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded bg-card border border-line flex items-center justify-center text-subtle shrink-0">
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground truncate font-medium" title={asset.public_id}>{name}</p>
                    <p className="text-2xs tabular-nums text-subtle truncate">
                      {(asset.format || asset.resource_type || '').toUpperCase()}
                      {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
                    </p>
                  </div>
                  <span className="tabular-nums text-foreground shrink-0">{formatBytes(asset.bytes)}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(asset.public_id);
                      if (!ok) return;
                      setCopiedId(asset.public_id);
                      setTimeout(() => setCopiedId(null), 1400);
                    }}
                    title="Copy public ID"
                    aria-label={`Copy public ID for ${name}`}
                    className="p-1 rounded text-subtle hover:text-foreground hover:bg-fill-strong shrink-0"
                  >
                    {copiedId === asset.public_id
                      ? <Check className="w-3 h-3 text-success" aria-hidden="true" />
                      : <Copy className="w-3 h-3" aria-hidden="true" />}
                  </button>
                  {asset.secure_url && (
                    <a
                      href={asset.secure_url}
                      target="_blank"
                      rel="noreferrer"
                      title="Open original"
                      aria-label={`Open ${name}`}
                      className="p-1 rounded text-subtle hover:text-foreground hover:bg-fill-strong shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function TransformsTab({ profile, state, onLoad }) {
  const profileId = profile?.id || null;
  const profileIdRef = useRef(profileId);
  profileIdRef.current = profileId;
  const [filter, setFilter] = useState('used'); // all | used | unused | named
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(null);
  const [details, setDetails] = useState({}); // name -> { loading, data, error }

  useEffect(() => {
    if (!state.items && !state.loading && !state.error && profileId) onLoad(false);
  }, [state.items, state.loading, state.error, profileId, onLoad]);

  useEffect(() => {
    setExpanded(null);
    setDetails({});
  }, [profileId]);

  const toggleExpand = async (name) => {
    if (expanded === name) {
      setExpanded(null);
      return;
    }
    setExpanded(name);
    if (!profileId || details[name]?.data || details[name]?.loading) return;
    const reqProfileId = profileId;
    setDetails((prev) => ({ ...prev, [name]: { loading: true, data: null, error: null } }));
    try {
      const data = await cld('transformationDetail', reqProfileId, { transformation: name, max_results: 50 });
      if (profileIdRef.current !== reqProfileId) return;
      setDetails((prev) => ({ ...prev, [name]: { loading: false, data, error: null } }));
    } catch (error) {
      if (profileIdRef.current !== reqProfileId) return;
      setDetails((prev) => ({ ...prev, [name]: { loading: false, data: null, error: error?.message || 'Failed to load derived assets.' } }));
    }
  };

  const items = useMemo(() => state.items || [], [state.items]);
  const counts = useMemo(() => ({
    all: items.length,
    used: items.filter((t) => t.used).length,
    unused: items.filter((t) => !t.used).length,
    named: items.filter((t) => t.named).length,
  }), [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((t) => {
      if (filter === 'used' && !t.used) return false;
      if (filter === 'unused' && t.used) return false;
      if (filter === 'named' && !t.named) return false;
      if (q && !String(t.name || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, filter, query]);

  if (state.loading && !state.items) {
    return (
      <div role="status" className="flex items-center justify-center py-12 text-muted-foreground text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-brand mr-2" aria-hidden="true" /> Loading transformations…
      </div>
    );
  }

  if (state.error && !state.items) {
    return (
      <div role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger space-y-2">
        <p className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> {state.error}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => onLoad(true)} className="h-7 bg-transparent border-line-strong text-foreground">
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter transformation strings…"
            aria-label="Filter transformations"
            className="h-8 pl-8 bg-sunken border-line text-xs text-foreground placeholder:text-subtle"
          />
        </div>
        <div role="group" aria-label="Filter by status" className="flex rounded-lg bg-fill-strong p-0.5 text-2xs">
          {[
            ['used', `Used (${counts.used})`],
            ['unused', `Unused (${counts.unused})`],
            ['named', `Named (${counts.named})`],
            ['all', `All (${counts.all})`],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`px-2 py-1 rounded-md font-medium transition-colors ${
                filter === id ? 'bg-control text-foreground shadow-sm' : 'text-subtle hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onLoad(true)}
          disabled={state.loading}
          title="Refresh transformations"
          aria-label="Refresh transformations"
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong disabled:opacity-40 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${state.loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      <p className="text-2xs text-subtle">
        Click any transformation to inspect its derived assets and cached bytes (1 Admin API call each).
      </p>

      {filtered.length === 0 ? (
        <p className="text-xs text-subtle px-3 py-6 rounded-xl border border-dashed border-line text-center">
          No transformations match this filter.
        </p>
      ) : (
        <div className="rounded-xl border border-line bg-sunken divide-y divide-line max-h-[42vh] overflow-y-auto cd-scroll">
          {filtered.map((t) => {
            const isOpen = expanded === t.name;
            const det = details[t.name];
            const derived = det?.data?.derived || [];
            const derivedBytes = derived.reduce((sum, d) => sum + (Number(d.bytes) || 0), 0);
            return (
              <div key={t.name}>
                <button
                  type="button"
                  onClick={() => toggleExpand(t.name)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-fill transition-colors"
                >
                  {isOpen
                    ? <ChevronDown className="w-3.5 h-3.5 text-subtle shrink-0" aria-hidden="true" />
                    : <ChevronRight className="w-3.5 h-3.5 text-subtle shrink-0" aria-hidden="true" />}
                  <code className="flex-1 min-w-0 truncate text-xs font-mono text-foreground" title={t.name}>
                    {t.name}
                  </code>
                  {t.named && (
                    <span className="px-1.5 py-px rounded bg-chart-3/15 border border-chart-3/30 text-2xs text-chart-3 shrink-0">
                      Named
                    </span>
                  )}
                  <span className={`px-1.5 py-px rounded border text-2xs shrink-0 ${
                    t.used
                      ? 'bg-success/10 border-success/25 text-success'
                      : 'bg-fill border-line text-subtle'
                  }`}>
                    {t.used ? 'Used' : 'Unused'}
                  </span>
                </button>
                {isOpen && (
                  <div className="px-3 pb-2.5 pl-8 text-2xs bg-sunken border-t border-line">
                    {det?.loading ? (
                      <div className="py-2 flex items-center gap-1.5 text-subtle">
                        <Loader2 className="w-3 h-3 animate-spin text-brand" aria-hidden="true" /> Loading derived assets…
                      </div>
                    ) : det?.error ? (
                      <p className="py-2 text-danger">{det.error}</p>
                    ) : derived.length === 0 ? (
                      <p className="py-2 text-subtle">No cached derived assets returned.</p>
                    ) : (
                      <div className="pt-2 space-y-1.5">
                        <p className="text-2xs tabular-nums text-muted-foreground">
                          {derived.length}{det.data?.next_cursor ? '+' : ''} derived · {formatBytes(derivedBytes)}
                          {det.data?.next_cursor ? ' (first 50 shown)' : ''}
                        </p>
                        <div className="space-y-1 max-h-40 overflow-y-auto cd-scroll pr-1">
                          {derived.map((d, idx) => (
                            <div key={`${d.public_id}-${d.format}-${idx}`} className="flex items-center justify-between gap-2 text-2xs font-mono">
                              <span className="truncate text-foreground">{d.public_id}</span>
                              <span className="inline-flex items-center gap-2 shrink-0 text-subtle tabular-nums">
                                <span>{d.format || '—'}</span>
                                <span>{formatBytes(Number(d.bytes))}</span>
                                {d.secure_url && (
                                  <a
                                    href={d.secure_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    aria-label={`Open derived ${d.public_id}`}
                                    className="text-subtle hover:text-foreground"
                                  >
                                    <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                                  </a>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {state.nextCursor && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onLoad(false, state.nextCursor)}
            disabled={state.loading}
            className="h-8 bg-transparent border-line-strong text-foreground hover:bg-fill-strong"
          >
            {state.loading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" aria-hidden="true" /> : null}
            Load more transformations
          </Button>
        </div>
      )}
    </div>
  );
}
