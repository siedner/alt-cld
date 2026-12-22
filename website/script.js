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

// Try an edit: the new version wipes across the old one while its transformation types itself out
const canvas = document.getElementById('canvas');
const chain = document.getElementById('chain');
const spoken = document.getElementById('chain-spoken');
const editButtons = [...document.querySelectorAll('.edits button')];
let editRun = 0;

function typeOut(text, run) {
  if (calm) { chain.textContent = text; return; }
  let length = 0;
  const step = () => {
    if (run !== editRun) return;
    length += 1;
    chain.textContent = text.slice(0, length);
    if (length < text.length) setTimeout(step, 550 / text.length);
  };
  step();
}

async function showEdit(button) {
  const run = (editRun += 1);
  for (const other of editButtons) other.setAttribute('aria-pressed', String(other === button));
  const text = button.dataset.chain || 'No transformation yet. Pick one.';
  spoken.textContent = text;
  typeOut(text, run);

  const next = canvas.querySelector('img').cloneNode();
  next.removeAttribute('loading');
  next.src = `img/cow-${button.dataset.img}.webp`;
  try { await next.decode(); } catch { /* shows when it arrives */ }
  if (run !== editRun) return;
  for (const stale of [...canvas.children].slice(0, -1)) stale.remove();
  const current = canvas.lastElementChild;
  canvas.append(next);
  if (calm) { current.remove(); return; }

  const timing = { duration: 700, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'both' };
  const scan = document.createElement('i');
  scan.className = 'scan';
  canvas.before(scan);
  scan.animate({ left: ['0%', '100%'], opacity: [1, 1, 1, 0] }, timing).finished.finally(() => scan.remove());
  current.animate({ clipPath: ['inset(0 0 0 0%)', 'inset(0 0 0 100%)'] }, timing);
  const wipe = next.animate({ clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'] }, timing);
  await wipe.finished;
  wipe.cancel();
  current.remove();
}

for (const button of editButtons) {
  button.addEventListener('click', () => { if (button.getAttribute('aria-pressed') !== 'true') showEdit(button); });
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

// Three things happen once, when you reach them: clients walk in, phones fan out, the desk lights up
const arrivals = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('arrived');
    arrivals.unobserve(entry.target);
  }
}, { threshold: 0.35 });
for (const el of document.querySelectorAll('.arrives')) arrivals.observe(el);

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
