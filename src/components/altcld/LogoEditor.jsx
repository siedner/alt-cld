import React, { useState } from 'react';
import AltCldLogo from './AltCldLogo';
import PaintPicker from './PaintPicker';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { DEFAULT_BG, DEFAULT_FG } from '@/lib/logoPresets';
import { Sparkles, ChevronDown, SlidersHorizontal } from 'lucide-react';

// Curated bg+fg combos for one-click delightful looks.
const COMBOS = [
  { bg: { type: 'gradient', angle: 135, stops: ['#4F8EF7', '#1E3A8A'] }, fg: { type: 'solid', color: '#FEFEFE' } },
  { bg: { type: 'gradient', angle: 135, stops: ['#FF8A5B', '#EF476F'] }, fg: { type: 'solid', color: '#FFFFFF' } },
  { bg: { type: 'gradient', angle: 135, stops: ['#22D3EE', '#7C3AED'] }, fg: { type: 'solid', color: '#FFFFFF' } },
  { bg: { type: 'solid', color: '#0D0D0F' }, fg: { type: 'gradient', angle: 135, stops: ['#22D3EE', '#7C3AED'] } },
  { bg: { type: 'solid', color: '#0D0D0F' }, fg: { type: 'gradient', angle: 135, stops: ['#F59E0B', '#DC2626'] } },
  { bg: { type: 'gradient', angle: 135, stops: ['#1E1E24', '#000000'] }, fg: { type: 'gradient', angle: 135, stops: ['#FDE68A', '#D97706'] } },
  { bg: { type: 'solid', color: '#FFFFFF' }, fg: { type: 'gradient', angle: 135, stops: ['#6366F1', '#DB2777'] } },
  { bg: { type: 'gradient', angle: 135, stops: ['#10B981', '#0EA5E9'] }, fg: { type: 'solid', color: '#FFFFFF' } },
];

// Self-contained logo customizer with a big live preview, presets, and full
// solid/gradient control over background and foreground.
export default function LogoEditor({ bg, fg, onChange }) {
  const [tab, setTab] = useState('bg');
  const [showOptions, setShowOptions] = useState(false);
  const safeBg = bg || DEFAULT_BG;
  const safeFg = fg || DEFAULT_FG;

  const randomHue = () => Math.floor(Math.random() * 360);
  const randomColor = (s, l) => `hsl(${randomHue()}, ${s}%, ${l}%)`;

  const randomPaint = (lightness) => {
    // Mostly gradients, occasionally a solid.
    if (Math.random() < 0.25) {
      return { type: 'solid', color: randomColor(70, lightness) };
    }
    const baseHue = randomHue();
    const hue2 = (baseHue + 30 + Math.floor(Math.random() * 120)) % 360;
    return {
      type: 'gradient',
      angle: Math.floor(Math.random() * 360),
      stops: [
        `hsl(${baseHue}, ${65 + Math.floor(Math.random() * 30)}%, ${lightness}%)`,
        `hsl(${hue2}, ${65 + Math.floor(Math.random() * 30)}%, ${Math.max(20, lightness - 25)}%)`,
      ],
    };
  };

  const randomize = () => {
    // Colorful background, light foreground for contrast.
    const lightFg = Math.random() < 0.85;
    onChange({
      bg: randomPaint(50),
      fg: lightFg ? { type: 'solid', color: '#FFFFFF' } : randomPaint(75),
    });
  };

  return (
    <div className="space-y-4">
      {/* Big preview */}
      <div className="relative rounded-2xl border border-line bg-sunken p-6 flex flex-col items-center gap-4 overflow-hidden">
        <div className="relative flex items-end gap-4">
          <AltCldLogo bg={safeBg} fg={safeFg} size={96} rounded={24} className="shadow-2xl" />
          <AltCldLogo bg={safeBg} fg={safeFg} size={48} rounded={12} className="shadow-xl" />
          <AltCldLogo bg={safeBg} fg={safeFg} size={28} rounded={8} />
        </div>
        <button
          type="button"
          onClick={randomize}
          className="relative flex items-center gap-1.5 text-xs text-brand hover:text-brand font-medium"
        >
          <Sparkles className="w-3.5 h-3.5" /> Surprise me
        </button>
      </div>

      {/* Toggle for advanced options */}
      <button
        type="button"
        onClick={() => setShowOptions((v) => !v)}
        className="w-full flex items-center justify-center gap-1.5 text-xs text-subtle hover:text-foreground py-1.5 rounded-lg hover:bg-fill-strong transition-colors"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        {showOptions ? 'Hide customization' : 'Customize colors'}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showOptions ? 'rotate-180' : ''}`} />
      </button>

      {showOptions && (
      <>
      {/* Quick combos */}
      <div>
        <p className="text-2xs text-subtle mb-1.5">Quick styles</p>
        <div className="grid grid-cols-8 gap-1.5">
          {COMBOS.map((c, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onChange({ bg: c.bg, fg: c.fg })}
              className="rounded-lg border border-line hover:border-brand transition-colors p-0.5"
            >
              <AltCldLogo bg={c.bg} fg={c.fg} size={28} rounded={6} className="w-full h-auto" />
            </button>
          ))}
        </div>
      </div>

      {/* BG / FG tabs */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid grid-cols-2 bg-sunken border border-line">
          <TabsTrigger value="bg" className="data-[state=active]:bg-control data-[state=active]:text-foreground text-subtle text-xs">
            Background
          </TabsTrigger>
          <TabsTrigger value="fg" className="data-[state=active]:bg-control data-[state=active]:text-foreground text-subtle text-xs">
            Foreground
          </TabsTrigger>
        </TabsList>
        <TabsContent value="bg" className="mt-3">
          <PaintPicker value={safeBg} onChange={(p) => onChange({ bg: p, fg: safeFg })} allowTransparent />
        </TabsContent>
        <TabsContent value="fg" className="mt-3">
          <PaintPicker value={safeFg} onChange={(p) => onChange({ bg: safeBg, fg: p })} />
        </TabsContent>
      </Tabs>
      </>
      )}
    </div>
  );
}