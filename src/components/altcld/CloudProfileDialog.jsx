import React, { useState, useEffect, useId } from 'react';
import { profileApi } from '@/api/localClient';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Loader2, Trash2, CheckCircle2, XCircle, Eye, EyeOff, Copy, Check } from 'lucide-react';
import AltCldLogo from './AltCldLogo';
import Disclosure from './Disclosure';
import LogoEditor from './LogoEditor';
import { DEFAULT_BG, DEFAULT_FG } from '@/lib/logoPresets';
import { copyToClipboard } from '@/lib/assetUtils';
import { invalidateProfileUsage } from '@/lib/usageCache';

const inputCls = 'mt-1 bg-sunken border-line text-foreground placeholder:text-subtle focus-visible:ring-brand';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CloudProfileDialog({ open, onOpenChange, profile, onSaved }) {
  const uid = useId();
  const [form, setForm] = useState({ label: '', cloud_name: '', email: '', api_key: '', api_secret: '', is_disabled: false, logo_bg: DEFAULT_BG, logo_fg: DEFAULT_FG });
  const [showSecret, setShowSecret] = useState(false);
  const [showEmail, setShowEmail] = useState(true);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && profile) {
      setForm({ label: profile.label, cloud_name: profile.cloud_name, email: profile.email || '', api_key: profile.api_key, api_secret: '', is_disabled: Boolean(profile.is_disabled), logo_bg: profile.logo_bg || DEFAULT_BG, logo_fg: profile.logo_fg || DEFAULT_FG });
      setShowSecret(false);
      setShowEmail(!profile.email);
      setCopiedEmail(false);
      setTestResult(null);
      setConfirmDelete(false);
      setError('');
    } else {
      setShowSecret(false);
      setShowEmail(false);
    }
  }, [open, profile]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSave = async (e) => {
    e?.preventDefault();
    setError('');
    if (!form.label.trim() || !form.cloud_name.trim() || !form.api_key.trim()) {
      setError('Label, cloud name, and API key are required.');
      return;
    }
    const trimmedEmail = form.email.trim();
    if (trimmedEmail && !EMAIL_RE.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        label: form.label.trim(),
        cloud_name: form.cloud_name.trim(),
        email: trimmedEmail || null,
        is_disabled: Boolean(form.is_disabled),
        api_key: form.api_key.trim(),
        logo_bg: form.logo_bg,
        logo_fg: form.logo_fg,
      };
      if (form.api_secret.trim()) {
        payload.api_secret = form.api_secret.trim();
      }
      await profileApi.update(profile.id, payload);
      if (payload.is_disabled) invalidateProfileUsage(profile.id);
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      setError(err.message || 'Failed to save.');
    }
    setSaving(false);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      await profileApi.testConnection({
        cloud_name: form.cloud_name,
        api_key: form.api_key,
        api_secret: form.api_secret,
        profileId: profile.id,
      });
      setTestResult('ok');
    } catch (err) {
      setTestResult(err.message || 'Connection failed');
    }
    setTesting(false);
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await profileApi.delete(profile.id);
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      setError(err.message || 'Failed to delete.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[88vh] overflow-y-auto cd-scroll">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold flex items-center gap-2 pr-6">
            <span>Edit cloud account</span>
            {form.is_disabled && (
              <span className="px-1.5 py-0.5 rounded bg-fill-strong border border-line text-2xs font-medium text-muted-foreground">
                Disabled
              </span>
            )}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-3.5 py-1">
          <div>
            <Label htmlFor={`${uid}-label`} className="text-muted-foreground text-xs font-medium">Label</Label>
            <Input id={`${uid}-label`} className={inputCls} placeholder="Production Cloud" value={form.label} onChange={set('label')} autoComplete="off" required />
          </div>
          <div>
            <Label htmlFor={`${uid}-cloud`} className="text-muted-foreground text-xs font-medium">Cloud name</Label>
            <Input id={`${uid}-cloud`} className={`${inputCls} font-mono text-sm`} placeholder="demo" value={form.cloud_name} onChange={set('cloud_name')} autoComplete="off" required />
          </div>
          <div>
            <Label htmlFor={`${uid}-email`} className="text-muted-foreground text-xs font-medium">
              Account email <span className="text-subtle font-normal">(optional)</span>
            </Label>
            <div className="relative mt-1 flex items-center rounded-md border border-line bg-sunken overflow-hidden focus-within:ring-1 focus-within:ring-brand">
              <input
                id={`${uid}-email`}
                type="email"
                className={`h-9 w-full bg-transparent px-3 text-sm text-foreground placeholder:text-subtle focus:outline-none transition-[filter] duration-150 ${form.email.trim() ? 'pr-[4.5rem]' : ''} ${
                  !showEmail && form.email.trim() ? 'blur-[5px] cursor-pointer select-none' : ''
                }`}
                placeholder="you@example.com"
                value={form.email}
                onChange={set('email')}
                onClick={() => { if (!showEmail) setShowEmail(true); }}
                readOnly={!showEmail && Boolean(form.email.trim())}
                title={!showEmail && form.email.trim() ? 'Click to reveal email' : undefined}
                autoComplete="email"
                spellCheck={false}
              />
              {form.email.trim() && (
                <div className="absolute inset-y-0 right-0 flex items-center">
                  <button
                    type="button"
                    onClick={() => setShowEmail((visible) => !visible)}
                    aria-label={showEmail ? 'Hide email address' : 'Reveal email address'}
                    aria-pressed={showEmail}
                    title={showEmail ? 'Hide email' : 'Reveal email'}
                    className="flex items-center justify-center w-9 h-full text-subtle hover:text-foreground focus-visible:outline-none focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-brand transition-colors"
                  >
                    {showEmail
                      ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(form.email.trim());
                      if (!ok) return;
                      setCopiedEmail(true);
                      setTimeout(() => setCopiedEmail(false), 1500);
                    }}
                    aria-label={copiedEmail ? 'Copied email address' : 'Copy email address'}
                    title={copiedEmail ? 'Copied!' : 'Copy email'}
                    className="flex items-center justify-center w-9 h-full text-subtle hover:text-foreground focus-visible:outline-none focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-brand rounded-r-md transition-colors"
                  >
                    {copiedEmail
                      ? <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                      : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  </button>
                </div>
              )}
            </div>
          </div>
          <div>
            <Label htmlFor={`${uid}-key`} className="text-muted-foreground text-xs font-medium">API key</Label>
            <Input id={`${uid}-key`} className={`${inputCls} font-mono text-sm`} value={form.api_key} onChange={set('api_key')} autoComplete="off" required />
          </div>
          <div>
            <Label htmlFor={`${uid}-secret`} className="text-muted-foreground text-xs font-medium">
              API secret <span className="text-subtle font-normal">(leave blank to keep saved)</span>
            </Label>
            <div className="relative mt-1">
              <Input
                id={`${uid}-secret`}
                className={`${inputCls} mt-0 pr-9 font-mono text-sm`}
                type={showSecret ? 'text' : 'password'}
                placeholder={profile?.api_secret_hint ? `Saved (${profile.api_secret_hint})` : 'Saved — leave blank to keep'}
                value={form.api_secret}
                onChange={set('api_secret')}
                autoComplete="new-password"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => setShowSecret((visible) => !visible)}
                aria-label={showSecret ? 'Hide API secret' : 'Show API secret'}
                aria-pressed={showSecret}
                title={showSecret ? 'Hide API secret' : 'Show API secret'}
                className="absolute inset-y-0 right-0 flex items-center justify-center w-9 text-subtle hover:text-foreground focus-visible:outline-none focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-brand rounded-r-md transition-colors"
              >
                {showSecret
                  ? <EyeOff className="w-4 h-4" aria-hidden="true" />
                  : <Eye className="w-4 h-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-danger flex items-center gap-1.5">
              <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" /> {error}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-0.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleTest}
              disabled={testing || !form.cloud_name || !form.api_key || (!form.api_secret && !profile?.has_api_secret)}
              className="bg-transparent border-line text-foreground hover:bg-fill"
            >
              {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" aria-hidden="true" /> : null}
              Test connection
            </Button>
            {testResult === 'ok' && (
              <span role="status" className="flex items-center gap-1 text-success text-xs font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Connected
              </span>
            )}
            {testResult && testResult !== 'ok' && (
              <span role="alert" className="flex items-start gap-1 text-danger text-xs font-medium">
                <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> {testResult}
              </span>
            )}
          </div>

          <div className="pt-3 border-t border-line">
            <div className="flex items-start justify-between gap-3 rounded-lg bg-sunken border border-line px-3 py-2.5">
              <div className="min-w-0">
                <Label htmlFor={`${uid}-disabled`} className="text-sm font-medium text-foreground cursor-pointer">
                  Disable account
                </Label>
                <p className="text-2xs text-subtle mt-0.5 leading-snug">
                  Hides this account from the switcher and stops all Cloudinary API calls without deleting its credentials. Re-enable anytime in Manage accounts.
                </p>
              </div>
              <Switch
                id={`${uid}-disabled`}
                checked={form.is_disabled}
                onCheckedChange={(checked) => setForm((f) => ({ ...f, is_disabled: Boolean(checked) }))}
                className="mt-0.5 shrink-0"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-line">
            <Disclosure
              title="Account logo"
              hint={<AltCldLogo bg={form.logo_bg} fg={form.logo_fg} size={22} rounded={6} />}
            >
              <LogoEditor
                bg={form.logo_bg}
                fg={form.logo_fg}
                onChange={({ bg, fg }) => setForm((f) => ({ ...f, logo_bg: bg, logo_fg: fg }))}
              />
            </Disclosure>
          </div>

          <DialogFooter className="flex sm:justify-between items-center gap-2 pt-3 border-t border-line">
            {confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleDelete}
                  disabled={saving}
                  className="bg-danger-solid hover:bg-danger-solid/90 text-white"
                >
                  Confirm delete
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                  disabled={saving}
                  className="text-muted-foreground hover:text-foreground hover:bg-fill"
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setConfirmDelete(true)}
                disabled={saving}
                className="text-danger hover:bg-danger/10 hover:text-danger"
              >
                <Trash2 className="w-4 h-4 mr-1.5" aria-hidden="true" /> Delete
              </Button>
            )}
            <Button type="submit" disabled={saving} className="font-semibold">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
