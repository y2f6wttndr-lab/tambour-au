# TAMBOUR → AUv3 — rapport de phase 0

**État : PHASE 0 CLÔTURÉE — les essais A et B réussissent. Le porteur du
projet confirme que l’instrument sort en stéréo dans AUM. Réserve explicite :
les mesures de charge portent sur un iPad 8 (`iPad11,6`), pas sur l’iPad 7
cible. Aucun portage en masse n’a été commencé.**

Référence : commit `c054e6a1c1bdc4419f8f45d66a6e67fcfb5d166e`.  
Date de ce relevé : 25 décembre 2026.

## 1. Fait et preuves acquises

### 1.1 Audit

- Les 103 fichiers du brief sont extraits au commit exact et gelés dans
  `reference/`, avec leurs 103 empreintes SHA-256.
- Chaque fichier est classé dans
  [`audit-fichiers.csv`](audit-fichiers.csv) : 46 Réécrire, 7 Porter,
  50 Ignorer (15 175 lignes, 1 120 964 octets).
- Le worklet assemblé est retenu comme référence unique ; ses fragments
  `sources/worklet/` et les doublons ne sont pas comptés comme cibles.
- La matrice [`MATRICE-DEPENDANCES.md`](MATRICE-DEPENDANCES.md) couvre les
  contrats critiques : séquenceur, automation, batterie, démasquage, BBD,
  réverbe, effets de jeu, mastering, paramètres, état et MIDI.

### 1.2 Référence et transposition limitée

- `fm` : 1 s stéréo, note 60, vélocité 1, réglages par défaut, 48 kHz, graine 1.
  Deux rendus Node sont identiques bit pour bit.
- `fold` : piste 1 du kit par défaut (réglages de `defKit().v[0]` : fold, mode 0,
  tune 0,2, decay 0,4, etc.), 40 606 échantillons mono, 48 kHz, graine 1.
  Deux rendus Node sont identiques bit pour bit.
- **Les ports C++17 des deux essais sont exacts bit pour bit face aux
  références JS** sur le poste de développement (Windows x86-64, Zig 0.17.1 /
  Clang 22.1.8, `-O2`). L’écart RMS est nul sur les 48 000 trames FM et les
  40 606 trames batterie.
- **La CI Linux a confirmé** la régénération déterministe des deux références
  et les deux tests de comparaison (`ctest`, commit `696c854`). Le benchmark
  Linux mesure 0,658 % d’un cœur par piste FM (5,266 % pour 8 pistes
  extrapolées) et 4,906 ms pour générer le tampon batterie `fold` de 0,846 s.
  C’est un x86 partagé de CI, pas l’iPad.
- Limites explicites de ces deux ports : réglages par défaut et note tenue
  uniquement ; pas de changement de paramètre en cours de note, ni polyphonie
  multiple, ni modulation, ni voix `acid`, `bassline`, `tts`, `acoustique`,
  `voix`, `animal`, `nappe`. Ce ne sont pas des morceaux du futur cœur.
- Le benchmark local Windows donne un ordre de grandeur seulement (une seule
  exécution, CPU x86 non représentatif de l’iPad). Il n’est pas utilisé pour
  conclure sur la cible iPad 7.

### 1.3 Essai A

- Le projet est prêt : application hôte SwiftUI minimale, extension AUv3
  Objective-C++ `aumu` sans vue, `Info.plist` sans interface, cible iOS 15,
  projet XcodeGen, workflow macOS qui produit un IPA non signé.
