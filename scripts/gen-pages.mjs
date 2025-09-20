import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = path.resolve(__dirname, '..');
const PAGES_DIR = path.join(ROOT, 'pages');

const NUM_MENUS = 10;
const NUM_SUBS = 10;

const pad2 = (n) => String(n).padStart(2, '0');

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function writeIfMissing(file, content) {
  try {
    await fs.access(file);
    // Exists; do not overwrite
  } catch {
    await fs.writeFile(file, content, 'utf8');
  }
}

function pageHtml(menu, sub) {
  const m = pad2(menu);
  const s = pad2(sub);
  return `<!-- pages/menu-${m}/sub-${s}/index.html -->\n<div class="page-surface">\n  <h1>Menu ${m} — Sous-menu ${s}</h1>\n  <p>Contenu de la page. Éditez ce fichier pour ajouter votre UI.</p>\n  <p class="muted">Ce contenu est injecté dans la zone centrale par src/app.js.</p>\n  <div class="card">\n    <strong>Astuce:</strong> Ajoutez votre logique dans <code>script.js</code> (exportez <code>mount</code> et facultativement <code>unmount</code>).\n  </div>\n</div>\n`;
}

function pageCss(menu, sub) {
  return `/* Style spécifique à Menu ${pad2(menu)} / Sous-menu ${pad2(sub)} */\n.page-surface .card {\n  margin-top: 12px;\n  padding: 12px;\n  border-radius: 10px;\n  border: 1px solid rgba(255,255,255,0.1);\n  background: rgba(255,255,255,0.04);\n}\n`;
}

function pageJs(menu, sub) {
  const m = pad2(menu);
  const s = pad2(sub);
  return `// Script spécifique à Menu ${m} / Sous-menu ${s}\nexport function mount(el, ctx) {\n  // Exemple: ajouter dynamiquement un élément\n  const info = document.createElement('div');\n  info.style.marginTop = '8px';\n  info.style.opacity = '0.9';\n  info.textContent = 'Script page monté (menu ' + ctx.menu + ', sous-menu ' + ctx.sub + ').';\n  el.appendChild(info);\n}\n\nexport function unmount() {\n  // Nettoyage si nécessaire\n}\n`;
}

async function main() {
  console.log('Génération des pages…');
  await ensureDir(PAGES_DIR);

  for (let i = 1; i <= NUM_MENUS; i++) {
    const m = pad2(i);
    const menuDir = path.join(PAGES_DIR, `menu-${m}`);
    await ensureDir(menuDir);

    for (let j = 1; j <= NUM_SUBS; j++) {
      const s = pad2(j);
      const subDir = path.join(menuDir, `sub-${s}`);
      await ensureDir(subDir);

      await writeIfMissing(
        path.join(subDir, 'index.html'),
        pageHtml(i, j),
      );
      await writeIfMissing(
        path.join(subDir, 'style.css'),
        pageCss(i, j),
      );
      await writeIfMissing(
        path.join(subDir, 'script.js'),
        pageJs(i, j),
      );
      process.stdout.write(`.`);
    }
  }
  console.log('\nTerminé. Vous pouvez lancer: npm run dev');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
