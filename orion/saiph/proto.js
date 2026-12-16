// SAIPH lens rail: behaviour only. ui.js owns every control's meaning; this file arranges panels, theme and shortcuts.
const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};
const body = document.body;
const mobileMQ = matchMedia('(max-width: 699px)');

// ---------- lenses ----------
const LENS = {
  watch: { title: 'Watch', btn: 'lens-watch' }, animal: { title: 'Animal', btn: 'lens-animal' }, key: { title: 'Key', btn: 'lens-key' },
  tune: { title: 'Tune', btn: 'drawer-btn' }, charts: { title: 'Charts', btn: 'lens-charts' }, about: { title: 'About', btn: 'about' },
  more: { title: 'More', btn: 'lens-more' },
};
const KEYS = { 1: 'watch', 2: 'animal', 3: 'key', 4: 'tune', 5: 'charts', 6: 'about' };
const LENS_KEY = 'gpf-saiph-lens';
let current = null, previous = null;
const panel = $('lens-panel');
function setLens(name, { remember = true, focusBtn = false, keepPrev = false } = {}) {
  if (name && !LENS[name]) name = null;
  if (!keepPrev) previous = null;
  const had = current;
  current = name;
  if (name) body.dataset.lens = name; else delete body.dataset.lens;
  for (const [k, v] of Object.entries(LENS)) $(v.btn)?.setAttribute('aria-expanded', String(k === name));
  if (name) $('lens-title').textContent = LENS[name].title;
  if (name === 'about') { const d = $('honesty'); if (d) d.open = true; }
  if (remember && !mobileMQ.matches) store.set(LENS_KEY, name || 'none');
  if (focusBtn && had) $(LENS[had].btn)?.focus();
}
const toggleLens = (name, opts) => setLens(current === name ? null : name, opts);
for (const [k, v] of Object.entries(LENS)) $(v.btn)?.addEventListener('click', () => toggleLens(k));
$('lens-close')?.addEventListener('click', () => setLens(null, { focusBtn: true }));
// the About button's own handler (ui.js) opens the disclaimer; here only the lens
{
  const saved = store.get(LENS_KEY);
  if (mobileMQ.matches) setLens(null, { remember: false });
  else if (saved && saved !== 'none' && LENS[saved] && saved !== 'more') setLens(saved, { remember: false });
  else if (saved === 'none') setLens(null, { remember: false });
  else setLens(matchMedia('(min-width: 1280px)').matches ? 'watch' : null, { remember: false });
}
// close with a click on the map on the narrower layouts (a lens overlays the map there)
$('stage')?.addEventListener('pointerdown', () => {
  if (current && !mobileMQ.matches && !matchMedia('(min-width: 1280px)').matches) setLens(null);
});

// ---------- a lens with nothing to show says so (reef has no key card, for example) ----------
const EMPTY = {
  watch: 'Nothing to read yet. Start the run and the live readout and interactions fill in here.',
  animal: 'Click an animal on the map to see it here.',
  key: 'This biome has no extra key. The colour scale is drawn at the bottom-left of the map.',
  charts: 'No charts for this biome yet.', about: '', more: '',
};
function checkEmpty() {
  const side = $('side'), msg = $('lens-empty');
  if (!side || !msg) return;
  let empty = false;
  if (current && current !== 'tune' && current !== 'more') {
    empty = ![...side.querySelectorAll('.card')].some((c) => (c.dataset.lens || '').split(' ').includes(current) && getComputedStyle(c).display !== 'none');
  }
  if (empty) { msg.textContent = EMPTY[current] || ''; body.dataset.empty = '1'; } else delete body.dataset.empty;
}
{
  let q = false; const queue = () => { if (!q) { q = true; requestAnimationFrame(() => { q = false; checkEmpty(); }); } };
  if ($('side')) new MutationObserver(queue).observe($('side'), { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'style'] });
  new MutationObserver(queue).observe(body, { attributes: true, attributeFilter: ['data-lens'] });
  queue();
}

// ---------- toast ----------
let toastTimer = 0;
function toast(msg) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}

