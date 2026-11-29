# ◭ Atlas

Inventaire numérique personnel de ton **matériel informatique**, au fil des années : machines, composants, historique des configurations, journal d'upgrades et prix (par composant, par machine et global). Tout reste **en local** sur ton PC.

Même famille visuelle que Constellation et Astra (fond très sombre teinté, une seule couleur d'accent), déclinée en **violet**. L'or met en valeur les prix.

## Fonctionnalités (v1)

- **Machines** : PC fixe, portable, serveur, console… Chaque fiche affiche la configuration actuelle, son coût, le total investi et l'âge.
- **Historique des configurations** : choisis une date pour voir exactement ce qu'il y avait dans la machine ce jour-là, et parcours la chronologie de chaque ajout / retrait avec le coût de la configuration après chaque changement.
- **Changer un composant** : remplacer, ajouter ou retirer en une fenêtre. Atlas met à jour l'historique et écrit **automatiquement dans le journal** (« RTX 3060 → RTX 4070 »). L'ancien composant peut être gardé en stock, vendu (avec prix de revente), déclaré hors service ou donné. Un composant en stock peut être réinstallé dans une autre machine.
- **Journal** : upgrades, réparations, entretien, réinstallations… avec un coût facultatif.
- **Inventaire** : tout le matériel avec recherche (nom, marque, modèle, n° de série, vendeur, prix), filtres par catégorie et statut, **export CSV** (compatible Excel).
- **Prix** : par composant, par machine (configuration actuelle et total investi), global (total investi, parc actuel, coût net après revente).
- **Garanties** : date de fin de garantie par matériel, alerte sur le tableau de bord pour les 90 prochains jours.
- **Statistiques** : achats par année, par catégorie, valeur du parc dans le temps, investissement par machine.
- **Sauvegarder / Restaurer** la base en un clic.
- **Arrière-plan** : fermer la fenêtre réduit Atlas dans la zone de notification (clic droit pour quitter ou désactiver).
- **Mises à jour automatiques** via GitHub Releases (au démarrage puis toutes les 6 heures).

## Comment l'utiliser

1. Crée une **machine** (« PC Gamer », mise en service le 10/03/2021).
2. Ajoute-lui ses composants d'origine : *Machines → ta machine → Ajouter du matériel* (date d'achat, prix, vendeur, garantie).
3. Quand tu fais évoluer ton PC : **🔄 Changer un composant**. L'historique et le journal se remplissent tout seuls.
4. Les composants achetés avant Atlas ? Saisis-les avec leur vraie date d'achat : l'historique se reconstitue.

## Installation (développement)

Prérequis : [Node.js 22+](https://nodejs.org).

```bash
npm install
npm start
```

## Données

Stockées dans `%APPDATA%/Atlas/` :

| Fichier | Contenu |
|---|---|
| `atlas.db` (SQLite) | machines, matériel, historique d'installation, journal, catégories |
| `config.json` | `theme`, `currency`, `windowWidth`, `windowHeight`, `closeToTray` |

Le modèle : un **matériel** (`items`) est installé dans une **machine** pendant une période (`assignments` : date de début, date de fin). La configuration à une date donnée se déduit de ces périodes ; le **journal** (`events`) est tenu à jour par « Changer un composant » ou saisi à la main.

## Publier une version

Rien à modifier dans `package.json` : **la version est déduite du tag**.

```bash
git tag v1.0.0
git push origin v1.0.0
```

(ou crée une release depuis l'interface GitHub). Le workflow `.github/workflows/release.yml` construit Windows, macOS et Linux en parallèle et ajoute les fichiers à la release.

| Système | Fichiers |
|---|---|
| Windows | `.exe` (installeur, x64) et `.msi` (x64) |
| macOS | `.dmg` (Intel x64 et Apple Silicon arm64) |
| Linux | `.AppImage`, `.deb` et `.rpm` (x64) |

Les `*.blockmap` permettent des mises à jour différentielles et les `latest*.yml` indiquent la dernière version : ne pas les supprimer.

- **macOS** : application non signée. Premier lancement : clic droit, Ouvrir ; si macOS affiche « endommagée » : `xattr -cr /Applications/Atlas.app`. Pas de mise à jour automatique : Atlas ouvre la page de la release.
- **Windows** : les `.msi` ne gèrent pas les mises à jour automatiques ; l'exécutable n'est pas signé (avertissement SmartScreen possible).
- **Linux** : la fermeture en arrière-plan est désactivée par défaut.

## Personnaliser les couleurs

Toute la palette est dans `src/renderer/styles/theme.css` (sombre et clair). Les catégories par défaut sont dans `src/main/db.js`.

## Idées pour la suite

Factures et photos jointes, import CSV, valeur de revente estimée, étiquettes / QR codes, licences logiciels, scores de benchmarks, consommation électrique, suivi des câbles et périphériques par poste, rappel d'entretien (nettoyage, pâte thermique).

## Licence

MIT
