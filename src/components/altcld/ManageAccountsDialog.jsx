import React, { useMemo, useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AlertTriangle, BarChart2, Loader2, Pencil, Plus } from 'lucide-react';
import { profileApi } from '@/api/localClient';
import { useAccountsUsage } from '@/hooks/useAccountUsage';
import { creditColor, extractCreditStats, formatCreditTooltip, invalidateProfileUsage } from '@/lib/usageCache';
import { useToast } from '@/components/ui/use-toast';
import AltCldLogo from './AltCldLogo';
import BlurredEmail from './BlurredEmail';
import CopyableCloudName from './CopyableCloudName';

function CompactCredits({ entry }) {
  const status = entry?.status || 'idle';
  const stats = extractCreditStats(entry?.data);
  if (status === 'loading' || (status === 'idle' && !stats)) {
    return <span className="block h-3 w-10 rounded cd-skeleton" aria-label="Loading credits" />;
  }
  if (status === 'error' && !stats) {
    return (
      <span
        className="inline-flex items-center gap-1 text-2xs text-danger"
        title={entry?.error ? `Credits unavailable: ${entry.error}` : 'Credits unavailable'}
      >
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        Error
      </span>
    );
  }
  if (!stats || stats.percent === null) {
    return <span className="text-2xs font-mono text-subtle">—</span>;
  }
  const color = creditColor(stats.percent);
  return (
    <span
      className="text-2xs tabular-nums"
      style={{ color: stats.percent >= 70 ? color : 'rgb(var(--muted-foreground))' }}
      title={formatCreditTooltip(stats) || undefined}
    >
      {stats.percent.toFixed(1)}%
    </span>
  );
}

