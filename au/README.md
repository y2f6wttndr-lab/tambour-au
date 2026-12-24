# Essai A — AUv3 minimale « Sinus d’essai »

Cet essai ne contient volontairement pas le moteur TAMBOUR. Il vérifie seulement
la chaîne : projet Xcode généré, compilation macOS en CI, extension AUv3
embarquée, IPA non signé, signature Sideloadly, découverte et rendu dans AUM.

## Ce qui est construit

- `TambourAU` : application conteneur SwiftUI minimale pour iOS 15 et plus.
  Elle affiche les consignes et le bouton de benchmark de l’essai B.
- `TambourAUExtension` : extension de type `aumu` sans vue, en Objective-C++.
  Elle enregistre un instrument `TMBR` / `tsin`, nom d’hôte
  `TAMBOUR AU: Sinus d’essai`, avec zéro entrée et deux sorties.
- Le bloc de rendu écrit un sinus continu à 440 Hz, d’amplitude 0,1 (−20 dBFS),
  respectivement sur les deux canaux. Il ne dépend pas du MIDI. Baisse le
  volume de l’hôte avant de charger l’instrument.
- Les réglages communs et le benchmark sont hors du fil audio.

Le projet Xcode n’est pas versionné : il est généré par XcodeGen depuis
[`project.yml`](../project.yml). Le workflow
[`phase0-ci.yml`](../.github/workflows/phase0-ci.yml) s’en charge sur
`macos-15-intel` et publie l’IPA en artéfact.

**État du 25 décembre 2026 :** le workflow
[51677497304](https://github.com/y2f6wttndr-lab/tambour-au/actions/runs/51677497304)
est vert (Linux et macOS), test fumée stéréo compris. L’IPA non signé a été téléchargé dans
`AUv3/dist/TambourAU-phase0-essai-A-unsigned.ipa`. Le porteur du projet a
confirmé l’installation Sideloadly, la présence de l’instrument dans AUM et la
sortie stéréo du sinus. Le runner macOS est `macos-15-intel` (Xcode 16.4).

## Mode opératoire (reproductibilité)

1. Pousser le dépôt sur GitHub (`main`). Le workflow « Phase 0 — cœur portable
   et essai A » démarre sur un push ou manuellement.
2. Vérifier que les deux travaux sont verts : `linux-core` et `ios-sine`.
3. Dans le résumé du workflow, télécharger l’artéfact
   **TambourAU-phase0-essai-A-unsigned**. Le fichier se termine par `.ipa`.
4. Ouvrir Sideloadly, brancher l’iPad, déposer l’IPA, choisir son compte Apple
   (compte gratuit accepté), puis lancer l’installation.
5. Ouvrir une première fois l’application **TAMBOUR AU · essai** sur l’iPad.
6. Ouvrir AUM, chercher un instrument et vérifier la présence de
   **TAMBOUR AU: Sinus d’essai**. Baisse d’abord le volume de sortie.
7. Répondre notamment :
   - le workflow et l’installation Sideloadly ont-ils abouti ?
   - l’instrument apparaît-il dans AUM, avec 0 entrée et 2 sorties ?
   - le sinus 440 Hz est-il audible et continu ?
   - quel iPad (modèle `iPad7,11` ou `iPad7,12` pour un iPad 7) et quelle
     version d’iOS ?
   - une capture d’écran d’AUM si possible.
8. Ouvrir ensuite l’application, appuyer sur **Lancer le benchmark CPU**,
   attendre le résultat, appuyer sur **Copier le résultat**, puis renvoyer le
   texte. Il contient le modèle matériel, l’iOS et les mesures de l’essai B.

Un compte Apple gratuit signe pour 7 jours ; l’application et son extension
consomment chacune un identifiant d’application. Aucun identifiant Apple, mot
de passe ou jeton ne doit être mis dans le dépôt.

## Ce que l’essai A valide — et ce qu’il ne valide pas

Il valide le chemin de compilation, l’embarquement d’une extension, la
découverte AUv3 et un rendu audio minimal. Il ne valide ni les bus, ni le
MIDI, ni les paramètres, ni l’état, ni la charge, ni le son de TAMBOUR.

## En cas d’échec

Envoyer le nom du travail en échec et les trente dernières lignes du journal
`xcodebuild` (ou le message de Sideloadly). Pour un plugin absent d’AUM,
préciser si l’application conteneur a été ouverte au moins une fois après
l’installation et si AUM a été relancé.
