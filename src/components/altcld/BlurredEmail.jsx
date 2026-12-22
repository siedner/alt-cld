import React, { useEffect, useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { copyToClipboard } from '@/lib/assetUtils';

// Renders an email address blurred by default (safe for screen sharing / live
// streaming). Clicking the email toggles visibility; the optional copy button
// copies the address without unblurring it. Never puts the raw email in `title`
// while hidden so hover tooltips cannot leak it.
export default function BlurredEmail({
  email,
  showIcon = false,
  showCopy = false,
  stopPropagation = false,
  resetKey,
  className = '',
  textClassName = '',
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setRevealed(false);
  }, [email, resetKey]);

  if (!email) return null;

  const toggle = (e) => {
    if (stopPropagation) {
      e.stopPropagation();
      e.preventDefault();
    }
    setRevealed((v) => !v);
  };

  const handleCopy = async (e) => {
    if (stopPropagation) {
      e.stopPropagation();
      e.preventDefault();
    }
    const ok = await copyToClipboard(email);
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const stop = (e) => {
    if (stopPropagation) e.stopPropagation();
  };

  return (
    <span className={`inline-flex items-center gap-1 min-w-0 max-w-full ${className}`}>
      {showIcon && <Mail className="w-3 h-3 shrink-0" aria-hidden="true" />}
      <button
        type="button"
        onPointerDown={stop}
        onPointerUp={stop}
        onClick={toggle}
        aria-pressed={revealed}
        aria-label={revealed ? 'Hide email address' : 'Reveal email address'}
        title={revealed ? 'Click to hide email' : 'Click to reveal email'}
        className="min-w-0 truncate text-left rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand transition-colors cursor-pointer"
      >
        <span
          className={`inline-block max-w-full truncate align-bottom transition-[filter] duration-150 ${
            revealed ? 'blur-none select-text' : 'blur-[5px] select-none'
          } ${textClassName}`}
        >
          {email}
        </span>
      </button>
      {showCopy && (
        <button
          type="button"
          onPointerDown={stop}
          onPointerUp={stop}
          onClick={handleCopy}
          aria-label={copied ? 'Copied email address' : 'Copy email address'}
          title={copied ? 'Copied!' : 'Copy email address'}
          className="p-0.5 rounded text-current opacity-65 hover:opacity-100 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand transition-opacity shrink-0"
        >
          {copied
            ? <Check className="w-3 h-3 text-success" aria-hidden="true" />
            : <Copy className="w-2.5 h-2.5" aria-hidden="true" />}
        </button>
      )}
    </span>
  );
}
