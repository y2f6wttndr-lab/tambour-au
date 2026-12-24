# Phase 0 — inventaire classé de la référence

**Référence :** `ESSAI-` branche `main`, commit `c054e6a1c1bdc4419f8f45d66a6e67fcfb5d166e`.  
**Date :** 25 décembre 2026.  
**Périmètre :** audit et essais de faisabilité ; aucune transposition massive.

## 1. Extraction contrôlée

La copie `reference/` a été produite avec `git archive` au commit de référence,
selon la liste du brief. Elle contient **103 fichiers, 15 175 lignes et
1 120 964 octets**, sans image, CSS, LinkKit ni Mixfader. Les 103 empreintes
SHA-256 sont dans `reference-manifest.sha256`.

L'inventaire complet, fichier par fichier, est dans
[`audit-fichiers.csv`](audit-fichiers.csv). Il est régénérable par :

```sh
node harness/audit-reference.js > docs/phase0/audit-fichiers.csv
```

La classification est une décision de portage, pas une mesure automatique :

- **Porter** : algorithme ou table conservé presque à l'identique, transposé en C++ ;
- **Réécrire** : logique conservée mais architecture à refaire (temps réel, hôte, état, interface retirée) ;
- **Ignorer** : hors v1, fragment d'assemblage ou doublon de la référence.

| Décision | Fichiers | Lignes | Octets |
|---|---:|---:|---:|
| Réécrire | 46 | 7 712 | 558 054 |
| Porter | 7 | 520 | 46 888 |
| Ignorer | 50 | 6 943 | 516 022 |
| **Total** | **103** | **15 175** | **1 120 964** |

Environ **46 % des lignes** sont hors du périmètre v1 (DJ, échantillons, boucles,
interface, aperçus, générateurs aléatoires/Smart, enregistreur, fragments de
construction). Les 53 fichiers classés Porter ou Réécrire totalisent 8 232 lignes,
mais ces lignes ne sont pas un volume de code C++ à produire : `worklet.js` est
un fichier assemblé, et une grande partie du travail consiste précisément à
retirer le couplage à l'interface et à Web Audio.

### Ce qui est écarté dès maintenant

| Élément | Décision | Pourquoi |
|---|---|---|
| `moteur/aleatoire.js`, `moteur/anti-repetition.js`, `sources/moteur/13-aleatoire.js` | Ignorer en v1 | Génération aléatoire / Smart reportée par le brief. Le hasard interne au DSP reste porté avec une graine. |
| `module-echantillons.js`, `23-sources-echantillons.js`, `25-boucles.js`, `31-enregistreur-echantillons.js` | Ignorer en v1 | Module échantillons reporté en v1.1. |
| `26-module-dj.js`, `27-plan-dj.js`, `24-sources-platine.js`, `28-effets-dj.js` | Ignorer | Platines, timecode, DJ, Mixfader : hors AUv3. |
| `13a-disque-magique.js`, `13b-restauration-vinyle.js` | Ignorer | Explicitement nommés par le brief. |
| `interface/` (hors automation, params, MIDI et tables) | Ignorer | L'interface graphique n'est pas dans la v1. |
| `sources/worklet/*.js` | Ignorer comme cible | Fragments de fabrication de `moteur/engine/worklet.js`. Une seule référence fait foi : le worklet assemblé, pour ne pas compter deux fois les mêmes moteurs. |
| `04a-regulateur.js`, `tb-sonde`, analyse VU | Ignorer / ne pas porter | Adaptation de charge du navigateur ou affichage. La mesure de performance sera refaite pour l'AU. |

Les presets et tables utiles d'interface sont conservés : `presets-fx.js` et
`presets-demasquage.js` sont classés Porter (données), `params.js` décrit les
plages et courbes à reprendre dans le modèle de paramètres.

## 2. Constats structurants

### 2.1 Le worklet est la référence, mais pas une bibliothèque

`moteur/engine/worklet.js` est un fichier fabriqué de 2 122 lignes. Il contient
quatre instruments intégrés (`voix`, `animal`, `nappe`, `fm`) et quatre modules
sérialisés (`acid`, `bassline`, `tts`, `acoustique`), soit les huit moteurs de
synthèse de la v1. Les fragments `sources/worklet/` ne sont que leurs sources
d'assemblage.

Les huit processeurs enregistrés sont :

| Processeur | Rôle | v1 |
|---|---|---|
| `tb-synth` | Synthés et moteurs de modules | Oui |
| `tb-dyn` | Compresseur / limiteur | Oui |
| `tb-ins` | Insert de piste : EQ, filtre, grain, drive, compresseur | Oui |
| `tb-pfx` | 18 emplacements d'effets de jeu | Oui |
| `tb-mst` | Mastering | Oui |
| `tb-deck` | Platine DJ / vinyle | Non |
| `tb-rec` | Enregistreur d'échantillons | Non |
| `tb-sonde` | Mesure de charge du fil audio, sans effet sur le son | Non |

