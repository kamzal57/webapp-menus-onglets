const API_BASE = '/api/donnees';

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  Object.entries(props).forEach(([k,v]) => {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v);
  });
  for (const c of children.flat()) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

let CURRENT = { headers: [], rows: [] };
let FILTERED = { headers: [], rows: [] };
let PAGE = 1;
const PAGE_SIZE = 10;
let SORT_COL = null;
let SORT_DIR = 'asc';
let CURRENT_KIND = 'eleves';

// Préfixes d'ID par type de données
const ID_PREFIX_BY_KIND = {
  eleves: 'ELV',
  competences: 'COMP',
  niveaux: 'NIV',
  periodes: 'PER',
  creneaux: 'CRN'
};

function padNumber(n, w = 3) {
  const s = String(n);
  return s.length >= w ? s : '0'.repeat(w - s.length) + s;
}

function parseSequentialId(prefix, id) {
  if (!id || typeof id !== 'string') return null;
  const re = new RegExp('^' + prefix.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '(\\d+)$');
  const m = id.match(re);
  if (!m) return null;
  return parseInt(m[1], 10);
}

function computeNextIdFromRows(kind, rows) {
  const prefix = ID_PREFIX_BY_KIND[kind] || (kind.toUpperCase());
  const idHeader = ID_HEADER_BY_KIND[kind];
  let max = 0;
  for (const r of rows || []) {
    const idx = parseSequentialId(prefix, String(r?.[idHeader] || ''));
    if (idx && idx > max) max = idx;
  }
  return prefix + padNumber(max + 1);
}

// Cache global des lignes persistées pour chaque dataset (sert à enchaîner les IDs sur l'état sauvegardé)
function setBaseRows(kind, rows) {
  if (typeof window === 'undefined') return;
  window.__BASE_EXISTING_ROWS__ = window.__BASE_EXISTING_ROWS__ || {};
  window.__BASE_EXISTING_ROWS__[kind] = Array.isArray(rows) ? rows : [];
}

async function ensureBaseRows(kind) {
  try {
    const data = await fetchJson(`${API_BASE}/${kind}`);
    setBaseRows(kind, data?.rows || []);
  } catch (e) {
    // no-op, on garde l'état courant si indisponible
  }
}

// Liste de symboles disponibles pour les niveaux/compétences (sans couleur de fond dans la liste)
// Inclut formes géométriques + statuts usuels: absence, non rendu, dispensé
const SYMBOL_OPTIONS = [
  // formes pleines / vides
  '●','○','■','□','▲','△','◆','◇','★','☆','✱',
  // action / état
  '✓','✕','✚','–',
  // statuts spécifiques
  '⟂',   // dispensé (symbole perpendiculaire)
  'Ø',   // non rendu (ensemble vide)
  '⛔',  // absence / interdit
  '⚑',   // drapeau
  '…'    // en attente
];

// Masque de saisie pour dates JJ/MM/AAAA
function maskDateValue(raw) {
  let s = String(raw || '').replace(/[^0-9]/g, ''); // garder chiffres
  if (s.length > 8) s = s.slice(0, 8);
  if (s.length >= 5) return `${s.slice(0,2)}/${s.slice(2,4)}/${s.slice(4)}`;
  if (s.length >= 3) return `${s.slice(0,2)}/${s.slice(2)}`;
  return s;
}

// Choix de couleur de texte (noir/blanc) selon la couleur de fond (contraste)
function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return null;
  let h = hex.trim().replace(/^#/,'');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  if (h.length !== 6) return null;
  const num = parseInt(h, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return { r, g, b };
}
function bestTextColorForBg(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#ffffff';
  const yiq = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
  return yiq >= 186 ? '#000000' : '#ffffff';
}

// Rendu SVG d'une forme en fonction du symbole choisi
function renderShapeSVG(symbol, fill, stroke, textInside) {
  const size = 28; const half = size / 2; const strokeW = 2;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.classList.add('shape-preview');

  const S = String(symbol || '').trim();
  const filled = new Set(['●','■','▲','◆','★']);
  const hollow = new Set(['○','□','△','◇','☆']);
  const isShape = filled.has(S) || hollow.has(S);
  const f = filled.has(S) ? fill : (hollow.has(S) ? 'none' : fill);
  const s = stroke || '#000000';

  let shapeEl = null;
  if (S === '●' || S === '○') {
    shapeEl = document.createElementNS(ns, 'circle');
    shapeEl.setAttribute('cx', String(half));
    shapeEl.setAttribute('cy', String(half));
    shapeEl.setAttribute('r', String(half - strokeW));
  } else if (S === '■' || S === '□') {
    shapeEl = document.createElementNS(ns, 'rect');
    shapeEl.setAttribute('x', String(strokeW));
    shapeEl.setAttribute('y', String(strokeW));
    shapeEl.setAttribute('width', String(size - strokeW * 2));
    shapeEl.setAttribute('height', String(size - strokeW * 2));
    shapeEl.setAttribute('rx', '4');
    shapeEl.setAttribute('ry', '4');
  } else if (S === '▲' || S === '△') {
    // triangle vers le haut
    const p = `${half},${strokeW} ${size - strokeW},${size - strokeW} ${strokeW},${size - strokeW}`;
    shapeEl = document.createElementNS(ns, 'polygon');
    shapeEl.setAttribute('points', p);
  } else if (S === '◆' || S === '◇') {
    const p = `${half},${strokeW} ${size - strokeW},${half} ${half},${size - strokeW} ${strokeW},${half}`;
    shapeEl = document.createElementNS(ns, 'polygon');
    shapeEl.setAttribute('points', p);
  } else if (S === '★' || S === '☆') {
    // étoile simple 5 branches
    const pts = [];
    const cx = half, cy = half; const R = half - strokeW, r = R * 0.5;
    for (let i = 0; i < 10; i++) {
      const ang = Math.PI / 5 * i - Math.PI / 2;
      const rad = i % 2 === 0 ? R : r;
      pts.push(`${cx + Math.cos(ang) * rad},${cy + Math.sin(ang) * rad}`);
    }
    shapeEl = document.createElementNS(ns, 'polygon');
    shapeEl.setAttribute('points', pts.join(' '));
  }

  if (shapeEl) {
    shapeEl.setAttribute('fill', f || 'none');
    shapeEl.setAttribute('stroke', s);
    shapeEl.setAttribute('stroke-width', String(strokeW));
    svg.appendChild(shapeEl);
    const text = String(textInside || '').slice(0, 3);
    if (text) {
      const txt = document.createElementNS(ns, 'text');
      txt.setAttribute('x', String(half));
      txt.setAttribute('y', String(half + 5));
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('font-size', '12');
      txt.setAttribute('font-weight', '700');
      txt.setAttribute('fill', bestTextColorForBg(fill));
      txt.textContent = text;
      svg.appendChild(txt);
    }
  } else {
    // symbole non géométrique: afficher le caractère dans un cadre discret
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '1'); rect.setAttribute('y', '1'); rect.setAttribute('width', String(size-2)); rect.setAttribute('height', String(size-2));
    rect.setAttribute('fill', 'none'); rect.setAttribute('stroke', s); rect.setAttribute('rx', '4'); rect.setAttribute('ry', '4');
    svg.appendChild(rect);
    const txt = document.createElementNS(ns, 'text');
    txt.setAttribute('x', String(half));
    txt.setAttribute('y', String(half + 5));
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('font-size', '14');
    txt.setAttribute('font-weight', '800');
    txt.setAttribute('fill', bestTextColorForBg(fill));
    txt.textContent = S || '·';
    svg.appendChild(txt);
  }
  return svg;
}

