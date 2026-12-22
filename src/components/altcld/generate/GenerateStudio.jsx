import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  X, Sparkles, Loader2, ImagePlus, Trash2, Copy, Check, Download, Wand2, Images, History,
  RotateCcw, Eye, Pin, ChevronsUpDown, RefreshCw, AlertTriangle, AlertCircle, BarChart2,
  StopCircle, ZoomIn, ZoomOut, Dices, Zap,
} from 'lucide-react';
import ReferencePicker from './ReferencePicker';
import {
  FAMILIES, DEFAULT_CHOICE, ASPECT_RATIOS, RESOLUTIONS, FORMATS,
  DIMENSION_MIN, DIMENSION_MAX,
  modelChoicesFor, choiceByKey, buildGenerationPayload,
} from './models';
import {
  summarizeCostSamples,
  lookupObservedCost,
  buildCostSampleFromRun,
  formatCreditNumber,
} from '@/lib/generationCosts';
import { cld, optimizedUrl, buildDownloadUrl, formatBytes } from '@/lib/cloudinaryApi';
import { copyToClipboard } from '@/lib/assetUtils';
import { generationApi } from '@/api/localClient';
import { useToast } from '@/components/ui/use-toast';
import { useAccountsUsage, useProfileUsage } from '@/hooks/useAccountUsage';
import {
  extractCreditStats,
  extractGenerationCreditStats,
  formatCreditCount,
  formatGenerationCreditTooltip,
  generationCreditColor,
  loadProfileUsage,
  recordGenerationQuota,
} from '@/lib/usageCache';
import AltCldLogo from '../AltCldLogo';
import CopyableCloudName from '../CopyableCloudName';
import Disclosure from '../Disclosure';
import SegmentThumb from '../SegmentThumb';

const selectClass = 'h-9 w-full rounded-lg bg-sunken border-line text-foreground text-sm focus:ring-brand data-[placeholder]:text-subtle';
const contentClass = 'rounded-xl bg-popover border-line text-foreground shadow-2xl';
const itemClass = 'rounded-md text-sm text-foreground focus:bg-fill-strong focus:text-foreground';

function formatElapsed(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function cleanErrorMessage(message) {
  return (message || 'Generation failed.').replace(/^generateImage:\s*/i, '');
}

// Small segmented-control used for size mode / aspect / resolution / format.
function Segmented({ options, value, onChange, renderLabel, disabledOptions = [], getTitle }) {
  return (
    <div className="cd-segments bg-fill-strong">
      <SegmentThumb index={options.indexOf(value)} count={options.length} />
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          title={getTitle ? getTitle(opt) : undefined}
          onClick={() => onChange(opt)}
          disabled={disabledOptions.includes(opt)}
          className={`flex-1 flex items-center justify-center px-2 py-1.5 rounded-md text-xs font-medium transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
            value === opt ? 'text-foreground' : 'text-subtle hover:text-foreground'
          }`}
        >
          {renderLabel ? renderLabel(opt) : opt}
        </button>
      ))}
    </div>
  );
}

function modelBadgeClass(badge) {
  if (badge === 'economy' || badge === 'budget' || badge === 'fast') {
    return 'bg-success/15 text-success';
  }
  if (badge === 'quality') {
    return 'bg-chart-3/20 text-chart-3';
  }
  if (badge === 'balanced' || badge === 'premium') {
    return 'bg-brand/15 text-brand';
  }
  return 'bg-fill-strong text-muted-foreground';
}

function Section({ title, children, aside }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-subtle">{title}</h3>
        {aside}
      </div>
      {children}
    </div>
  );
}

// Dashed placeholder on the canvas shaped to the selected output size — the
// empty state and the loading state, so the size choice is always visible.
function PreviewFrame({ ratio, sizeLabel, children }) {
  const style = ratio >= 1
    ? { aspectRatio: String(ratio), width: 'min(540px, 85%)' }
    : { aspectRatio: String(ratio), height: 'min(440px, 62vh)' };
  return (
    <div className="flex flex-col items-center gap-3">
      <div
        style={style}
        className="rounded-2xl border border-dashed border-line-strong bg-sunken flex flex-col items-center justify-center gap-3 text-center px-8"
      >
        {children}
      </div>
      <span className="text-2xs text-subtle tabular-nums">{sizeLabel}</span>
    </div>
  );
}

function genCreditTextClass(genStats) {
  if (!genStats) return 'text-subtle';
  if (genStats.remaining !== null && genStats.remaining <= 0) return 'text-danger';
  if (genStats.remainingPercent !== null && genStats.remainingPercent <= 10) return 'text-danger';
  if (genStats.remainingPercent !== null && genStats.remainingPercent <= 30) return 'text-warning';
  return 'text-foreground';
}

function AccountGenCreditBadge({ entry }) {
  const status = entry?.status || 'idle';
  const genStats = extractGenerationCreditStats(entry?.data, entry?.generationQuota);
  const accountStats = extractCreditStats(entry?.data);

  if ((status === 'loading' || status === 'idle') && !genStats) {
    return (
      <span className="flex flex-col items-end gap-1 w-12" aria-label="Loading generation credits">
        <span className="block h-2.5 w-9 rounded cd-skeleton" />
        <span className="block h-1 w-12 rounded-full bg-fill overflow-hidden">
          <span className="block h-full w-1/2 rounded-full cd-skeleton" />
        </span>
      </span>
    );
  }

  if (status === 'error' && !genStats) {
    return (
      <span
        className="flex items-center gap-1 text-2xs text-danger/85"
        title={entry?.error ? `Generation credits unavailable: ${entry.error}` : 'Generation credits unavailable'}
      >
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
      </span>
    );
  }

  const tooltip = formatGenerationCreditTooltip(genStats, accountStats);

  if (!genStats) {
    return (
      <span
        className="text-2xs text-subtle whitespace-nowrap"
        title={tooltip}
        aria-label="Image generation credits not active yet"
      >
        Not active
      </span>
    );
  }

  if (genStats.remaining !== null && genStats.limit !== null) {
    const width = genStats.remainingPercent ?? 0;
    const color = generationCreditColor(genStats.remainingPercent, genStats.remaining);
    return (
      <span
        className="flex flex-col items-end gap-1 min-w-[48px]"
        title={tooltip}
        aria-label={`${formatCreditCount(genStats.remaining)} of ${formatCreditCount(genStats.limit)} generation credits left`}
      >
        <span className={`text-2xs tabular-nums leading-none ${genCreditTextClass(genStats)}`}>
          {formatCreditCount(genStats.remaining)}/{formatCreditCount(genStats.limit)}
        </span>
        <span className="block h-1 w-12 rounded-full bg-fill-strong overflow-hidden" aria-hidden="true">
          <span
            className="cd-meter-fill"
            style={{ transform: `translateX(${width - 100}%)`, backgroundColor: color }}
          />
        </span>
      </span>
    );
  }

  return (
    <span className="text-2xs tabular-nums text-muted-foreground" title={tooltip}>
      {formatCreditCount(genStats.usage)} used
    </span>
  );
}

