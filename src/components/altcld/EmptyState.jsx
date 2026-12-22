import React from 'react';
import { Button } from '@/components/ui/button';
import { Cloud, UploadCloud, Inbox, Loader2, SearchX, RotateCcw, Folders } from 'lucide-react';

// Accounts exist, but every one of them is switched off.
export function AllDisabled({ onAdd, disabledCount, onManageAccounts }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
      <span className="w-14 h-14 rounded-2xl bg-fill border border-line flex items-center justify-center mb-4">
        <Cloud className="w-7 h-7 text-subtle" aria-hidden="true" />
      </span>
      <h1 className="text-lg font-semibold text-foreground">All cloud accounts are disabled</h1>
      <p className="text-muted-foreground text-sm mt-1.5 max-w-sm leading-relaxed">
        You have {disabledCount} disabled account{disabledCount === 1 ? '' : 's'} with saved settings. Re-enable one in Manage accounts or add a new account.
      </p>
      <div className="flex items-center gap-2.5 mt-5">
        <Button type="button" onClick={onManageAccounts} className="font-semibold">
          Manage accounts
        </Button>
        <Button type="button" variant="outline" onClick={onAdd} className="bg-transparent border-line-strong text-foreground hover:bg-fill-strong">
          Add cloud account
        </Button>
      </div>
    </div>
  );
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div role="status" aria-live="polite" className="flex-1 flex flex-col items-center justify-center gap-3">
      <Loader2 className="w-6 h-6 text-brand animate-spin" aria-hidden="true" />
      <span className="text-xs text-subtle">{label}</span>
    </div>
  );
}

export function GridSkeleton({ cardSize = 180, count = 18 }) {
  return (
    <div role="status" aria-label="Loading assets" className="flex-1 overflow-hidden p-5 max-sm:p-3">
      <div
        className="cd-asset-grid"
        style={{ '--card-size': `${cardSize}px` }}
      >
        {Array.from({ length: count }).map((_, i) => (
          <div key={i}>
            <div className="aspect-square rounded-xl cd-skeleton" />
            <div className="px-0.5 pt-2.5 space-y-2">
              <div className="h-3.5 w-3/4 rounded cd-skeleton" />
              <div className="h-2.5 w-1/2 rounded cd-skeleton" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 12 }) {
  return (
    <div role="status" aria-label="Loading assets" className="flex-1 overflow-hidden">
      <div className="border-b border-line px-4 py-3 flex items-center gap-6">
        <div className="h-3 w-4 rounded cd-skeleton" />
        <div className="h-3 w-36 rounded cd-skeleton" />
        <div className="h-3 w-16 rounded cd-skeleton ml-auto" />
        <div className="h-3 w-16 rounded cd-skeleton" />
        <div className="h-3 w-20 rounded cd-skeleton hidden sm:block" />
        <div className="h-3 w-16 rounded cd-skeleton hidden md:block" />
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-2.5 flex items-center gap-4">
            <div className="h-4 w-4 rounded cd-skeleton shrink-0" />
            <div className="h-9 w-9 rounded-lg cd-skeleton shrink-0" />
            <div className="h-3.5 w-44 max-w-[35%] rounded cd-skeleton" />
            <div className="h-3 w-12 rounded cd-skeleton ml-auto" />
            <div className="h-4 w-10 rounded cd-skeleton" />
            <div className="h-3 w-16 rounded cd-skeleton hidden sm:block" />
            <div className="h-3 w-14 rounded cd-skeleton hidden md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function NoAssets({ onUpload, hasFilters = false, onResetFilters, folderCount = 0, onShowAll }) {
  if (hasFilters) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
        <span className="w-14 h-14 rounded-2xl bg-card border border-line flex items-center justify-center mb-4">
          <SearchX className="w-6 h-6 text-subtle" aria-hidden="true" />
        </span>
        <h2 className="text-lg font-semibold text-foreground">No matching assets</h2>
        <p className="text-muted-foreground text-sm mt-1 max-w-xs">
          Try adjusting your search query or clearing active filters.
        </p>
        {onResetFilters && (
          <Button
            type="button"
            variant="outline"
            onClick={onResetFilters}
            className="mt-4 bg-card border-line text-foreground hover:bg-fill-strong gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Clear filters
          </Button>
        )}
      </div>
    );
  }

  // An empty top level usually means everything is filed away, not that there is nothing.
  if (folderCount > 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
        <span className="w-14 h-14 rounded-2xl bg-card border border-line flex items-center justify-center mb-4">
          <Folders className="w-6 h-6 text-subtle" aria-hidden="true" />
        </span>
        <h2 className="text-lg font-semibold text-foreground">Nothing loose here</h2>
        <p className="text-muted-foreground text-sm mt-1 max-w-xs">
          Your files are inside {folderCount === 1 ? 'a folder' : `${folderCount} folders`}. Open one, or see everything at once.
        </p>
        <div className="mt-4 flex items-center gap-2.5">
          <Button type="button" onClick={onShowAll} className="font-semibold">Show all assets</Button>
          <Button type="button" variant="outline" onClick={onUpload} className="bg-transparent border-line-strong text-foreground hover:bg-fill-strong gap-1.5">
            <UploadCloud className="w-4 h-4" aria-hidden="true" /> Upload here
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
      <span className="w-14 h-14 rounded-2xl bg-card border border-line flex items-center justify-center mb-4">
        <Inbox className="w-6 h-6 text-subtle" aria-hidden="true" />
      </span>
      <h2 className="text-lg font-semibold text-foreground">No assets in this folder</h2>
      <p className="text-muted-foreground text-sm mt-1">
        Drag and drop files anywhere, paste from clipboard, or upload below.
      </p>
      <Button type="button" onClick={onUpload} className="mt-4 font-semibold gap-1.5">
        <UploadCloud className="w-4 h-4" aria-hidden="true" /> Upload Assets
      </Button>
    </div>
  );
}
