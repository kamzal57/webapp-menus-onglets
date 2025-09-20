import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promises as fsp } from 'node:fs';
import multer from 'multer';
// Utiliser la version ESM de xlsx et brancher le FS Node pour readFile
import * as XLSX from 'xlsx/xlsx.mjs';
import * as fs from 'node:fs';
XLSX.set_fs(fs);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = __dirname;
const WEB_ROOT = ROOT;
const DATA_DIR = path.join(ROOT, 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'import-profiles.json');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

const app = express();
// Autoriser des payloads JSON plus volumineux (imports avec gros snapshots)
app.use(express.json({ limit: '10mb' }));
app.use(express.static(WEB_ROOT, { etag: false, lastModified: false, cacheControl: false }));
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(DATA_DIR, 'uploads');
    fsp.mkdir(dir, { recursive: true }).then(() => cb(null, dir)).catch(err => cb(err));
  },
  filename: (req, file, cb) => {
    const safe = Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, safe);
  }
});
const upload = multer({ storage });

async function ensureDataDir() { await fsp.mkdir(DATA_DIR, { recursive: true }); }
async function readJson(file, fallback) {
  try { const s = await fsp.readFile(file, 'utf8'); return JSON.parse(s); }
  catch { return fallback; }
}
async function writeJson(file, data) {
  await ensureDataDir();
  await fsp.writeFile(file, JSON.stringify(data, null, 2), 'utf8');
}

// Historique utilitaires
async function readHistory() {
  const db = await readJson(HISTORY_FILE, { entries: [] });
  db.entries = Array.isArray(db.entries) ? db.entries : [];
  return db;
}
async function writeHistory(db) { await writeJson(HISTORY_FILE, db); }
function makeId() { return `${Date.now()}-${Math.random().toString(36).slice(2,8)}`; }
async function addHistoryEntry(entry) {
  const db = await readHistory();
  const e = { id: makeId(), timestamp: Date.now(), ...entry };
  db.entries.unshift(e); // en tête, plus récent en premier
  await writeHistory(db);
  return e;
}

// Endpoints API
app.get('/api/etablissement', async (req, res) => {
  const data = await readJson(path.join(DATA_DIR, 'etablissement.json'), {});
  res.json(data);
});
app.post('/api/etablissement', async (req, res) => {
  const payload = req.body || {};
  await writeJson(path.join(DATA_DIR, 'etablissement.json'), payload);
  res.json({ ok: true });
});

app.get('/api/horaires', async (req, res) => {
  const data = await readJson(path.join(DATA_DIR, 'horaires.json'), { jours: [], slots: [] });
  res.json(data);
});
app.post('/api/horaires', async (req, res) => {
  const payload = req.body || { jours: [], slots: [] };
  // Optionnel: validation basique
  if (!Array.isArray(payload.jours) || !Array.isArray(payload.slots)) {
    return res.status(400).json({ error: 'Format invalide' });
  }
  await writeJson(path.join(DATA_DIR, 'horaires.json'), payload);
  res.json({ ok: true });
});

// Données génériques (élèves, compétences, etc.)
app.get('/api/donnees/:kind', async (req, res) => {
  const { kind } = req.params;
  const file = path.join(DATA_DIR, `${kind}.json`);
  const data = await readJson(file, { headers: [], rows: [] });
  res.json(data);
});
app.post('/api/donnees/:kind', async (req, res) => {
  const { kind } = req.params;
  const payload = req.body || { headers: [], rows: [] };
  if (!Array.isArray(payload.headers) || !Array.isArray(payload.rows)) {
    return res.status(400).json({ error: 'Format invalide' });
  }
  const file = path.join(DATA_DIR, `${kind}.json`);
  // Lire l'état précédent pour détecter suppressions
  const before = await readJson(file, { headers: [], rows: [] });
  const beforeCount = Array.isArray(before.rows) ? before.rows.length : 0;
  const afterCount = payload.rows.length;
  const deletedCount = Math.max(0, beforeCount - afterCount);
  await writeJson(file, payload);
  // Journaliser
  if (deletedCount > 0) {
    await addHistoryEntry({ type: 'delete', kind, details: `Suppression de ${deletedCount} ligne(s)`, snapshotBefore: before, snapshotAfter: payload });
  } else {
    await addHistoryEntry({ type: 'save', kind, details: `Enregistrement ${afterCount} ligne(s)`, snapshotBefore: before, snapshotAfter: payload });
  }
  res.json({ ok: true });
});