Le processeur `tb-synth` contient un `Track` par source et jusqu'à huit `Voice`.
Le rendu d'une voix passe par un socle commun : ADSR, filtre d'état variable,
LFO, matrice de modulation, gestion de la polyphonie, puis un niveleur calculé
par blocs de 128 échantillons. Ce dernier point est le seul endroit où la
taille de bloc de l'hôte change le résultat : il faut décider entre gain du
bloc suivant et 128 échantillons de latence déclarée (mesure A/B en phase 1).

### 2.2 La logique sonore sort du worklet

Le séquenceur et la plupart des décisions de déclenchement vivent dans
`sources/moteur/`, aujourd'hui dans le fil principal par un
`setInterval(25 ms)` avec 160–260 ms d'avance. La batterie est pré-calculée par
un Worker à partir de `moteur/batterie.js`, avec un cache borné (160 tampons et
40 Mio dans le code actuel), puis relue comme `AudioBuffer`.

L'automation n'est pas dans le séquenceur : elle est dans
`interface/automation.js` (438 lignes), branchée par `setAutoHook`. Elle range
des courbes de 256 points pour 64 pas (4 points par pas), dans les pas
eux-mêmes et dans les couches. Une courbe peut viser :

- les réglages de synthé (programmés à l'avance dans chaque pas) ;
- les batteries (verrou dans le coup : algorithme, mode et réglages) ;
- les macro-contrôles et effets de jeu ;
- le son direct, les sourdines et solos.

La v1 n'ayant pas de fil principal d'interface pour déclencher ces effets, tout
ce qui change le son pendant la lecture doit être ramené dans le moteur ou
préparé comme commande datée. C'est le principal risque de la phase 4.

### 2.3 Le graphe

`sources/moteur-audio/26-plan-standard.js` décrit le graphe v1 de référence :
**35 nœuds et 52 liens**. Il contient les 8 tranches, les bus batterie/FX, les
envois BBD/réverbe, `fx.jeu` (`tb-pfx`), la chaîne master et le VU final. Les
signaux DJ et échantillons n'en font pas partie.

Quelques briques ne portent pas de DSP : elles enveloppent des nœuds Web Audio
natifs. Les remplacements à concevoir sont :

| Nœud Web Audio | Usage constaté | Enjeu principal |
|---|---|---|
| `GainNode` | Niveaux, envois, retours, master | Lissage 12 ms et ordre de sommation |
| `StereoPannerNode` | Pan des tranches et sources | Loi de panoramique |
| `BiquadFilterNode` | Filtres de tranche, BBD, démasonnage, insert | **Q en dB** pour passe-bas/passe-haut ; formules Web Audio |
| `WaveShaperNode` | Drive et BBD | Suréchantillonnage `2x` dépendant du navigateur ; viser l'écoute |
| `DelayNode` | BBD, pré-retard de réverb | Lecture d'échantillons fractionnaire, temps lissé |
| `ConvolverNode` | Réverbe à IR aléatoire, jusqu'à 5,5 s | Normalisation par défaut, convolution partitionnée |
| `OscillatorNode` | LFO de la BBD | Forme, phase, vitesse |

Le démasonnage (`sources/moteur/30-demarquage.js`) ajoute des cloches EQ par
bande et par piste **après le panoramique**, ainsi qu'une cloche manuelle. Un
analyseur par piste mesure toutes les 100 ms sur le fil principal. En v1, il
faudra définir où cette analyse s'exécute et prouver que le résultat reste
identique avec seulement des blocs de rendu audio.

### 2.4 Paramètres, état et hôte

`interface/params.js` porte les plages, types, valeurs et formatage des
réglages. Le brief fixe l'arbre AU à `piste × 1000 + index`, avec par piste
les réglages communs et 8 macros contextuelles. Tous les autres réglages sont
dans `fullState`, qui contient le JSON `tambour5`. Le format actuel est produit
par `sources/moteur/24-sauvegarde.js` (`format:'tambour5', version:1`).

Le temps musical est aujourd'hui entretenu par `sources/moteur/11-transport.js`
à partir de `ctx.currentTime` et d'un timer. En AUv3, `musicalContextBlock` et
`transportStateBlock` fourniront tempo, position et état. L'équivalence entre
ces deux sources d'horloge, y compris boucles, sauts et changements de tempo,
est à démontrer en phase 4.

## 3. Ce que la phase 0 ne prétend pas avoir fait

- Elle n'a pas transposé les 8 moteurs, les 17 batteries ni les effets.
- Elle n'a pas mesuré le Web Audio de référence sur iPad : le harnais Node
  couvre les blocs déterministes `fm` et `fold` ; les nœuds natifs et le mix
  complet demandent encore une capture Safari/iPad (phase 1).
- Elle n'a pas exécuté de build iOS : le projet d'essai A est préparé pour
  GitHub Actions ; la signature Sideloadly et AUM dépendent de l'utilisateur.
- Les chiffres de l'essai B sont des mesures d'un sous-ensemble strictement
  limité (`fm` par défaut, batterie `fold` piste 1), pas une projection d'un
  moteur complet.
