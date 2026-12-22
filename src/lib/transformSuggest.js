// Caret-aware suggestion engine for Cloudinary transformation strings.
// Pure functions, no DOM — the TransformInput component renders the results.
//
// A transformation string is components separated by '/', each component is
// params separated by ',', each param is `code_value` where the value may
// itself contain '_' (fl_layer_apply), ':' (e_blur:800, g_auto:subject) and
// nested prompt syntax (e_gen_remove:prompt_(the dog)).

import { PARAMS, PARAM_BY_CODE, EFFECTS, ART_FILTERS } from './cloudinaryRef';

// ---- Tokenizer ----

// The token under the caret: boundaries are '/' and ',' — except inside
// parentheses (gen-AI prompts contain commas that are NOT separators).
export function tokenAt(input, caret) {
  const pos = Math.max(0, Math.min(caret, input.length));
  let start = 0;
  let depth = 0;
  for (let i = 0; i < pos; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === '/' || ch === ',')) start = i + 1;
  }
  let end = input.length;
  depth = 0;
  for (let i = pos; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === '/' || ch === ',')) { end = i; break; }
  }

  const token = input.slice(start, end);
  const typed = input.slice(start, pos); // what the user has typed of this token

  // `code_rest` — code must be a known param for the underscore to count as
  // the key separator (values like fl_layer_apply contain underscores too).
  let key = null;
  let value = typed;
  const us = typed.indexOf('_');
  if (us > 0) {
    const head = typed.slice(0, us);
    if (PARAM_BY_CODE[head]) {
      key = head;
      value = typed.slice(us + 1);
    }
  }

  // Sub-argument position: inside an effect's `:args` section.
  const colon = value.indexOf(':');
  const sub = colon >= 0 ? value.slice(colon + 1) : null;
  const valueHead = colon >= 0 ? value.slice(0, colon) : value;

  return { token, typed, start, end, key, value, valueHead, sub };
}

// Split a whole transformation string into param tokens with their ranges and
// component index (0-based, incremented per top-level '/'). Paren-aware, so it
// matches tokenAt's boundary rules. Powers the chip row and the validator.
export function parseTransform(str) {
  const s = str || '';
  const out = [];
  let start = 0;
  let depth = 0;
  let component = 0;
  const push = (end) => out.push({ text: s.slice(start, end), start, end, component });
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === '/' || ch === ',')) {
      push(i);
      start = i + 1;
      if (ch === '/') component++;
    }
  }
  push(s.length);
  return out;
}

// Param code of a token ("c_fill" → "c"), or null if it isn't `code_value`.
function codeOf(text) {
  const t = text.trim();
  const u = t.indexOf('_');
  const code = u > 0 ? t.slice(0, u) : null;
  return code && PARAM_BY_CODE[code] ? code : null;
}

// ---- Scoring ----

// Common params surface first when the query is empty or weak.
const PRIORITY = { c: 9, w: 8, h: 8, g: 7, q: 7, f: 7, e: 6, ar: 6, l: 5, b: 5, r: 4, o: 4, a: 4 };
// In a crop component, these are the natural next params.
const CROP_FOLLOWUPS = new Set(['g', 'w', 'h', 'ar', 'x', 'y', 'z', 'b']);
const MAX_ITEMS = 12;

// Subsequence gap count of `q` inside `text`, or -1 if not a subsequence.
function subseqGaps(q, text) {
  let ti = 0;
  let gaps = 0;
  let last = -1;
  for (let qi = 0; qi < q.length; qi++) {
    while (ti < text.length && text[ti] !== q[qi]) ti++;
    if (ti >= text.length) return -1;
    if (last >= 0) gaps += ti - last - 1;
    last = ti;
    ti++;
  }
  return gaps;
}

// Higher is better; -Infinity means no match. Tiers: exact › prefix ›
// word-start › substring › subsequence. Empty query scores 0 (keeps all).
function matchScore(query, text) {
  if (!query) return 0;
  const q = query.toLowerCase();
  const t = (text || '').toLowerCase();
  if (!t) return -Infinity;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 800 - (t.length - q.length);
  if (t.split(/[_ :]/).some((w) => w.startsWith(q))) return 600 - t.length;
  const idx = t.indexOf(q);
  if (idx >= 0) return 400 - idx;
  const gaps = subseqGaps(q, t);
  return gaps >= 0 ? 200 - gaps : -Infinity;
}

// Rank a list against `query`, matching primary text and (penalized) alt text.
function scored(items, query, textOf, altOf) {
  return items
    .map((it) => {
      let s = matchScore(query, textOf(it));
      if (altOf) s = Math.max(s, matchScore(query, altOf(it)) - 100);
      return s === -Infinity ? null : { it, s };
    })
    .filter(Boolean)
    .sort((a, b) => b.s - a.s)
    .map(({ it }) => it);
}

// ---- Suggester ----

