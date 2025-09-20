# WebApp avec barre supérieure, menu latéral et onglets

Cette application fournit un squelette minimal avec:
- Barre supérieure fixe
- Menu latéral gauche (10 boutons de menu)
- Pour chaque menu sélectionné: 10 onglets de sous-menus en haut de la zone de contenu
- Chargement dynamique du contenu des sous-pages
- Support optionnel de style (style.css) et script (script.js) propres à chaque sous-page

## Lancer le projet

1. Installer les dépendances:
   npm install

2. Générer les 100 sous-pages (10 menus × 10 sous-menus):
   npm run gen

3. Démarrer un serveur local (Express):
  npm run dev
  Puis ouvrir: http://localhost:8080 (ou le port défini)

  Si le port 8080 est déjà utilisé, vous pouvez choisir un autre port:
  PORT=5173 npm run dev

## Structure

- index.html: page d’entrée
- src/app.js: logique UI (barre sup., menu latéral, onglets, chargement de pages)
- src/styles.css: styles globaux (layout, thèmes)
- scripts/gen-pages.mjs: script pour générer toutes les sous-pages
- pages/menu-XX/sub-YY/: pages (index.html), styles (style.css) et scripts (script.js) spécifiques

## Menu 10 — Paramètres

- Onglet 1: « Informations Établissement »
  - Formulaire pour nom, adresse, CP, ville, téléphone, email, description
  - Sauvegarde côté serveur via POST /api/etablissement (JSON)
  - Chargement initial via GET /api/etablissement

- Onglet 2: « Horaires Établissement »
  - Sélection des jours d'ouverture (cases à cocher)
  - Gestion de créneaux horaires (ajout/suppression de lignes heure début/fin)
  - Sauvegarde via POST /api/horaires (JSON)
  - Chargement via GET /api/horaires

Les données sont stockées en JSON dans le dossier data/:
- data/etablissement.json
- data/horaires.json

Note: le dossier data/ est ignoré par git.

- Onglet 10: « Données »
  - Sélecteur du jeu de données à afficher
  - Jeux fournis: « Élèves » (liste fictive) et « Référentiel de compétences » (extraits)
  - Affichage en tableau avec en-têtes adaptés
  - **Nouvelles fonctionnalités avancées:**
    - **Tri par colonnes**: Cliquez sur les en-têtes pour trier (↑/↓)
    - **Export CSV**: Bouton "Exporter CSV" pour télécharger les données filtrées
    - **Édition inline**: Cliquez dans une cellule pour modifier la valeur
    - **Ajout/Suppression de lignes**: "Ajouter ligne" et bouton "Supprimer" par ligne
    - **Recherche et pagination**: Conservées et améliorées

## Ajouter du contenu spécifique à une page

- Éditez pages/menu-01/sub-03/index.html pour changer le contenu.
- Ajoutez des styles dans pages/menu-01/sub-03/style.css.
- Ajoutez du code JS dans pages/menu-01/sub-03/script.js:
  - Exportez une fonction optionnelle mount(el, ctx) qui sera appelée à l’affichage.
  - Exportez une fonction optionnelle unmount() pour nettoyer avant de quitter la page.

Exemple dans script.js:
export function mount(el, ctx) {
  console.log('Mount page', ctx);
  // Votre code ici
}
export function unmount() {
  // Nettoyage si nécessaire
}

## Remarques

- Le chargeur tente de charger index.html, style.css et script.js de chaque sous-page. Si un fichier n’existe pas, il est ignoré.
- Le contenu des pages est injecté dans la zone centrale. Les script inline présents dans index.html ne sont pas exécutés. Utilisez plutôt script.js (module ES) et exportez mount/unmount.
- Les styles par page sont chargés via une balise <link> ajoutée dynamiquement.

## API

Base: même origine que l'app (ex: http://localhost:8080)

- GET /api/etablissement → { nom, adresse, cp, ville, telephone, email, description }
- POST /api/etablissement → body JSON idem, retourne { ok: true }

- GET /api/horaires → { jours: string[], slots: { debut: string, fin: string }[] }
- POST /api/horaires → body JSON idem, retourne { ok: true }

Sécurité: ce serveur est un exemple local pour développement (pas d'authentification).

