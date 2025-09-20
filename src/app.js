const NUM_MENUS = 10;
const NUM_SUBS = 10;

let state = {
  activeMenu: 1,
  activeSub: 1,
  currentModule: null,
  currentStyleEl: null,
};

const pad2 = (n) => String(n).padStart(2, '0');

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  Object.entries(props || {}).forEach(([k, v]) => {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v !== undefined && v !== null) {
      el.setAttribute(k, v);
    }
  });
  for (const c of children.flat()) {
    if (c == null) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

function applyTheme(theme) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
}

function loadTheme() {
  const saved = localStorage.getItem('app:theme');
  return saved || 'dark';
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'light' ? 'dark' : 'light';
  applyTheme(next);
  localStorage.setItem('app:theme', next);
}

function renderTopbar() {
  return h(
    'div',
    { class: 'app-topbar' },
    h('div', { class: 'app-title' }, 'WebApp - Menus & Onglets'),
    h('div', { class: 'spacer' }),
    h('button', { class: 'theme-toggle', onClick: toggleTheme }, 'Thème')
  );
}

function getMenuLabel(idx) {
  if (idx === 10) return 'Paramètres';
  if (idx === 2) return 'Emploi du temps';
  if (idx === 3) return 'Classes/Élèves';
  return `Menu ${pad2(idx)}`;
}

function getTabLabel(menuIdx, subIdx) {
  if (menuIdx === 10) {
    if (subIdx === 1) return "Informations Établissement";
    if (subIdx === 2) return "Horaires Établissement";
    if (subIdx === 10) return "Données";
  }
  if (menuIdx === 2) {
    if (subIdx === 1) return 'Edt';
  }
  if (menuIdx === 3) {
    if (subIdx === 1) return 'Listes élèves';
    if (subIdx === 2) return 'Plan de classe';
  }
  return `Sous-menu ${pad2(subIdx)}`;
}

function renderSidebar() {
  const items = [];
  for (let i = 1; i <= NUM_MENUS; i++) {
    const idx = i;
    const btn = h(
      'button',
      {
        class: `menu-btn ${state.activeMenu === idx ? 'active' : ''}`,
        onClick: () => onSelectMenu(idx),
      },
      getMenuLabel(idx)
    );
    items.push(btn);
  }
  return h('aside', { class: 'app-sidebar' }, items);
}

function renderTabs() {
  const tabs = [];
  for (let i = 1; i <= NUM_SUBS; i++) {
    const sub = i;
    const btn = h(
      'button',
      {
        class: `tab-btn ${state.activeSub === sub ? 'active' : ''}`,
        onClick: () => onSelectSub(sub),
      },
      getTabLabel(state.activeMenu, sub)
    );
    tabs.push(btn);
  }
  return h('div', { class: 'tabs' }, tabs);
}

function renderMain() {
  const tabs = renderTabs();
  const content = h('div', { class: 'content', id: 'content' }, h('div', { class: 'center muted' }, 'Chargement...'));
  const container = h('main', { class: 'app-main' }, tabs, content);
  return container;
}

function onSelectMenu(idx) {
  if (state.activeMenu === idx) return;
  state.activeMenu = idx;
  state.activeSub = 1;
  mountApp(true);
}

function onSelectSub(sub) {
  if (state.activeSub === sub) return;
  state.activeSub = sub;
  loadPage(state.activeMenu, state.activeSub);
}

async function loadPage(menuIdx, subIdx) {
  const contentEl = document.getElementById('content');
  if (!contentEl) return;

  // Unmount previous page module if any
  if (state.currentModule?.unmount) {
    try { await state.currentModule.unmount(); } catch (e) { console.warn('unmount error', e); }
  }
  state.currentModule = null;

  // Remove previous page style if any
  if (state.currentStyleEl && state.currentStyleEl.parentNode) {
    state.currentStyleEl.parentNode.removeChild(state.currentStyleEl);
  }
  state.currentStyleEl = null;

  const m = pad2(menuIdx);
  const s = pad2(subIdx);
  const base = `/pages/menu-${m}/sub-${s}`;

  // Load HTML content
  contentEl.innerHTML = '';
  const placeholder = h('div', { class: 'center muted' }, `Chargement de menu ${m} / sous-menu ${s}...`);
  contentEl.appendChild(placeholder);

  try {
    const res = await fetch(`${base}/index.html`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    contentEl.innerHTML = html;
  } catch {
    contentEl.innerHTML = '';
    contentEl.appendChild(
      h('div', { class: 'center' },
        h('div', {},
          h('h2', {}, `Menu ${m} — Sous-menu ${s}`),
          h('p', { class: 'muted' }, `Aucun contenu (index.html) trouvé. Ajoutez ${base}/index.html`)
        )
      )
    );
  }

  // Load page-specific CSS
  const styleEl = document.createElement('link');
  styleEl.rel = 'stylesheet';
  styleEl.href = `${base}/style.css?ts=${Date.now()}`;
  styleEl.onload = () => {};
  styleEl.onerror = () => {
    // If missing, remove link to avoid 404 noise in <head>
    styleEl.remove();
  };
  document.head.appendChild(styleEl);
  state.currentStyleEl = styleEl;

  // Load page-specific JS module
  try {
    const mod = await import(`${base}/script.js?ts=${Date.now()}`);
    state.currentModule = mod;
    if (typeof mod.mount === 'function') {
      await mod.mount(contentEl, { menu: menuIdx, sub: subIdx });
    }
  } catch {
    // missing script.js is fine
  }
}

function mountApp(preserveTop = false) {
  const root = document.getElementById('app');
  if (!root) return;

  // Clear app except keep topbar if asked
  root.innerHTML = '';
  const topbar = renderTopbar();
  root.appendChild(topbar);

  const sidebar = renderSidebar();
  const main = renderMain();

  root.appendChild(sidebar);
  root.appendChild(main);

  // Initial page load
  loadPage(state.activeMenu, state.activeSub);
}

window.addEventListener('DOMContentLoaded', () => {
  // Initialiser le thème
  applyTheme(loadTheme());
  mountApp();
});
