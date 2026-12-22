import React, { Suspense, lazy } from 'react';
import { Loader2 } from 'lucide-react';
import { loadGenerator } from '@/lib/preload';

// Lazy import — mirrors EditorLauncher: the generation module (picker, model
// registry) only downloads the first time a user opens it.
const GenerateStudio = lazy(loadGenerator);

export default function GenerateLauncher({
  profile,
  profiles,
  folder,
  initialReference,
  onSwitchProfile,
  onOpenUsage,
  onClose,
  onGenerated,
  onEditAsset,
}) {
  if (!profile) return null;
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-sunken">
          <div className="flex flex-col items-center gap-3 text-subtle">
            <Loader2 className="w-7 h-7 animate-spin text-brand" />
            <span className="text-sm">Loading generator…</span>
          </div>
        </div>
      }
    >
      <GenerateStudio
        profile={profile}
        profiles={profiles}
        folder={folder}
        initialReference={initialReference}
        onSwitchProfile={onSwitchProfile}
        onOpenUsage={onOpenUsage}
        onClose={onClose}
        onGenerated={onGenerated}
        onEditAsset={onEditAsset}
      />
    </Suspense>
  );
}