- **Compilation CI réussie** : workflow
  [51677497304](https://github.com/y2f6wttndr-lab/tambour-au/actions/runs/51677497304),
  travail Linux et travail macOS verts, à partir du commit `428b9e1`.
  Le build macOS a tourné sur `macos-15-intel` avec Xcode 16.4 et le SDK
  iPhoneOS 18.5, cible de déploiement iOS 15, architecture arm64.
- **IPA non signé produit** : `TambourAU-phase0-essai-A-unsigned.ipa`,
  43 164 octets, SHA-256
  `f1e9530f2bf848812d57ed39fc93e338661916b063f1aa6ba7b6013594d89aaf`.
  L’archive contient `Payload/TambourAU.app/` et
  `Payload/TambourAU.app/PlugIns/TambourAUExtension.appex/`. Les deux
  `Info.plist` compilés portent les bundle IDs
  `com.y2f6wttndr.tambour.dev` et `...dev.extension`, et l’extension déclare
  `TMBR` / `tsin` / `aumu`, `com.apple.AudioUnit`, `AudioUnitFactory`.
- **Test fumée macOS de la classe AU** : `TambourSineAudioUnit` est instanciée
  sans hôte, avec 0 entrée et 1 bus de sortie stéréo, allouée puis rendue sur
  deux blocs de 128 trames. Les deux canaux suivent la formule
  `0,1 × sin(2π × 440 × n / 48000)` avec une erreur maximale de
  `3,7 × 10⁻⁹`. Ce test a révélé puis fait corriger un bug de phase : la
  première version avançait la phase une fois par tampon non entrelacé, donc
  le canal droit jouait un bloc plus tard. Le test ne remplace pas AUM.
- **Validation AUM et Sideloadly** : l’installation a abouti et le benchmark a
  été exécuté sur iPad 8 sous iPadOS 26.7.4. Le porteur du projet confirme que
  **TAMBOUR AU: Sinus d’essai** est visible dans AUM et que le sinus 440 Hz
  sort en stéréo (« OUI TOUT EST OK CA SORT EN STEREO », 25 décembre 2026).
  Le détail « 0 entrée / 2 sorties » n’est pas nécessairement affiché par AUM ;
  le test fumée macOS ci-dessus le vérifie côté composant. Une copie de l’IPA
  est dans `AUv3/dist/TambourAU-phase0-essai-A-unsigned.ipa`.

### 1.4 Essai B

- **Mesure obtenue sur iPad 8 (`iPad11,6`)**, iPadOS 26.7.4, 6 cœurs,
  3 095 265 280 octets de mémoire. Détail et sortie brute dans
  [`MESURES-IPAD-2026-12-25.md`](MESURES-IPAD-2026-12-25.md).
  - FM par défaut, note tenue, 48 kHz : **8,1653 ms par seconde d’audio**,
    0,817 % d’un cœur par piste, **6,532 % pour 8 pistes extrapolées**.
  - Batterie `fold` : **5,5819 ms** pour générer 0,845958 s, soit 151,55 fois
    le temps réel à la génération.
  - Les sommes de contrôle sont identiques à celles du poste et de la CI.
- **Limites :** ce n’est pas l’iPad 7 cible. Le test mesure une voix FM et un
  rendu de batterie, pas huit pistes avec leur graphe, leurs effets, leur
  polyphonie ni le séquenceur. Il ne démontre pas la tenue mémoire ni les
  craquements.
- **Critère de passage validé** : le porteur du projet valide les deux essais et
  la sortie stéréo dans AUM. L’essai B fournit une mesure exploitable sur
  iPad 8 ; l’iPad 7 cible n’est pas mesuré.

## 2. Risques principaux confirmés par l’audit

1. **Couplage séquenceur / interface** : l’automation et une partie des
   décisions de lecture vivent dans `interface/automation.js` et dans le fil
   principal. Leur déplacement au fil audio est le plus gros risque de la
   phase 4, avant même le DSP.
2. **Nœuds Web Audio natifs** : Biquad avec Q en dB, Waveshaper 2x dépendant du
   navigateur, ConvolverNode normalisé avec IR aléatoire. Ils interdisent une
   équivalence à l’échantillon pour la partie mix ; prévoir captures iPad,
   tiers d’octave et écoute.
3. **Blocs variables** : niveleur de `tb-synth` par blocs de 128 et lissages
   `setTargetAtTime`. Décision à prendre par comparaison A/B.
4. **Temps réel** : la préparation batterie/réverbe ne peut plus être faite à
   la demande dans le rendu. Cache borné et échange atomique nécessaires.
5. **Démasquage** : analyse toutes les 100 ms sur le fil principal et cloches
   après panoramique ; sans interface il faut un mécanisme équivalent et
   testable.
6. **Droits** : GPL-3.0 et provenance tierce (JIANT GPL, klattsch MIT)
   inchangées ; aucune diffusion App Store décidée.
7. **Validation matérielle** : dépend d’un iPad et de Sideloadly ; sans retour
   d’appareil, la porte de phase 0 reste fermée.

## 3. Chiffrage à confirmer

Le chiffrage détaillé est dans [`CHIFFRAGE.md`](CHIFFRAGE.md). L’audit conduit
à relever la fourchette préliminaire à **81–123 jours-ingénieur** pour les
phases 0 à 6, hors interface (le plan initial donnait 71–110 jours). Les hausses
viennent surtout du socle commun et du cache batterie (phase 2), des
remplacements de nœuds Web Audio (phase 3) et de l’extraction de l’automation
depuis l’interface (phase 4). La fourchette reste un ordre de grandeur et ne
comprend pas un lot d’optimisation supplémentaire si la cible de charge n’est
pas atteinte du premier coup. La mesure sur iPad 8 (6,532 % extrapolés) ne
remet pas en cause le chiffrage, mais l’iPad 7 cible n’est pas mesuré.

## 4. Validations et choix par défaut

- **Validé** : compilation CI, installation Sideloadly, présence de
  l’instrument dans AUM et audition du sinus stéréo.
- **Validé sous réserve** : essai B sur iPad 8. Aucune mesure sur l’iPad 7
  cible n’a été faite ; une mesure complémentaire reste possible si un tel
  appareil est disponible.
- **Propositions par défaut, non remises en cause** : module échantillons en
  v1.1, sorties séparées hors v1, licence GPL-3.0 maintenue, nom et identifiant
  définitifs laissés ouverts jusqu’à la phase 5. Elles restent à confirmer aux
  phases indiquées dans le plan.

## 5. Conclusion

**Phase 0 clôturée, avec la réserve iPad 7.** Le socle est faisable, les deux
briques limitées sont transposées exactement, l’IPA compilé s’installe, AUM
découvre l’extension et le rendu stéréo est confirmé. La mesure de charge sur
iPad 8 (6,532 % extrapolés à huit pistes FM, avant graphe et effets) est
encourageante mais ne remplace pas une mesure sur l’iPad 7 cible ni le profil
du moteur complet. **Aucun portage en masse n’a été commencé ; la phase 1
attend le feu vert du porteur du projet.**
