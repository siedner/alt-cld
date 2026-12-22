import React from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useProfileUsage } from '@/hooks/useAccountUsage';
import { creditColor, extractCreditStats, formatCreditTooltip } from '@/lib/usageCache';

export default function CreditIndicator({ profile, onOpen }) {
  const { usage, loading, error } = useProfileUsage(profile, { enabled: Boolean(profile?.id) });
  const stats = extractCreditStats(usage);
  const percent = stats?.percent ?? null;
  const displayPercent = percent === null ? null : percent.toFixed(1);
  const width = percent === null ? 0 : Math.min(100, Math.max(0, percent));
  const detail = formatCreditTooltip(stats);
  const showError = !loading && Boolean(error) && percent === null;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group w-full px-2.5 py-2 rounded-lg text-left hover:bg-fill-strong transition-colors"
      title={detail ? `${detail} — Open account usage` : 'Open account usage'}
      aria-label={displayPercent === null ? 'Account credits — open usage details' : `Account credits ${displayPercent}% used — open usage details`}
    >
      <span className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
          Credits
        </span>
        {loading && !stats ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-subtle" aria-hidden="true" />
        ) : showError ? (
          <span className="flex items-center gap-1 text-2xs text-danger">
            <AlertTriangle className="w-3 h-3" aria-hidden="true" /> Unavailable
          </span>
        ) : (
          <span className="text-2xs text-muted-foreground tabular-nums">
            {displayPercent === null ? '—' : `${displayPercent}%`}
          </span>
        )}
      </span>
      <span
        role="progressbar"
        aria-label="Credit usage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent === null ? undefined : Math.round(width)}
        className="block h-1 rounded-full bg-fill-strong overflow-hidden"
      >
        <span
          className="cd-meter-fill"
          style={{ transform: `translateX(${width - 100}%)`, backgroundColor: creditColor(percent ?? 0) }}
        />
      </span>
    </button>
  );
}
