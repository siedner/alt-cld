import React, { Suspense, lazy } from 'react';
import { Loader2 } from 'lucide-react';
import { loadStudio } from '@/lib/preload';

// Lazy import — the entire Studio (drag/canvas logic, op panels) is split
// into a separate chunk that only downloads the first time a user opens it.
// This keeps the asset library fast and unaffected by the editor's weight.
const StudioEditor = lazy(loadStudio);

export default function EditorLauncher({ asset, profile, onClose, onSaved }) {
  if (!asset || !profile) return null;
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-sunken">
          <div className="flex flex-col items-center gap-3 text-subtle">
            <Loader2 className="w-7 h-7 animate-spin text-brand" />
            <span className="text-sm">Loading studio…</span>
          </div>
        </div>
      }
    >
      <StudioEditor asset={asset} profile={profile} onClose={onClose} onSaved={onSaved} />
    </Suspense>
  );
}
