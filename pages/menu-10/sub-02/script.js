const API_URL = '/api/horaires';

function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  Object.entries(props).forEach(([k,v]) => {
    if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') n.className = v;
    else n.setAttribute(k, v);
  });
  for (const c of children.flat()) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return n;
}

function q(id) { return document.getElementById(id); }

function slotRow(value = { debut: '', fin: '' }) {
  const row = el('div', { class: 'slot' });
  const inputDebut = el('input', { type: 'time', value: value.debut || '' });
  const inputFin = el('input', { type: 'time', value: value.fin || '' });
  const del = el('button', { type: 'button', class: 'btn-del' }, 'Supprimer');
  del.addEventListener('click', () => row.remove());
  row.append(inputDebut, inputFin, del);
  return row;
}

function collectData() {
  const jours = Array.from(document.querySelectorAll('input[name="jours"]:checked')).map(i => i.value);
  const slots = Array.from(document.querySelectorAll('#slots .slot')).map(r => {
    const [debut, fin] = r.querySelectorAll('input');
    return { debut: debut.value, fin: fin.value };
  });
  return { jours, slots };
}

function applyData(data) {
  if (!data) return;
  const setChecked = new Set(data.jours || []);
  document.querySelectorAll('input[name="jours"]').forEach(i => i.checked = setChecked.has(i.value));
  const container = q('slots');
  container.innerHTML = '';
  (data.slots || []).forEach(s => container.appendChild(slotRow(s)));
}

async function fetchJson(url, options) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options, cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

export async function mount() {
  const statusEl = q('save-status');
  const form = q('form-horaires');

  // Charger données existantes
  try {
    const data = await fetchJson(API_URL);
    applyData(data);
    statusEl.textContent = 'Données horaires chargées.';
  } catch {
    statusEl.textContent = 'Aucune donnée horaire.';
  }

  // Ajouter premier créneau par défaut si vide
  if (!q('slots').children.length) {
    q('slots').appendChild(slotRow());
  }

  q('btn-add-slot').addEventListener('click', () => {
    q('slots').appendChild(slotRow());
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    statusEl.textContent = 'Enregistrement…';
    try {
      await fetchJson(API_URL, { method: 'POST', body: JSON.stringify(collectData()) });
      statusEl.textContent = 'Enregistré ✔';
    } catch (err) {
      console.error(err);
      statusEl.textContent = "Erreur d'enregistrement";
    }
  });

  q('btn-reset').addEventListener('click', () => {
    document.querySelectorAll('input[name="jours"]').forEach(i => i.checked = false);
    q('slots').innerHTML = '';
    q('slots').appendChild(slotRow());
    statusEl.textContent = 'Réinitialisé.';
  });
}

export function unmount() {}