function renderTable(headers, rows) {
  const thead = document.querySelector('#data-table thead');
  const tbody = document.querySelector('#data-table tbody');
  thead.innerHTML = '';
  tbody.innerHTML = '';

  // En-têtes avec tri
  const trHead = h('tr');
  for (const hd of headers) {
    const th = h('th', { 
      onClick: () => sortByColumn(hd),
      class: SORT_COL === hd ? `sorted-${SORT_DIR}` : ''
    }, hd);
    trHead.appendChild(th);
  }
  trHead.appendChild(h('th', {}, 'Actions'));
  thead.appendChild(trHead);

  // Lignes avec édition inline
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const tr = h('tr');
    for (const hd of headers) {
      const val = row[hd] ?? '';
      const td = h('td', { class: 'editable' });
      
      // Affichage spécial pour la colonne Symbole: forme SVG avec contour et texte interne (jeu 'niveaux')
      if (hd === 'Symbole_Niveau-Acquis') {
        const container = h('div', { class: 'symbole-container' });
        const fill = row['Couleur_Niveau-Acquis'] || '#cccccc';
        const stroke = row['Couleur-Contour_Niveau-Acquis'] || '#000000';
        const inside = row['Texte_Symbole_Niveau-Acquis'] || '';
        const svg = renderShapeSVG(String(val || SYMBOL_OPTIONS[0]), fill, stroke, inside);

        const select = h('select', {
          class: 'symbol-select',
          onChange: (e) => {
            updateCellValue(row, hd, e.target.value);
            // rafraîchir l'aperçu
            const newSvg = renderShapeSVG(e.target.value, row['Couleur_Niveau-Acquis'] || '#cccccc', row['Couleur-Contour_Niveau-Acquis'] || '#000000', row['Texte_Symbole_Niveau-Acquis'] || '');
            container.replaceChild(newSvg, svg);
          }
        });
        const current = String(val || '');
        const base = new Set(SYMBOL_OPTIONS);
        if (current && !base.has(current)) {
          select.appendChild(h('option', { value: current, selected: 'selected' }, `${current} (perso)`));
        }
        for (const s of SYMBOL_OPTIONS) {
          const opt = h('option', { value: s }, s);
          if (s === current || (!current && s === SYMBOL_OPTIONS[0])) opt.setAttribute('selected', 'selected');
          select.appendChild(opt);
        }
        container.appendChild(svg);
        container.appendChild(select);
        td.appendChild(container);
      } else if (hd === 'Couleur_Niveau-Acquis') {
        const colorVal = /^#([0-9a-fA-F]{3}){1,2}$/.test(String(val)) ? String(val) : '#cccccc';
        const input = h('input', {
          type: 'color',
          value: colorVal,
          onChange: (e) => updateCellValue(row, hd, e.target.value)
        });
        td.appendChild(input);
      } else if (hd === 'Couleur-Contour_Niveau-Acquis') {
        const colorVal = /^#([0-9a-fA-F]{3}){1,2}$/.test(String(val)) ? String(val) : '#000000';
        const input = h('input', {
          type: 'color',
          value: colorVal,
          onChange: (e) => updateCellValue(row, hd, e.target.value)
        });
        td.appendChild(input);
      } else if (hd === 'Texte_Symbole_Niveau-Acquis') {
        const input = h('input', {
          type: 'text',
          value: String(val || ''),
          maxLength: '3',
          onInput: (e) => { if (e.target.value.length > 3) e.target.value = e.target.value.slice(0,3); },
          onBlur: (e) => updateCellValue(row, hd, e.target.value),
          onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = String(val || ''); e.target.blur(); } }
        });
        td.appendChild(input);
      } else if (hd.includes('Date-')) {
        // Toutes les dates au format français JJ/MM/AAAA
        const input = h('input', {
          type: 'text',
          value: String(val),
          placeholder: 'JJ/MM/AAAA',
          onInput: (e) => { e.target.value = maskDateValue(e.target.value); },
          onBlur: (e) => updateCellValue(row, hd, normalizeValue(hd, e.target.value)),
          onKeydown: (e) => {
            if (e.key === 'Enter') e.target.blur();
            if (e.key === 'Escape') { e.target.value = String(val); e.target.blur(); }
          }
        });
        td.appendChild(input);
      } else if (hd === 'Debut_creneau' || hd === 'Fin_creneau') {
        const maskTime = (raw) => {
          let s = String(raw || '').replace(/[^0-9]/g, '');
          if (s.length > 4) s = s.slice(0,4);
          if (s.length >= 3) return `${s.slice(0,2)}:${s.slice(2)}`;
          return s;
        };
        const input = h('input', {
          type: 'text',
          value: String(val),
          placeholder: 'HH:MM',
          onInput: (e) => { e.target.value = maskTime(e.target.value); },
          onBlur: (e) => updateCellValue(row, hd, normalizeValue(hd, e.target.value)),
          onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = String(val); e.target.blur(); } }
        });
        td.appendChild(input);
      } else {
        const input = h('input', { 
          type: 'text', 
          value: String(val),
          onBlur: (e) => updateCellValue(row, hd, e.target.value),
          onKeydown: (e) => {
            if (e.key === 'Enter') e.target.blur();
            if (e.key === 'Escape') { e.target.value = String(val); e.target.blur(); }
          }
        });
        td.appendChild(input);
      }
      tr.appendChild(td);
    }
    // Actions
    const actionTd = h('td');
    // Bouton générer ID si le dataset a un champ ID
    const idHeader = ID_HEADER_BY_KIND[CURRENT_KIND];
    if (idHeader) {
      const genBtn = h('button', {
        class: 'btn',
        type: 'button',
        onClick: () => { row[idHeader] = generateId(CURRENT_KIND); applySortAndFilter(); }
      }, 'Générer ID');
      actionTd.appendChild(genBtn);
      actionTd.appendChild(document.createTextNode(' '));
    }
    const delBtn = h('button', { 
      class: 'btn-delete', 
      type: 'button',
      onClick: () => deleteRow(row)
    }, 'Supprimer');
    actionTd.appendChild(delBtn);
    tr.appendChild(actionTd);
    tbody.appendChild(tr);
  }
}

