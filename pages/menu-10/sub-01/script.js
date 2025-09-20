const API_URL = '/api/etablissement';

function qs(id) { return document.getElementById(id); }

function formToData(form) {
  const fd = new FormData(form);
  const obj = {};
  for (const [k,v] of fd.entries()) obj[k] = v;
  return obj;
}

function loadIntoForm(data) {
  if (!data) return;
  qs('etab-nom').value = data.nom || '';
  qs('etab-adresse').value = data.adresse || '';
  qs('etab-cp').value = data.cp || '';
  qs('etab-ville').value = data.ville || '';
  qs('etab-tel').value = data.telephone || '';
  qs('etab-email').value = data.email || '';
  qs('etab-desc').value = data.description || '';
}

async function fetchJson(url, options) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options, cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

export async function mount(el) {
  const form = qs('form-etab');
  const statusEl = qs('save-status');

  // Charger données existantes
  try {
    const data = await fetchJson(API_URL);
    loadIntoForm(data);
    statusEl.textContent = 'Données chargées.';
  } catch {
    statusEl.textContent = 'Aucune donnée enregistrée.';
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    statusEl.textContent = 'Enregistrement…';
    const payload = formToData(form);
    try {
      await fetchJson(API_URL, { method: 'POST', body: JSON.stringify(payload) });
      statusEl.textContent = 'Enregistré ✔';
    } catch (err) {
      console.error(err);
      statusEl.textContent = "Erreur d'enregistrement";
    }
  });

  qs('btn-reset').addEventListener('click', async () => {
    form.reset();
    statusEl.textContent = 'Formulaire réinitialisé.';
  });
}

export function unmount() {}