// suggest(input, caret) → { items, replaceRange: {start, end}, signature }
//   items: [{ insert, label, desc, detail, keepOpen? }] — accepting splices
//   `insert` over replaceRange. signature: contextual syntax help for the footer.
export function suggest(input, caret) {
  const tok = tokenAt(input, caret);
  const range = { start: tok.start, end: tok.end };
  const empty = { items: [], replaceRange: range, signature: null };

  // Inside an effect's argument section.
  if (tok.key === 'e' && tok.sub !== null) {
    const effect = EFFECTS.find((e) => e.name === tok.valueHead);
    // e_art:<filter> — complete the artistic filter name.
    if (tok.valueHead === 'art') {
      const matches = scored(ART_FILTERS, tok.sub, (v) => v.value).slice(0, MAX_ITEMS);
      return {
        items: matches.map((v) => ({
          insert: `e_art:${v.value}`,
          label: `e_art:${v.value}`,
          desc: 'Artistic filter',
          detail: null,
        })),
        replaceRange: range,
        signature: effect?.syntax || null,
      };
    }
    // Other effects → signature help only.
    return { ...empty, signature: effect?.syntax || null };
  }

  if (tok.key) {
    const param = PARAM_BY_CODE[tok.key];
    const signature = param.syntax + (param.example ? `   e.g. ${param.example}` : '');

    if (param.valueType === 'effect') {
      const matches = scored(EFFECTS, tok.value, (e) => e.name).slice(0, MAX_ITEMS);
      const exact = EFFECTS.find((e) => e.name === tok.valueHead);
      return {
        items: matches.map((e) => ({
          insert: `e_${e.name}`,
          label: `e_${e.name}`,
          desc: e.desc,
          detail: e.syntax || null,
        })),
        replaceRange: range,
        signature: exact?.syntax || signature,
      };
    }

    if (param.valueType === 'enum') {
      const matches = scored(param.values, tok.value, (v) => v.value, (v) => v.desc).slice(0, MAX_ITEMS);
      return {
        items: matches.map((v) => ({
          insert: `${tok.key}_${v.value}`,
          label: `${tok.key}_${v.value}`,
          desc: v.desc,
          detail: null,
        })),
        replaceRange: range,
        signature,
      };
    }

    // number / string / color params → signature help only.
    return { ...empty, signature };
  }

  // Bare token → params + effect shortcuts, merged into one ranked list so a
  // strong effect match (typing "gray" → e_grayscale) beats a param that only
  // matches as a loose subsequence (g_ravity). Chain-aware: in a crop
  // component, boost the natural followups and hide params already present.
  const chain = parseTransform(input);
  const here = chain.find((t) => caret >= t.start && caret <= t.end);
  const siblings = here
    ? chain.filter((t) => t.component === here.component && t !== here).map((t) => codeOf(t.text)).filter(Boolean)
    : [];
  const hasCrop = siblings.includes('c');

  const q = tok.typed;
  const cand = [];
  for (const p of PARAMS) {
    let s = Math.max(matchScore(q, p.code), matchScore(q, p.name) - 50);
    if (s === -Infinity) continue;
    s += PRIORITY[p.code] || 0;
    if (hasCrop && CROP_FOLLOWUPS.has(p.code)) s += 5;
    if (siblings.includes(p.code)) s -= 100; // already in this component
    cand.push({
      s,
      item: {
        insert: `${p.code}_`,
        label: `${p.code}_`,
        desc: `${p.name} — ${p.desc}`,
        detail: p.example || null,
        keepOpen: true, // completing a param prefix should immediately show values
      },
    });
  }
  if (q.length >= 2) {
    for (const e of EFFECTS) {
      const s = matchScore(q, e.name);
      if (s === -Infinity) continue;
      cand.push({
        s,
        item: {
          insert: `e_${e.name}`,
          label: `e_${e.name}`,
          desc: e.desc,
          detail: e.syntax || null,
        },
      });
    }
  }
  cand.sort((a, b) => b.s - a.s);
  return { items: cand.slice(0, MAX_ITEMS).map((c) => c.item), replaceRange: range, signature: null };
}

// ---- Validator ----

const OPEN_VALUE_CODES = new Set(['l', 'u', 'b', 'bo', 'co', 'r', 't', 'bl', 'd', 'ar', 'dpr', 'if', 'pg', 'q', 'a', 'g', 'fl', 'e']);
const STRICT_ENUM = { c: 'c', f: 'f', cs: 'cs' }; // unknown value ⇒ warning

// validateTransform(str) → { level: 'ok'|'warn'|'error', message }
// Errors block preview (definitely wrong); warnings don't (this reference
// data is an intentional subset, unknown enum values may still be valid).
export function validateTransform(str) {
  const s = (str || '').trim();
  if (!s) return { level: 'ok', message: '' };
  if (s.startsWith('/') || s.endsWith('/') || s.includes('//')) {
    return { level: 'error', message: 'Empty component — check the slashes' };
  }

  let warn = null;
  for (const { text } of parseTransform(s)) {
    const token = text.trim();
    if (!token) return { level: 'error', message: 'Empty parameter — check the commas' };
    if (token.startsWith('$')) continue; // user-defined variable
    if (token === 'if_else' || token === 'if_end' || token.startsWith('if_')) continue;

    const us = token.indexOf('_');
    if (us <= 0) return { level: 'error', message: `“${token}” is not a parameter (expected code_value)` };
    const code = token.slice(0, us);
    const value = token.slice(us + 1);
    const param = PARAM_BY_CODE[code];
    if (!param) return { level: 'error', message: `Unknown parameter “${code}_”` };
    if (!value) return { level: 'error', message: `“${code}_” has no value` };

    if (param.valueType === 'effect') {
      const name = value.split(':')[0];
      if (!EFFECTS.some((e) => e.name === name)) {
        warn = warn || `Unrecognized effect “${name}” — may still be valid`;
      }
    } else if (param.valueType === 'enum' && STRICT_ENUM[code]) {
      const head = value.split(':')[0];
      if (!param.values.some((v) => v.value === head)) {
        warn = warn || `Unrecognized ${param.name} “${head}” — may still be valid`;
      }
    } else if (param.valueType === 'number' && !OPEN_VALUE_CODES.has(code)) {
      if (!/^-?[\d.]/.test(value) && !['auto', 'iw', 'ih'].includes(value.split(':')[0]) && !value.startsWith('$')) {
        warn = warn || `“${code}_${value}” — expected a number`;
      }
    }
  }
  return warn ? { level: 'warn', message: warn } : { level: 'ok', message: '' };
}
