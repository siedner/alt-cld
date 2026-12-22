import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '@/lib/assetUtils';
import { cn } from '@/lib/utils';

// Renders a monospace cloud name that copies itself to the clipboard on click.
// When `stopPropagation` is true (e.g. inside a Radix DropdownMenuItem), clicking
// copies the cloud name without triggering the row action or closing the menu.
export default function CopyableCloudName({
  cloudName,
  stopPropagation = false,
  resetKey,
  className = '',
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    setCopied(false);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [cloudName, resetKey]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  if (!cloudName) return null;

  const stop = (e) => {
    if (stopPropagation) e.stopPropagation();
  };

  const handleKeyDown = (e) => {
    if (stopPropagation && (e.key === 'Enter' || e.key === ' ')) {
      e.stopPropagation();
    }
  };

  const handleCopy = async (e) => {
    if (stopPropagation) {
      e.stopPropagation();
      e.preventDefault();
    }
    const ok = await copyToClipboard(cloudName);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1500);
  };

  return (
    <button
      type="button"
      onPointerDown={stop}
      onPointerUp={stop}
      onKeyDown={handleKeyDown}
      onClick={handleCopy}
      aria-label={copied ? `Copied cloud name ${cloudName}` : `Copy cloud name ${cloudName}`}
      title={copied ? 'Copied!' : `Click to copy ${cloudName}`}
      className={cn(
        'group/cloud inline-flex items-center gap-1 min-w-0 max-w-full font-mono text-left rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand transition-colors cursor-pointer',
        className,
        copied && 'text-success hover:text-success',
      )}
    >
      <span className="truncate">{cloudName}</span>
      {copied ? (
        <Check className="w-3 h-3 text-success shrink-0" aria-hidden="true" />
      ) : (
        <Copy
          className="w-2.5 h-2.5 shrink-0 opacity-0 group-hover/cloud:opacity-80 group-focus-visible/cloud:opacity-100 transition-opacity"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
