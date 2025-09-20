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

3. Démarrer un serveur local:
   npm run dev
   Puis ouvrir: http://localhost:8080

## Structure

- index.html: page d’entrée
- src/app.js: logique UI (barre sup., menu latéral, onglets, chargement de pages)
- src/styles.css: styles globaux (layout, thèmes)
- scripts/gen-pages.mjs: script pour générer toutes les sous-pages
- pages/menu-XX/sub-YY/: pages (index.html), styles (style.css) et scripts (script.js) spécifiques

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