function sortByColumn(col) {
  if (SORT_COL === col) {
    SORT_DIR = SORT_DIR === 'asc' ? 'desc' : 'asc';
  } else {
    SORT_COL = col;
    SORT_DIR = 'asc';
  }
  applySortAndFilter();
}

function updateCellValue(row, header, newValue) {
  row[header] = newValue;
  // Si on modifie la couleur ou le symbole, rafraîchir l'affichage
  if (header === 'Couleur_Niveau-Acquis' || header === 'Symbole_Niveau-Acquis') {
    applySortAndFilter();
  }
}

function deleteRow(rowToDelete) {
  const idx = CURRENT.rows.indexOf(rowToDelete);
  if (idx >= 0) {
    CURRENT.rows.splice(idx, 1);
    applySortAndFilter();
  }
}

function addRow() {
  const newRow = {};
  for (const h of CURRENT.headers) {
    newRow[h] = '';
  }
  if (CURRENT_KIND === 'competences') {
    // Valeur par défaut pour la discipline
    if ('Discipline_Compétence' in newRow) newRow['Discipline_Compétence'] = 'Technologie';
  }
  CURRENT.rows.push(newRow);
  applySortAndFilter();
}

function paginateRows(rows) {
  const start = (PAGE - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE;
  return rows.slice(start, end);
}

async function fetchJson(url, options) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, cache: 'no-store', ...options });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

function applyFilter(term) {
  if (!term) {
    FILTERED = { ...CURRENT, rows: [...CURRENT.rows] };
  } else {
    const t = term.toLowerCase();
    FILTERED = {
      headers: CURRENT.headers,
      rows: CURRENT.rows.filter((r) => CURRENT.headers.some((h) => String(r[h] ?? '').toLowerCase().includes(t)))
    };
  }
  applySortAndFilter();
}

function applySortAndFilter() {
  let sortedRows = [...FILTERED.rows];
  if (SORT_COL && CURRENT.headers.includes(SORT_COL)) {
    sortedRows.sort((a, b) => {
      const aVal = String(a[SORT_COL] ?? '').toLowerCase();
      const bVal = String(b[SORT_COL] ?? '').toLowerCase();
      const cmp = aVal.localeCompare(bVal);
      return SORT_DIR === 'asc' ? cmp : -cmp;
    });
  }
  FILTERED = { ...FILTERED, rows: sortedRows };
  PAGE = 1;
  render();
}

function render() {
  const pageRows = paginateRows(FILTERED.rows);
  renderTable(FILTERED.headers, pageRows);
  const info = document.getElementById('page-info');
  const totalPages = Math.max(1, Math.ceil(FILTERED.rows.length / PAGE_SIZE));
  info.textContent = `Page ${PAGE} / ${totalPages} — ${FILTERED.rows.length} lignes`;
}

async function loadKind(kind) {
  const data = await fetchJson(`${API_BASE}/${kind}`);
  // Si vide, initialiser avec en-têtes de base
  if (!data.headers?.length) {
    if (kind === 'eleves') data.headers = ['Id_Eleve','Nom_Eleve','Prénom_Eleve','Date-Naissance_Eleve','Classe_Eleve','Groupes_Eleve','Genre_Eleve'];
  if (kind === 'competences') data.headers = ['Id_Compétence','Reference_Compétence','Intitulé_Competence','Theme_Competence','Discipline_Compétence','C1','Reference_Sous-Compétence','Intitulé_Sous-Compétence','Repere-progressivité_Compétence','Niveau_Compétence'];
    if (kind === 'niveaux') data.headers = ['Id_Niveau-Acquis','Initiales_Niveau-Acquis','Intitulé_Niveau-Acquis','Pourcentage_Niveau-Acquis','Couleur_Niveau-Acquis','Raccourcis-Clavier_Niveau-Acquis','Symbole_Niveau-Acquis','Compte-moyenne_Niveau-Acquis'];
    if (kind === 'periodes') data.headers = ['Id_Période','Intitulé_Période','Date-Debut_Période','Date-Fin_Période'];
    if (kind === 'creneaux') data.headers = ['ID_creneau','Intitulé_creneau','Debut_creneau','Fin_creneau','Jours_creneaux'];
  }
  data.rows ||= [];
  // Alimente le cache des lignes existantes pour enchaîner les IDs
  setBaseRows(kind, data.rows);
  // Ajustements spécifiques aux compétences: ajout Discipline + ordre + défauts
  if (kind === 'competences') {
    applyCompetencesStructure(data);
  }
  CURRENT = data;
  FILTERED = { ...CURRENT, rows: [...CURRENT.rows] };
  SORT_COL = null;
  SORT_DIR = 'asc';
  PAGE = 1;
  render();
}

