# TAMBOUR → AUv3

Dépôt de travail du portage natif de **TAMBOUR** en instrument AUv3 pour iPad.

> **Phase 0 en cours.** Ce dépôt ne contient pas encore le moteur portable
> complet. Il contient l'audit, les références audio et les deux essais de
> faisabilité demandés par le brief.

## Référence

- Brief : `../TAMBOUR-AUv3-brief-portage.md`
- Source : dépôt `ESSAI-`, branche `main`, commit `c054e6a`
- `reference/` : copie figée, en lecture seule, de 103 fichiers JavaScript
  extraits à ce commit. Elle n'est pas chargée à l'exécution par l'AUv3.

## Organisation

| Dossier | Rôle |
|---|---|
| `reference/` | Copie figée du JS de référence |
| `harness/` | Harnais Node de rendu et de comparaison |
| `golden/` | Signaux de référence générés par le harnais |
| `core/` | Cœur C++17 portable (socle de l'essai B en phase 0) |
| `au/` | Essai A : application conteneur et extension AUv3 sinus |
| `docs/phase0/` | Audit, décisions et rapport de phase 0 |
| `.github/workflows/` | Compilation Linux du cœur et essai A macOS |

## Licence

Le portage est un travail dérivé de TAMBOUR, distribué sous GPL-3.0.
Voir `LICENSE` et `CREDITS.md`. Aucune relicenciation ni publication sur
l'App Store n'est décidée à ce stade.

## État

La phase 0 est en cours : la compilation CI Linux et macOS est verte et l’IPA
non signé est produit. La validation Sideloadly/AUM et les mesures iPad restent
à acquérir. Sont déjà présents :

- l’audit classé des 103 fichiers et la matrice des dépendances ;
- le harnais Node, les signaux de référence `fm` et batterie `fold`, tous deux
  déterministes avec la même graine ;
- le portage C++17 strictement limité à ces deux essais, avec comparaison
  automatique aux signaux JS ;
- l’essai A (application conteneur, extension AUv3 sinus Objective-C++, projet
  XcodeGen et workflow macOS) ;
- un benchmark C++ appelable depuis l’application hôte.

Les résultats de compilation CI et les mesures iPad restent à acquérir avant
le rapport final. Voir [`docs/phase0/RAPPORT.md`](docs/phase0/RAPPORT.md) et
[`au/README.md`](au/README.md) pour le mode opératoire.