// ---------- Animal opens by itself when an animal gets selected (ui.js creates #sel-bar inside #species) ----------
{
  const sp = $('species');
  let had = !!sp?.querySelector('#sel-bar, #follow');
  if (sp) new MutationObserver(() => {
    const has = !!sp.querySelector('#sel-bar, #follow');
    if (has && !had && current !== 'animal') {
      const prev = current; setLens('animal', { remember: false, keepPrev: false }); previous = prev;
      toast('Animal selected (Esc goes back)');
    }
    had = has;
  }).observe(sp, { childList: true, subtree: true });
}

// ---------- theme: system -> light -> dark ----------
const THEME_LABEL = { '': 'Theme: follows the system', light: 'Theme: light', dark: 'Theme: dark' };
const themeBtn = $('theme-btn');
function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  if (themeBtn) { themeBtn.title = THEME_LABEL[t] + ' (click to change)'; themeBtn.setAttribute('aria-label', THEME_LABEL[t]); }
}
applyTheme(store.get('gpf-theme') || '');
themeBtn?.addEventListener('click', () => {
  const order = ['', 'light', 'dark'];
  const next = order[(order.indexOf(document.documentElement.dataset.theme || '') + 1) % order.length];
  applyTheme(next); store.set('gpf-theme', next || null);
});

