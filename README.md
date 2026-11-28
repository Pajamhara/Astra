# ✦ Astra

Tracker de finances personnelles : saisis tes revenus et tes dépenses, Astra génère un **diagramme de Sankey** de ton mois (`Salaire Net` → catégories de dépenses → `Épargne`). Tout reste **en local** sur ton PC.

Même famille visuelle que Constellation (fond très sombre teinté, une seule couleur d'accent), déclinée en vert émeraude pour distinguer les applications.

## Fonctionnalités

- **Tableau de bord** : Sankey du mois avec infobulles (total, part du revenu, nombre de transactions, top 3 des dépenses, budget dépassé).
- **Transactions** : date, montant, catégorie, description — ajout, modification, suppression.
- **Catégories & budgets** : 🏠 Logement, 🚗 Transport, 🎮 Loisirs, 🍔 Restaurants, 🛒 Courses, 💻 Informatique, plus les tiennes. Plafond mensuel facultatif par catégorie.
- **Statistiques** : dépenses par mois, par année, catégories les plus coûteuses, évolution du patrimoine, revenus.
- **Objectifs d'épargne** : suivi des achats à financer, estimation de la date d'atteinte selon ton rythme d'épargne.
- **Recherche** d'une opération (description, catégorie, date, montant).
- **Sauvegarder / Restaurer** la base en un clic.
- **Arrière-plan** : fermer la fenêtre réduit Astra dans la zone de notification (icônes cachées). Clic sur l'icône pour rouvrir, clic droit pour quitter ou désactiver ce comportement.
- **Mises à jour automatiques** via GitHub Releases (vérifiées au démarrage puis toutes les 6 heures).

## Installation (développement)

Prérequis : [Node.js 20+](https://nodejs.org).

```bash
git clone https://github.com/Pajamhara/astra.git
cd astra
npm install
npm start
```

## Données

Stockées dans `%APPDATA%/Astra/` :

| Fichier | Contenu |
|---|---|
| `astra.db` (SQLite) | transactions, catégories, budgets, objectifs |
| `config.json` | `theme`, `currency`, `windowWidth`, `windowHeight`, `initialBalance`, `closeToTray` |

Exemple de `config.json` :

```json
{ "theme": "dark", "currency": "EUR", "windowWidth": 1280, "windowHeight": 800, "initialBalance": 0, "closeToTray": true }
```

## Construire les installeurs en local

```bash
npm run dist     # Windows : génère dist/Astra-x.y.z-win-x64.exe
```

Les autres plateformes se construisent sur leur propre système (voir ci-dessous) ; le plus simple est de laisser GitHub le faire à la publication d'une release.

## Fichiers générés à chaque release

Le workflow construit Windows, macOS et Linux en parallèle (environ 10 à 15 minutes) :

| Système | Fichiers |
|---|---|
| Windows | `.exe` (installeur NSIS : x64, x86/ia32, arm64) et `.msi` (x64, x86) |
| macOS | `.dmg` et `.zip` (Intel x64 et Apple Silicon arm64) |
| Linux | `.AppImage`, `.deb`, `.rpm` et `.tar.gz` (x64 et arm64) |

Fichiers annexes, à ne pas supprimer :

- `*.blockmap` : carte des blocs de chaque installeur, qui permet des mises à jour **différentielles** (seules les parties modifiées sont téléchargées).
- `latest.yml`, `latest-mac.yml`, `latest-linux.yml` : indiquent aux applications installées quelle est la dernière version.

Notes :

- **macOS** : l'application n'est pas signée (il faudrait un compte Apple Developer payant). Au premier lancement : clic droit, Ouvrir ; si macOS affiche « endommagée », exécuter `xattr -cr /Applications/Astra.app`. Les mises à jour automatiques n'y sont pas possibles : Astra ouvre alors la page de téléchargement de la release.
- **Windows** : les `.msi` ne gèrent pas les mises à jour automatiques (utiliser le `.exe` pour cela). L'exécutable n'est pas signé : SmartScreen peut afficher un avertissement.
- **Linux** : la fermeture en arrière-plan est désactivée par défaut (la zone de notification n'existe pas sur tous les bureaux) ; elle s'active depuis le menu de l'icône.

## Publier une version (et activer les mises à jour)

Rien à modifier dans `package.json` : **la version est déduite du tag** par le workflow.

1. Pousse ton code sur GitHub (dépôt **public** pour les mises à jour sans jeton).
2. Crée un tag `vX.Y.Z`, soit en ligne de commande :

   ```bash
   git tag v1.0.1
   git push origin v1.0.1
   ```

   soit en créant une release depuis l'interface GitHub (« Draft a new release » → nouveau tag `v1.0.1`).
3. Le workflow `.github/workflows/release.yml` (onglet **Actions**) construit les installeurs de chaque système et les ajoute à la release avec les fichiers `latest*.yml`, indispensables aux mises à jour.

Le propriétaire et le nom du dépôt sont aussi fournis automatiquement par le workflow.

Au démarrage, Astra interroge GitHub et compare sa version à la dernière publiée. Si une version plus récente existe, elle propose de la télécharger (barre de progression), puis de redémarrer pour l'installer. Hors ligne, l'échec est silencieux. Un clic sur la version en bas à gauche lance une vérification manuelle.

> La recherche de mise à jour n'est active que dans l'application installée, pas avec `npm start`.
> Le dépôt doit être **public** pour que les mises à jour fonctionnent sans jeton.

## Personnaliser les couleurs

Toute la palette est dans `src/renderer/styles/theme.css` (variables CSS, thèmes sombre et clair). Les couleurs des catégories par défaut sont dans `src/main/db.js`. L'épargne est en or (`--savings`) pour la distinguer du vert d'accent.

## Structure

```
src/
├── main/
│   ├── main.js        # fenêtre, API IPC, sauvegarde/restauration
│   ├── db.js          # SQLite + migrations + requêtes
│   ├── config.js      # config.json
│   ├── updater.js     # mises à jour GitHub
│   └── preload.js     # pont sécurisé vers le renderer
└── renderer/
    ├── index.html, app.js
    ├── styles/        # theme.css (palette), app.css
    ├── lib/           # util.js, charts.js, transactionForm.js
    └── views/         # sankey, transactions, monthly, yearly, topCategories,
                       # netWorth, income, stats, goals, search, categories
```

## Licence

MIT
