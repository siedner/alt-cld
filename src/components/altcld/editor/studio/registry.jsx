// Studio op registry — the single place an operation is defined for the UI.
// Pure string building lives in lib/pipeline.js (OP_BUILDERS, keyed by the
// same `type`); this file adds presentation: label, icon, media kinds,
// defaults and the optional params Panel. Adding a new transformation to the
// Studio = one OP_BUILDERS entry + one entry here (+ a panel if it has params).
import {
  Crop as CropIcon, Eraser, Scissors, Sparkles, Replace, ImagePlus, Expand, Wand2, ZoomIn,
} from 'lucide-react';
import CropPanel from './panels/CropPanel';
import GenFillPanel from './panels/GenFillPanel';
import GenRemovePanel from './panels/GenRemovePanel';
import { makeFieldsPanel } from './panels/GenAiPanel';

// Ordered as shown in the sidebar's "Add operation" section.
export const OP_DEFS = [
  {
    type: 'crop',
    label: 'Crop & resize',
    desc: 'Freeform region, smart fill, fit or pad',
    icon: CropIcon,
    media: ['image', 'video'],
    defaults: { mode: 'crop', gravity: 'auto', aspect: '1:1', width: null, height: null, box: null },
    excludes: ['genFill'], // both own the canvas container — one at a time
    Panel: CropPanel,
  },
  {
    type: 'genRemove',
    label: 'Remove object',
    desc: 'AI-erase a described object or selected area',
    icon: Sparkles,
    media: ['image'],
    defaults: { mode: 'prompt', prompt: '', region: null },
    Panel: GenRemovePanel,
  },
  {
    type: 'genReplace',
    label: 'Replace object',
    desc: 'Swap one thing for another',
    icon: Replace,
    media: ['image'],
    defaults: { from: '', to: '', preserveGeometry: false },
    Panel: makeFieldsPanel([
      { key: 'from', label: 'Replace', type: 'text', placeholder: 'e.g. the shirt' },
      { key: 'to', label: 'With', type: 'text', placeholder: 'e.g. a blue denim jacket' },
      { key: 'preserveGeometry', label: 'Preserve original shape', type: 'toggle' },
    ]),
  },
  {
    type: 'genBackgroundReplace',
    label: 'Replace background',
    desc: 'AI-generated new background',
    icon: ImagePlus,
    media: ['image'],
    defaults: { prompt: '' },
    Panel: makeFieldsPanel([
      { key: 'prompt', label: 'Background', type: 'text', placeholder: 'Describe it — empty lets AI decide', hint: 'Leave empty for an automatic scene.' },
    ]),
  },
  {
    type: 'genFill',
    label: 'Generative fill',
    desc: 'Extend the canvas — AI paints the new area',
    icon: Expand,
    media: ['image'],
    defaults: { width: null, height: null, gravity: 'center' },
    excludes: ['crop'],
    Panel: GenFillPanel,
  },
  {
    type: 'genRestore',
    label: 'Restore',
    desc: 'Revive quality of a degraded photo',
    icon: Wand2,
    media: ['image'],
    defaults: {},
    Panel: null,
  },
  {
    type: 'upscale',
    label: 'Upscale',
    desc: 'AI super-resolution enlargement',
    icon: ZoomIn,
    media: ['image'],
    defaults: {},
    Panel: null,
  },
  {
    type: 'bgRemoval',
    label: 'Remove background',
    desc: 'AI background removal',
    icon: Eraser,
    media: ['image'],
    defaults: {},
    Panel: null,
  },
  {
    type: 'trim',
    label: 'Trim edges',
    desc: 'Cut away solid or transparent borders',
    icon: Scissors,
    media: ['image'],
    defaults: {},
    Panel: null,
  },
];

export const opDef = (type) => OP_DEFS.find((d) => d.type === type);
export const opsForKind = (kind) => OP_DEFS.filter((d) => d.media.includes(kind));