function AccountRow({
  profile,
  isActive,
  busy,
  usageEntry,
  resetKey,
  onToggleEnabled,
  onEdit,
  onOpenUsage,
}) {
  const disabled = Boolean(profile.is_disabled);
  const showEmail = Boolean(
    profile.email && profile.email.trim().toLowerCase() !== (profile.label || '').trim().toLowerCase(),
  );

  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
        disabled
          ? 'border-line bg-sunken/70'
          : isActive
            ? 'border-brand/30 bg-brand/5'
            : 'border-line bg-background'
      }`}
    >
      <div className={disabled ? 'opacity-45 grayscale shrink-0' : 'shrink-0'}>
        <AltCldLogo bg={profile.logo_bg} fg={profile.logo_fg} size={32} rounded={8} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`text-sm font-medium truncate ${disabled ? 'text-subtle' : 'text-foreground'}`}>
            {profile.label}
          </span>
          {isActive && !disabled && (
            <span className="px-1.5 py-px rounded bg-brand/15 border border-brand/30 text-2xs font-medium text-brand shrink-0">
              Active
            </span>
          )}
          {disabled && (
            <span className="px-1.5 py-px rounded bg-fill border border-line text-2xs font-medium text-subtle shrink-0">
              Disabled
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-2xs text-subtle min-w-0 mt-0.5">
          <CopyableCloudName cloudName={profile.cloud_name} resetKey={resetKey} className="text-2xs text-subtle" />
          {showEmail && (
            <>
              <span aria-hidden="true" className="text-subtle/50">·</span>
              <BlurredEmail email={profile.email} showCopy resetKey={resetKey} className="text-2xs text-subtle" />
            </>
          )}
        </div>
      </div>

      {!disabled && (
        <div className="hidden sm:flex items-center justify-end w-14 shrink-0">
          <CompactCredits entry={usageEntry} />
        </div>
      )}

      <div className="flex items-center gap-1 shrink-0">
        {!disabled && (
          <button
            type="button"
            onClick={() => onOpenUsage(profile)}
            title="Account usage"
            aria-label={`View usage for ${profile.label}`}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors"
          >
            <BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onEdit(profile)}
          title="Edit settings"
          aria-label={`Edit ${profile.label}`}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors"
        >
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <div className="pl-1.5 ml-0.5 border-l border-line flex items-center justify-center w-11">
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin text-brand" aria-hidden="true" />
          ) : (
            <Switch
              checked={!disabled}
              onCheckedChange={(enabled) => onToggleEnabled(profile, enabled)}
              aria-label={disabled ? `Enable ${profile.label}` : `Disable ${profile.label}`}
              title={disabled ? 'Enable account' : 'Disable account'}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default function ManageAccountsDialog({
  open,
  onOpenChange,
  profiles,
  activeProfile,
  onProfilesChanged,
  onAdd,
  onEdit,
  onOpenUsage,
}) {
  const { toast } = useToast();
  const [busyIds, setBusyIds] = useState(() => new Set());

  const enabledProfiles = useMemo(() => profiles.filter((p) => !p.is_disabled), [profiles]);
  const disabledProfiles = useMemo(() => profiles.filter((p) => p.is_disabled), [profiles]);

  const { byId: usageById } = useAccountsUsage(enabledProfiles, { enabled: open && enabledProfiles.length > 0 });

  const toggleEnabled = async (profile, nextEnabled) => {
    const id = profile.id;
    setBusyIds((prev) => new Set(prev).add(id));
    try {
      await profileApi.update(id, { is_disabled: !nextEnabled });
      if (!nextEnabled) invalidateProfileUsage(id);
      await onProfilesChanged?.();
      toast({
        title: nextEnabled ? `Enabled ${profile.label}` : `Disabled ${profile.label}`,
        description: nextEnabled
          ? `${profile.cloud_name} is back in the account switcher.`
          : `${profile.cloud_name} is hidden from the switcher and won’t make API calls.`,
      });
    } catch (error) {
      toast({
        title: 'Failed to update account',
        description: error?.message || 'Could not change account state.',
        variant: 'destructive',
      });
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] flex flex-col">
        <DialogHeader className="pr-6">
          <DialogTitle className="text-lg font-semibold">Manage accounts</DialogTitle>
          <DialogDescription className="text-sm text-subtle">
            {enabledProfiles.length} active
            {disabledProfiles.length > 0 ? ` · ${disabledProfiles.length} disabled` : ''}
            . Disabled accounts keep their saved settings but stay hidden from the switcher and never call Cloudinary.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto cd-scroll space-y-4 pr-1 py-1">
          {profiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line py-10 text-center text-sm text-subtle">
              No cloud accounts saved yet.
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <p className="px-1 text-xs font-medium text-subtle">
                  Active ({enabledProfiles.length})
                </p>
                {enabledProfiles.length === 0 ? (
                  <p className="px-3 py-4 rounded-xl border border-dashed border-line text-xs text-subtle text-center">
                    All saved accounts are disabled. Toggle one on below or add a new account.
                  </p>
                ) : (
                  enabledProfiles.map((p) => (
                    <AccountRow
                      key={p.id}
                      profile={p}
                      isActive={activeProfile?.id === p.id}
                      busy={busyIds.has(p.id)}
                      usageEntry={usageById[p.id]}
                      resetKey={open}
                      onToggleEnabled={toggleEnabled}
                      onEdit={onEdit}
                      onOpenUsage={onOpenUsage}
                    />
                  ))
                )}
              </div>

              {disabledProfiles.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-1 text-xs font-medium text-subtle">
                    Disabled ({disabledProfiles.length})
                  </p>
                  {disabledProfiles.map((p) => (
                    <AccountRow
                      key={p.id}
                      profile={p}
                      isActive={false}
                      busy={busyIds.has(p.id)}
                      usageEntry={null}
                      resetKey={open}
                      onToggleEnabled={toggleEnabled}
                      onEdit={onEdit}
                      onOpenUsage={onOpenUsage}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter className="flex sm:justify-between items-center gap-2 pt-3 border-t border-line">
          <Button
            type="button"
            variant="outline"
            onClick={onAdd}
            className="bg-transparent border-line-strong text-foreground hover:bg-fill-strong gap-1.5"
          >
            <Plus className="w-4 h-4 text-brand" aria-hidden="true" />
            Add cloud account
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)} className="font-semibold">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
