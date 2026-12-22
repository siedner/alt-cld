import React from 'react';
import { Files, Image as ImageIcon, Video, Music, FileText } from 'lucide-react';

const TYPES = [
  { key: 'all', label: 'All types', icon: Files },
  { key: 'image', label: 'Images', icon: ImageIcon },
  { key: 'video', label: 'Video', icon: Video },
  { key: 'audio', label: 'Audio', icon: Music },
  { key: 'raw', label: 'Raw', icon: FileText },
];

const SectionLabel = ({ children }) => (
  <span className="text-xs font-medium text-subtle">{children}</span>
);

export default function AssetFilters({ filter, onFilter, formats, onFormats, availableFormats }) {
  const toggleFormat = (f) => {
    onFormats(formats.includes(f) ? formats.filter((x) => x !== f) : [...formats, f]);
  };

  return (
    <div className="flex-1 overflow-y-auto cd-scroll flex flex-col gap-5 pr-0.5">
      {/* Type */}
      <div className="space-y-0.5">
        <div className="px-2 mb-1.5"><SectionLabel>Type</SectionLabel></div>
        {TYPES.map(({ key, label, icon: Icon }) => {
          const active = filter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onFilter(key)}
              aria-pressed={active}
              className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                active ? 'bg-brand/15 text-brand' : 'text-muted-foreground hover:bg-fill hover:text-foreground'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Format */}
      {availableFormats.length > 0 && (
        <div>
          <div className="flex items-center justify-between px-2 mb-2">
            <SectionLabel>Format</SectionLabel>
            {formats.length > 0 && (
              <button
                type="button"
                onClick={() => onFormats([])}
                className="text-2xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 px-2">
            {availableFormats.map((f) => {
              const active = formats.includes(f);
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => toggleFormat(f)}
                  aria-pressed={active}
                  className={`px-2 py-1 rounded-md text-2xs uppercase border transition-colors ${
                    active
                      ? 'bg-brand/15 border-brand/60 text-brand'
                      : 'bg-card border-line text-muted-foreground hover:text-foreground hover:border-line-strong'
                  }`}
                >
                  {f}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
