import React, { useState } from 'react';
import { Lock, Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { authApi } from '@/api/localClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AltCldLogo from './AltCldLogo';

export default function LoginGate({ status, onAuthenticated, onRetry }) {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!password) return;
    setSubmitting(true);
    setError('');
    try {
      await authApi.login(password);
      setPassword('');
      onAuthenticated?.();
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (status?.misconfigured) {
    return (
      <div className="min-h-screen bg-frame text-foreground flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-line bg-card p-6 shadow-lg space-y-4">
          <div className="flex items-center gap-3">
            <AltCldLogo size={36} rounded={10} />
            <div>
              <h1 className="text-base font-semibold">alt.cld setup required</h1>
              <p className="text-xs text-subtle">Public deployments require authentication and PostgreSQL.</p>
            </div>
          </div>

          <div className="rounded-xl border border-warning/30 bg-sunken p-3.5 text-xs space-y-2">
            <div className="flex items-center gap-2 font-medium text-warning">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Missing environment variables</span>
            </div>
            <ul className="font-mono text-2xs text-foreground space-y-1 pl-6 list-disc">
              {(status.missingEnv || []).map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
            <p className="text-subtle leading-relaxed">
              Set these in your hosting dashboard (and optionally <code className="font-mono text-foreground">ALTCLD_ENCRYPTION_KEY</code> to encrypt stored API secrets at rest), then redeploy or reload.
            </p>
          </div>

          <Button type="button" variant="outline" className="w-full border-line" onClick={onRetry}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" /> Check again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-frame text-foreground flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-6 shadow-lg space-y-5">
        <div className="flex items-center gap-3">
          <AltCldLogo size={36} rounded={10} />
          <div>
            <h1 className="text-base font-semibold">Sign in to alt.cld</h1>
            <p className="text-xs text-subtle">Enter the workspace password to continue.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <Label htmlFor="altcld-password" className="text-xs font-medium text-muted-foreground">
              Password
            </Label>
            <Input
              id="altcld-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus
              required
              className="mt-1 bg-sunken border-line text-foreground focus-visible:ring-brand"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}

          <Button type="submit" disabled={submitting || !password} className="w-full font-semibold">
            {submitting
              ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" />
              : <Lock className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />}
            Sign in
          </Button>
        </form>
      </div>
    </div>
  );
}
