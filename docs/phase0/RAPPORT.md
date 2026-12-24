# TAMBOUR → AUv3 — rapport de phase 0

**État : EN COURS — CI Linux et macOS vertes, IPA non signé produit.
La validation Sideloadly/AUM et les mesures iPad restent à faire avant la
décision de passage en phase 1.**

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
  [51674090252](https://github.com/y2f6wttndr-lab/tambour-au/actions/runs/51674090252),
  travail Linux et travail macOS verts, à partir du commit `696c854`.
  Le build macOS a tourné sur `macos-15-intel` avec Xcode 16.4 et le SDK
  iPhoneOS 18.5, cible de déploiement iOS 15, architecture arm64.
- **IPA non signé produit** : `TambourAU-phase0-essai-A-unsigned.ipa`,
  43 193 octets, SHA-256
  `3926e8ab727d01996b43e7000d3d7179735769366f8730bf49e70292afb0e4c7`.
  L’archive contient `Payload/TambourAU.app/` et
  `Payload/TambourAU.app/PlugIns/TambourAUExtension.appex/`. Les deux
  `Info.plist` compilés portent les bundle IDs
  `com.y2f6wttndr.tambour.dev` et `...dev.extension`, et l’extension déclare
  `TMBR` / `tsin` / `aumu`, `com.apple.AudioUnit`, `AudioUnitFactory`.
- **À compléter :** signature Sideloadly, présence dans AUM, écoute du sinus,
  modèle d’iPad et version d’iOS. Une copie de l’IPA est dans
  `AUv3/dist/TambourAU-phase0-essai-A-unsigned.ipa`.

### 1.4 Essai B

- **À compléter :** résultat du benchmark sur iPad 7 (ou l’iPad disponible),
  mémoire, version d’iOS, charge extrapolée à 8 pistes FM et coût du rendu
  batterie. Le résultat doit être copié depuis l’application conteneur.
- Critère de passage : les deux essais réussissent, puis validation du porteur
  du projet. En l’état, la porte n’est pas franchie.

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
depuis l’interface (phase 4). La fourchette reste à confronter aux résultats CI
et iPad et ne comprend pas un lot d’optimisation supplémentaire si la cible de
charge n’est pas atteinte du premier coup.

## 4. Décisions demandées pour clore la phase 0

- Résultat de l’essai A dans AUM et de l’installation Sideloadly.
- Mesures de l’essai B sur l’iPad de référence.
- Validation ou ajustement des choix par défaut : module échantillons en v1.1,
  sorties séparées hors v1, licence GPL-3.0 maintenue, nom/identifiant
  définitifs laissés ouverts jusqu’à la phase 5.

## 5. Conclusion

**En attente de l’iPad et d’AUM.** Les preuves locales et la CI établissent la
faisabilité du socle, la possibilité d’un portage exact des deux briques
choisies et la production d’un paquet iOS compilé. Elles ne remplacent ni
l’installation Sideloadly, ni la découverte AUM, ni la mesure de charge sur
appareil. Ne pas commencer le portage en masse avant le rapport complété et le
feu vert suivant.