// Upload CSV/Excel -> JSON
app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier' });
    const workbook = XLSX.readFile(req.file.path);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    // Lire les cellules brutes pour éviter les conversions de types indésirables
    const json = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
    // Normaliser les dates usuelles (JJ/MM/AAAA, JJ-MM-AAAA, AAAA-MM-JJ, AAAA/MM/JJ) vers JJ/MM/AAAA
    const normalizeDateFr = (val) => {
      if (val == null) return '';
      const s = String(val).trim();
      if (!s) return '';
      const norm = s.replace(/[.]/g, '/').replace(/-/g, '/');
      let m = norm.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
      if (m) {
        let [_, d, mo, y] = m;
        if (y.length === 2) y = `20${y}`;
        const dd = String(parseInt(d,10)).padStart(2,'0');
        const mm = String(parseInt(mo,10)).padStart(2,'0');
        return `${dd}/${mm}/${y}`;
      }
      m = norm.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
      if (m) {
        const yyyy = m[1];
        const mm = String(parseInt(m[2],10)).padStart(2,'0');
        const dd = String(parseInt(m[3],10)).padStart(2,'0');
        return `${dd}/${mm}/${yyyy}`;
      }
      return s;
    };
    const headers = json.length ? Object.keys(json[0]) : [];
    function excelSerialToDateStr(n) {
      // Excel date serial: days since 1899-12-31 (with 1900 leap year bug). Use 1899-12-30 for compatibility.
      try {
        const epoch = Date.UTC(1899, 11, 30);
        const ms = epoch + Math.round(n * 86400000);
        const d = new Date(ms);
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        if (!isFinite(yyyy)) return '';
        return `${dd}/${mm}/${yyyy}`;
      } catch { return ''; }
    }
    const rows = json.map((row) => headers.reduce((acc, h) => {
      let v = row[h];
      if (/date/i.test(h)) {
        if (typeof v === 'number' && v > 20000 && v < 60000) {
          v = excelSerialToDateStr(v);
        } else {
          v = normalizeDateFr(v);
        }
      } else if (/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/.test(String(v||''))) {
        v = normalizeDateFr(v);
      }
      acc[h] = v;
      return acc;
    }, {}));
    res.json({ headers, rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Import échoué' });
  }
});

// Profils de mapping import CSV
app.get('/api/import-profiles', async (req, res) => {
  const { kind } = req.query;
  const db = await readJson(PROFILES_FILE, { profiles: [] });
  const list = Array.isArray(db.profiles) ? db.profiles : [];
  const filtered = kind ? list.filter(p => p.kind === kind) : list;
  res.json({ profiles: filtered });
});

app.post('/api/import-profiles', async (req, res) => {
  const { name, kind, mapping, dynamicFields, expectedHeaders, uploadedHeaders } = req.body || {};
  if (!name || !kind || typeof mapping !== 'object') {
    return res.status(400).json({ error: 'name, kind et mapping sont requis' });
  }
  const slugSafe = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const id = `${slugSafe(kind)}:${slugSafe(name)}`;
  const db = await readJson(PROFILES_FILE, { profiles: [] });
  db.profiles = Array.isArray(db.profiles) ? db.profiles : [];
  const existingIdx = db.profiles.findIndex(p => p.id === id);
  const profile = { id, name, kind, mapping, dynamicFields: dynamicFields || [], expectedHeaders: expectedHeaders || [], uploadedHeaders: uploadedHeaders || [] };
  if (existingIdx >= 0) db.profiles[existingIdx] = profile; else db.profiles.push(profile);
  await writeJson(PROFILES_FILE, db);
  res.json({ ok: true, profile });
});

// ===== Historique API =====
app.get('/api/history', async (req, res) => {
  const db = await readHistory();
  res.json({ entries: db.entries });
});

app.delete('/api/history', async (req, res) => {
  await writeHistory({ entries: [] });
  res.json({ ok: true });
});

// Point de log générique (import/export, etc.)
app.post('/api/history/log', async (req, res) => {
  const { type, kind, details, snapshot } = req.body || {};
  if (!type) return res.status(400).json({ error: 'type requis' });
  let snap = snapshot;
  if (!snap && kind) {
    // Charger l'état courant du dataset si non fourni
    const file = path.join(DATA_DIR, `${kind}.json`);
    snap = await readJson(file, { headers: [], rows: [] });
  }
  const e = await addHistoryEntry({ type, kind, details, snapshotAfter: snap });
  res.json({ ok: true, entry: e });
});

// Restauration à partir d'un snapshot d'entrée "delete"
app.post('/api/history/restore', async (req, res) => {
  const { id } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id requis' });
  const db = await readHistory();
  const e = db.entries.find(x => x.id === id);
  if (!e || e.type !== 'delete' || !e.snapshotBefore || !e.kind) {
    return res.status(400).json({ error: 'Entrée non restaurable' });
  }
  const file = path.join(DATA_DIR, `${e.kind}.json`);
  const current = await readJson(file, { headers: [], rows: [] });
  await writeJson(file, e.snapshotBefore);
  await addHistoryEntry({ type: 'restore', kind: e.kind, details: 'Rétablissement de données depuis une suppression', snapshotBefore: current, snapshotAfter: e.snapshotBefore });
  res.json({ ok: true, kind: e.kind, data: e.snapshotBefore });
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`Serveur démarré sur http://localhost:${PORT}`);
});
