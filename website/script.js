// The light table: a mess of mounted slides that tidies itself into the app.
const SLIDES = [
  ['sea-stacks', 'coast'], ['canal-houses', 'cities'], ['rangefinder', 'product'], ['island-village', 'coast'],
  ['red-backdrop-mug', 'product'], ['string-lights', 'cities'], ['red-boat', 'coast'], ['skate-and-stool', 'product'],
  ['twin-classics', 'cities'], ['pelican-pier', 'coast'], ['turntable', 'product'], ['night-bridge', 'cities'],
  ['harbor-boats', 'coast'], ['white-heels', 'product'], ['pier-hut', 'coast'], ['cactus-pot', 'product'],
];

const table = document.getElementById('table');
const tray = document.getElementById('slides');
const toggle = document.getElementById('toggle');
const hint = document.getElementById('hint');
const folderButtons = [...document.querySelectorAll('.folders button')];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const SHOWN = 12; // fills rows of three and of four
const MESS_SCALE = 1.32;

let folder = '';
let topLayer = SLIDES.length;
let autoTidy;

// Seeded, so the mess is the same good-looking mess on every visit and resize.
function random(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// A quick circle in red pencil: starts and ends at the top, overshoots, never twice the same.
function pencilRing(index) {
  const wobble = (n) => ((random(index * 7 + n) - 0.5) * 9).toFixed(1);
  return `<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><path pathLength="1" d="M${58 + +wobble(1)} 5C${20 + +wobble(2)} -1 0 ${24 + +wobble(3)} 3 ${54 + +wobble(4)}S${30 + +wobble(5)} 99 ${56 + +wobble(6)} 96 100 ${78 + +wobble(7)} 97 ${46 + +wobble(8)} ${72 + +wobble(9)} 1 ${34 + +wobble(10)} 8"/></svg>`;
}

const cards = SLIDES.map(([name, group], index) => {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'slide';
  el.setAttribute('aria-label', `Pick ${name.replaceAll('-', ' ')}`);
  el.innerHTML = `<div class="mount"></div><img src="img/slides/${name}.webp" width="360" height="360" alt="" draggable="false"><span class="pen">${name}</span><small>${name}</small>${pencilRing(index)}`;
  tray.append(el);
  return { el, group, index, x: 0, y: 0, angle: 0, scale: 1 };
});

function place(card, x, y, angle = 0, scale = 1) {
  Object.assign(card, { x, y, angle, scale });
  card.el.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})`;
}

function layout() {
  const width = tray.clientWidth;
  const columns = width < 420 ? 3 : 4;
  const gap = width < 420 ? 10 : 16;
  const caption = 24;
  const size = Math.floor((width - gap * (columns - 1)) / columns);
  tray.style.setProperty('--size', `${size}px`);
  // The tray is exactly as tall as the tidy grid, so the app window has no empty floor.
  const visibleRows = SHOWN / columns;
  const height = visibleRows * (size + caption) + (visibleRows - 1) * gap;
  tray.style.height = `${height}px`;

  if (table.dataset.state === 'mess') {
    // Jittered cells, wider than the tray, so slides spill over its edges without hiding each other.
    const cols = 4;
    const rows = Math.ceil(cards.length / cols);
    const spill = size * 0.35;
    for (const card of cards) {
      const col = card.index % cols;
      const row = Math.floor(card.index / cols);
      const jitter = (n) => (random(card.index * 3 + n) - 0.5) * size * 0.7;
      place(
        card,
        -spill + (col * (width + spill * 2 - size)) / (cols - 1) + jitter(1),
        -spill * 0.5 + (row * (height + spill * 0.6 - size)) / (rows - 1) + jitter(2),
        (random(card.index * 3 + 5) - 0.5) * 46,
        MESS_SCALE,
      );
      card.el.dataset.hidden = 'false';
      card.el.tabIndex = -1; // the mess is for pointers; Tidy up is the keyboard's way in
    }
    return;
  }

  let slot = 0;
  for (const card of cards) {
    const shown = (!folder || card.group === folder) && slot < SHOWN;
    card.el.dataset.hidden = String(!shown);
    card.el.tabIndex = shown ? 0 : -1;
    if (!shown) continue;
    place(card, (slot % columns) * (size + gap), Math.floor(slot / columns) * (size + caption + gap));
    slot += 1;
  }
}

function updateHint() {
  const picks = cards.filter((card) => card.el.getAttribute('aria-pressed') === 'true').length;
  if (table.dataset.state === 'mess') hint.textContent = "or drag them about, nobody's looking";
  else if (!picks) hint.textContent = 'much better. pick your favourites';
  else if (picks === 1) hint.textContent = 'good eye';
  else if (picks < 6) hint.textContent = `${picks} keepers`;
  else hint.textContent = `${picks} favourites is just a folder`;
}

function setState(state) {
  clearTimeout(autoTidy);
  table.dataset.state = state;
  toggle.textContent = state === 'mess' ? 'Tidy up' : 'Make a mess';
  updateHint();
  layout();
}

toggle.addEventListener('click', () => setState(table.dataset.state === 'mess' ? 'tidy' : 'mess'));

for (const button of folderButtons) {
  button.addEventListener('click', () => {
    folder = button.dataset.folder;
    for (const other of folderButtons) other.setAttribute('aria-pressed', String(other === button));
    setState('tidy');
  });
}

// Dragging belongs to the mess. On touch, vertical swipes still scroll the page.
for (const card of cards) {
  let from = null;
  card.el.addEventListener('pointerdown', (event) => {
    if (table.dataset.state !== 'mess' || event.button !== 0) return;
    clearTimeout(autoTidy);
    from = { x: event.clientX - card.x, y: event.clientY - card.y };
    card.el.setPointerCapture(event.pointerId);
    card.el.classList.add('held');
    card.el.style.zIndex = String((topLayer += 1));
  });
  card.el.addEventListener('pointermove', (event) => {
    if (from) place(card, event.clientX - from.x, event.clientY - from.y, card.angle, card.scale);
  });
  const drop = () => {
    from = null;
    card.el.classList.remove('held');
  };
  card.el.addEventListener('pointerup', drop);
  card.el.addEventListener('pointercancel', drop);
  card.el.setAttribute('aria-pressed', 'false');
  card.el.addEventListener('click', () => {
    if (table.dataset.state !== 'tidy') return;
    card.el.setAttribute('aria-pressed', String(card.el.getAttribute('aria-pressed') !== 'true'));
    updateHint();
  });
}

layout();
new ResizeObserver(layout).observe(tray);
if (calm) setState('tidy');
else {
  requestAnimationFrame(() => requestAnimationFrame(() => table.classList.add('ready')));
  autoTidy = setTimeout(() => setState('tidy'), 3200);
}

// Scroll-linked pieces share one frame loop: the edits, the strip of slides, the raccoon and the pill
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const canvas = document.getElementById('canvas');
const layers = [...canvas.querySelectorAll('img')];
const scan = document.getElementById('scan');
const chain = document.getElementById('chain');
const spoken = document.getElementById('chain-spoken');
const editButtons = [...document.querySelectorAll('.edits button')];
const studio = document.getElementById('studio');
const pinned = matchMedia('(min-width: 901px) and (min-height: 680px) and (prefers-reduced-motion: no-preference)');
const LAST = layers.length - 1;
let editAt = 0; // 1.4 is 40% of the way from the second edit to the third
let editShown = 0;
let typing;
let gliding;

function typeOut(text) {
  clearInterval(typing);
  spoken.textContent = text;
  if (calm) { chain.textContent = text; return; }
  let length = 0;
  typing = setInterval(() => {
    length += 1;
    chain.textContent = text.slice(0, length);
    if (length >= text.length) clearInterval(typing);
  }, 420 / text.length);
}

// Each photo shows between its own wipe and the next one's, so see-through edits stay see-through.
function drawEdit(at) {
  editAt = at;
  const wiped = (index) => (index === 0 ? 1 : clamp(at - (index - 1)));
  layers.forEach((layer, index) => {
    const right = (1 - wiped(index)) * 100;
    const left = index === LAST ? 0 : wiped(index + 1) * 100;
    layer.style.clipPath = `inset(0 ${right}% 0 ${left}%)`;
  });
  const part = at % 1;
  scan.style.left = `${part * 100}%`;
  scan.style.opacity = part > 0.001 && part < 0.999 ? '1' : '0';

  const nearest = Math.round(at);
  if (nearest === editShown) return;
  editShown = nearest;
  editButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === nearest)));
  typeOut(editButtons[nearest].dataset.chain || 'No transformation yet');
}

// Scrolling rests on each edit for a moment before wiping to the next
const REST = 0.34;
function editFromScroll() {
  const box = studio.getBoundingClientRect();
  const along = clamp((clamp(-box.top / (box.height - innerHeight)) - 0.05) / 0.88) * LAST;
  const step = Math.floor(along);
  const part = clamp((along - step - REST) / (1 - REST));
  return Math.min(LAST, step + part * part * (3 - 2 * part));
}

editButtons.forEach((button, index) => {
  button.addEventListener('click', () => {
    if (pinned.matches) {
      const top = studio.getBoundingClientRect().top + scrollY;
      const along = index === LAST ? 1 : (index + REST / 2) / LAST;
      scrollTo({ top: top + (0.05 + 0.88 * along) * (studio.offsetHeight - innerHeight) + 1, behavior: 'smooth' });
      return;
    }
    cancelAnimationFrame(gliding);
    if (calm) { drawEdit(index); return; }
    const from = editAt;
    const start = performance.now();
    const glide = (now) => {
      const t = clamp((now - start) / 700);
      drawEdit(from + (index - from) * t * t * (3 - 2 * t));
      if (t < 1) gliding = requestAnimationFrame(glide);
    };
    gliding = requestAnimationFrame(glide);
  });
});

// Flip through the app's screens
const screen = document.getElementById('screen');
const caption = document.getElementById('show-caption');
const tabs = [...document.querySelectorAll('.tabs button')];
function showScreen(tab, focus = false) {
  const name = tab.id.slice(4);
  for (const other of tabs) {
    other.setAttribute('aria-selected', String(other === tab));
    other.tabIndex = other === tab ? 0 : -1;
  }
  for (const image of screen.children) image.classList.toggle('on', image.dataset.screen === name);
  screen.setAttribute('aria-labelledby', tab.id);
  screen.scrollLeft = 0;
  caption.textContent = tab.dataset.caption;
  if (focus) tab.focus();
  tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => showScreen(tab));
  tab.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    showScreen(tabs[(index + step + tabs.length) % tabs.length], true);
  });
});

const strip = document.getElementById('strip');
const reel = document.getElementById('reel');
const culprit = document.querySelector('.culprit');
const pill = document.getElementById('pill');
const hero = document.getElementById('top');
const finale = document.getElementById('get');

function onFrame() {
  if (pinned.matches) {
    drawEdit(editFromScroll());
    const box = strip.getBoundingClientRect();
    const through = clamp(((innerHeight - box.top) / (innerHeight + box.height) - 0.22) / 0.56);
    reel.style.transform = `translateX(${-through * Math.max(0, reel.scrollWidth - innerWidth)}px)`;
  } else reel.style.transform = '';
  if (!calm) {
    const rising = clamp((innerHeight - screen.parentElement.getBoundingClientRect().top - 120) / (innerHeight * 0.75));
    screen.style.setProperty('--grow', rising.toFixed(3));
    const floor = culprit.parentElement.getBoundingClientRect().bottom;
    culprit.style.setProperty('--up', clamp((innerHeight - floor + 380) / 380).toFixed(3));
  }
  const away = hero.getBoundingClientRect().bottom < innerHeight * 0.35;
  const arriving = finale.getBoundingClientRect().top < innerHeight * 0.6;
  pill.classList.toggle('shown', away && !arriving);
}

let framed = false;
const schedule = () => {
  if (framed) return;
  framed = true;
  requestAnimationFrame(() => { framed = false; onFrame(); });
};
addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', schedule);
pinned.addEventListener('change', () => { drawEdit(Math.round(editAt)); schedule(); });
drawEdit(0);

// Headlines rise into place word by word, the first time they are read
if (!calm) {
  for (const heading of document.querySelectorAll('h1 span, h2')) {
    let count = 0;
    heading.innerHTML = heading.textContent.trim().split(/\s+/).map((word) => `<span class="word"><span style="--n:${count++}">${word}</span></span>`).join(' ');
  }
  for (const block of document.querySelectorAll('.hero-copy, .show-head, .strip, .accounts > div, .phones-copy, .studio-copy, .credits > div, .agents-copy, .get-copy')) block.classList.add('reads', 'arrives');
  // Hidden states only apply from here on, so nothing stays invisible if this script never runs
  document.documentElement.classList.add('motion');
}

// Copy buttons
for (const button of document.querySelectorAll('.copy')) {
  const label = button.querySelector('span');
  let reset;
  button.addEventListener('click', async () => {
    const code = button.parentElement.querySelector('code');
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.classList.add('done');
      label.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(code);
      label.textContent = 'Press ⌘C or Ctrl+C';
    }
    reset = setTimeout(() => { button.classList.remove('done'); label.textContent = 'Copy'; }, 1800);
  });
}

// Things that happen once, when you reach them
const arrivals = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('arrived');
    arrivals.unobserve(entry.target);
  }
}, { threshold: 0.25 });
for (const el of document.querySelectorAll('.arrives')) arrivals.observe(el);
onFrame();

// Poke the cow
const desk = document.getElementById('desk');
const deskNote = document.getElementById('desk-note');
const REPLIES = ['you had one job', 'still working', 'it can see you now', 'fine. nice cursor'];
let pokes = 0;
let calmDown;
document.getElementById('poke').addEventListener('click', () => {
  desk.classList.add('poked');
  deskNote.textContent = REPLIES[pokes % REPLIES.length];
  pokes += 1;
  clearTimeout(calmDown);
  calmDown = setTimeout(() => {
    desk.classList.remove('poked');
    deskNote.textContent = "it's busy, please don't poke it";
  }, 2200);
});

// Theme: follows the system until someone picks one
const root = document.documentElement;
const themeButton = document.getElementById('theme');
const themeColor = document.querySelector('meta[name="theme-color"]');
function applyTheme(theme) {
  root.dataset.theme = theme;
  themeButton.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  themeColor.content = theme === 'dark' ? '#090B0C' : '#85CED1';
}
applyTheme(root.dataset.theme);
themeButton.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  // The new theme spreads out from the switch, like a lamp coming on
  if (document.startViewTransition && !calm) {
    const { left, top, width, height } = themeButton.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(() => applyTheme(next)).ready.then(() => {
      root.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
        { duration: 620, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => { /* a newer switch replaced this one */ });
  } else applyTheme(next);
  try { localStorage.setItem('theme', next); } catch { /* storage blocked: lasts for this visit */ }
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch { /* storage blocked */ }
  if (!saved) applyTheme(event.matches ? 'dark' : 'light');
});
