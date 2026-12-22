import { assetFolder } from '@/lib/cloudinaryFolders';
import React, { useMemo, useState } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
} from '@tanstack/react-table';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Image as ImageIcon, Video, Music, FileText, ArrowUp, ArrowDown, ChevronsUpDown, Link2, Check, Pencil, Play,
} from 'lucide-react';
import AssetContextMenu from './AssetContextMenu';
import SelectBox from './SelectBox';
import { formatBytes, aspectRatio, optimizedUrl } from '@/lib/cloudinaryApi';
import { isAudioAsset, isImageAsset, isVideoAsset, assetMediaType, assetKey, assetFileName, copyToClipboard } from '@/lib/assetUtils';

function TypeIcon({ a }) {
  if (isAudioAsset(a)) return <Music className="w-3.5 h-3.5 text-chart-3" aria-hidden="true" />;
  if (isVideoAsset(a)) return <Video className="w-3.5 h-3.5 text-brand" aria-hidden="true" />;
  if (a.resource_type === 'raw') return <FileText className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />;
  return <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />;
}

function Thumb({ a }) {
  const [failed, setFailed] = useState(false);

  if (isImageAsset(a) && !failed) {
    return (
      <img
        src={optimizedUrl(a.secure_url, 'f_auto,q_auto,w_80,c_limit')}
        alt=""
        draggable={false}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="w-9 h-9 rounded-lg object-cover bg-sunken border border-line shrink-0"
      />
    );
  }
  if (isVideoAsset(a) && !failed) {
    return (
      <div className="relative w-9 h-9 rounded-lg overflow-hidden bg-sunken border border-line shrink-0">
        <img
          src={optimizedUrl(a.secure_url, 'so_0,f_auto,q_auto,w_80,c_limit').replace(/\.\w+$/, '.jpg')}
          alt=""
          draggable={false}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
        <span className="absolute inset-0 flex items-center justify-center bg-black/30">
          <Play className="w-3 h-3 text-white fill-white ml-0.5" aria-hidden="true" />
        </span>
      </div>
    );
  }
  if (isAudioAsset(a)) {
    return (
      <div className="w-9 h-9 rounded-lg bg-brand/15 flex items-center justify-center shrink-0">
        <Music className="w-4 h-4 text-brand" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className="w-9 h-9 rounded-lg bg-card border border-line flex items-center justify-center shrink-0">
      <TypeIcon a={a} />
    </div>
  );
}

function EditableName({ a, onRename }) {
  const name = assetFileName(a);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const committingRef = React.useRef(false);

  const start = (e) => { e.stopPropagation(); setValue(name); setEditing(true); };

  const commit = async () => {
    if (committingRef.current) return;
    committingRef.current = true;
    setEditing(false);
    try {
      const next = value.trim();
      if (!next || next === name) return;
      const parent = a.public_id.includes('/') ? a.public_id.split('/').slice(0, -1).join('/') + '/' : '';
      await onRename(a, `${parent}${next}`);
    } finally {
      committingRef.current = false;
    }
  };

  if (editing) {
    return (
      <input
        autoFocus
        aria-label={`Rename ${name}`}
        value={value}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
        className="flex-1 min-w-0 px-2 py-0.5 text-sm rounded-md bg-sunken border border-brand text-foreground outline-none"
      />
    );
  }

  return (
    <div className="flex items-center gap-1.5 min-w-0 group/name">
      <span
        onDoubleClick={start}
        className="text-sm font-medium text-foreground truncate cursor-text"
        title={`${name} (double-click to rename)`}
      >
        {name}
      </span>
      <button
        type="button"
        onClick={start}
        title="Rename"
        aria-label={`Rename ${name}`}
        className="cd-hover-reveal p-1 rounded-md text-subtle hover:text-foreground hover:bg-fill-strong transition-colors shrink-0"
      >
        <Pencil className="w-3 h-3" aria-hidden="true" />
      </button>
    </div>
  );
}

function CopyUrlBtn({ url, name }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        const ok = await copyToClipboard(url);
        if (!ok) return;
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      title={copied ? 'Copied!' : 'Copy delivery URL'}
      aria-label={copied ? `Copied delivery URL for ${name}` : `Copy delivery URL for ${name}`}
      className="h-7 w-7 flex items-center justify-center rounded-lg text-subtle hover:text-foreground hover:bg-fill-strong transition-colors"
    >
      {copied ? <Check className="cd-pop w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Link2 className="w-3.5 h-3.5" aria-hidden="true" />}
    </button>
  );
}

export default function AssetTable({
  assets,
  selectedIds,
  selectedSet: selectedSetProp,
  draggingSet,
  openAssetKey,
  compact = false,
  profile,
  onSelect,
  onOpen,
  onRename,
  onEdit,
  onMove,
  onDelete,
  onOpenFolder,
  onReplace,
  onGenerate,
  onDragStartAsset,
  onDragEndAsset,
  footer,
}) {
  const [sorting, setSorting] = useState([{ id: 'created_at', desc: true }]);
  const orderRef = React.useRef([]);

  const selectedSet = useMemo(
    () => selectedSetProp || new Set(selectedIds),
    [selectedSetProp, selectedIds],
  );

  const allSelected = assets.length > 0 && assets.every((a) => selectedSet.has(assetKey(a)));
  const someSelected = assets.some((a) => selectedSet.has(assetKey(a))) && !allSelected;

  const columns = useMemo(() => [
    {
      id: 'select',
      enableSorting: false,
      meta: { width: '44px' },
      header: () => (
        <Checkbox
          checked={allSelected ? true : someSelected ? 'indeterminate' : false}
          onCheckedChange={() => onSelect('__all__')}
          onClick={(e) => e.stopPropagation()}
          aria-label={allSelected ? 'Deselect all assets' : 'Select all assets'}
          className="w-4 h-4 border-line-strong data-[state=checked]:bg-brand-fill data-[state=checked]:text-on-brand data-[state=checked]:border-brand"
        />
      ),
      cell: ({ row }) => {
        const a = row.original;
        const name = assetFileName(a);
        return (
          <div onClick={(e) => { e.stopPropagation(); onSelect(a, e, orderRef.current); }}>
            <SelectBox
              checked={selectedSet.has(assetKey(a))}
              label={`Select ${name}`}
              className={`w-4 h-4 rounded-sm ${selectedSet.has(assetKey(a)) ? '' : 'border-line-strong'}`}
            />
          </div>
        );
      },
    },
    {
      id: 'name',
      accessorFn: (a) => assetFileName(a),
      header: 'Name',
      meta: { className: compact ? 'w-full max-w-[260px]' : 'w-full max-w-[360px] max-sm:max-w-0' },
      cell: ({ row }) => {
        const a = row.original;
        return (
          <div className="flex items-center gap-2.5 min-w-0">
            <Thumb a={a} />
            <EditableName a={a} onRename={onRename} />
          </div>
        );
      },
    },
    {
      id: 'type',
      accessorFn: (a) => assetMediaType(a),
      header: 'Type',
      meta: { className: 'whitespace-nowrap hidden sm:table-cell' },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground capitalize whitespace-nowrap">{getValue()}</span>,
    },
    {
      id: 'format',
      accessorKey: 'format',
      header: 'Format',
      meta: { className: 'whitespace-nowrap hidden sm:table-cell' },
      cell: ({ getValue }) => (
        <span className="text-xs text-muted-foreground uppercase whitespace-nowrap">
          {getValue() || '—'}
        </span>
      ),
    },
    {
      id: 'dimensions',
      accessorFn: (a) => (a.width && a.height ? `${a.width}×${a.height}` : '—'),
      header: 'Dimensions',
      enableSorting: false,
      meta: { className: `whitespace-nowrap ${compact ? 'hidden xl:table-cell' : 'hidden sm:table-cell'}` },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">{getValue()}</span>,
    },
    {
      id: 'aspect',
      accessorFn: (a) => aspectRatio(a.width, a.height) || '—',
      header: 'Aspect',
      enableSorting: false,
      meta: { className: `whitespace-nowrap ${compact ? 'hidden 2xl:table-cell' : 'hidden lg:table-cell'}` },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">{getValue()}</span>,
    },
    {
      id: 'bytes',
      accessorKey: 'bytes',
      header: 'Size',
      meta: { className: 'whitespace-nowrap text-right' },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">{formatBytes(getValue())}</span>,
    },
    {
      id: 'folder',
      accessorFn: (a) => (assetFolder(a) || 'Root'),
      header: 'Folder',
      meta: { className: `whitespace-nowrap ${compact ? 'hidden 2xl:table-cell' : 'hidden xl:table-cell'}` },
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground truncate block max-w-[140px]" title={getValue()}>{getValue()}</span>,
    },
    {
      id: 'created_at',
      accessorKey: 'created_at',
      header: 'Created',
      meta: { className: `whitespace-nowrap ${compact ? 'hidden 2xl:table-cell' : 'hidden md:table-cell'}` },
      cell: ({ getValue }) => (
        <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
          {getValue() ? new Date(getValue()).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—'}
        </span>
      ),
    },
    {
      id: 'actions',
      enableSorting: false,
      meta: { width: '48px', className: 'text-right' },
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => <CopyUrlBtn url={row.original.secure_url} name={assetFileName(row.original)} />,
    },
  ], [selectedSet, allSelected, someSelected, compact, onSelect, onRename]);

  const table = useReactTable({
    data: assets,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (a) => assetKey(a),
  });

  const rows = table.getRowModel().rows;
  orderRef.current = rows.map((r) => r.id);

  return (
    <div className="flex-1 overflow-auto cd-scroll">
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-background backdrop-blur-md">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id} className="border-b border-line">
              {hg.headers.map((header) => {
                const canSort = header.column.getCanSort();
                const dir = header.column.getIsSorted();
                const meta = header.column.columnDef.meta || {};
                const ariaSort = canSort
                  ? dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'
                  : undefined;
                const isRight = meta.className?.includes('text-right');
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={ariaSort}
                    style={meta.width ? { width: meta.width } : undefined}
                    className={`text-left px-3 max-sm:px-2 py-2.5 text-xs font-medium text-subtle ${meta.className || ''}`}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className={`inline-flex items-center gap-1 hover:text-foreground transition-colors select-none ${isRight ? 'ml-auto' : ''}`}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {dir === 'asc'
                          ? <ArrowUp className="w-3 h-3 text-brand" aria-hidden="true" />
                          : dir === 'desc'
                            ? <ArrowDown className="w-3 h-3 text-brand" aria-hidden="true" />
                            : <ChevronsUpDown className="w-3 h-3 opacity-40" aria-hidden="true" />}
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <AssetContextMenu
          assets={assets}
          profile={profile}
          onEdit={onEdit}
          onMove={onMove}
          onDelete={onDelete}
          onOpenFolder={onOpenFolder}
          onReplace={onReplace}
          onGenerate={onGenerate}
        >
          <tbody className="divide-y divide-line">
            {rows.map((row) => {
              const a = row.original;
              const key = assetKey(a);
              const sel = selectedSet.has(key);
              const isActive = openAssetKey === key;
              const isDragging = draggingSet?.has(key);
              return (
                <tr
                  key={row.id}
                  data-asset-key={key}
                  draggable={!!onDragStartAsset}
                  onDragStart={(e) => {
                    if (e.target?.closest?.('input, textarea')) {
                      e.preventDefault();
                      return;
                    }
                    onDragStartAsset?.(a, e);
                  }}
                  onDragEnd={() => onDragEndAsset?.()}
                  onClick={(e) => onOpen(a, e, orderRef.current)}
                  className={`group cursor-pointer transition-colors ${
                    isDragging ? 'opacity-45' : ''
                  } ${
                    isActive
                      ? 'bg-brand/10'
                      : sel
                        ? 'bg-brand/5'
                        : 'hover:bg-fill'
                  }`}
                >
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta || {};
                    return (
                      <td
                        key={cell.id}
                        className={`px-3 max-sm:px-2 py-2 ${meta.className || ''}`}
                        style={meta.width ? { width: meta.width } : undefined}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </AssetContextMenu>
      </table>
      {footer}
    </div>
  );
}
