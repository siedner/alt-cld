import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Check, ExternalLink, Eye, EyeOff, Loader2 } from 'lucide-react';
import { profileApi } from '@/api/localClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EMPTY_CREDENTIALS, isComplete, parseCredentials } from '@/lib/credentials';
import { startingLogo } from '@/lib/logoPresets';
import { formatCreditCount } from '@/lib/usageCache';

const API_KEYS_URL = 'https://console.cloudinary.com/app/settings/api-keys';

const FIELDS = [
  { key: 'cloud_name', label: 'Cloud name', hint: 'beside the page title' },
  { key: 'api_key', label: 'API key', hint: 'the long number' },
  { key: 'api_secret', label: 'API secret', hint: 'behind the asterisks' },
];

const PASTE_NOTES = {
  placeholder: "That's the template, so it only had your cloud name in it. The key and secret are in the table below it.",
  masked: 'Those are only the asterisks. Use the copy button next to them to get the real secret.',
};

const IDLE = { status: 'idle' };

// What we just connected to, so people can tell it is the right account before saving.
function describe(found) {
  return [
    found.assets !== null && `${found.assets.toLocaleString()} ${found.assets === 1 ? 'file' : 'files'}`,
    found.plan && `${found.plan} plan`,
    found.credits && `${formatCreditCount(found.credits.usage)} of ${formatCreditCount(found.credits.limit)} credits used`,
  ].filter(Boolean).join(', ');
}

