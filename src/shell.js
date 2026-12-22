// Page shell behaviour (1.23.0): the control drawer, the theme toggle, the biome switcher, keyboard shortcuts and the
// drawer's empty-section tidy. Independent of the model: ui.js owns every control's meaning; this file only arranges them.
const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

// ---- drawer: open by default on wide screens, closed below 1280 px; a click is remembered ----
const DRAWER_KEY = 'gpf-drawer';
const drawerBtn = $('drawer-btn');
function setDrawer(open, remember) {
  document.body.classList.toggle('drawer-closed', !open);
  drawerBtn?.setAttribute('aria-expanded', String(open));
  if (remember) store.set(DRAWER_KEY, open ? 'open' : 'closed');
}
const savedDrawer = store.get(DRAWER_KEY);
setDrawer(savedDrawer ? savedDrawer === 'open' : matchMedia('(min-width: 1280px)').matches, false);
const toggleDrawer = () => setDrawer(document.body.classList.contains('drawer-closed'), true);
drawerBtn?.addEventListener('click', toggleDrawer);
// Below 1280 px the drawer floats over the map: a click on the map closes it.
$('stage')?.addEventListener('pointerdown', () => {
  if (!document.body.classList.contains('drawer-closed') && matchMedia('(max-width: 1279px) and (min-width: 901px)').matches) setDrawer(false, false);
});

// ---- theme: system -> light -> dark ----
const THEME_KEY = 'gpf-theme';
const THEME_LABEL = { '': 'Theme: follows the system', light: 'Theme: light', dark: 'Theme: dark' };
const themeBtn = $('theme-btn');
function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  if (themeBtn) { themeBtn.title = THEME_LABEL[t] + ' (click to change)'; themeBtn.setAttribute('aria-label', THEME_LABEL[t]); }
}
applyTheme(store.get(THEME_KEY) || '');
themeBtn?.addEventListener('click', () => {
  const order = ['', 'light', 'dark'];
  const next = order[(order.indexOf(document.documentElement.dataset.theme || '') + 1) % order.length];
  applyTheme(next); store.set(THEME_KEY, next || null);
});

// ---- biome switcher: a native popover; a class toggle where the browser has none ----
const pop = $('biome-pop'), biomeBtn = $('biome-btn');
if (pop && biomeBtn) {
  const native = typeof pop.showPopover === 'function';
  if (!native) {
    pop.hidden = true;
    biomeBtn.addEventListener('click', (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; pop.classList.toggle('open-fallback', !pop.hidden); });
    document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target)) { pop.hidden = true; pop.classList.remove('open-fallback'); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { pop.hidden = true; pop.classList.remove('open-fallback'); biomeBtn.focus(); } });
  }
  pop.addEventListener('toggle', (e) => {
    biomeBtn.setAttribute('aria-expanded', String(e.newState === 'open'));
    if (e.newState === 'open') pop.querySelector('[aria-pressed="true"]')?.focus();
  });
}

// ---- drawer sections: hide a section whose controls this biome hides; name the biome section ----
const groups = [...document.querySelectorAll('#drawer .grp')];
function tidy() {
  for (const g of groups) {
    const shown = [...g.children].some((c) => c.tagName !== 'H2' && !c.hidden && c.style.display !== 'none');
    g.classList.toggle('empty', !shown);
  }
  const tag = $('biome-tag')?.textContent?.trim();
  const h = $('g-biome');
  if (h && tag) h.textContent = `${tag} settings`;
}
let tidyQueued = false;
const queueTidy = () => { if (!tidyQueued) { tidyQueued = true; requestAnimationFrame(() => { tidyQueued = false; tidy(); }); } };
const drawer = $('drawer');
if (drawer) new MutationObserver(queueTidy).observe(drawer, { subtree: true, attributes: true, attributeFilter: ['hidden', 'style'] });
if ($('biome-tag')) new MutationObserver(queueTidy).observe($('biome-tag'), { childList: true, characterData: true, subtree: true });
tidy();

// ---- running / paused cue on the status bar ----
const pp = $('playpause');
if (pp) {
  const sync = () => document.body.classList.toggle('paused', pp.getAttribute('aria-pressed') === 'true');
  new MutationObserver(sync).observe(pp, { attributes: true, attributeFilter: ['aria-pressed'] });
  sync();
}

// ---- keyboard: Space plays or pauses, [ shows or hides the controls (never while typing or on a control) ----
const INTERACTIVE = 'input, select, textarea, button, a, summary, [contenteditable], [role="button"]';
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  const t = e.target;
  if (t instanceof Element && t.closest(INTERACTIVE)) return;
  if (e.key === ' ' || e.code === 'Space') { pp?.click(); e.preventDefault(); }
  else if (e.key === '[') { toggleDrawer(); e.preventDefault(); }
});

// ---- page style: atlas (default) | clean | notebook | instrument; ?style= wins over the remembered choice ----
// The head script sets data-style before first paint; no data-style means clean, so a remembered 'clean' is stored explicitly.
const STYLE_KEY = 'gpf-style', STYLES = ['clean', 'notebook', 'instrument', 'atlas'];
function applyStyle(s, remember) {
  if (!STYLES.includes(s)) s = 'clean';
  if (s === 'clean') delete document.documentElement.dataset.style; else document.documentElement.dataset.style = s;
  for (const k of STYLES) $('style-' + k)?.setAttribute('aria-pressed', String(k === s));
  if (remember) store.set(STYLE_KEY, s === 'atlas' ? null : s);
}
applyStyle(document.documentElement.dataset.style || 'clean', false);
// Saiph (1.23.0, a try-out option; Eli: "option first") is its own page, orion/saiph/: remember it and go there with this scene.
$('style-saiph')?.addEventListener('click', () => {
  store.set(STYLE_KEY, 'saiph');
  const q = new URLSearchParams(location.search); q.delete('style');
  location.href = './orion/saiph/' + (q.toString() ? '?' + q : '') + location.hash;
});
for (const k of STYLES) $('style-' + k)?.addEventListener('click', () => {
  applyStyle(k, true);
  if (k === 'atlas' && matchMedia('(max-width: 1279px)').matches) setDrawer(false, false); // atlas floats the drawer over the map
});