function HeaderGenCreditsPill({ profile, onOpenUsage }) {
  const { usage, generationQuota, loading, refreshing, error, refresh } = useProfileUsage(profile, {
    enabled: Boolean(profile?.id),
  });
  const genStats = extractGenerationCreditStats(usage, generationQuota);
  const accountStats = extractCreditStats(usage);
  const tooltip = `${formatGenerationCreditTooltip(genStats, accountStats)} — Open account usage`;
  const showError = !loading && Boolean(error) && !genStats;
  const hasQuota = genStats?.remaining !== null && genStats?.limit !== null && genStats?.limit > 0;
  const width = hasQuota ? (genStats.remainingPercent ?? 0) : 0;
  const barColor = hasQuota ? generationCreditColor(genStats.remainingPercent, genStats.remaining) : 'rgb(var(--brand))';
  const iconClass = showError
    ? 'text-danger'
    : hasQuota
      ? (genStats.remaining <= 0 || genStats.remainingPercent <= 10
        ? 'text-danger'
        : genStats.remainingPercent <= 30
          ? 'text-warning'
          : 'text-brand')
      : 'text-subtle';

  const ariaLabel = hasQuota
    ? `Image generation credits: ${formatCreditCount(genStats.remaining)} of ${formatCreditCount(genStats.limit)} left — open usage details`
    : 'Image generation credits — open usage details';

  return (
    <div className="flex items-center rounded-lg bg-card border border-line overflow-hidden shrink-0">
      <button
        type="button"
        onClick={() => onOpenUsage?.(profile)}
        disabled={!onOpenUsage}
        title={tooltip}
        aria-label={ariaLabel}
        className="flex items-center gap-2 px-2.5 h-8 hover:bg-fill disabled:hover:bg-transparent transition-colors text-left"
      >
        <Sparkles className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} aria-hidden="true" />
        {loading && !genStats ? (
          <span className="flex items-center gap-1.5 text-2xs text-subtle">
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            Gen credits
          </span>
        ) : showError ? (
          <span className="flex items-center gap-1 text-2xs text-danger">
            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
            Gen credits
          </span>
        ) : hasQuota ? (
          <span className="flex flex-col gap-0.5">
            <span className="flex items-baseline gap-1.5 leading-none">
              <span className="max-sm:hidden text-2xs text-subtle">Gen credits</span>
              <span className={`text-2xs tabular-nums font-medium ${genCreditTextClass(genStats)}`}>
                {formatCreditCount(genStats.remaining)}/{formatCreditCount(genStats.limit)} left
              </span>
            </span>
            <span className="block h-1 w-24 max-sm:w-full rounded-full bg-fill-strong overflow-hidden" aria-hidden="true">
              <span
                className="cd-meter-fill"
                style={{ transform: `translateX(${width - 100}%)`, backgroundColor: barColor }}
              />
            </span>
          </span>
        ) : genStats?.usage !== null && genStats?.usage !== undefined ? (
          <span className="flex items-baseline gap-1.5 leading-none">
            <span className="max-sm:hidden text-2xs text-subtle">Gen credits</span>
            <span className="text-2xs tabular-nums text-foreground">
              {formatCreditCount(genStats.usage)} used
            </span>
          </span>
        ) : (
          <span className="flex items-baseline gap-1.5 leading-none">
            <span className="max-sm:hidden text-2xs text-subtle">Gen credits</span>
            <span className="text-2xs text-subtle">Not active</span>
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={() => refresh()}
        disabled={loading || refreshing}
        title="Refresh generation credits"
        aria-label="Refresh generation credits"
        className="h-8 px-2 border-l border-line text-subtle hover:text-foreground hover:bg-fill disabled:opacity-40 transition-colors"
      >
        <RefreshCw className={`w-3 h-3 ${loading || refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
      </button>
    </div>
  );
}

function HeaderAccountSwitcher({
  profile,
  profiles,
  running,
  open,
  onOpenChange,
  onSwitchProfile,
  onOpenUsage,
}) {
  const enabledProfiles = useMemo(
    () => (profiles || []).filter((p) => !p.is_disabled),
    [profiles],
  );
  const { byId: usageById, anyLoading: loadingCredits, refreshAll: refreshCredits } = useAccountsUsage(enabledProfiles, {
    enabled: open && enabledProfiles.length > 0,
  });

  const canSwitch = enabledProfiles.length > 1 && Boolean(onSwitchProfile);

  if (!canSwitch) {
    return (
      <div className="flex items-center gap-2 px-2.5 h-8 rounded-lg bg-card border border-line min-w-0">
        <AltCldLogo bg={profile.logo_bg} fg={profile.logo_fg} size={20} rounded={5} className="shrink-0" />
        <span className="text-xs font-medium text-foreground truncate max-w-[110px]">{profile.label}</span>
        <span aria-hidden="true" className="text-subtle/50">·</span>
        <CopyableCloudName cloudName={profile.cloud_name} className="text-2xs text-subtle" />
      </div>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Switch account, current: ${profile.label}`}
          className="flex items-center gap-2 px-2.5 h-8 rounded-lg bg-card border border-line hover:bg-fill hover:border-line-strong transition-colors text-left min-w-0 max-w-[260px]"
        >
          <AltCldLogo bg={profile.logo_bg} fg={profile.logo_fg} size={20} rounded={5} className="shrink-0" />
          <span className="min-w-0 flex items-baseline gap-1.5">
            <span className="text-xs font-medium text-foreground truncate">{profile.label}</span>
            <span className="text-2xs font-mono text-subtle truncate hidden sm:inline">{profile.cloud_name}</span>
          </span>
          <ChevronsUpDown className="w-3.5 h-3.5 text-subtle shrink-0" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1.5">
        <div className="flex items-center justify-between px-2 pt-0.5 pb-1.5 text-xs font-medium text-subtle">
          <span>Switch account</span>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); refreshCredits(); }}
            disabled={loadingCredits}
            title="Refresh generation credits for all accounts"
            aria-label="Refresh generation credits for all accounts"
            className="inline-flex items-center gap-1 font-medium text-subtle hover:text-foreground disabled:opacity-50 transition-colors rounded px-1 py-0.5 hover:bg-fill"
          >
            <RefreshCw className={`w-3 h-3 ${loadingCredits ? 'animate-spin' : ''}`} aria-hidden="true" />
            Gen credits
          </button>
        </div>
        {running && (
          <p className="px-2 pb-1.5 text-2xs text-warning">
            Cancel or wait for the current generation to switch accounts.
          </p>
        )}
        <div className="max-h-[min(56vh,360px)] overflow-y-auto cd-scroll space-y-0.5">
          {enabledProfiles.map((p) => {
            const isActive = p.id === profile.id;
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={running && !isActive ? -1 : 0}
                aria-disabled={running && !isActive}
                onClick={() => {
                  if (running && !isActive) return;
                  if (!isActive) onSwitchProfile(p);
                  onOpenChange(false);
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (running && !isActive) return;
                    if (!isActive) onSwitchProfile(p);
                    onOpenChange(false);
                  }
                }}
                className={`group flex items-center gap-2 rounded-lg px-2 py-2 outline-none transition-colors ${
                  isActive
                    ? 'bg-brand/10'
                    : running
                      ? 'opacity-50 cursor-not-allowed'
                      : 'cursor-pointer hover:bg-fill-strong focus-visible:bg-fill-strong'
                }`}
              >
                <AltCldLogo bg={p.logo_bg} fg={p.logo_fg} size={28} rounded={7} className="shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <span className="text-sm font-medium text-foreground truncate leading-tight">{p.label}</span>
                    {isActive && <Check className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />}
                  </span>
                  <span className="block mt-0.5 leading-tight">
                    <CopyableCloudName
                      cloudName={p.cloud_name}
                      stopPropagation
                      resetKey={open}
                      className="text-2xs text-subtle"
                    />
                  </span>
                </span>
                <span className="shrink-0 flex items-center gap-1.5">
                  <AccountGenCreditBadge entry={usageById[p.id]} />
                  {onOpenUsage && (
                    <button
                      type="button"
                      title={`View usage for ${p.label}`}
                      aria-label={`View usage for ${p.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenChange(false);
                        setTimeout(() => onOpenUsage(p), 0);
                      }}
                      className="p-1 rounded-md text-subtle hover:text-foreground hover:bg-fill-strong transition-colors"
                    >
                      <BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
        {onOpenUsage && (
          <>
            <DropdownMenuSeparator className="bg-fill-strong my-1.5" />
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                setTimeout(() => onOpenUsage(profile), 0);
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-foreground hover:bg-fill-strong hover:text-foreground transition-colors"
            >
              <BarChart2 className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
              View {profile.label} usage details
            </button>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

let resultSeq = 0;

// Generate — the image-generation module. One model picker (concrete models
// grouped by family) with an optional exact-version pin; references flip the
// request to image-to-image and filter the picker to edit-capable models.
export default function GenerateStudio({
  profile,
  profiles = [],
  folder,
  initialReference,
  onSwitchProfile,
  onOpenUsage,
  onClose,
  onGenerated,
  onEditAsset,
}) {
  const { toast } = useToast();

  const [prompt, setPrompt] = useState('');
  const [refs, setRefs] = useState(() => (initialReference?.asset_id
    ? [{ kind: 'asset', asset_id: initialReference.asset_id, thumb: initialReference.secure_url, label: initialReference.public_id.split('/').pop() }]
    : []));
  const [choice, setChoice] = useState(DEFAULT_CHOICE); // 'auto:*' | 'family:tier' | 'id:*'
  const [pinned, setPinned] = useState(false);
  const [autoFast, setAutoFast] = useState(false);
  const [costSamples, setCostSamples] = useState([]);
  const [sizeMode, setSizeMode] = useState('ratio'); // ratio | pixels
  const [aspect, setAspect] = useState('1:1');
  const [resolution, setResolution] = useState('1K');
  const [width, setWidth] = useState('1024');
  const [height, setHeight] = useState('1024');
  const [format, setFormat] = useState('png');
  const [seed, setSeed] = useState('');
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const [saveName, setSaveName] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState(null);
  const [resultsByProfile, setResultsByProfile] = useState({});
  const [activeIdByProfile, setActiveIdByProfile] = useState({});
  const [copied, setCopied] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [tab, setTab] = useState('create'); // create | history
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const promptRef = useRef(null);
  const abortRef = useRef(null);
  const prevProfileIdRef = useRef(profile.id);

  const results = resultsByProfile[profile.id] || [];
  const activeId = activeIdByProfile[profile.id] ?? null;

  // When switching accounts inside Generate Studio, convert cloud-specific
  // managed-asset references to their public HTTPS URLs so image-to-image keeps
  // working seamlessly across clouds, and clear transient error/zoom state.
  useEffect(() => {
    if (prevProfileIdRef.current === profile.id) return;
    prevProfileIdRef.current = profile.id;
    setError(null);
    setZoomed(false);
    setRefs((prev) => prev.map((ref) => (
      ref.kind === 'asset' && /^https:\/\//i.test(ref.thumb || '')
        ? { kind: 'url', url: ref.thumb, thumb: ref.thumb, label: ref.label }
        : ref
    )));
  }, [profile.id]);

  // Abort any in-flight generation on unmount.
  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  // Elapsed timer while generating.
  useEffect(() => {
    if (!running) {
      setElapsedSeconds(0);
      return undefined;
    }
    const startedAt = Date.now();
    const interval = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [running]);

  // The selected model; choices are filtered by reference count, so adding a
  // reference can invalidate the current pick (e.g. Ideogram has no edit
  // variant) — fall back to the default choice in that case.
  const choices = modelChoicesFor(refs.length);
  const choiceInfo = choiceByKey(choice, refs.length) || choices.find((c) => c.key === DEFAULT_CHOICE) || choices[0];
  useEffect(() => {
    if (!choiceByKey(choice, refs.length) && choiceInfo) setChoice(choiceInfo.key);
  }, [choice, refs.length, choiceInfo]);

  const maxRefs = choiceInfo?.maxRefs ?? 0;
  // When no references are attached yet, allow adding up to 4 even if a
  // text-only model (e.g. Ideogram) is currently selected — adding a reference
  // automatically switches to an edit-capable model.
  const addRefLimit = refs.length === 0 ? 4 : maxRefs;
  const active = results.find((r) => r.id === activeId) || null;

  useEffect(() => {
    setZoomed(false);
  }, [activeId]);

  // Format control: hidden when the model exposes no format option (Recraft),
  // restricted to the model's formats otherwise.
  const formatFree = choiceInfo?.formats === null;
  const allowedFormats = choiceInfo?.formats || FORMATS;
  useEffect(() => {
    if (!allowedFormats.includes(format)) setFormat(allowedFormats[0]);
  }, [allowedFormats, format]);

  const addRef = useCallback((ref) => {
    setRefs((prev) => {
      const limit = prev.length === 0 ? 4 : (choiceByKey(choice, prev.length + 1)?.maxRefs ?? 4);
      if (prev.length >= limit) return prev;
      return [...prev, ref];
    });
    setError(null);
  }, [choice]);

  const removeRef = (index) => setRefs((prev) => prev.filter((_, i) => i !== index));

  const insertRefToken = (index) => {
    const token = `[${index + 1}]`;
    const el = promptRef.current;
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      setPrompt((prev) => {
        const before = prev.slice(0, start);
        const after = prev.slice(end);
        const lead = before && !/\s$/.test(before) ? ' ' : '';
        const trail = after && !/^\s/.test(after) ? ' ' : '';
        return `${before}${lead}${token}${trail}${after}`.slice(0, 4000);
      });
      requestAnimationFrame(() => el.focus());
    } else {
      setPrompt((prev) => `${prev}${prev && !/\s$/.test(prev) ? ' ' : ''}${token}`.slice(0, 4000));
    }
  };

  // Model switches can leave refs over the new capacity — trim.
  useEffect(() => {
    if (refs.length > 0 && refs.length > maxRefs) {
      setRefs((prev) => prev.slice(0, maxRefs));
    }
  }, [maxRefs, refs.length]);

  // ---- Observed credit costs across all accounts (best-effort) ----
  useEffect(() => {
    let cancelled = false;
    generationApi.costs()
      .then((data) => {
        if (!cancelled && Array.isArray(data?.samples)) setCostSamples(data.samples);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const costIndex = useMemo(() => summarizeCostSamples(costSamples), [costSamples]);
  const isEdit = refs.length > 0;
  const selectedCost = useMemo(() => lookupObservedCost(costIndex, {
    choiceInfo,
    autoFast,
    isEdit,
    sizeMode,
    resolution,
    width,
    height,
  }), [costIndex, choiceInfo, autoFast, isEdit, sizeMode, resolution, width, height]);

  const resolutionCosts = useMemo(() => {
    const map = {};
    for (const r of RESOLUTIONS) {
      map[r] = lookupObservedCost(costIndex, {
        choiceInfo,
        autoFast,
        isEdit,
        sizeMode: 'ratio',
        resolution: r,
        exactResolutionOnly: true,
      });
    }
    return map;
  }, [costIndex, choiceInfo, autoFast, isEdit]);

  const activeProfileUsage = useProfileUsage(profile, { enabled: false });
  const activeGenStats = extractGenerationCreditStats(
    activeProfileUsage.usage,
    activeProfileUsage.generationQuota,
  );

  // ---- Persisted history (best-effort — generation never blocks on it) ----
  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    setHistory([]);
    generationApi.list(profile.id)
      .then((rows) => { if (!cancelled) setHistory(rows); })
      .catch(() => { if (!cancelled) setHistory([]); })
      .finally(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [profile.id]);

  const historyCreditSummary = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const h of history) {
      const c = Number(h.result?.credits_used);
      if (Number.isFinite(c) && c > 0) {
        total += c;
        count += 1;
      }
    }
    return { total, count };
  }, [history]);

  const deleteHistoryEntry = async (id) => {
    setHistory((prev) => prev.filter((h) => h.id !== id));
    try {
      await generationApi.remove(id);
      generationApi.costs()
        .then((data) => { if (Array.isArray(data?.samples)) setCostSamples(data.samples); })
        .catch(() => {});
    } catch {
      generationApi.list(profile.id).then(setHistory).catch(() => {});
    }
  };

  const makeTargetPublicId = useCallback((rawName) => {
    const fallback = `generated-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;
    const name = (rawName || fallback).trim().replace(/^\/+|\/+$/g, '');
    return folder ? `${folder}/${name}` : name;
  }, [folder]);

  const previewTargetPath = useMemo(() => {
    const name = saveName.trim().replace(/^\/+|\/+$/g, '') || 'generated-…';
    return folder ? `${folder}/${name}` : name;
  }, [saveName, folder]);

  const validDimension = (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= DIMENSION_MIN && n <= DIMENSION_MAX;
  };
  const dimsValid = sizeMode !== 'pixels' || (validDimension(width) && validDimension(height));
  const canGenerate = !running && prompt.trim().length > 0 && dimsValid && !!choiceInfo;

  // Canvas preview-frame geometry from the current size settings.
  const frameRatio = useMemo(() => {
    if (sizeMode === 'pixels' && dimsValid) return Number(width) / Number(height);
    const [w, h] = aspect.split(':').map(Number);
    return w / h;
  }, [sizeMode, dimsValid, width, height, aspect]);
  const sizeLabel = sizeMode === 'pixels' && dimsValid
    ? `${width} × ${height} px`
    : `${aspect} · ${resolution}`;

  const cancelGeneration = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleGenerate = useCallback(async () => {
    if (!canGenerate) return;
    const targetProfile = profile;
    const targetProfileId = targetProfile.id;
    const targetFolderMode = targetProfile.folder_mode;
    const targetFolder = folder;
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setError(null);
    try {
      const targetPublicId = makeTargetPublicId(saveName);
      const effectivePinned = Boolean(choiceInfo.canPin && pinned);
      const effectiveAutoFast = Boolean(choiceInfo.kind === 'auto' && autoFast);
      const payload = buildGenerationPayload({
        prompt,
        choiceInfo,
        autoFast: effectiveAutoFast,
        family: choiceInfo.family,
        tier: choiceInfo.tier,
        modelId: effectivePinned ? choiceInfo.resolvedId : undefined,
        sizeMode,
        aspectRatio: aspect,
        resolution,
        width,
        height,
        format,
        seed: seed.trim(),
        refs,
        target: saveToLibrary
          ? { target_type: 'managed_asset', public_id: targetPublicId }
          : { target_type: 'temporary' },
      });
      const data = await cld('generateImage', targetProfileId, { payload }, { signal: controller.signal });
      const gen = data?.data?.assets?.[0];
      if (!gen?.storage?.secure_url) throw new Error('The model returned no image.');
      const storage = gen.storage;
      const managed = storage.storage_type === 'managed_asset';
      let generatedFolder = '';
      if (managed && targetFolderMode === 'dynamic') {
        try {
          await cld('move', targetProfileId, {
            public_id: storage.public_id, resource_type: 'image', folder: targetFolder,
          });
          generatedFolder = targetFolder;
        } catch (e) {
          toast({ title: 'Generated, but folder placement failed', description: e.message, variant: 'destructive' });
        }
      }
      const resource = managed
        ? {
          ...(targetFolderMode === 'dynamic' ? { asset_folder: generatedFolder } : {}),
          asset_id: storage.asset_id,
          public_id: storage.public_id,
          resource_type: 'image',
          format: gen.format,
          bytes: gen.bytes,
          width: gen.width,
          height: gen.height,
          secure_url: storage.secure_url,
          version: storage.version,
          created_at: gen.created_at,
        }
        : null;
      const quotaInfo = data?.limits?.addons_quota?.find((q) => q.type === 'image_generation');
      const creditsUsed = Number.isFinite(quotaInfo?.used_by_request) && quotaInfo.used_by_request > 0
        ? quotaInfo.used_by_request
        : null;
      const result = {
        id: ++resultSeq,
        prompt: payload.prompt,
        modelId: gen.model?.id || choiceInfo.label,
        url: storage.secure_url,
        managed,
        asset: resource,
        width: gen.width,
        height: gen.height,
        bytes: gen.bytes,
        format: gen.format,
        seed: gen.seed,
        creditsUsed,
        expiresAt: storage.expires_at || null,
      };
      setResultsByProfile((prev) => ({
        ...prev,
        [targetProfileId]: [result, ...(prev[targetProfileId] || [])],
      }));
      setActiveIdByProfile((prev) => ({ ...prev, [targetProfileId]: result.id }));
      if (quotaInfo) {
        recordGenerationQuota(targetProfile, quotaInfo);
      }
      if (creditsUsed !== null) {
        const sample = buildCostSampleFromRun({
          modelId: gen.model?.id || choiceInfo.resolvedId || null,
          choice: choiceInfo.key,
          autoFast: effectiveAutoFast,
          sizeMode,
          resolution,
          width: gen.width || width,
          height: gen.height || height,
          isEdit: refs.length > 0,
          creditsUsed,
        });
        if (sample) setCostSamples((prev) => [sample, ...prev]);
      }
      if (resource) onGenerated?.(resource);
      // Refresh usage in the background while preserving the fresh generation quota if /usage lags.
      loadProfileUsage(targetProfile, { force: true, preserveRecentQuota: true }).catch(() => {});
      // Record for the History tab — fire-and-forget, never blocks the flow.
      generationApi.create({
        profileId: targetProfileId,
        prompt: payload.prompt,
        settings: {
          choice: choiceInfo.key,
          pinned: effectivePinned,
          autoFast: effectiveAutoFast,
          sizeMode,
          aspectRatio: aspect,
          resolution,
          width,
          height,
          format,
          seed: seed.trim(),
          refs,
        },
        result: {
          managed,
          model_id: gen.model?.id || null,
          public_id: storage.public_id || null,
          asset_id: storage.asset_id || null,
          secure_url: storage.secure_url,
          width: gen.width,
          height: gen.height,
          bytes: gen.bytes,
          format: gen.format,
          seed: gen.seed,
          credits_used: creditsUsed,
          expires_at: storage.expires_at || null,
        },
      }).then((row) => {
        if (prevProfileIdRef.current === targetProfileId) {
          setHistory((prev) => [row, ...prev]);
        }
      }).catch(() => {});
      // Next generation defaults to a fresh auto name.
      setSaveName('');
    } catch (e) {
      if (e?.name === 'AbortError') {
        toast({ title: 'Generation cancelled' });
      } else {
        const msg = cleanErrorMessage(e?.message);
        setError(msg);
        toast({ title: 'Generation failed', description: msg, variant: 'destructive' });
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setRunning(false);
    }
  }, [
    canGenerate, profile, folder, makeTargetPublicId, saveName, prompt,
    choiceInfo, pinned, autoFast, sizeMode, aspect, resolution, width, height, format, seed, refs,
    saveToLibrary, onGenerated, toast,
  ]);

  // Cmd/Ctrl+Enter anywhere in the module triggers generation.
  // Esc closes zoom first, then only closes the studio when no nested dialog/popover is open.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleGenerate();
      } else if (e.key === 'Escape' && !e.defaultPrevented) {
        if (zoomed) {
          e.preventDefault();
          setZoomed(false);
          return;
        }
        if (pickerOpen || accountMenuOpen) return;
        const hasOpenPopup = document.querySelector(
          '[data-radix-popper-content-wrapper], [role="dialog"][data-state="open"]',
        );
        if (hasOpenPopup) return;
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleGenerate, onClose, pickerOpen, accountMenuOpen, zoomed]);

  const copyUrl = async () => {
    if (!active) return;
    const ok = await copyToClipboard(active.url);
    if (!ok) {
      toast({ title: 'Copy failed', description: 'Clipboard is unavailable.', variant: 'destructive' });
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const downloadActive = async () => {
    if (!active) return;
    const filename = active.asset
      ? `${active.asset.public_id.split('/').pop()}.${active.format || 'png'}`
      : `generated.${active.format || 'png'}`;

    if (active.managed && active.asset?.public_id) {
      const a = document.createElement('a');
      a.href = buildDownloadUrl({
        cloud_name: profile.cloud_name,
        public_id: active.asset.public_id,
        resource_type: 'image',
        format: active.format,
      });
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }

    try {
      const resp = await fetch(active.url);
      if (!resp.ok) throw new Error('Download failed');
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      window.open(active.url, '_blank', 'noopener,noreferrer');
    }
  };

  const useActiveAsReference = () => {
    if (!active?.asset?.asset_id) return;
    addRef({ kind: 'asset', asset_id: active.asset.asset_id, thumb: active.url, label: active.asset.public_id.split('/').pop() });
    setTab('create');
  };

  const applySeed = (value) => {
    if (value === null || value === undefined) return;
    setSeed(String(value));
    setTab('create');
    toast({ title: `Locked seed ${value}`, description: 'Next generation will reuse this seed.' });
  };

  // Show a managed history result on the canvas (temporary URLs expire, so
  // only managed entries are viewable after the fact).
  const viewHistoryResult = (h) => {
    if (!h.result?.managed) return;
    const id = `hist-${h.id}`;
    const rawCredits = Number(h.result?.credits_used);
    const creditsUsed = Number.isFinite(rawCredits) && rawCredits > 0 ? rawCredits : null;
    setResultsByProfile((prev) => {
      const list = prev[profile.id] || [];
      if (list.some((r) => r.id === id)) return prev;
      return {
        ...prev,
        [profile.id]: [{
          id,
          prompt: h.prompt,
          modelId: h.result.model_id || '—',
          url: h.result.secure_url,
          managed: true,
          asset: {
            asset_id: h.result.asset_id,
            public_id: h.result.public_id,
            resource_type: 'image',
            format: h.result.format,
            bytes: h.result.bytes,
            width: h.result.width,
            height: h.result.height,
            secure_url: h.result.secure_url,
          },
          width: h.result.width,
          height: h.result.height,
          bytes: h.result.bytes,
          format: h.result.format,
          seed: h.result.seed,
          creditsUsed,
        }, ...list],
      };
    });
    setActiveIdByProfile((prev) => ({ ...prev, [profile.id]: id }));
  };

  // Restore every setting from a history entry so the user can iterate on it.
  const reuseHistorySettings = (h) => {
    const s = h.settings || {};
    const restoredRefs = Array.isArray(s.refs) ? s.refs : [];
    const fallbackKey = s.choice
      || (s.family ? `${s.family}:${s.tier || 'standard'}` : null)
      || s.modelId
      || DEFAULT_CHOICE;
    const matched = choiceByKey(fallbackKey, restoredRefs.length);
    setPrompt(h.prompt);
    setChoice(matched?.key || DEFAULT_CHOICE);
    setPinned(matched?.canPin ? (s.pinned ?? Boolean(s.modelId)) : false);
    setAutoFast(Boolean(s.autoFast));
    setSizeMode(s.sizeMode || 'ratio');
    setAspect(s.aspectRatio || '1:1');
    setResolution(s.resolution || '1K');
    setWidth(String(s.width ?? '1024'));
    setHeight(String(s.height ?? '1024'));
    setFormat(s.format || 'png');
    setSeed(s.seed ?? '');
    setRefs(restoredRefs);
    setTab('create');
  };

  const modeLabel = refs.length ? `Image to image · ${refs.length} ref${refs.length === 1 ? '' : 's'}` : 'Text to image';

  const outputHint = [
    formatFree ? null : format,
    seed ? `seed ${seed}` : null,
    saveToLibrary ? 'saved to library' : 'temporary',
  ].filter(Boolean).join(', ');

  return (
    <div role="dialog" aria-label="Generate image studio" className="fixed inset-0 z-50 flex flex-col bg-sunken">
      {/* Header */}
      <div className="flex items-center gap-2.5 max-sm:gap-1.5 px-4 max-sm:px-3 h-[54px] border-b border-line bg-sunken shrink-0">
        <div className="w-8 h-8 max-sm:hidden rounded-lg bg-brand/15 border border-brand/25 flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4 text-brand" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex items-center gap-2">
          <h2 className="text-base font-semibold text-foreground leading-tight">Generate</h2>
          <span className="px-2.5 py-0.5 rounded-full text-2xs bg-card border border-line text-muted-foreground shrink-0 hidden sm:inline">
            {modeLabel}
          </span>
        </div>

        <div className="flex-1" />

        <HeaderGenCreditsPill profile={profile} onOpenUsage={onOpenUsage} />

        <HeaderAccountSwitcher
          profile={profile}
          profiles={profiles}
          running={running}
          open={accountMenuOpen}
          onOpenChange={setAccountMenuOpen}
          onSwitchProfile={onSwitchProfile}
          onOpenUsage={onOpenUsage}
        />

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          title="Close (Esc)"
          aria-label="Close generator"
          className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-fill-strong shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex max-md:flex-col flex-1 min-h-0">
        {/* Controls sidebar */}
        <aside className="w-[360px] shrink-0 border-r max-md:w-full max-md:flex-1 max-md:min-h-0 max-md:border-r-0 border-line bg-background flex flex-col">
          <div className="p-3 pb-0 shrink-0">
            <div className="cd-segments bg-fill-strong">
              <SegmentThumb index={tab === 'history' ? 1 : 0} count={2} />
              {[
                { key: 'create', label: 'Create', icon: Sparkles },
                { key: 'history', label: `History${history.length ? ` (${history.length})` : ''}`, icon: History },
              ].map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    tab === key ? 'text-foreground' : 'text-subtle hover:text-foreground'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'history' ? (
            <div className="flex-1 min-h-0 overflow-y-auto cd-scroll p-3 space-y-2">
              {historyLoading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="flex gap-2.5 p-2 rounded-xl border border-line bg-sunken">
                    <div className="w-14 h-14 rounded-lg cd-skeleton shrink-0" />
                    <div className="flex-1 space-y-2 py-1">
                      <div className="h-3 w-4/5 rounded cd-skeleton" />
                      <div className="h-2.5 w-1/2 rounded cd-skeleton" />
                    </div>
                  </div>
                ))
              ) : history.length === 0 ? (
                <p className="text-xs text-subtle leading-relaxed p-1">
                  No generations recorded yet for <span className="font-mono text-muted-foreground">{profile.cloud_name}</span>.
                  Every generation is saved here with its full settings so you can iterate on past prompts.
                </p>
              ) : (
                <>
                  {historyCreditSummary.count > 0 && (
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-sunken border border-line text-2xs text-subtle">
                      <span>
                        Recorded spend ({historyCreditSummary.count} run{historyCreditSummary.count === 1 ? '' : 's'})
                      </span>
                      <span className="tabular-nums text-foreground">
                        {formatCreditNumber(historyCreditSummary.total)} gen credit{historyCreditSummary.total === 1 ? '' : 's'}
                      </span>
                    </div>
                  )}
                  {history.map((h) => {
                    const entryCredits = Number(h.result?.credits_used);
                    const hasCredits = Number.isFinite(entryCredits) && entryCredits > 0;
                    return (
                      <div key={h.id} className="flex gap-2.5 p-2 rounded-xl border border-line bg-sunken hover:border-line-strong transition-colors">
                        {h.result?.managed ? (
                          <button
                            type="button"
                            onClick={() => viewHistoryResult(h)}
                            title="Preview result on canvas"
                            className="w-14 h-14 rounded-lg overflow-hidden border border-line hover:border-brand shrink-0 transition-colors"
                          >
                            <img
                              src={optimizedUrl(h.result.secure_url, 'c_fill,w_112,h_112,g_auto,f_auto,q_auto')}
                              alt={h.prompt}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ) : (
                          <div className="w-14 h-14 rounded-lg border border-line bg-card flex items-center justify-center shrink-0" title="Temporary result — URL expired">
                            <Images className="w-4 h-4 text-subtle" aria-hidden="true" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-foreground line-clamp-2 leading-snug" title={h.prompt}>{h.prompt}</p>
                          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                            <p className="text-2xs text-subtle truncate flex-1 min-w-0">
                              <span className="font-mono">{h.result?.model_id || '—'}</span>
                              {' · '}
                              {formatDistanceToNow(new Date(h.created_date), { addSuffix: true })}
                              {!h.result?.managed && ' · temporary'}
                            </p>
                            {hasCredits && (
                              <span
                                title={`Used ${formatCreditNumber(entryCredits)} generation credit${entryCredits === 1 ? '' : 's'}`}
                                className="shrink-0 px-1.5 py-px rounded bg-brand/10 text-brand tabular-nums text-2xs"
                              >
                                {formatCreditNumber(entryCredits)} cr
                              </span>
                            )}
                          </div>
                          <div className="flex gap-1 mt-1.5">
                            <button
                              type="button"
                              onClick={() => reuseHistorySettings(h)}
                              title="Restore prompt and settings"
                              className="flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs text-brand hover:bg-fill-strong transition-colors"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" /> Use settings
                            </button>
                            {h.result?.managed && (
                              <button
                                type="button"
                                onClick={() => viewHistoryResult(h)}
                                title="View result"
                                className="flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs text-muted-foreground hover:bg-fill-strong hover:text-foreground transition-colors"
                              >
                                <Eye className="w-3 h-3" aria-hidden="true" /> View
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => deleteHistoryEntry(h.id)}
                              title="Delete history entry"
                              aria-label="Delete history entry"
                              className="ml-auto flex items-center px-1.5 py-0.5 rounded text-2xs text-subtle hover:bg-fill-strong hover:text-danger transition-colors"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto cd-scroll p-4 space-y-4">
                <Section
                  title="Prompt"
                  aside={(
                    <div className="flex items-center gap-2">
                      {prompt.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPrompt('')}
                          className="text-2xs text-subtle hover:text-foreground transition-colors"
                        >
                          Clear
                        </button>
                      )}
                      <span className="text-2xs tabular-nums text-subtle">{prompt.length}/4000</span>
                    </div>
                  )}
                >
                  <Textarea
                    ref={promptRef}
                    autoFocus
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value.slice(0, 4000))}
                    placeholder={refs.length
                      ? 'Describe the edit — address references as [1], [2], …'
                      : 'A photorealistic sunset over a mountain lake, 8K detail…'}
                    rows={4}
                    className="min-h-[96px] rounded-xl bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand text-sm leading-relaxed resize-y"
                  />
                </Section>

                <Section
                  title={`References${refs.length ? ` · ${refs.length}/${maxRefs}` : ''}`}
                  aside={(
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      disabled={refs.length >= addRefLimit}
                      className="flex items-center gap-1 text-2xs text-brand hover:text-brand disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" /> Add
                    </button>
                  )}
                >
                  {refs.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="w-full rounded-xl border border-dashed border-line-strong hover:border-brand/50 px-3 py-3 flex items-center justify-center gap-2 text-xs text-subtle hover:text-muted-foreground transition-colors"
                    >
                      <ImagePlus className="w-4 h-4" aria-hidden="true" />
                      Add up to 4 reference images to steer the output
                    </button>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-4 gap-2">
                        {refs.map((ref, i) => (
                          <div key={`${ref.kind}-${ref.asset_id || ref.url}-${i}`} className="group relative aspect-square">
                            <img
                              src={ref.kind === 'asset' ? optimizedUrl(ref.thumb, 'c_fill,w_160,h_160,g_auto,f_auto,q_auto') : ref.thumb}
                              alt={ref.label}
                              title={ref.label}
                              className="w-full h-full object-cover rounded-lg border border-line"
                            />
                            <button
                              type="button"
                              onClick={() => insertRefToken(i)}
                              title={`Insert [${i + 1}] into prompt`}
                              className="absolute bottom-1 left-1 px-1 rounded text-2xs font-mono font-semibold bg-black/75 hover:bg-brand-fill text-white transition-colors hover:text-on-brand"
                            >
                              [{i + 1}]
                            </button>
                            <button
                              type="button"
                              onClick={() => removeRef(i)}
                              title="Remove reference"
                              aria-label={`Remove reference ${i + 1}`}
                              className="cd-hover-reveal absolute top-1 right-1 p-1 rounded-md bg-black/75 text-white hover:text-danger"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                        {refs.length < maxRefs && (
                          <button
                            type="button"
                            onClick={() => setPickerOpen(true)}
                            title="Add reference"
                            aria-label="Add reference image"
                            className="aspect-square rounded-lg border border-dashed border-line-strong hover:border-brand/50 flex items-center justify-center text-subtle hover:text-muted-foreground transition-colors"
                          >
                            <ImagePlus className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <p className="text-2xs text-subtle">
                        Click a <span className="font-mono text-muted-foreground">[1]</span> tag to insert it into your prompt.
                      </p>
                    </div>
                  )}
                </Section>

                <Section
                  title="Model"
                  aside={selectedCost ? (
                    <span
                      title={selectedCost.tooltip}
                      className={`text-2xs font-mono tabular-nums px-1.5 py-0.5 rounded-md border ${
                        selectedCost.exact
                          ? 'bg-brand/10 border-brand/25 text-brand'
                          : 'bg-fill border-line text-muted-foreground'
                      }`}
                    >
                      {selectedCost.shortLabel}
                    </span>
                  ) : null}
                >
                  <Select value={choiceInfo?.key} onValueChange={setChoice}>
                    <SelectTrigger className={selectClass}>
                      <SelectValue>
                        {choiceInfo && (
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="truncate">{choiceInfo.label}</span>
                            <span className={`text-2xs px-1.5 py-0.5 rounded-full shrink-0 ${modelBadgeClass(choiceInfo.badge)}`}>
                              {choiceInfo.badge}
                            </span>
                          </span>
                        )}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className={contentClass}>
                      {FAMILIES.map((f) => {
                        const groupChoices = choices.filter((c) => c.group === f.id);
                        if (!groupChoices.length) return null;
                        return (
                          <SelectGroup key={f.id}>
                            <SelectLabel className="text-2xs text-subtle px-2 py-1.5">
                              {f.label} — {f.description}
                            </SelectLabel>
                            {groupChoices.map((c) => {
                              const itemCost = lookupObservedCost(costIndex, {
                                choiceInfo: c,
                                autoFast,
                                isEdit,
                                sizeMode,
                                resolution,
                                width,
                                height,
                              });
                              const itemTitle = itemCost
                                ? `${c.description} · ${itemCost.tooltip}`
                                : c.description;
                              return (
                                <SelectItem
                                  key={c.key}
                                  value={c.key}
                                  title={itemTitle}
                                  className={`${itemClass} [&>span:last-child]:flex-1`}
                                >
                                  <span className="flex items-center justify-between gap-2 w-full min-w-0">
                                    <span className="truncate">{c.label}</span>
                                    <span className="flex items-center gap-1.5 shrink-0">
                                      {itemCost && (
                                        <span
                                          className={`text-2xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                                            itemCost.exact
                                              ? 'bg-brand/15 text-brand'
                                              : 'bg-fill text-subtle'
                                          }`}
                                        >
                                          {itemCost.shortLabel}
                                        </span>
                                      )}
                                      <span className={`text-2xs px-1.5 py-0.5 rounded-full ${modelBadgeClass(c.badge)}`}>
                                        {c.badge}
                                      </span>
                                    </span>
                                  </span>
                                </SelectItem>
                              );
                            })}
                          </SelectGroup>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {choiceInfo?.kind === 'auto' ? (
                    <div className="space-y-1.5">
                      <label
                        className="flex items-center gap-2 text-xs text-subtle cursor-pointer select-none"
                        title="Use Cloudinary's *_fast preference to keep typical generation latency under 30 seconds"
                      >
                        <input
                          type="checkbox"
                          checked={autoFast}
                          onChange={(e) => setAutoFast(e.target.checked)}
                          className="accent-brand w-3.5 h-3.5"
                        />
                        <Zap className="w-3 h-3 text-warning" aria-hidden="true" />
                        Prefer fast (&lt;30s)
                        <code className="ml-auto text-2xs text-brand font-mono">
                          {autoFast ? `${choiceInfo.preference}_fast` : choiceInfo.preference}
                        </code>
                      </label>
                      <p className="text-2xs text-subtle leading-snug">
                        {choiceInfo.description}.
                        {selectedCost?.lastModelId && (
                          <> Last picked <span className="font-mono text-muted-foreground">{selectedCost.lastModelId}</span>.</>
                        )}
                      </p>
                    </div>
                  ) : choiceInfo?.canPin ? (
                    <label
                      className="flex items-center gap-2 text-xs text-subtle cursor-pointer select-none"
                      title="Pin the exact model version instead of the stable family/tier selector — the pinned id never drifts as new versions ship"
                    >
                      <input
                        type="checkbox"
                        checked={pinned}
                        onChange={(e) => setPinned(e.target.checked)}
                        className="accent-brand w-3.5 h-3.5"
                      />
                      <Pin className="w-3 h-3" aria-hidden="true" />
                      Pin exact version
                      {pinned && choiceInfo && <code className="ml-auto text-2xs text-brand font-mono">{choiceInfo.resolvedId}</code>}
                    </label>
                  ) : choiceInfo ? (
                    <p className="flex items-center justify-between gap-2 text-2xs text-subtle">
                      <span className="truncate" title={choiceInfo.description}>{choiceInfo.description}</span>
                      <code className="text-2xs text-brand font-mono shrink-0">{choiceInfo.resolvedId}</code>
                    </p>
                  ) : null}
                </Section>

                <Section title="Size">
                  <Segmented
                    options={['ratio', 'pixels']}
                    value={sizeMode}
                    onChange={setSizeMode}
                    renderLabel={(m) => (m === 'ratio' ? 'Aspect ratio' : 'Exact pixels')}
                  />
                  {sizeMode === 'ratio' ? (
                    <div className="space-y-1.5">
                      <Segmented options={ASPECT_RATIOS} value={aspect} onChange={setAspect} />
                      <Segmented
                        options={RESOLUTIONS}
                        value={resolution}
                        onChange={setResolution}
                        getTitle={(r) => resolutionCosts[r]?.tooltip}
                        renderLabel={(r) => {
                          const est = resolutionCosts[r];
                          if (!est) return r;
                          return (
                            <span className="inline-flex flex-col items-center leading-tight">
                              <span>{r}</span>
                              <span className="text-2xs tabular-nums text-brand/90">
                                {est.shortLabel}
                              </span>
                            </span>
                          );
                        }}
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-2xs text-subtle mb-1">Width</label>
                        <Input
                          type="number"
                          min={DIMENSION_MIN}
                          max={DIMENSION_MAX}
                          value={width}
                          onChange={(e) => setWidth(e.target.value)}
                          className={`h-9 bg-sunken text-foreground focus-visible:ring-brand text-sm font-mono ${validDimension(width) ? 'border-line' : 'border-danger/60'}`}
                        />
                      </div>
                      <div>
                        <label className="block text-2xs text-subtle mb-1">Height</label>
                        <Input
                          type="number"
                          min={DIMENSION_MIN}
                          max={DIMENSION_MAX}
                          value={height}
                          onChange={(e) => setHeight(e.target.value)}
                          className={`h-9 bg-sunken text-foreground focus-visible:ring-brand text-sm font-mono ${validDimension(height) ? 'border-line' : 'border-danger/60'}`}
                        />
                      </div>
                      {!dimsValid && (
                        <p className="col-span-2 text-2xs text-danger">
                          Dimensions must be integers between {DIMENSION_MIN} and {DIMENSION_MAX}.
                        </p>
                      )}
                    </div>
                  )}
                </Section>

                <Disclosure title="Output and destination" hint={outputHint} storageKey="generate_output">
                  <div className="space-y-4">
                    <Section title="Output">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-2xs text-subtle mb-1">Format</label>
                          {formatFree ? (
                            <p className="text-2xs text-subtle leading-relaxed py-1.5">Model default</p>
                          ) : (
                            <Segmented
                              options={FORMATS}
                              value={format}
                              onChange={setFormat}
                              disabledOptions={FORMATS.filter((f) => !allowedFormats.includes(f))}
                            />
                          )}
                        </div>
                        <div>
                          <label className="flex items-center justify-between text-2xs text-subtle mb-1">
                            <span>Seed (optional)</span>
                            {choiceInfo?.seedSupport === false && (
                              <span className="text-2xs text-subtle" title="This model does not support deterministic seeds">
                                ignored
                              </span>
                            )}
                          </label>
                          <div className="relative">
                            <Input
                              type="number"
                              min="0"
                              value={seed}
                              onChange={(e) => setSeed(e.target.value)}
                              placeholder="Random"
                              className="h-9 bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand text-sm font-mono pr-7"
                            />
                            {seed && (
                              <button
                                type="button"
                                onClick={() => setSeed('')}
                                title="Reset to random seed"
                                aria-label="Reset to random seed"
                                className="absolute inset-y-0 right-0 px-2 text-subtle hover:text-foreground"
                              >
                                <X className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </Section>

                    <Section title="Destination">
                      <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={saveToLibrary}
                          onChange={(e) => setSaveToLibrary(e.target.checked)}
                          className="accent-brand w-3.5 h-3.5"
                        />
                        Save to library
                      </label>
                      {saveToLibrary ? (
                        <div className="space-y-1">
                          <Input
                            value={saveName}
                            onChange={(e) => setSaveName(e.target.value)}
                            placeholder="Auto-generated name"
                            className="h-9 bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand text-sm font-mono"
                          />
                          <p className="text-2xs text-subtle font-mono truncate" title={`/${previewTargetPath}`}>
                            → /{previewTargetPath}
                          </p>
                        </div>
                      ) : (
                        <p className="text-2xs text-subtle leading-relaxed">
                          Temporary output — the URL expires shortly after generation and is not added to the library.
                        </p>
                      )}
                    </Section>
                  </div>
                </Disclosure>
              </div>

              {/* Sticky generate bar */}
              <div className="shrink-0 border-t border-line p-3 bg-background">
                {!running && activeGenStats?.remaining !== null && activeGenStats?.remaining !== undefined && (
                  activeGenStats.remaining <= 0 ? (
                    <p className="mb-2 flex items-center gap-1.5 text-2xs text-warning leading-snug">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        0 generation credits left on <span className="font-medium text-warning">{profile.label}</span> — switch accounts or refresh quota.
                      </span>
                    </p>
                  ) : selectedCost && selectedCost.min > activeGenStats.remaining ? (
                    <p className="mb-2 flex items-center gap-1.5 text-2xs text-warning leading-snug" title={selectedCost.tooltip}>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Observed <span className="font-mono">{selectedCost.shortLabel}</span> — only{' '}
                        <span className="font-mono">{formatCreditCount(activeGenStats.remaining)}</span> left on{' '}
                        <span className="font-medium text-warning">{profile.label}</span>.
                      </span>
                    </p>
                  ) : null
                )}
                {running ? (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      disabled
                      className="flex-1 h-10 gap-2 rounded-xl text-sm font-semibold bg-brand-fill hover:bg-brand-fill-hover text-on-brand opacity-85"
                    >
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Generating…
                      <span className="ml-auto text-2xs tabular-nums opacity-85">
                        {formatElapsed(elapsedSeconds)}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={cancelGeneration}
                      title="Cancel generation"
                      aria-label="Cancel generation"
                      className="h-10 px-3 rounded-xl bg-transparent border-line-strong text-foreground hover:bg-danger/15 hover:text-danger hover:border-danger/40"
                    >
                      <StopCircle className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    onClick={handleGenerate}
                    disabled={!canGenerate}
                    title={selectedCost?.tooltip}
                    className="w-full h-10 gap-2 rounded-xl text-sm font-semibold bg-brand-fill hover:bg-brand-fill-hover text-on-brand disabled:opacity-40 shadow-lg transition-all"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Generate with {choiceInfo?.label || ''}</span>
                    <span className="ml-auto flex items-center gap-1.5 shrink-0">
                      {selectedCost && (
                        <span className="px-1.5 py-0.5 rounded-md bg-black/25 text-2xs font-medium tabular-nums">
                          {selectedCost.shortLabel}
                        </span>
                      )}
                      <kbd className="cd-hover-only text-2xs font-normal opacity-70">⌘↵</kbd>
                    </span>
                  </Button>
                )}
              </div>
            </>
          )}
        </aside>

        {/* Result canvas */}
        <div className={`flex-1 min-w-0 flex flex-col bg-sunken max-md:order-first max-md:flex-none max-md:border-b max-md:border-line ${active || running || error ? 'max-md:h-[52dvh]' : 'max-md:hidden'}`}>
          <div className="relative flex-1 min-h-0 flex items-center justify-center p-6 max-md:p-3 overflow-auto cd-scroll">
            {running ? (
              <PreviewFrame ratio={frameRatio} sizeLabel={sizeLabel}>
                <Loader2 className="w-8 h-8 animate-spin text-brand" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-base font-medium text-foreground">Generating with {choiceInfo?.label}…</p>
                  <p className="text-xs text-subtle tabular-nums">
                    {formatElapsed(elapsedSeconds)} · {profile.cloud_name}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={cancelGeneration}
                  className="mt-1 h-7 px-2.5 text-xs text-muted-foreground hover:text-danger hover:bg-danger/10"
                >
                  Cancel
                </Button>
              </PreviewFrame>
            ) : active ? (
              <figure className="flex flex-col items-center gap-3.5 max-w-full">
                <div className="relative group">
                  <img
                    src={optimizedUrl(active.url, 'f_auto,q_auto')}
                    alt={active.prompt}
                    onClick={() => setZoomed((z) => !z)}
                    className={`rounded-xl border border-line shadow-2xl object-contain ${
                      zoomed
                        ? 'max-w-none max-h-none cursor-zoom-out'
                        : 'max-w-full max-h-[calc(100dvh-275px)] max-md:max-h-[calc(52dvh-150px)] cursor-zoom-in'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    title={zoomed ? 'Fit to screen' : 'Inspect actual size'}
                    aria-label={zoomed ? 'Fit to screen' : 'Inspect actual size'}
                    className="cd-hover-reveal absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-black/70 border border-white/10 text-white hover:text-white hover:bg-black/85 transition-colors"
                  >
                    {zoomed ? <ZoomOut className="w-4 h-4" aria-hidden="true" /> : <ZoomIn className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </div>
                <figcaption className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-subtle">
                  <span className="text-brand font-mono">{active.modelId}</span>
                  {active.width > 0 && <span className="tabular-nums">{active.width} × {active.height}</span>}
                  {active.bytes > 0 && <span className="tabular-nums">{formatBytes(active.bytes)}</span>}
                  {active.format && <span className="uppercase">{active.format}</span>}
                  {active.creditsUsed > 0 && (
                    <span className="tabular-nums text-muted-foreground">
                      {formatCreditNumber(active.creditsUsed)} gen credit{active.creditsUsed === 1 ? '' : 's'}
                    </span>
                  )}
                  {active.seed !== null && active.seed !== undefined && (
                    <button
                      type="button"
                      onClick={() => applySeed(active.seed)}
                      title="Click to lock this seed for the next generation"
                      className="inline-flex items-center gap-1 px-1.5 py-px rounded bg-fill hover:bg-fill-strong text-foreground font-mono transition-colors"
                    >
                      <Dices className="w-3 h-3 text-subtle" aria-hidden="true" />
                      {active.seed}
                    </button>
                  )}
                  {active.managed
                    ? <span className="text-success">saved to library</span>
                    : <span className="text-warning">temporary{active.expiresAt ? ` · expires ${new Date(active.expiresAt).toLocaleTimeString()}` : ''}</span>}
                </figcaption>
                <p className="max-w-2xl text-center text-xs text-subtle line-clamp-2" title={active.prompt}>{active.prompt}</p>
              </figure>
            ) : (
              <div className="flex flex-col items-center gap-4 w-full">
                <PreviewFrame ratio={frameRatio} sizeLabel={sizeLabel}>
                  <Sparkles className="w-7 h-7 text-subtle/50" aria-hidden="true" />
                  <p className="text-lg font-medium text-foreground">Describe an image and generate it</p>
                  <p className="text-xs text-subtle leading-relaxed max-w-xs">
                    Results are stored in <span className="font-mono text-muted-foreground">{profile.cloud_name}</span>
                    {folder ? ` under /${folder}` : ''} and appear here instantly.
                  </p>
                </PreviewFrame>
                {error && (
                  <div
                    role="alert"
                    className="flex items-center gap-2.5 max-w-lg px-3.5 py-2.5 rounded-xl bg-danger/10 border border-danger/30 text-sm text-danger"
                  >
                    <AlertCircle className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
                    <span className="flex-1 leading-snug">{error}</span>
                    {canGenerate && (
                      <button
                        type="button"
                        onClick={handleGenerate}
                        className="px-2 py-1 rounded-md bg-danger/20 hover:bg-danger/30 text-foreground text-xs font-medium shrink-0 transition-colors"
                      >
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setError(null)}
                      aria-label="Dismiss error"
                      className="p-0.5 rounded text-danger/70 hover:text-foreground shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
            {error && active && !running && (
              <div
                role="alert"
                className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2.5 max-w-lg px-3.5 py-2 rounded-xl bg-popover border border-danger/35 text-xs text-danger shadow-xl"
              >
                <AlertCircle className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
                <span className="flex-1">{error}</span>
                {canGenerate && (
                  <button
                    type="button"
                    onClick={handleGenerate}
                    className="px-2 py-0.5 rounded-md bg-danger/20 hover:bg-danger/30 text-foreground text-2xs font-medium shrink-0"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setError(null)}
                  aria-label="Dismiss error"
                  className="p-0.5 text-danger/70 hover:text-foreground shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Result actions + session history */}
          {active && !running && (
            <div className="shrink-0 border-t border-line px-5 py-2.5 flex flex-wrap items-center gap-1.5 bg-sunken">
              <Button type="button" variant="ghost" onClick={copyUrl} className="text-muted-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 h-8 text-sm">
                {copied ? <Check className="cd-pop w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                {copied ? 'Copied URL' : 'Copy URL'}
              </Button>
              <Button type="button" variant="ghost" onClick={downloadActive} className="text-muted-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 h-8 text-sm">
                <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download
              </Button>
              {active.managed && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={useActiveAsReference}
                    disabled={refs.length >= addRefLimit}
                    title="Use this result as a reference for the next generation"
                    className="text-muted-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 h-8 text-sm disabled:opacity-40"
                  >
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" /> Use as reference
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => active.asset && onEditAsset?.(active.asset)}
                    title="Open in Studio"
                    className="text-muted-foreground hover:text-foreground hover:bg-fill-strong gap-1.5 h-8 text-sm"
                  >
                    <Wand2 className="w-3.5 h-3.5" aria-hidden="true" /> Edit in Studio
                  </Button>
                </>
              )}
              {canGenerate && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleGenerate}
                  title="Generate another variation with current settings (⌘↵)"
                  className="ml-auto text-brand hover:text-brand hover:bg-brand/10 gap-1.5 h-8 text-sm"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Regenerate
                </Button>
              )}
            </div>
          )}
          {results.length > 0 && (
            <div className="shrink-0 border-t border-line px-5 py-2.5 bg-sunken">
              <div className="flex gap-2 overflow-x-auto cd-scroll">
                {results.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveIdByProfile((prev) => ({ ...prev, [profile.id]: r.id }))}
                    title={r.prompt}
                    className={`relative shrink-0 w-14 h-14 rounded-lg overflow-hidden border transition-colors ${
                      r.id === activeId ? 'border-brand ring-1 ring-brand/40' : 'border-line hover:border-line-strong'
                    }`}
                  >
                    <img
                      src={optimizedUrl(r.url, 'c_fill,w_128,h_128,g_auto,f_auto,q_auto')}
                      alt={r.prompt}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <ReferencePicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        profile={profile}
        onPick={addRef}
      />
    </div>
  );
}
