import React from 'react';
import { useTheme } from 'next-themes';
import { Monitor, Moon, Sun } from 'lucide-react';
import { withViewTransition } from '@/lib/motion';
import SegmentThumb from './SegmentThumb';

const THEMES = [
  { key: 'light', label: 'Light theme', icon: Sun },
  { key: 'dark', label: 'Dark theme', icon: Moon },
  { key: 'system', label: 'Match system theme', icon: Monitor },
];

export default function ThemeSwitch() {
  const { theme, setTheme } = useTheme();

  return (
    <div role="group" aria-label="Theme" className="cd-segments">
      <SegmentThumb index={THEMES.findIndex((t) => t.key === theme)} count={THEMES.length} />
      {THEMES.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          onClick={() => withViewTransition('theme', () => setTheme(key))}
          title={label}
          aria-label={label}
          aria-pressed={theme === key}
          className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${
            theme === key ? 'text-foreground' : 'text-subtle hover:text-foreground'
          }`}
        >
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
