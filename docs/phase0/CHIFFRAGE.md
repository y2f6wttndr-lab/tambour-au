# Phase 0 — chiffrage détaillé proposé

**Chiffrage préliminaire établi en phase 0, avant le portage du moteur.**
Unité : jour-ingénieur (8 h), un développeur senior à temps plein.

## Hypothèses

- Périmètre v1 du brief : 8 pistes, 8 moteurs, batterie, inserts, BBD/réverbe,
  effets de jeu, mastering, séquenceur, 64 mémoires, MIDI, état, sans interface
  graphique ; échantillons, sorties séparées, DJ, micro et générateurs reportés.
- La référence JS reste disponible et les écarts connus sont testables par le
  harnais. Les tests d’écoute et les essais sur iPad sont faits sans attente
  administrative.
- Ne sont pas compris : phase 7, examen juridique, frais Apple, publication sur
  l’App Store, refonte éventuelle après écoute, développement d’une
  bibliothèque de motifs ou d’un module échantillons.
- Les fourchettes basses supposent que les algorithmes se transposent sans
  surprise ; les hautes incluent le débogage des équivalences Web Audio, de la
  synchro et les cycles de correction après test.

## Par phase

| Phase | Lots | Bas (j) | Haut (j) |
|---|---|---:|---:|
| **0 — Évaluation** | Audit et extraction ; harnais des deux essais ; chaîne CI/Sideloadly/AUM ; portage strictement limité `fm` + batterie ; mesures et rapport | 4 | 6 |
| **1 — Dépôt et références** | Harnais étendu (synthés, 17 batteries, effets seuls, mix) ; kit de capture Safari/iPad et collecte ; comparateur, tolérances, golden, CI | 6 | 9 |
| **2 — Sources sonores** | Socle ADSR/filtres/LFO/voix/lissage/RNG ; 17 algorithmes batterie, cache et publication ; huit synthés de `fm` à `tts` | 20 | 30 |
| **3 — Graphe et effets** | Remplaçants gain/pan/Biquad/WaveShaper/Delay/Convolver ; tranches, inserts, dynamique, BBD, réverbe, `tb-pfx`, master, démasquage ; mix de référence | 16 | 24 |
| **4 — Séquenceur et synchro** | Horloge hôte et transport ; lecture, lancement, couches, arpège, tonalité ; extraction et intégration de l’automation ; tests d’événements et de dérive | 19 | 28 |
| **5 — Enveloppe AUv3** | `aumu` sans vue ; paramètres stables et MIDI ; `fullState`/migration ; presets d’usine ; conteneur et IPA | 8 | 12 |
| **6 — Validation et optimisation** | `auval`, quatre hôtes, endurance et mémoire ; allocations/verrous ; profils et optimisations seulement après mesure ; rapport final | 8 | 14 |
| **Total phases 0–6** |  | **81** | **123** |

Le plan de départ donnait 71–110 jours. L’audit conduit à relever la borne
haute de 13 jours : la phase 4 reste très couplée à l’interface et l’automation
devra être extraite avant d’être testée, tandis que la phase 3 comprend la
convolution et plusieurs nœuds natifs à équivalences non triviales. La borne
basse augmente aussi de 10 jours, surtout par le socle commun et le cache
batterie de la phase 2. Ce chiffrage reste un ordre de grandeur, pas un
engagement calendaire.

## Lecture et marges

- **Chemin le plus risqué : phase 4 (19–28 j).** L’automation n’est pas dans le
  séquenceur mais dans l’interface, avec des règles différentes pour les
  synthés, les batteries, les couches et les effets. La porter avant d’avoir un
  moteur et un graphe stables multiplierait les retouches.
- **Chemin le plus lourd en volume : phase 2 (20–30 j).** Elle contient huit
  moteurs et dix-sept batteries, mais avec peu d’inconnues de conception.
- **Risque sonore principal : phase 3 (16–24 j).** Les tolérances par bandes
  et l’écoute ne remplacent pas une égalité numérique pour le DSP déterministe.
- **Optimisation après mesures.** Si la cible de 30 % n’est pas atteinte, il
  faut prévoir un lot d’optimisation distinct (vDSP/NEON, voix inactives,
  cache). Il n’est pas inclus dans la fourchette faute de mesure sur la cible
  iPad 7 (une mesure iPad 8 existe).
- **Dépendances externes.** Compte Apple, GitHub, iPad, retour d’écoute et
  examen de licence ne sont pas des jours-ingénieur. Un refus ou un retard sur
  la licence n’empêche pas les essais privés mais bloque une diffusion.

## Ce qui ferait changer ce chiffrage

1. Échec de l’essai A dans AUM ou obligation de revoir la chaîne de signature.
2. Mesure iPad supérieure à la cible après l’essai B, imposant une optimisation
   précoce.
3. Découverte, en phase 1, que les nœuds Web Audio natifs ne peuvent pas être
   approchés à la tolérance retenue par le remplaçant portable.
4. Ajout en v1 d’un élément reporté (échantillons, sorties séparées,
   interface).

La fourchette est reprise dans le rapport final de phase 0. La réserve iPad 7
et l’absence de mesure sur le moteur complet laissent une incertitude sur le
lot d’optimisation, qui ne fait pas partie de la fourchette.
