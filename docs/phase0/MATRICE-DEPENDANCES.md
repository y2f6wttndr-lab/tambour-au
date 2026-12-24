# Phase 0 — matrice des dépendances sonores à préserver

Cette matrice fixe les contrats à ne pas perdre au moment de déplacer le code
du fil principal / de l'interface vers le fil audio de l'AUv3. Elle est issue
de la lecture du commit `c054e6a` ; chaque ligne devra être convertie en test
pendant les phases 2 à 4.

| Élément source | Dépend de | Effet sonore ou comportement à préserver | Cible / test |
|---|---|---|---|
| `09-sequenceur`, `11-transport` | tempo, origine de grille, shuffle, tonalité, arpège, couches, automation | Dates des notes, verrous, gate, ratchets, probabilités, odds, division, sens de lecture, lancement quantifié | Événements datés à l'échantillon ; comparaison C++/JS sur 10 min et scénarios de transport |
| `11-transport` | `ctx.currentTime`, `setInterval`, `master.next`, `clk` | Avance, arrêt, tempo, lancement de pattern, horloge BBD/LFO/effets de jeu | Horloge pilotée par `musicalContextBlock`/`transportStateBlock` ; boucle, saut, rampe de tempo |
| `interface/automation.js` + `setAutoHook` | pas, couches, verrous, effets de jeu, batteries, synthés | Courbes de 256 points ; −1 = pas de courbe ; réglages de synthé programmés par pas ; verrous batterie ; sourdine/solo ; priorités | Moteur d'automation déterministe, événements comparés au JS |
| `06-batterie.js`, `batterie.js`, `22-sources-batterie.js` | LFO, variation aléatoire, `Math.random`, groupes de choke, gate, cache Worker | 17 timbres batterie, 2 clics/0–1 bruit, variation, choke, gate 3 ms, niveau/pan | Rendu identique par graine ; cache borné ; préparation terminée avant le premier bloc hors ligne |
| `moteur/modules/module-*.js` et worklet | défauts, presets, `STY.op`, names | 8 moteurs : `fm`, `voix`, `animal`, `nappe`, `acid`, `bassline`, `tts`, `acoustique` ; plages et presets | Tests par moteur, par réglage et par accord ; extraction des métadonnées pour l'arbre AU |
| `tb-synth` / `Track` / `FM` / `Voice` / `Filt` | LFO, matrice, glide, polyphonie, ADSR, niveleur | Grain, saturation, repliement, enveloppes ; niveleur 128 échantillons | Test d'échantillonnage et de tenue des notes ; décision quantum/latence |
| `30-demarquage` | analyse par piste, priorités, cloches manuelles, panoramique, dry/wet | Cloches EQ de 63 Hz à 2,5 kHz + cloche manuelle, lissage 120 ms, analyse 100 ms | Démasquage calculé sans interface ; comparer les corrections au JS |
| `05-mastering`, `tb-mst`, `14-traitements-mastering` | macros m0–m3, préréglages, niveau, autoMakeup | Chaîne master, saturation, EQ, compresseur, largeur, gain, limiteur | Comparaison du mix, mesure de crête, tests de stabilité |
| `tb-pfx`, `17-effets-jeu`, `13-traitements-effets-jeu` | horloge `clk`, BPM/origine/shuffle, entrées des tranches et retours, 18 emplacements | 18 effets en série : activation, dosage, lissage, queues, effets calés au tempo | Rendus isolés puis mix ; différence de niveaux par tiers d'octave et écoute |
| `tb-dyn`, `09-traitements-dyn` | seuils, genou, ratio, attaque, release, autoMakeup | Dynamique sans anticipation ; gain de rattrapage ; chaîne master/batterie | Tests de réponse à échelons et au golden |
| `tb-ins`, `12-traitements-tranche` | filtres, EQ, bits, drive, compresseur de piste | Son de chaque piste avant envoi, pan et dry/wet | Golden par piste, comparaison au mix |
| `08-traitements-drive`, `10-traitements-bbd`, `11-traitements-reverb`, `16-bus-gain`, `15-bus-somme`, `17-bus-retours`, `18-bus-sortie` | nœuds Web Audio natifs | Biquad Q dB, waveshaper 2x, delay, convolver normalisé, gains lissés, sommes | Remplaçants portables, tolérances par tiers d'octave, écoute A/B, puis tests au mix |
| `lfo` et `setTargetAtTime` | horloge audio, réglages | LFO globaux et inserts, lissages 12 ms ou autres constantes | Filtres à un pôle équivalents, test échantillon par échantillon |
| `moteur/schema-params`, `Math.random` | générateur mulberry32 et ordre des tirages | Même bruit, même variation de batterie, même IR aléatoire | RNG injecté par instance, graine d'essai, même ordre d'appel C++/JS |
| `24-sauvegarde`, `params.js`, `module-*.js` | `S.kit`, `S.pat`, `S.bank`, `S.lay`, `S.slot`, presets | Projet `tambour5` complet, 64 mémoires, mappings MIDI et présets | `fullState` relu sans perte par l'hôte ; versionnement du format ; tests JSON |
| `interface/midi.js`, `15-midi-moteur` | canaux 1–8 et 10, notes, CC, pitch-bend, learn | Mappage MIDI à l'identique | Événements MIDI horodatés, tests de canaux et de pads |
| `32-mode-quatre-pistes` | état `S.act`, niveaux | Pistes inactives silencieuses et endormies | Test de charge à 4/8 pistes ; pas de changement de son |
| `04a-regulateur`, `13-aleatoire`, `Smart`, DJ, échantillons | — | — | Hors v1, ne pas embarquer par effet de bord |

## Questions de conception à trancher par mesure

1. **Niveleur `tb-synth`** : appliquer le gain calculé au bloc suivant sans
   latence, ou mémoriser 128 échantillons et déclarer la latence à l'hôte ?
   La priorité au son justifie de mesurer l'écart avant de choisir.
2. **Démasquage** : analyse sur le fil audio à cadence fixe, ou calcul hors fil
   avec paramètres publiés atomiquement ? Vérifier l'effet du décalage temporel
   sur le son.
3. **Convolution** : moteur portable et backend Apple éventuel. Le golden de
   référence viendra de Safari/iPad, pas d'une convolution Python.
4. **Réverb à IR aléatoire** : fixer la graine par projet/son pour rendre les
   comparaisons reproductibles sans retirer la variation.
5. **RNG** : le brief impose même générateur et même ordre d'appel ; définir
   quel état de graine entre dans `fullState` et comment un rendu hors ligne
   reproduit exactement la variation.