async function saveKind(kind) {
  // Assurer la présence d'IDs pour les lignes sans ID
  const ensured = ensureIds(kind, [...CURRENT.headers], [...CURRENT.rows]);
  const payload = { headers: ensured.headers, rows: ensured.rows };
  CURRENT = payload;
  FILTERED = { ...CURRENT, rows: [...CURRENT.rows] };
  await fetchJson(`${API_BASE}/${kind}`, { method: 'POST', body: JSON.stringify(payload) });
  alert('Données enregistrées');
}

async function uploadFile(file) {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/upload', { method: 'POST', body: fd });
  if (!res.ok) throw new Error('Upload échoué');
  return res.json();
}

function exportCSV() {
  const headers = FILTERED.headers;
  const rows = FILTERED.rows;
  let csv = headers.join(',') + '\n';
  for (const row of rows) {
    const line = headers.map(h => {
      const val = String(row[h] ?? '');
      if (val.includes(',') || val.includes('"') || val.includes('\n')) {
        return '"' + val.replace(/"/g, '""') + '"';
      }
      return val;
    }).join(',');
    csv += line + '\n';
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `donnees_${document.getElementById('dataset-select').value}_${new Date().toISOString().slice(0,10)}.csv`;
  link.click();
  const kind = document.getElementById('dataset-select').value;
  fetch('/api/history/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'export', kind, details: `Export CSV (${rows.length} ligne(s))`, snapshot: { headers, rows } }) }).catch(() => {});
}

export function mount() {
  const sel = document.getElementById('dataset-select');
  const search = document.getElementById('search');
  const prev = document.getElementById('prev');
  const next = document.getElementById('next');
  const saveBtn = document.getElementById('btn-save');
  const fileInput = document.getElementById('file-input');
  const exportBtn = document.getElementById('btn-export');
  const addRowBtn = document.getElementById('btn-add-row');
  const historyBtn = document.getElementById('btn-history');

  sel.addEventListener('change', () => { CURRENT_KIND = sel.value; loadKind(sel.value); });
  search.addEventListener('input', () => applyFilter(search.value));
  prev.addEventListener('click', () => { if (PAGE > 1) { PAGE--; render(); } });
  next.addEventListener('click', () => { const max = Math.max(1, Math.ceil(FILTERED.rows.length / PAGE_SIZE)); if (PAGE < max) { PAGE++; render(); } });
  saveBtn.addEventListener('click', () => saveKind(sel.value));
  exportBtn.addEventListener('click', exportCSV);
  addRowBtn.addEventListener('click', addRow);
  historyBtn.addEventListener('click', openHistoryModal);
  
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
      const parsed = await uploadFile(f);
      openImportModal(parsed);
    } catch (e) {
      alert('Import échoué');
    } finally {
      fileInput.value = '';
    }
  });

  // charge initial
  CURRENT_KIND = sel.value;
  loadKind(sel.value).catch(() => {
    CURRENT = { headers: [], rows: [] };
    FILTERED = { headers: [], rows: [] };
    render();
  });
}

export function unmount() {}