// ---------- biome tile: two-letter code in the biome's swatch colour ----------
const biomeBtn = $('biome-btn'), pop = $('biome-pop');
function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return 0.2;
  const c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function syncTile() {
  const name = ($('biome-tag')?.textContent || '').trim();
  const words = name.split(/\s+/).filter(Boolean);
  const code = words.length > 1 ? (words[0][0] + words[1][0]).toUpperCase() : (name[0] || '?').toUpperCase() + (name[1] || '').toLowerCase();
  const codeEl = biomeBtn?.querySelector('.tile-code'); if (codeEl) codeEl.textContent = code;
  const cur = pop?.querySelector('button[aria-pressed="true"]');
  const sw = cur ? getComputedStyle(cur).getPropertyValue('--sw').trim() : '';
  const tile = biomeBtn?.querySelector('.tile');
  if (tile && /^#[0-9a-f]{6}$/i.test(sw)) {
    tile.style.setProperty('--tile', sw);
    // pick the text colour with the higher contrast against the swatch
    const L = lum(sw); tile.style.setProperty('--tile-fg', (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#0b0f0c' : '#ffffff');
  }
}
if ($('biome-tag')) new MutationObserver(syncTile).observe($('biome-tag'), { childList: true, characterData: true, subtree: true });
if (pop) new MutationObserver(syncTile).observe(pop, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
syncTile();
if (pop && biomeBtn) pop.addEventListener('toggle', (e) => {
  biomeBtn.setAttribute('aria-expanded', String(e.newState === 'open'));
  if (e.newState === 'open') pop.querySelector('[aria-pressed="true"]')?.focus();
});

// ---------- empty drawer sections and the biome heading ----------
const groups = [...document.querySelectorAll('#drawer .grp')];
function tidy() {
  for (const g of groups) {
    const shown = [...g.children].some((c) => c.tagName !== 'H2' && !c.hidden && c.style.display !== 'none' && c.id !== 'scen-slot');
    g.classList.toggle('empty', !shown && !g.querySelector('#scen-slot #scen'));
  }
  const tag = $('biome-tag')?.textContent?.trim(); const h = $('g-biome'); if (h && tag) h.textContent = `${tag} settings`;
}
let tq = false; const queueTidy = () => { if (!tq) { tq = true; requestAnimationFrame(() => { tq = false; tidy(); }); } };
if ($('drawer')) new MutationObserver(queueTidy).observe($('drawer'), { subtree: true, attributes: true, attributeFilter: ['hidden', 'style'] });
if ($('biome-tag')) new MutationObserver(queueTidy).observe($('biome-tag'), { childList: true, characterData: true, subtree: true });
tidy();

// ---------- running / paused cue ----------
const pp = $('playpause');
if (pp) { const sync = () => body.classList.toggle('paused', pp.getAttribute('aria-pressed') === 'true'); new MutationObserver(sync).observe(pp, { attributes: true, attributeFilter: ['aria-pressed'] }); sync(); }

// ---------- phone: move the scenario menu and the view/theme tools into the sheets ----------
function arrange() {
  const m = mobileMQ.matches;
  const scen = $('scen'), slot = $('scen-slot'), run = $('run'), more = $('more-tools'), vs = $('view-seg'), th = $('theme-btn'), foot = $('rail-foot');
  if (m) { if (scen && slot && scen.parentElement !== slot) slot.append(scen); if (more) { if (vs.parentElement !== more) more.append(vs); if (th.parentElement !== more) more.append(th); } }
  else { if (scen && run && scen.parentElement !== run.parentElement) run.before(scen); if (foot) { if (vs.parentElement !== foot) foot.append(vs); if (th.parentElement !== foot) foot.append(th); } }
  if (m) { if (current === 'charts' || current === 'about') setLens('more', { remember: false }); }
  else { if (current === 'more') setLens(null, { remember: false }); }
  tidy();
}
mobileMQ.addEventListener('change', arrange); arrange();

// ---------- bottom sheet: handle cycles half/full; a drag down closes, up opens full ----------
const handle = $('sheet-handle');
handle?.addEventListener('click', () => { body.dataset.sheet = body.dataset.sheet === 'full' ? 'half' : 'full'; });
{
  let y0 = null;
  const start = (e) => { y0 = e.clientY; handle.setPointerCapture?.(e.pointerId); };
  const end = (e) => {
    if (y0 == null) return; const dy = e.clientY - y0; y0 = null;
    if (dy > 60) { if (body.dataset.sheet === 'full') body.dataset.sheet = 'half'; else setLens(null, { focusBtn: true }); e.preventDefault(); handle.dataset.dragged = '1'; }
    else if (dy < -60) { body.dataset.sheet = 'full'; handle.dataset.dragged = '1'; }
  };
  handle?.addEventListener('pointerdown', start); handle?.addEventListener('pointerup', end); handle?.addEventListener('pointercancel', () => { y0 = null; });
  handle?.addEventListener('click', (e) => { if (handle.dataset.dragged) { delete handle.dataset.dragged; e.stopImmediatePropagation(); } }, true);
}

// ---------- keyboard ----------
const INTERACTIVE = 'input, select, textarea, button, a, summary, [contenteditable], [role="button"]';
const typing = (t) => t instanceof Element && t.closest('input, select, textarea, [contenteditable]');
function hideAll() { body.classList.toggle('chrome-off'); }
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  if ((e.ctrlKey || e.metaKey) && e.key === '.') { hideAll(); e.preventDefault(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (e.key === 'Escape') {
    if (typing(t) && t.tagName !== 'INPUT') return;
    if (body.classList.contains('chrome-off')) { hideAll(); return; }
    if (current) {
      const was = current, inside = panel.contains(t) || t === document.body;
      if (was === 'animal' && previous && previous !== 'animal') setLens(previous, { remember: false }); else setLens(null);
      if (inside) $(LENS[was].btn)?.focus();
      e.preventDefault();
    }
    return;
  }
  if (t instanceof Element && t.closest(INTERACTIVE)) {
    // digits, [ and H do nothing on a button, so the lens shortcuts also work while one has focus (never in a field)
    if (!typing(t) && !t.closest('summary, a') && (KEYS[e.key] || e.key === '[' || e.key === 'h' || e.key === 'H')) {
      if (e.key === '[') toggleLens('tune'); else if (/^[hH]$/.test(e.key)) hideAll();
      else { let k = KEYS[e.key]; if (mobileMQ.matches && (k === 'charts' || k === 'about')) k = 'more'; toggleLens(k); }
      e.preventDefault(); return;
    }
    // arrow keys move along the rail
    if (t.closest('#rail') && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
      const items = [...document.querySelectorAll('#rail button')].filter((b) => b.offsetParent !== null && !b.closest('#rail-foot'));
      const i = items.indexOf(t); if (i < 0) return;
      const d = /Down|Right/.test(e.key) ? 1 : -1; items[(i + d + items.length) % items.length].focus(); e.preventDefault();
    }
    return;
  }
  if (typing(t)) return;
  if (e.key === ' ' || e.code === 'Space') { pp?.click(); e.preventDefault(); }
  else if (e.key === '[') { toggleLens('tune'); e.preventDefault(); }
  else if (e.key === 'h' || e.key === 'H') { hideAll(); e.preventDefault(); }
  else if (KEYS[e.key]) {
    let k = KEYS[e.key]; if (mobileMQ.matches && (k === 'charts' || k === 'about')) k = 'more';
    toggleLens(k); e.preventDefault();
  }
});
