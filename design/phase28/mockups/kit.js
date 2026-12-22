/*
 * Shared review-board kit for Phases 28 and 29 (no build step; served from the repository root by the
 * phase17-board preview on port 5299). A board registers scenes; each scene renders once per theme into an
 * .app-shell[data-theme] frame, so the real tokens.css applies unchanged. Header toggles:
 *   Theme   All three · Paper · Sepia · Dark
 *   EN / 中文 (scene strings use L(en, zh))
 *   Slow ×4 (html[data-slow]: the duration tokens × 4)    Reduced (html[data-motion="reduced"])
 * Replay buttons inside a scene call the scene's play(frame, action).
 */
const state = {
  theme: new URLSearchParams(location.search).get('theme') ?? 'all',
  zh: new URLSearchParams(location.search).get('locale') === 'zh-CN',
};
export const L = (en, zh) => (state.zh ? zh : en);
export const isZh = () => state.zh;

/* ── Icons: lucide shapes used on the boards (outline, 24 grid) + the phase's own icons.mjs ───────────────────── */
const lucide = {
  panelLeft: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M9 3v18' }]],
  panelRight: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M15 3v18' }]],
  sun: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4' }]],
  ellipsis: [['circle', { cx: 5, cy: 12, r: 1 }], ['circle', { cx: 12, cy: 12, r: 1 }], ['circle', { cx: 19, cy: 12, r: 1 }]],
  chevronDown: [['path', { d: 'm6 9 6 6 6-6' }]],
  chevronLeft: [['path', { d: 'm15 18-6-6 6-6' }]],
  chevronRight: [['path', { d: 'm9 18 6-6-6-6' }]],
  bookmark: [['path', { d: 'm19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }]],
  x: [['path', { d: 'M18 6 6 18M6 6l12 12' }]],
  search: [['circle', { cx: 11, cy: 11, r: 7 }], ['path', { d: 'm20 20-3.5-3.5' }]],
  copy: [['rect', { x: 8, y: 8, width: 13, height: 13, rx: 2 }], ['path', { d: 'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2' }]],
  hash: [['path', { d: 'M4 9h16M4 15h16M10 3 8 21M16 3l-2 18' }]],
  images: [['rect', { x: 3, y: 6, width: 14, height: 14, rx: 2 }], ['circle', { cx: 8, cy: 11, r: 1.5 }], ['path', { d: 'm17 16-4-4-7 7M7 3h12a2 2 0 0 1 2 2v12' }]],
  table: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M3 9h18M9 3v18' }]],
  sigma: [['path', { d: 'M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2' }]],
  fileText: [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8' }]],
  history: [['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }], ['path', { d: 'M3 3v5h5M12 7v5l4 2' }]],
  grip: [['circle', { cx: 9, cy: 6, r: 1 }], ['circle', { cx: 9, cy: 12, r: 1 }], ['circle', { cx: 9, cy: 18, r: 1 }], ['circle', { cx: 15, cy: 6, r: 1 }], ['circle', { cx: 15, cy: 12, r: 1 }], ['circle', { cx: 15, cy: 18, r: 1 }]],
  arrows: [['path', { d: 'M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4' }]],
  libraryBig: [['rect', { x: 3, y: 3, width: 8, height: 18, rx: 1 }], ['path', { d: 'M7 3v18' }], ['path', { d: 'M20.4 18.9c.2.5-.1 1.1-.6 1.3l-1.9.7c-.5.2-1.1-.1-1.3-.6L11.1 5.1c-.2-.5.1-1.1.6-1.3l1.9-.7c.5-.2 1.1.1 1.3.6z' }]],
  calendar: [['rect', { x: 3, y: 4, width: 18, height: 18, rx: 2 }], ['path', { d: 'M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01' }]],
  columns: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M12 3v18' }]],
  list: [['path', { d: 'M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13' }]],
  grid: [['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1 }]],
  quote: [['path', { d: 'M17 6H3M21 12H8M21 18H8M3 12v6' }]],
  check: [['path', { d: 'M20 6 9 17l-5-5' }]],
  external: [['path', { d: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }]],
  plus: [['path', { d: 'M5 12h14M12 5v14' }]],
  stickyNote: [['path', { d: 'M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8z' }], ['path', { d: 'M15 3v4a2 2 0 0 0 2 2h4' }]],
};
const own = {};
export function addIcons(map) {
  for (const [name, { node }] of Object.entries(map)) { own[name] = node; own[name[0].toLowerCase() + name.slice(1)] = node; }
}
const kebab = (s) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
export function ic(name, size = 16, extra = '') {
  const node = own[name] ?? lucide[name];
  if (!node) return `<i title="missing icon ${name}"></i>`;
  const body = node.map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${kebab(k)}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;
}
export const kbd = (...keys) => keys.map((k) => `<kbd>${k}</kbd>`).join('');

/* ── Inline art: fetch an SVG file and inline it, so var(--ornament-*) resolve inside the frame ─────────────── */
const artCache = new Map();
export async function art(url) {
  if (!artCache.has(url)) artCache.set(url, fetch(url).then((r) => r.text()).then((t) => t.replace(/<\?xml[^>]*>/, '')));
  return artCache.get(url);
}

/* ── Mock page text ─────────────────────────────────────────────────────────────────────────────────────────── */
export const lines = (widths, cls = 'ln') => widths.map((w) => `<i class="${cls}" style="width:${w}%"></i>`).join('');

/* ── Board ──────────────────────────────────────────────────────────────────────────────────────────────────── */
const scenes = [];
export function scene(def) { scenes.push(def); }
const THEMES = [['light', 'Paper', '纸张'], ['sepia', 'Sepia', '棕褐'], ['dark', 'Dark', '深色']];

export async function boot({ title, intro }) {
  const root = document.getElementById('board');
  const header = document.createElement('header');
  header.className = 'board-head';
  header.innerHTML = `<div><h1>${title}</h1><p>${intro}</p></div>
    <div class="board-toggles" role="group" aria-label="Board options">
      <label>Theme <select id="t-theme">
        <option value="all">All three</option><option value="light">Paper</option><option value="sepia">Sepia</option><option value="dark">Dark</option>
      </select></label>
      <button type="button" id="t-locale" aria-pressed="${state.zh}">EN / 中文</button>
      <button type="button" id="t-slow" aria-pressed="false">Slow ×4</button>
      <button type="button" id="t-reduced" aria-pressed="false">Reduced motion</button>
    </div>
    <nav class="board-nav">${scenes.map((s) => `<a href="#${s.id}">${s.nav ?? s.title}</a>`).join('')}</nav>`;
  root.before(header);
  const themeSelect = header.querySelector('#t-theme');
  themeSelect.value = state.theme;
  themeSelect.addEventListener('change', () => { state.theme = themeSelect.value; render(); });
  header.querySelector('#t-locale').addEventListener('click', (e) => {
    state.zh = !state.zh;
    e.currentTarget.setAttribute('aria-pressed', state.zh);
    document.documentElement.lang = state.zh ? 'zh-CN' : 'en';
    render();
  });
  for (const [id, attr, value] of [['#t-slow', 'data-slow', ''], ['#t-reduced', 'data-motion', 'reduced']]) {
    header.querySelector(id).addEventListener('click', (e) => {
      const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
      e.currentTarget.setAttribute('aria-pressed', on);
      if (on) document.documentElement.setAttribute(attr, value); else document.documentElement.removeAttribute(attr);
    });
  }

  async function render() {
    root.innerHTML = '';
    for (const s of scenes) {
      const section = document.createElement('section');
      section.className = 'scene';
      section.id = s.id;
      section.innerHTML = `<header><h2>${s.title}</h2>${s.ref ? `<span class="ref">${s.ref}</span>` : ''}<p>${s.note ?? ''}</p></header>
        ${s.actions ? `<div class="scene-actions">${s.actions.map(([key, label]) => `<button type="button" data-act="${key}">${label}</button>`).join('')}</div>` : ''}
        <div class="frames" data-count="${state.theme === 'all' ? 3 : 1}"></div>`;
      root.append(section);
      const frames = section.querySelector('.frames');
      for (const [theme, en, zh] of THEMES) {
        if (state.theme !== 'all' && state.theme !== theme) continue;
        const frame = document.createElement('div');
        frame.className = 'frame';
        frame.innerHTML = `<div class="frame-label">${L(en, zh)}</div><div class="app-shell" data-theme="${theme}" style="${s.height ? `min-height:${s.height}px` : ''}"></div>`;
        frames.append(frame);
        const shell = frame.querySelector('.app-shell');
        shell.innerHTML = await s.render({ theme, L, zh: state.zh });
        s.after?.(shell, theme);
      }
      section.querySelectorAll('[data-act]').forEach((button) => button.addEventListener('click', () => {
        section.querySelectorAll('.app-shell').forEach((shell) => s.play?.(shell, button.dataset.act));
      }));
    }
  }
  await render();
}

/* Restart a CSS animation: drop the attribute, force a style flush, set it again. */
export function replay(el, attr, value = '') {
  el.removeAttribute(attr);
  void el.offsetWidth;
  el.setAttribute(attr, value);
}