// ===== Historique =====
async function fetchHistory() {
  const res = await fetch('/api/history', { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function renderHistory() {
  const { entries = [] } = await fetchHistory().catch(() => ({ entries: [] }));
  const tbody = document.querySelector('#history-table tbody');
  tbody.innerHTML = '';
  for (const e of entries) {
    const tr = h('tr');
    const dt = new Date(e.timestamp || Date.now());
    const fmt = `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()} ${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
    tr.appendChild(h('td', {}, fmt));
    tr.appendChild(h('td', {}, e.type || ''));
    tr.appendChild(h('td', {}, e.kind || ''));
    tr.appendChild(h('td', {}, e.details || ''));
    const actionTd = h('td');
    if (e.type === 'delete' && (e.snapshotBefore || e.snapshot)) {
      const btn = h('button', { class: 'btn', onClick: () => restoreSnapshot(e.id) }, 'Rétablir');
      actionTd.appendChild(btn);
    } else {
      actionTd.textContent = '—';
    }
    tr.appendChild(actionTd);
    tbody.appendChild(tr);
  }
}

function openHistoryModal() {
  const modal = document.getElementById('history-modal');
  modal.style.display = 'block';
  renderHistory();
}

document.addEventListener('click', (e) => {
  if (e.target && e.target.id === 'close-history') {
    document.getElementById('history-modal').style.display = 'none';
  }
  if (e.target && e.target.id === 'clear-history') {
    if (!confirm("Cette action supprimera définitivement l'historique. Continuer ?")) return;
    fetch('/api/history', { method: 'DELETE' })
      .then(() => renderHistory())
      .catch(() => alert('Échec suppression historique'));
  }
});

async function restoreSnapshot(entryId) {
  const res = await fetch('/api/history/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: entryId }) });
  if (!res.ok) { alert('Restauration échouée'); return; }
  const js = await res.json();
  // si le snapshot correspond au jeu courant, recharger l’UI
  const sel = document.getElementById('dataset-select');
  if (js.kind && js.kind === sel.value) {
    CURRENT = js.data || { headers: [], rows: [] };
    FILTERED = { ...CURRENT, rows: [...CURRENT.rows] };
    SORT_COL = null; SORT_DIR = 'asc'; PAGE = 1; render();
  }
  renderHistory();
}

// ===== Import avancé avec mapping =====
let IMPORT_BUFFER = { headers: [], rows: [] };
let IMPORT_MAPPING = {}; // { expectedHeader: uploadedHeader }
let IMPORT_DYNAMIC_FIELDS = []; // champs ajoutés manuellement

const EXPECTED_BY_KIND = {
  eleves: ['Id_Eleve','Nom_Eleve','Prénom_Eleve','Date-Naissance_Eleve','Classe_Eleve','Groupes_Eleve','Genre_Eleve'],
  competences: ['Id_Compétence','Reference_Compétence','Intitulé_Competence','Theme_Competence','Discipline_Compétence','C1','Reference_Sous-Compétence','Intitulé_Sous-Compétence','Repere-progressivité_Compétence','Niveau_Compétence'],
  niveaux: ['Id_Niveau-Acquis','Initiales_Niveau-Acquis','Intitulé_Niveau-Acquis','Pourcentage_Niveau-Acquis','Couleur_Niveau-Acquis','Couleur-Contour_Niveau-Acquis','Raccourcis-Clavier_Niveau-Acquis','Symbole_Niveau-Acquis','Texte_Symbole_Niveau-Acquis','Compte-moyenne_Niveau-Acquis'],
  periodes: ['Id_Période','Intitulé_Période','Date-Debut_Période','Date-Fin_Période'],
  creneaux: ['ID_creneau','Intitulé_creneau','Debut_creneau','Fin_creneau','Jours_creneaux']
};

// Champs obligatoires par type (IDs retirés pour permettre import sans ID)
const REQUIRED_BY_KIND = {
  eleves: ['Nom_Eleve','Prénom_Eleve'],
  competences: ['Intitulé_Competence'],
  niveaux: ['Initiales_Niveau-Acquis','Intitulé_Niveau-Acquis'],
  periodes: ['Intitulé_Période','Date-Debut_Période','Date-Fin_Période'],
  creneaux: ['Intitulé_creneau','Debut_creneau','Fin_creneau']
};

// Entêtes ID par type (pour génération auto d'ID à l'import)
const ID_HEADER_BY_KIND = {
  eleves: 'Id_Eleve',
  competences: 'Id_Compétence',
  niveaux: 'Id_Niveau-Acquis',
  periodes: 'Id_Période',
  creneaux: 'ID_creneau'
};

function generateId(kind) {
  // IDs séquentiels avec préfixe par type (ex: COMP001)
  return computeNextIdFromRows(kind, CURRENT?.rows || []);
}

function ensureIds(kind, headers, rows) {
  const idHeader = ID_HEADER_BY_KIND[kind];
  if (!idHeader) return { headers, rows };
  // Ajouter l'entête ID si absente
  if (!headers.includes(idHeader)) headers.push(idHeader);
  const prefix = ID_PREFIX_BY_KIND[kind] || (kind.toUpperCase());
  const seen = new Set();
  // Base rows: prendre en compte les identifiants déjà existants (si dispo via variable globale pour l'import)
  const baseRows = (typeof window !== 'undefined' && window.__BASE_EXISTING_ROWS__ && window.__BASE_EXISTING_ROWS__[kind]) ? window.__BASE_EXISTING_ROWS__[kind] : [];
  let maxIdx = 0;
  for (const r of baseRows) {
    const v = r?.[idHeader];
    if (v) { seen.add(String(v)); const idx = parseSequentialId(prefix, String(v)); if (idx && idx > maxIdx) maxIdx = idx; }
  }
  for (const r of rows) {
    const v = r?.[idHeader];
    if (v) { seen.add(String(v)); const idx = parseSequentialId(prefix, String(v)); if (idx && idx > maxIdx) maxIdx = idx; }
  }
  for (const r of rows) {
    let v = r[idHeader];
    if (v && typeof v === 'string') v = v.trim();
    if (!v) {
      let next = maxIdx + 1;
      let newId;
      do { newId = prefix + padNumber(next++); } while (seen.has(newId));
      maxIdx = next - 1;
      r[idHeader] = newId;
      seen.add(newId);
    } else if (seen.has(v)) {
      // collision -> regénérer séquentiel
      let next = maxIdx + 1;
      let newId;
      do { newId = prefix + padNumber(next++); } while (seen.has(newId));
      maxIdx = next - 1;
      r[idHeader] = newId;
      seen.add(newId);
    } else {
      seen.add(v);
    }
  }
  return { headers, rows };
}

// Normalisation de valeurs importées
function normalizeValue(header, value) {
  if (value == null) return '';
  let v = String(value).trim();
  if (!v) return '';
  // Toutes les dates -> JJ/MM/AAAA (acceptation souple en entrée)
  if (header.includes('Date-')) {
    // Unifier séparateurs et accepter 1-2 chiffres pour jour/mois et 2 ou 4 pour année
    const s = v.trim();
    const norm = s.replace(/[.]/g, '/').replace(/-/g, '/');
    // Cas JJ/MM/AAAA ou J/M/AAAA ou JJ/M/AAAA ou J/MM/AAAA
    let m = norm.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (m) {
      let [_, d, mo, y] = m;
      if (y.length === 2) y = `20${y}`;
      const dd = String(parseInt(d, 10)).padStart(2, '0');
      const mm = String(parseInt(mo, 10)).padStart(2, '0');
      return `${dd}/${mm}/${y}`;
    }
    // Cas AAAA/MM/JJ (ou avec J/M)
    m = norm.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (m) {
      const yyyy = m[1];
      const mm = String(parseInt(m[2], 10)).padStart(2, '0');
      const dd = String(parseInt(m[3], 10)).padStart(2, '0');
      return `${dd}/${mm}/${yyyy}`;
    }
    // Autres cas non reconnus -> laisser tel quel
    return v;
  }
  // Heures → HH:MM
  if (header === 'Debut_creneau' || header === 'Fin_creneau') {
    let s = String(value || '').trim();
    s = s.replace(/h/ig, ':').replace(/[^0-9:]/g, '');
    if (/^\d{1,2}:\d{2}$/.test(s)) {
      const [h,m] = s.split(':');
      const hh = String(Math.max(0, Math.min(23, parseInt(h,10) || 0))).padStart(2,'0');
      const mm = String(Math.max(0, Math.min(59, parseInt(m,10) || 0))).padStart(2,'0');
      return `${hh}:${mm}`;
    }
    // Si 3-4 chiffres collés (ex 900 ou 0930)
    const digits = s.replace(/:/g, '');
    if (/^\d{3,4}$/.test(digits)) {
      const hh = digits.length === 3 ? `0${digits[0]}` : digits.slice(0,2);
      const mm = digits.slice(-2);
      const HH = String(Math.max(0, Math.min(23, parseInt(hh,10) || 0))).padStart(2,'0');
      const MM = String(Math.max(0, Math.min(59, parseInt(mm,10) || 0))).padStart(2,'0');
      return `${HH}:${MM}`;
    }
    return s;
  }
  // Couleur hex
  if (header === 'Couleur_Niveau-Acquis') {
    const map = { red: '#ff0000', green: '#00ff00', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', grey: '#808080', gray: '#808080' };
    if (map[v.toLowerCase()]) return map[v.toLowerCase()];
    if (/^#([0-9a-fA-F]{3}){1,2}$/.test(v)) return v.toLowerCase();
    return v;
  }
  // Pourcentage
  if (header === 'Pourcentage_Niveau-Acquis') {
    const m = v.match(/^(\d{1,3})(%?)$/);
    if (m) {
      const n = Math.max(0, Math.min(100, parseInt(m[1], 10)));
      return `${n}%`;
    }
    return v;
  }
  // OUI/NON
  if (header === 'Compte-moyenne_Niveau-Acquis') {
    const l = v.toLowerCase();
    if (['oui','o','yes','y','true','1'].includes(l)) return 'OUI';
    if (['non','n','no','false','0'].includes(l)) return 'NON';
    return v.toUpperCase();
  }
  return v;
}

async function openImportModal(parsed) {
  IMPORT_BUFFER = parsed;
  const modal = document.getElementById('import-modal');
  const kindSel = document.getElementById('import-dataset-select');
  const curKind = document.getElementById('dataset-select').value;
  kindSel.value = curKind;
  // Préparer la base existante pour enchaîner les IDs pendant l'import
  await ensureBaseRows(curKind);
  loadProfiles(curKind).catch(() => {});
  updateExpectedHeadersUI();
  // step 1 visible
  showStep(1);
  modal.style.display = 'block';
  // pré-remplir mapping par heuristique (match exact sinon vide)
  IMPORT_MAPPING = {};
  IMPORT_DYNAMIC_FIELDS = [];
  const expected = EXPECTED_BY_KIND[kindSel.value] || IMPORT_BUFFER.headers;
  for (const h of expected) {
    IMPORT_MAPPING[h] = IMPORT_BUFFER.headers.includes(h) ? h : '';
  }
  renderMappingRows();
}

function closeImportModal() {
  document.getElementById('import-modal').style.display = 'none';
}

function showStep(n) {
  document.getElementById('import-step-1').style.display = n === 1 ? 'block' : 'none';
  document.getElementById('import-step-2').style.display = n === 2 ? 'block' : 'none';
  document.getElementById('import-step-3').style.display = n === 3 ? 'block' : 'none';
}

function updateExpectedHeadersUI() {
  const kind = document.getElementById('import-dataset-select').value;
  const expected = EXPECTED_BY_KIND[kind] || [];
  const required = new Set(REQUIRED_BY_KIND[kind] || []);
  const wrap = document.getElementById('expected-headers-list');
  wrap.innerHTML = '';
  for (const h of expected) {
    const span = document.createElement('span');
    span.className = 'header-tag';
    span.textContent = h;
    if (required.has(h)) {
      const badge = document.createElement('span');
      badge.className = 'required-badge';
      badge.textContent = 'Obligatoire';
      span.appendChild(badge);
    }
    wrap.appendChild(span);
  }
}

function renderMappingRows() {
  const kind = document.getElementById('import-dataset-select').value;
  const expected = [...(EXPECTED_BY_KIND[kind] || []), ...IMPORT_DYNAMIC_FIELDS];
  const container = document.getElementById('column-mapping');
  container.innerHTML = '';
  for (const exp of expected) {
    const row = document.createElement('div');
    row.className = 'column-mapping-row';
    const lbl = document.createElement('label');
    lbl.textContent = exp;
    const sel = document.createElement('select');
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = '— Ignorer —';
    sel.appendChild(noneOpt);
    for (const up of IMPORT_BUFFER.headers) {
      const opt = document.createElement('option');
      opt.value = up;
      opt.textContent = up;
      if (IMPORT_MAPPING[exp] === up) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => { IMPORT_MAPPING[exp] = sel.value; });
    const actions = document.createElement('div');
    actions.className = 'field-actions';
    const btnRename = document.createElement('button');
    btnRename.type = 'button';
    btnRename.className = 'btn btn-mini';
    btnRename.textContent = 'Renommer';
    btnRename.addEventListener('click', () => {
      const nv = prompt('Nouveau nom du champ', exp);
      if (!nv || nv === exp) return;
      // déplacer mapping
      IMPORT_MAPPING[nv] = IMPORT_MAPPING[exp] || '';
      delete IMPORT_MAPPING[exp];
      // enregistrer le renommage dans dynamique si non standard
      const base = EXPECTED_BY_KIND[kind] || [];
      if (!base.includes(exp) && !IMPORT_DYNAMIC_FIELDS.includes(exp)) IMPORT_DYNAMIC_FIELDS.push(exp);
      const idx = IMPORT_DYNAMIC_FIELDS.indexOf(exp);
      if (idx >= 0) IMPORT_DYNAMIC_FIELDS[idx] = nv;
      renderMappingRows();
    });
    const btnRemove = document.createElement('button');
    btnRemove.type = 'button';
    btnRemove.className = 'btn btn-mini';
    btnRemove.textContent = 'Supprimer';
    btnRemove.addEventListener('click', () => {
      // suppression possible seulement pour champs dynamiques
      const base = EXPECTED_BY_KIND[kind] || [];
      if (base.includes(exp)) { alert('Vous ne pouvez pas supprimer un champ standard.'); return; }
      const idx = IMPORT_DYNAMIC_FIELDS.indexOf(exp);
      if (idx >= 0) IMPORT_DYNAMIC_FIELDS.splice(idx, 1);
      delete IMPORT_MAPPING[exp];
      renderMappingRows();
    });
    actions.appendChild(btnRename);
    actions.appendChild(btnRemove);
    row.appendChild(lbl);
    row.appendChild(sel);
    row.appendChild(actions);
    container.appendChild(row);
  }
}

// Bouton: ajouter champ
document.addEventListener('click', (e) => {
  if (e.target && e.target.id === 'add-mapping-field') {
    const name = prompt('Nom du champ à ajouter :');
    if (!name) return;
    if (IMPORT_DYNAMIC_FIELDS.includes(name)) return alert('Ce champ existe déjà.');
    IMPORT_DYNAMIC_FIELDS.push(name);
    IMPORT_MAPPING[name] = '';
    renderMappingRows();
  }
});

// Navigation de la modale
document.addEventListener('click', (e) => {
  if (e.target && e.target.id === 'close-modal') closeImportModal();
  if (e.target && e.target.id === 'next-step') showStep(2);
  if (e.target && e.target.id === 'prev-step') showStep(1);
  if (e.target && e.target.id === 'back-to-mapping') showStep(2);
  if (e.target && e.target.id === 'import-dataset-select') { 
    updateExpectedHeadersUI();
    // réinitialiser mapping pour le nouveau type
    const kind = document.getElementById('import-dataset-select').value;
    // Mettre à jour la base existante pour ce type (enchaînement IDs)
    ensureBaseRows(kind).catch(() => {});
    loadProfiles(kind).catch(() => {});
    IMPORT_MAPPING = {};
    const expected = EXPECTED_BY_KIND[kind] || IMPORT_BUFFER.headers;
    for (const h of expected) IMPORT_MAPPING[h] = IMPORT_BUFFER.headers.includes(h) ? h : '';
    renderMappingRows();
  }
  if (e.target && e.target.id === 'confirm-import') {
    // construire l'aperçu
    buildPreview();
    showStep(3);
  }
  if (e.target && e.target.id === 'final-import') {
    // S'assurer que la base existante est à jour juste avant d'appliquer
    const kind = document.getElementById('import-dataset-select').value;
    ensureBaseRows(kind).finally(() => {
      applyImport();
    });
    closeImportModal();
  }
  if (e.target && e.target.id === 'save-profile') {
    saveCurrentProfile().catch(() => alert('Sauvegarde profil échouée'));
  }
  if (e.target && e.target.id === 'profile-select') {
    const sel = document.getElementById('profile-select');
    const id = sel.value;
    const prof = (window.__IMPORT_PROFILES__ || []).find(p => p.id === id);
    if (prof) applyProfile(prof);
  }
});

function buildPreview() {
  const kind = document.getElementById('import-dataset-select').value;
  const expected = [...(EXPECTED_BY_KIND[kind] || []), ...IMPORT_DYNAMIC_FIELDS];
  const headers = expected;
  const rows = IMPORT_BUFFER.rows.map(src => {
    const dst = {};
    for (const h of headers) {
      const from = IMPORT_MAPPING[h];
      const raw = from ? src[from] : '';
      dst[h] = normalizeValue(h, raw);
    }
    return dst;
  });
  // Générer IDs si manquants et ajouter colonne ID si absente
  const ensured = ensureIds(kind, [...headers], rows);
  const finalHeaders = ensured.headers;
  const finalRows = ensured.rows;
  // remplir l'aperçu
  const tHead = document.querySelector('#preview-table thead');
  const tBody = document.querySelector('#preview-table tbody');
  tHead.innerHTML = '';
  tBody.innerHTML = '';
  const tr = document.createElement('tr');
  for (const h of finalHeaders) {
    const th = document.createElement('th');
    th.textContent = h;
    tr.appendChild(th);
  }
  tHead.appendChild(tr);
  const warnings = [];
  const required = new Set(REQUIRED_BY_KIND[kind] || []);
  for (const r of finalRows.slice(0, 100)) { // limiter l'aperçu
    const trb = document.createElement('tr');
    for (const h of finalHeaders) {
      const td = document.createElement('td');
      const value = String(r[h] ?? '');
      td.textContent = value;
      // Validation simple des dates (format attendu JJ/MM/AAAA pour tous les champs Date-*)
      if (h.includes('Date-')) {
        if (value && !/^\d{2}\/\d{2}\/\d{4}$/.test(value)) { td.classList.add('error-cell'); warnings.push('Dates invalides détectées (format attendu JJ/MM/AAAA).'); }
      }
      if (h === 'Couleur_Niveau-Acquis') {
        if (value && !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) { td.classList.add('error-cell'); warnings.push('Couleurs invalides détectées (hex, ex: #00ff00).'); }
      }
      if (h === 'Debut_creneau' || h === 'Fin_creneau') {
        if (value && !/^\d{2}:\d{2}$/.test(value)) { td.classList.add('error-cell'); warnings.push('Heures invalides détectées (format attendu HH:MM).'); }
      }
      if (h === 'Pourcentage_Niveau-Acquis') {
        if (value && !/^(\d{1,3})%$/.test(value)) { td.classList.add('warn-cell'); warnings.push('Pourcentages non normalisés (ex: 70%).'); }
      }
      if (h === 'Compte-moyenne_Niveau-Acquis') {
        if (value && !/^(OUI|NON)$/.test(value)) { td.classList.add('warn-cell'); warnings.push("Valeurs non normalisées pour 'Compte-moyenne' (OUI/NON)."); }
      }
      // Validation douce C1: autoriser 'C1' ou motifs comme 'C1-1', 'C2-3', etc.
      if (h === 'C1') {
        if (value && !/^C\d+(?:-\d+)?$/.test(value)) { td.classList.add('warn-cell'); warnings.push("Format conseillé pour 'C1' (ex: C1 ou C1-1)."); }
      }
      if (required.has(h) && !value) {
        td.classList.add('error-cell'); warnings.push('Champs obligatoires manquants.');
      }
      trb.appendChild(td);
    }
    tBody.appendChild(trb);
  }
  const warnBox = document.getElementById('import-warnings');
  if (warnings.length) {
    const uniq = [...new Set(warnings)];
    warnBox.style.display = 'block';
    warnBox.innerHTML = '<strong>Attention:</strong> ' + uniq.join(' ');
  } else {
    warnBox.style.display = 'none';
    warnBox.innerHTML = '';
  }
  // stocker en mémoire pour application
  IMPORT_BUFFER.mapped = { headers: finalHeaders, rows: finalRows };
}

async function applyImport() {
  const kind = document.getElementById('import-dataset-select').value;
  // Double-check: s'assurer que la base est bien chargée
  await ensureBaseRows(kind);
  const mapped = IMPORT_BUFFER.mapped || IMPORT_BUFFER;
  const ensured = ensureIds(kind, [...mapped.headers], [...mapped.rows]);
  let headers = ensured.headers;
  let rows = ensured.rows;
  if (kind === 'competences') {
    const tmp = { headers: [...headers], rows: [...rows] };
    applyCompetencesStructure(tmp);
    headers = tmp.headers; rows = tmp.rows;
  }
  CURRENT = { headers, rows };
  FILTERED = { ...CURRENT, rows: [...CURRENT.rows] };
  SORT_COL = null;
  SORT_DIR = 'asc';
  PAGE = 1;
  render();
  const mainSel = document.getElementById('dataset-select');
  mainSel.value = kind;
  CURRENT_KIND = kind;
  fetch('/api/history/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'import', kind, details: `Import appliqué (${CURRENT.rows.length} ligne(s))`, snapshot: CURRENT }) }).catch(() => {});
}

// ====== Profils de mapping ======
async function loadProfiles(kind) {
  const res = await fetch(`/api/import-profiles?kind=${encodeURIComponent(kind)}`);
  if (!res.ok) throw new Error('load profiles failed');
  const js = await res.json();
  window.__IMPORT_PROFILES__ = js.profiles || [];
  const sel = document.getElementById('profile-select');
  sel.innerHTML = '<option value="">— Aucun —</option>';
  for (const p of window.__IMPORT_PROFILES__) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    sel.appendChild(opt);
  }
}

async function saveCurrentProfile() {
  const kind = document.getElementById('import-dataset-select').value;
  const name = document.getElementById('profile-name').value.trim();
  if (!name) { alert('Veuillez saisir un nom de profil'); return; }
  const body = {
    name,
    kind,
    mapping: IMPORT_MAPPING,
    dynamicFields: IMPORT_DYNAMIC_FIELDS,
    expectedHeaders: EXPECTED_BY_KIND[kind] || [],
    uploadedHeaders: IMPORT_BUFFER.headers
  };
  const res = await fetch('/api/import-profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('save profile failed');
  const js = await res.json();
  await loadProfiles(kind);
  document.getElementById('profile-select').value = js.profile.id;
}

function applyProfile(p) {
  const kind = document.getElementById('import-dataset-select').value;
  IMPORT_MAPPING = { ...p.mapping };
  IMPORT_DYNAMIC_FIELDS = Array.isArray(p.dynamicFields) ? [...p.dynamicFields] : [];
  renderMappingRows();
}

// ===== Helpers structure compétences =====
const COMPETENCES_ORDER = ['Id_Compétence','Reference_Compétence','Intitulé_Competence','Theme_Competence','Discipline_Compétence','C1','Reference_Sous-Compétence','Intitulé_Sous-Compétence','Repere-progressivité_Compétence','Niveau_Compétence'];
function applyCompetencesStructure(data) {
  const headers = Array.isArray(data.headers) ? [...data.headers] : [];
  const rows = Array.isArray(data.rows) ? data.rows : [];
  // Assurer la colonne Discipline_Compétence
  if (!headers.includes('Discipline_Compétence')) headers.splice(headers.indexOf('Theme_Competence') >= 0 ? headers.indexOf('Theme_Competence') + 1 : headers.length, 0, 'Discipline_Compétence');
  // Assurer la colonne C1 (code de compétence)
  if (!headers.includes('C1')) headers.splice(headers.indexOf('Discipline_Compétence') >= 0 ? headers.indexOf('Discipline_Compétence') + 1 : (headers.indexOf('Theme_Competence') >= 0 ? headers.indexOf('Theme_Competence') + 1 : headers.length), 0, 'C1');
  // Valeur par défaut pour existants
  for (const r of rows) {
    if (!r['Discipline_Compétence']) r['Discipline_Compétence'] = 'Technologie';
  }
  // Réordonner: d'abord l’ordre canonique, puis les autres champs (si présents) dans l’ordre initial
  const seen = new Set();
  const ordered = [];
  for (const h of COMPETENCES_ORDER) if (headers.includes(h)) { ordered.push(h); seen.add(h); }
  for (const h of headers) if (!seen.has(h)) ordered.push(h);
  data.headers = ordered;
  data.rows = rows;
}