// Three boxes that check themselves. Used on the welcome screen and to add more accounts.
// `onProgress` reports which value needs attention, or 'done'.
export default function ConnectAccount({ onConnected, onProgress, submitLabel = 'Open my library' }) {
  const uid = useId();
  const [values, setValues] = useState(EMPTY_CREDENTIALS);
  const [name, setName] = useState('');
  const [check, setCheck] = useState(IDLE); // idle | checking | ok | failed
  const [note, setNote] = useState(null);
  const [showSecret, setShowSecret] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputs = useRef({});
  const checkRef = useRef(0);
  const complete = isComplete(values);

  // Ask Cloudinary as soon as all three look right; editing any of them starts over.
  useEffect(() => {
    const run = (checkRef.current += 1);
    setCheck(IDLE);
    if (!complete) return undefined;
    const timer = setTimeout(async () => {
      setCheck({ status: 'checking' });
      try {
        const found = await profileApi.testConnection(values);
        if (run !== checkRef.current) return;
        setCheck({ status: 'ok', found });
        onProgress?.('done');
      } catch (error) {
        if (run !== checkRef.current) return;
        setCheck({ status: 'failed', message: error.message, field: error.field });
        if (error.field) onProgress?.(error.field);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [values, complete, onProgress]);

  const fill = useCallback((found, pasteNote) => {
    setNote(pasteNote);
    setValues((current) => {
      const next = { ...current, ...found };
      // Carry on at the first box still empty.
      const empty = FIELDS.find(({ key }) => !next[key]);
      if (empty) setTimeout(() => inputs.current[empty.key]?.focus(), 0);
      return next;
    });
  }, []);

  // Anything recognisable can be pasted into any box, or onto the page with none focused.
  const handlePaste = useCallback((event) => {
    const { values: found, note: pasteNote } = parseCredentials(event.clipboardData?.getData('text'));
    if (!Object.keys(found).length && !pasteNote) return;
    event.preventDefault();
    event.stopPropagation();
    fill(found, pasteNote);
  }, [fill]);

  useEffect(() => {
    const onPagePaste = (event) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) return;
      handlePaste(event);
    };
    window.addEventListener('paste', onPagePaste);
    return () => window.removeEventListener('paste', onPagePaste);
  }, [handlePaste]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (check.status !== 'ok') {
      const missing = FIELDS.find(({ key }) => !values[key].trim());
      inputs.current[missing?.key ?? check.field]?.focus();
      return;
    }
    setSaving(true);
    try {
      const existing = await profileApi.list();
      const profile = await profileApi.create({
        cloud_name: values.cloud_name.trim(),
        api_key: values.api_key.trim(),
        api_secret: values.api_secret.trim(),
        label: name.trim() || values.cloud_name.trim(),
        is_default: !existing.some((p) => !p.is_disabled),
        sort_order: existing.length,
        logo_bg: startingLogo(existing.length),
      });
      await onConnected(profile);
    } catch (error) {
      setCheck({ status: 'failed', message: error.message });
      setSaving(false);
    }
  };

  const connected = check.status === 'ok';
  const failedField = check.status === 'failed' ? check.field : null;
  const messageAt = FIELDS.some(({ key }) => key === failedField) ? failedField : null;

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Button asChild variant="outline" className="h-10 w-full gap-2 border-line-strong bg-card text-foreground hover:bg-fill-strong">
        <a href={API_KEYS_URL} target="_blank" rel="noreferrer">
          Open your API Keys page <ExternalLink aria-hidden="true" />
        </a>
      </Button>

      <div className="mt-6 space-y-4">
        {FIELDS.map(({ key, label, hint }) => {
          const isSecret = key === 'api_secret';
          const wrong = failedField === key || (failedField === 'api_secret' && key === 'api_key');
          return (
            <div key={key}>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={`${uid}-${key}`} className="text-sm font-medium text-foreground">{label}</label>
                <span id={`${uid}-${key}-hint`} className="text-xs text-subtle">{hint}</span>
              </div>
              <div className="relative mt-1.5">
                <Input
                  ref={(el) => { inputs.current[key] = el; }}
                  id={`${uid}-${key}`}
                  type={isSecret && !showSecret ? 'password' : 'text'}
                  inputMode={key === 'api_key' ? 'numeric' : undefined}
                  value={values[key]}
                  onChange={(event) => { setNote(null); setValues((v) => ({ ...v, [key]: event.target.value })); }}
                  onPaste={handlePaste}
                  onFocus={() => { if (!connected) onProgress?.(key); }}
                  autoFocus={key === 'cloud_name'}
                  autoComplete={isSecret ? 'new-password' : 'off'}
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={wrong || undefined}
                  aria-describedby={`${uid}-${key}-hint${messageAt === key ? ` ${uid}-error` : ''}`}
                  className={`h-11 bg-sunken pr-10 font-mono text-sm focus-visible:ring-brand ${wrong ? 'border-danger' : connected ? 'border-success/60' : 'border-line'}`}
                />
                {isSecret && values.api_secret && !connected ? (
                  <button
                    type="button"
                    onClick={() => setShowSecret((visible) => !visible)}
                    aria-label={showSecret ? 'Hide API secret' : 'Show API secret'}
                    aria-pressed={showSecret}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-subtle transition-colors hover:text-foreground"
                  >
                    {showSecret ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                ) : connected && (
                  <Check className="cd-pop pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-success" aria-hidden="true" />
                )}
              </div>
              {messageAt === key && (
                <p id={`${uid}-error`} role="alert" className="cd-reveal mt-1.5 text-xs text-danger">{check.message}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* One line that always says where things stand; a fixed height keeps the button still */}
      <div className="mb-3 mt-4 min-h-[2.5rem] text-xs leading-relaxed" aria-live="polite">
        {check.status === 'checking' ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" aria-hidden="true" /> Checking with Cloudinary…
          </p>
        ) : check.status === 'failed' && !messageAt ? (
          <p className="flex items-start gap-2 text-danger">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {check.message}
          </p>
        ) : connected ? (
          <p className="cd-reveal text-muted-foreground">
            <span className="font-medium text-success">Connected.</span> {describe(check.found)}
          </p>
        ) : note ? (
          <p className="cd-reveal text-warning">{PASTE_NOTES[note]}</p>
        ) : check.status === 'idle' && (
          <p className="text-subtle">
            Already have a <code className="font-mono text-foreground">CLOUDINARY_URL</code> or an .env file? Paste it into any box.
          </p>
        )}
      </div>

      {connected && (
        <div className="cd-reveal mb-4 mt-1">
          <label htmlFor={`${uid}-name`} className="text-sm font-medium text-foreground">
            Name it <span className="font-normal text-subtle">(optional)</span>
          </label>
          <Input
            id={`${uid}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={values.cloud_name.trim()}
            autoComplete="off"
            className="mt-1.5 h-11 border-line bg-sunken text-sm focus-visible:ring-brand"
          />
        </div>
      )}

      <Button type="submit" disabled={!connected || saving} className="h-11 w-full font-semibold">
        {saving && <Loader2 className="animate-spin" aria-hidden="true" />}
        {submitLabel}
      </Button>
    </form>
  );
}
