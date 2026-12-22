import React, { Suspense, lazy } from 'react';
import { Loader2 } from 'lucide-react';
import { loadBulkTransform } from '@/lib/preload';

// Lazy import — the bulk transform tool (Cloudinary reference data + suggest
// engine) is split into its own chunk, downloaded on first open.
const BulkTransformOverlay = lazy(loadBulkTransform);

export default function BulkTransformLauncher({ assets, profile, excludedCount, onAssetSaved, onCompleted, onClose }) {
  if (!assets?.length || !profile) return null;
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-sunken">
          <div className="flex flex-col items-center gap-3 text-subtle">
            <Loader2 className="w-7 h-7 animate-spin text-brand" aria-hidden="true" />
            <span className="text-sm">Loading transform tool…</span>
          </div>
        </div>
      }
    >
      <BulkTransformOverlay
        assets={assets}
        profile={profile}
        excludedCount={excludedCount}
        onAssetSaved={onAssetSaved}
        onCompleted={onCompleted}
        onClose={onClose}
      />
    </Suspense>
  );
}
