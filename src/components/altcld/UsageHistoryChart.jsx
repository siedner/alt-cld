import React from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts';
import { formatBytes } from '@/lib/cloudinaryApi';
import { formatUsageKeyLabel } from '@/lib/usageDetails';

function shortDate(iso) {
  if (!iso || iso.length < 10) return iso || '';
  const [, m, d] = iso.split('-');
  return `${Number(m)}/${Number(d)}`;
}

function formatAxisValue(value, metric) {
  if (!Number.isFinite(value)) return '';
  if (metric === 'bandwidth' || metric === 'storage') {
    if (value === 0) return '0';
    return formatBytes(value).replace(/\.0 /, ' ');
  }
  if (metric === 'credits') {
    return value >= 10 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, '');
  }
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(value));
}

function ChartTooltip({ active, payload, metric }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  if (row.error) {
    return (
      <div className="rounded-lg border border-line bg-card px-3 py-2 text-xs shadow-xl">
        <p className="text-foreground font-medium">{row.date} (UTC)</p>
        <p className="text-danger mt-1">{row.error}</p>
      </div>
    );
  }

  const bdEntries = Object.entries(row.breakdown || {}).filter(([, v]) => Number(v) > 0);
  const totalDayCredits = (row.transformations_credits || 0) + (row.bandwidth_credits || 0) + (row.storage_credits || 0);

  return (
    <div className="rounded-lg border border-line-strong bg-card px-3 py-2 text-2xs shadow-2xl space-y-1 min-w-[180px]">
      <p className="text-foreground font-semibold border-b border-line pb-1">
        {row.date} <span className="text-subtle font-normal">UTC</span>
      </p>
      <div className="flex justify-between gap-3">
        <span className="text-muted-foreground">Credits</span>
        <span className="tabular-nums text-foreground">{totalDayCredits.toFixed(2)}</span>
      </div>
      <div className={`flex justify-between gap-3 ${metric === 'transformations' ? 'text-foreground' : 'text-muted-foreground'}`}>
        <span>Transformations</span>
        <span className="tabular-nums">
          {(row.transformations || 0).toLocaleString()} ({(row.transformations_credits || 0).toFixed(2)})
        </span>
      </div>
      <div className={`flex justify-between gap-3 ${metric === 'bandwidth' ? 'text-foreground' : 'text-muted-foreground'}`}>
        <span>Bandwidth</span>
        <span className="tabular-nums">
          {formatBytes(row.bandwidth_bytes || 0)} ({(row.bandwidth_credits || 0).toFixed(2)})
        </span>
      </div>
      <div className={`flex justify-between gap-3 ${metric === 'storage' ? 'text-foreground' : 'text-muted-foreground'}`}>
        <span>Storage</span>
        <span className="tabular-nums">
          {formatBytes(row.storage_bytes || 0)} ({(row.storage_credits || 0).toFixed(2)})
        </span>
      </div>
      <div className={`flex justify-between gap-3 ${metric === 'impressions' ? 'text-foreground' : 'text-muted-foreground'}`}>
        <span>Impressions</span>
        <span className="tabular-nums">{(row.impressions || 0).toLocaleString()}</span>
      </div>
      {bdEntries.length > 0 && (
        <div className="pt-1 mt-1 border-t border-line space-y-0.5 text-2xs text-subtle">
          {bdEntries.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <span className="truncate">{formatUsageKeyLabel(k)}</span>
              <span className="tabular-nums text-foreground">{Number(v).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const SINGLE_METRIC_CONFIG = {
  transformations: { dataKey: 'transformations', color: 'rgb(var(--chart-1))' },
  bandwidth: { dataKey: 'bandwidth_bytes', color: 'rgb(var(--chart-2))' },
  storage: { dataKey: 'storage_bytes', color: 'rgb(var(--chart-3))' },
  impressions: { dataKey: 'impressions', color: 'rgb(var(--chart-4))' },
};

export default function UsageHistoryChart({ days, metric }) {
  const data = days.map((d) => ({
    ...d,
    label: shortDate(d.date),
  }));
  const tickInterval = data.length > 14 ? Math.ceil(data.length / 7) - 1 : 0;

  return (
    <div className="w-full h-[190px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 6, left: -8, bottom: 0 }} barCategoryGap="18%">
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="label"
            interval={tickInterval}
            tick={{ fill: 'rgb(var(--subtle))', fontSize: 10 }}
            axisLine={{ stroke: 'var(--line)' }}
            tickLine={false}
          />
          <YAxis
            width={52}
            tickFormatter={(v) => formatAxisValue(v, metric)}
            tick={{ fill: 'rgb(var(--subtle))', fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip metric={metric} />} cursor={{ fill: 'var(--fill)' }} />
          {metric === 'credits' ? (
            <>
              <Bar dataKey="transformations_credits" stackId="c" fill="rgb(var(--chart-1))" isAnimationActive={false} />
              <Bar dataKey="bandwidth_credits" stackId="c" fill="rgb(var(--chart-2))" isAnimationActive={false} />
              <Bar dataKey="storage_credits" stackId="c" fill="rgb(var(--chart-3))" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </>
          ) : (
            <Bar
              dataKey={SINGLE_METRIC_CONFIG[metric]?.dataKey || 'transformations'}
              fill={SINGLE_METRIC_CONFIG[metric]?.color || 'rgb(var(--chart-1))'}
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
