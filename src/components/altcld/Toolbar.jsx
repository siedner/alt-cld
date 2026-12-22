import React, { useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
  Search, UploadCloud, RefreshCw, Image as ImageIcon, Video, Music, FileText, Files,
  LayoutGrid, Rows3, PanelLeftClose, PanelLeftOpen, CalendarClock, ChevronDown,
  MonitorUp, Link2, Eraser, Sparkles, X, ChevronRight, Folder, Layers,
} from 'lucide-react';
import { loadAssetTable, loadGenerator, preloadOn } from '@/lib/preload';
import SegmentThumb from './SegmentThumb';

const FILTERS = [
  { key: 'all', label: 'All types', icon: Files },
  { key: 'image', label: 'Images', icon: ImageIcon },
  { key: 'video', label: 'Video', icon: Video },
  { key: 'audio', label: 'Audio', icon: Music },
  { key: 'raw', label: 'Raw', icon: FileText },
];

const DATE_FILTERS = [
  { key: 'all', label: 'Any time' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'Last 30 days' },
];

const contentClass = 'bg-popover border-line text-foreground';
const itemClass = 'text-sm text-foreground focus:bg-fill-strong focus:text-foreground rounded-md cursor-pointer';

export default function Toolbar({
  sidebarOpen,
  onToggleSidebar,
  search,
  onSearch,
  filter,
  onFilter,
  dateFilter,
  onDateFilter,
  formats = [],
  onClearFormats,
  onResetFilters,
  viewMode = 'folder',
  activeFolder = '',
  onSelectFolder,
  onUpload,
  onUploadUrl,
  onInvalidateUrls,
  onRefresh,
  refreshing,
  count,
  hasMore,
  view,
  onView,
  onGenerate,
  inspectorOpen = false,
}) {
  const searchRef = useRef(null);

  // Press "/" anywhere (not while typing) to focus the search bar.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hasActiveFilters = filter !== 'all' || dateFilter !== 'all' || formats.length > 0 || search.trim().length > 0;
  const folderSegments = activeFolder ? activeFolder.split('/') : [];
  const showContextBar = hasActiveFilters || (viewMode === 'folder' && folderSegments.length > 0) || viewMode === 'all';

  const selectTriggerCls = (active) =>
    `h-8 max-lg:h-10 max-lg:order-1 w-auto gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors focus:ring-brand ${
      active
        ? 'bg-brand/10 border-brand/40 text-brand'
        : 'border-transparent text-muted-foreground shadow-none hover:bg-fill-strong hover:text-foreground'
    }`;

  const iconBtnCls =
    'h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors shrink-0';

  const activeFilterLabel = FILTERS.find((f) => f.key === filter)?.label;
  const activeDateLabel = DATE_FILTERS.find((d) => d.key === dateFilter)?.label;

  return (
    <header className="shrink-0 border-b border-line">
      {/* Primary single-row bar */}
      <div className={`flex items-center ${inspectorOpen ? 'gap-1.5 px-3' : 'gap-2 px-3'} h-[52px] max-lg:h-auto max-lg:flex-wrap max-lg:py-2`}>
        {/* Sidebar toggle */}
        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Collapse sidebar (⌘B)' : 'Expand sidebar (⌘B)'}
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={sidebarOpen}
          className="h-8 w-8 max-lg:h-10 max-lg:w-10 max-lg:-ml-1 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-fill-strong transition-colors shrink-0"
        >
          {sidebarOpen ? <PanelLeftClose className="w-4 h-4" aria-hidden="true" /> : <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />}
        </button>

        {/* Search input */}
        <div className="relative flex-1 min-w-[116px] lg:max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden="true" />
          <Input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (search) onSearch('');
                else e.currentTarget.blur();
              }
            }}
            aria-label="Search assets by name or public ID"
            placeholder={inspectorOpen ? 'Search…' : 'Search assets…'}
            className="h-8 max-lg:h-10 pl-8 pr-8 rounded-lg bg-sunken border-transparent shadow-none hover:border-line focus-visible:border-brand/60 focus-visible:ring-1 focus-visible:ring-brand text-sm text-foreground placeholder:text-subtle [&::-webkit-search-cancel-button]:hidden"
          />
          {search ? (
            <button
              type="button"
              onClick={() => { onSearch(''); searchRef.current?.focus(); }}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-subtle hover:text-foreground hover:bg-fill-strong transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 hidden lg:inline-flex items-center justify-center h-5 min-w-[20px] px-1 rounded border border-line bg-sunken text-2xs font-mono text-subtle"
            >
              /
            </kbd>
          )}
        </div>

        {/* Small screens: filters and layout wrap to a second row */}
        <div className="lg:hidden order-1 basis-full -mb-2" aria-hidden="true" />

        {/* Type filter */}
        <Select value={filter} onValueChange={onFilter}>
          <SelectTrigger aria-label="Filter by asset type" className={selectTriggerCls(filter !== 'all')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className={contentClass}>
            {FILTERS.map((f) => {
              const Icon = f.icon;
              return (
                <SelectItem key={f.key} value={f.key} className={itemClass}>
                  <span className="flex items-center gap-2">
                    <Icon className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" /> {f.label}
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>

        {/* Date filter */}
        <Select value={dateFilter} onValueChange={onDateFilter}>
          <SelectTrigger aria-label="Filter by upload date" className={`${selectTriggerCls(dateFilter !== 'all')} ${inspectorOpen ? 'hidden min-[1400px]:flex' : ''}`}>
            <CalendarClock className="w-3.5 h-3.5 text-subtle shrink-0" aria-hidden="true" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent className={contentClass}>
            {DATE_FILTERS.map((d) => (
              <SelectItem key={d.key} value={d.key} className={itemClass}>{d.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Live asset count */}
        <span className={`text-xs text-subtle tabular-nums whitespace-nowrap px-1 ${inspectorOpen ? 'hidden 2xl:inline' : 'hidden xl:inline'}`}>
          {count}{hasMore ? '+' : ''} {count === 1 && !hasMore ? 'asset' : 'assets'}
        </span>

        {/* View switcher */}
        <div
          role="group"
          aria-label="Asset layout"
          className="cd-segments ml-auto max-lg:order-2 bg-fill-strong shrink-0"
        >
          <SegmentThumb index={view === 'table' ? 1 : 0} count={2} />
          <button
            type="button"
            onClick={() => onView('grid')}
            title="Grid view (1)"
            aria-label="Grid view"
            aria-pressed={view === 'grid'}
            className={`h-7 w-7 max-lg:h-9 max-lg:w-9 flex items-center justify-center rounded-md transition-colors ${
              view === 'grid' ? 'text-foreground' : 'text-subtle hover:text-foreground'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onView('table')}
            {...preloadOn(loadAssetTable)}
            title="Table view (2)"
            aria-label="Table view"
            aria-pressed={view === 'table'}
            className={`h-7 w-7 max-lg:h-9 max-lg:w-9 flex items-center justify-center rounded-md transition-colors ${
              view === 'table' ? 'text-foreground' : 'text-subtle hover:text-foreground'
            }`}
          >
            <Rows3 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Utility icon buttons */}
        <div className="hidden lg:flex items-center gap-0.5 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            title="Refresh (⌘R)"
            aria-label="Refresh assets"
            className={iconBtnCls}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-brand' : ''}`} aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onInvalidateUrls}
            title="Invalidate CDN URLs"
            aria-label="Invalidate CDN URLs"
            className={iconBtnCls}
          >
            <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        </div>

        <div className={`w-px h-5 bg-fill-strong shrink-0 ${inspectorOpen ? 'hidden 2xl:block' : 'hidden lg:block'}`} />

        {/* Generate CTA */}
        <Button
          type="button"
          variant="outline"
          onClick={onGenerate}
          {...preloadOn(loadGenerator)}
          title="Generate image with AI"
          aria-label="Generate image with AI"
          className={`h-8 max-lg:h-10 rounded-lg bg-card border-line text-foreground hover:text-foreground hover:bg-fill-strong hover:border-line-strong text-sm font-medium gap-1.5 shrink-0 ${
            inspectorOpen ? 'px-2 2xl:px-3' : 'px-3 max-sm:px-0 max-sm:w-10 lg:max-xl:px-2'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
          <span className={inspectorOpen ? 'hidden 2xl:inline' : 'max-sm:hidden lg:max-xl:hidden'}>Generate</span>
        </Button>

        {/* Split Upload CTA */}
        <div className="flex items-stretch rounded-lg overflow-hidden shrink-0">
          <Button
            type="button"
            onClick={onUpload}
            className="h-8 max-lg:h-10 px-3 gap-1.5 rounded-none border-0 text-sm font-semibold"
          >
            <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
            <span className={inspectorOpen ? 'sr-only min-[1400px]:not-sr-only' : 'max-sm:sr-only'}>Upload</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                title="More actions"
                aria-label="More actions"
                className="h-8 max-lg:h-10 px-1.5 max-lg:px-2.5 rounded-none border-0 border-l border-on-brand/15"
              >
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={contentClass}>
              <DropdownMenuItem onClick={onUpload} className={`${itemClass} gap-2`}>
                <MonitorUp className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> From device
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onUploadUrl} className={`${itemClass} gap-2`}>
                <Link2 className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> From URL
              </DropdownMenuItem>
              {/* These have their own toolbar buttons on wider screens */}
              <DropdownMenuItem onClick={onRefresh} className={`${itemClass} gap-2 lg:hidden`}>
                <RefreshCw className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Refresh
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onInvalidateUrls} className={`${itemClass} gap-2 lg:hidden`}>
                <Eraser className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Invalidate CDN URLs
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Contextual sub-bar: folder breadcrumbs + active filter pills (zero noise when at root with no filters) */}
      {showContextBar && (
        <div className="flex items-center flex-wrap gap-1.5 cd-reveal px-4 pb-2 text-xs">
          {viewMode === 'all' ? (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground font-medium mr-1">
              <Layers className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
              All assets
            </span>
          ) : (
            <nav aria-label="Folder breadcrumb" className="flex items-center gap-1 text-muted-foreground mr-1 min-w-0">
              <button
                type="button"
                onClick={() => onSelectFolder?.('')}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-fill hover:text-foreground transition-colors"
              >
                <Folder className="w-3 h-3 text-subtle" aria-hidden="true" />
                Root
              </button>
              {folderSegments.map((seg, i) => {
                const path = folderSegments.slice(0, i + 1).join('/');
                const isLast = i === folderSegments.length - 1;
                return (
                  <React.Fragment key={path}>
                    <ChevronRight className="w-3 h-3 text-subtle shrink-0" aria-hidden="true" />
                    {isLast ? (
                      <span className="px-1.5 py-0.5 text-foreground font-medium truncate max-w-[200px]">{seg}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectFolder?.(path)}
                        className="px-1.5 py-0.5 rounded hover:bg-fill hover:text-foreground transition-colors truncate max-w-[160px]"
                      >
                        {seg}
                      </button>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          )}

          {hasActiveFilters && (
            <>
              <div className="w-px h-3.5 bg-fill-strong mx-0.5" />
              {filter !== 'all' && (
                <button
                  type="button"
                  onClick={() => onFilter('all')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand/10 border border-brand/30 text-brand hover:bg-brand/20 transition-colors text-2xs font-medium"
                >
                  {activeFilterLabel}
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
              {dateFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => onDateFilter('all')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand/10 border border-brand/30 text-brand hover:bg-brand/20 transition-colors text-2xs font-medium"
                >
                  {activeDateLabel}
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
              {formats.length > 0 && (
                <button
                  type="button"
                  onClick={() => onClearFormats?.()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand/10 border border-brand/30 text-brand hover:bg-brand/20 transition-colors text-2xs uppercase"
                >
                  {formats.join(', ')}
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => onSearch('')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand/10 border border-brand/30 text-brand hover:bg-brand/20 transition-colors text-2xs"
                >
                  “{search.trim()}”
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={onResetFilters}
                className="ml-auto text-2xs font-medium text-muted-foreground hover:text-foreground px-1.5 py-0.5 rounded hover:bg-fill transition-colors"
              >
                Reset filters
              </button>
            </>
          )}
        </div>
      )}
    </header>
  );
}
