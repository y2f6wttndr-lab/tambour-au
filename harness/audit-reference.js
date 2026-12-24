#!/usr/bin/env node
/* Inventaire classé de la copie figée. Sortie CSV sur stdout.
 * Usage : node harness/audit-reference.js > docs/phase0/audit-fichiers.csv
 * Aucun jugement automatique : la table ci-dessous est la décision d'audit.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'reference');
const P = 'Porter';
const R = 'Réécrire';
const I = 'Ignorer';

function entry(decision, axe, phase, note) {
  return { decision, axe, phase, note };
}

const map = {
  'interface/automation.js': entry(R, 'Automation', 'P4', 'Contrats des courbes et couches mêlés à l’état d’interface ; extraire le moteur d’automation.'),
  'interface/midi.js': entry(R, 'MIDI', 'P5', 'Mappage pistes, pads, CC et mappage à apprendre ; à brancher sur l’entrée MIDI de l’AU.'),
  'interface/outils-communs.js': entry(R, 'Utilitaires', 'P1', 'Petits calculs ; ne pas reprendre les aides Web Audio (rampExpo).'),
  'interface/params.js': entry(R, 'Paramètres', 'P4/P5', 'Source des plages, types et courbes pour l’arbre AU, le MIDI et la validation JSON.'),
  'interface/presets-demasquage.js': entry(P, 'Démasquage', 'P5', 'Tables de préréglages ; l’action d’application reste à réécrire.'),
  'interface/presets-fx.js': entry(P, 'Effets de jeu', 'P5', 'Tables de positions des effets de jeu.'),

  'moteur/aleatoire.js': entry(I, 'Génération aléatoire / Smart', 'hors v1', 'Génération de motifs et de sons explicitement reportée par le brief.'),
  'moteur/anti-repetition.js': entry(I, 'Génération aléatoire / Smart', 'hors v1', 'Anti-répétition des tirages de sons : hors v1.'),
  'moteur/batterie.js': entry(P, 'DSP batterie', 'P2', 'Source des 17 rendus de batterie et de leurs réglages ; transposer les formules et tables.'),
  'moteur/dnb-presets.js': entry(I, 'Générateur de presets', 'hors v1', 'Générateur de presets DnB ; les presets d’usine retenus seront extraits séparément.'),
  'moteur/engine/worklet.js': entry(R, 'DSP temps réel', 'P2/P3', 'Référence DSP unique : scinder en socle, synthés, inserts, dynamique, effets de jeu et mastering.'),
  'moteur/instruments.js': entry(I, 'Assemblage Worklet', 'hors v1', 'Registre JavaScript qui sérialise le DSP dans le worklet ; sans équivalent runtime en C++.'),
  'moteur/modules.js': entry(I, 'Assemblage Worklet', 'hors v1', 'Registre JavaScript qui sérialise le DSP dans le worklet ; les métadonnées utiles viennent des modules.'),
  'moteur/modules/module-303.js': entry(R, 'Synthé acid', 'P2', 'DSP et métadonnées mêlés : extraire défauts, plages, presets puis réécrire le DSP en C++.'),
  'moteur/modules/module-acoustique.js': entry(R, 'Synthé acoustique', 'P2', 'DSP et métadonnées mêlés : extraire défauts, plages, presets puis réécrire le DSP en C++.'),
  'moteur/modules/module-bassline.js': entry(R, 'Synthé bassline', 'P2', 'DSP et métadonnées mêlés : extraire défauts, plages, presets puis réécrire le DSP en C++.'),
  'moteur/modules/module-echantillons.js': entry(I, 'Module échantillons', 'hors v1', 'Module échantillons reporté en v1.1.'),
  'moteur/modules/module-tts.js': entry(R, 'Synthé TTS', 'P2', 'DSP et métadonnées mêlés ; texte libre, langues et phonèmes à conserver.'),
  'moteur/modules/module-voix.js': entry(R, 'Synthé voix', 'P2', 'DSP et métadonnées mêlés : extraire défauts, plages, presets puis réécrire le DSP en C++.'),
  'moteur/schema-params.js': entry(I, 'Génération / Smart', 'hors v1', 'Schéma de génération et RNG seedé ; reprendre l’algorithme du RNG dans le harnais, pas le générateur.'),

  'sources/commun/effets-jeu.js': entry(I, 'Source de build', 'hors v1', 'Source amont de TBPfx ; ne pas porter ce doublon, lire le bloc assemblé de worklet.js.'),

  'sources/moteur/00-entete-presentation.js': entry(I, 'Commentaire', 'hors v1', 'En-tête de présentation.'),
  'sources/moteur/01-constantes.js': entry(P, 'Constantes', 'P1', 'Constantes de structure musicale à inventorier.'),
  'sources/moteur/02-reglages-par-defaut.js': entry(P, 'Réglages par défaut', 'P1', 'Défauts du kit ; source de vérité pour l’état et les futurs presets.'),
  'sources/moteur/03-historique.js': entry(I, 'Annuler / rétablir', 'hors v1', 'Historique d’édition d’interface, absent de la v1 sans vue.'),
  'sources/moteur/04a-regulateur.js': entry(I, 'Régulateur Web Audio', 'hors v1', 'Adaptation de charge liée au navigateur ; remplacée par l’hôte, mesure conserve.'),
  'sources/moteur/04-contexte-audio.js': entry(R, 'Contexte et graphe', 'P3/P5', 'Build du graphe, démarrage, workers Web Audio ; remplacer par le moteur et l’AU natifs.'),
  'sources/moteur/05-mastering.js': entry(P, 'Mastering', 'P3', 'Calcul des réglages de mastering depuis les macros ; tables et formules à reprendre.'),
  'sources/moteur/06-batterie.js': entry(R, 'Batterie / cache', 'P2', 'Cache et Worker de pré-calcul ; réécrire en préparation de fond bornée.'),
  'sources/moteur/07-lfo.js': entry(R, 'LFO global', 'P2/P3', 'LFO et application des réglages ; reproduire la sémantique d’horloge.'),
  'sources/moteur/08-pistes-synthe.js': entry(R, 'Synthés / voix', 'P2', 'Création et pilotage des synthés ; à transposer dans le moteur portable.'),
  'sources/moteur/09-sequenceur.js': entry(R, 'Séquenceur', 'P4', 'Événements, verrous, gate, ratchets, probabilités ; cœur critique de la phase 4.'),
  'sources/moteur/10-sequences.js': entry(R, '64 séquences', 'P4', 'Banque de motifs et métadonnées de kits ; conserver les 64 emplacements.'),
  'sources/moteur/11-transport.js': entry(R, 'Transport et horloge', 'P4', 'Lecture, arrêt, lancement, horloge des effets ; à réécrire sur l’horloge de l’hôte.'),
  'sources/moteur/12-tonalite.js': entry(P, 'Tonalité', 'P4', 'Gammes, degrés et transposition ; algorithme musical à transposer.'),
  'sources/moteur/13-aleatoire.js': entry(I, 'Génération aléatoire / Smart', 'hors v1', 'Tirages de sons, styles et motifs : reportés.'),
  'sources/moteur/14-presets.js': entry(R, 'Presets', 'P5', 'Résolution des presets de modules ; à reconnecter au modèle C++.'),
  'sources/moteur/15-midi-moteur.js': entry(R, 'MIDI', 'P5', 'Réception MIDI et appels moteur ; l’entrée sera fournie par l’AU.'),
  'sources/moteur/16-metronome.js': entry(I, 'Métronome', 'hors v1', 'Métronome de l’interface, non demandé en v1 ; l’hôte fournit son propre métronome.'),
  'sources/moteur/17-effets-jeu.js': entry(R, 'Effets de jeu', 'P3', 'Pilotage des 18 emplacements d’effets et de leur configuration ; à intégrer au graphe.'),
  'sources/moteur/18-apercu-son.js': entry(I, 'Aperçu interface', 'hors v1', 'Écoute d’extraits par OfflineAudioContext, remplacée par le rendu du cœur.'),
  'sources/moteur/19-rendu-hors-ligne.js': entry(I, 'Rendu Web Audio', 'hors v1', 'Rendu OfflineAudioContext ; le rôle passe au rendu hors ligne C++.'),
  'sources/moteur/20-motifs.js': entry(R, 'Motifs', 'P4', 'Modèle de motif, pas, transposition et clonage ; à porter dans le modèle de projet.'),
  'sources/moteur/21-arpegiateur.js': entry(R, 'Arpège', 'P4', 'Planification de l’arpège, modes et octaves ; à porter dans le séquenceur.'),
  'sources/moteur/22-ambiances.js': entry(I, 'Ambiances / Smart', 'hors v1', 'Presets intelligents et tirages : reportés.'),
  'sources/moteur/23-style.js': entry(I, 'Motifs de style / Smart', 'hors v1', 'Génération de motifs par style : reportée.'),
  'sources/moteur/24-sauvegarde.js': entry(R, 'État tambour5', 'P5', 'Sérialisation JSON et migrations ; le schéma devient le fullState de l’AU.'),
  'sources/moteur/25-boucles.js': entry(I, 'Boucles / échantillons', 'hors v1', 'Banque de boucles et IndexedDB : hors v1.'),
  'sources/moteur/26-module-dj.js': entry(I, 'DJ', 'hors v1', 'Platines, timecode et synchronisation DJ : hors AUv3.'),
  'sources/moteur/27-bibliotheque.js': entry(I, 'Bibliothèque', 'hors v1', 'Bibliothèque de boucles et de projets : hors v1.'),
  'sources/moteur/28-effets-dj.js': entry(I, 'DJ', 'hors v1', 'Effets DJ : hors v1.'),
  'sources/moteur/29-couches.js': entry(R, 'Couches', 'P4', 'Huit couches par piste et règles de lecture ; à intégrer au séquenceur.'),
  'sources/moteur/30-demarquage.js': entry(R, 'Démasquage', 'P3', 'Analyse et cloches EQ inter-pistes ; supprimer la dépendance Web Audio et définir le moment d’analyse.'),
  'sources/moteur/31-enregistreur-echantillons.js': entry(I, 'Enregistreur d’échantillons', 'hors v1', 'Enregistrement du bus et import d’échantillons : hors v1.'),
  'sources/moteur/32-mode-quatre-pistes.js': entry(R, 'Pistes actives', 'P6', 'Mise en sommeil des pistes inactives ; mécanisme de charge à reprendre.'),
  'sources/moteur/33-api-publique.js': entry(R, 'API et contrats', 'P4/P5', 'Surface publique et hooks (automation, sourdine) ; sert de contrat d’audit.'),

  'sources/moteur-audio/00-entete-catalogue.js': entry(I, 'Catalogue généré', 'hors v1', 'Catalogue généré depuis les modules ; ne pas dupliquer.'),
  'sources/moteur-audio/01-noyau-contrat.js': entry(R, 'Contrat de briques', 'P3', 'Contrat de graphe à réécrire en structures C++ simples.'),
  'sources/moteur-audio/02-noyau-parametres.js': entry(R, 'Paramètres et lissage', 'P2/P5', 'Lissage, courbes et rampes Web Audio à remplacer par des filtres et rampes échantillon par échantillon.'),
  'sources/moteur-audio/03-noyau-contexte.js': entry(I, 'AudioContext', 'hors v1', 'Création du contexte navigateur, remplacée par l’hôte.'),
  'sources/moteur-audio/04-noyau-worklet.js': entry(I, 'Chargement Worklet', 'hors v1', 'Chargement AudioWorklet et messages : sans équivalent dans l’AU.'),
  'sources/moteur-audio/05-noyau-graphe.js': entry(R, 'Graphe', 'P3', 'Instanciation, remplacement et libération des nœuds ; le graphe v1 sera statique.'),
  'sources/moteur-audio/06-noyau-analyse.js': entry(I, 'Analyse / VU', 'hors v1', 'Mesures pour l’interface, non demandées sans vue.'),
  'sources/moteur-audio/07-noyau-rendu.js': entry(I, 'Rendu Web Audio', 'hors v1', 'Rendu hors ligne Web Audio, remplacé par le cœur.'),
  'sources/moteur-audio/08-traitements-drive.js': entry(R, 'Drive', 'P3', 'Chaîne sèche + branche saturée WaveShaper 2x ; reproduire le comportement.'),
  'sources/moteur-audio/09-traitements-dyn.js': entry(R, 'Compresseur', 'P3', 'Enveloppe du compresseur tb-dyn et conversion des réglages.'),
  'sources/moteur-audio/10-traitements-bbd.js': entry(R, 'BBD', 'P3', 'Delay et modulation natifs ; remplacer sans changer le son.'),
  'sources/moteur-audio/11-traitements-reverb.js': entry(R, 'Réverbe à convolution', 'P3', 'IR aléatoire et normalisation du ConvolverNode ; remplacer par convolution partitionnée.'),
  'sources/moteur-audio/12-traitements-tranche.js': entry(R, 'Tranche', 'P3', 'Pan, dry/wet, gains et enchaînement de la tranche de piste.'),
  'sources/moteur-audio/13-traitements-effets-jeu.js': entry(R, 'Effets de jeu', 'P3', 'Configuration et raccordement de tb-pfx dans la tranche et le bus.'),
  'sources/moteur-audio/14-traitements-mastering.js': entry(R, 'Mastering', 'P3', 'Mapping macros/préréglages vers tb-mst.'),
  'sources/moteur-audio/15-bus-somme.js': entry(R, 'Somme', 'P3', 'Sommation des entrées ; à fondre dans le graphe statique.'),
  'sources/moteur-audio/16-bus-gain.js': entry(R, 'Gain', 'P3', 'Gain lissé du bus.'),
  'sources/moteur-audio/17-bus-retours.js': entry(R, 'Retours', 'P3', 'Retours BBD/réverbe et envoi vers les effets de jeu.'),
  'sources/moteur-audio/18-bus-sortie.js': entry(R, 'Sortie', 'P3', 'Gain final et sortie stéréo.'),
  'sources/moteur-audio/19-analyse-vu.js': entry(I, 'Analyse / VU', 'hors v1', 'Analyseur de sortie pour l’affichage, absent en v1.'),
  'sources/moteur-audio/20-sources-reglages.js': entry(R, 'Réglages de sources', 'P2', 'Adaptation des réglages par moteur avant envoi à tb-synth.'),
  'sources/moteur-audio/21-sources-synthe.js': entry(R, 'Source synthé', 'P2', 'Adaptateur AudioWorkletNode et messages vers tb-synth.'),
  'sources/moteur-audio/22-sources-batterie.js': entry(R, 'Source batterie', 'P2', 'Lecture des buffers de batterie, choke, polyphonie et gate.'),
  'sources/moteur-audio/23-sources-echantillons.js': entry(I, 'Module échantillons', 'hors v1', 'Module échantillons reporté.'),
  'sources/moteur-audio/24-sources-platine.js': entry(I, 'DJ', 'hors v1', 'Platines DJ hors v1.'),
  'sources/moteur-audio/25-sources-module.js': entry(R, 'Source module', 'P2', 'Adaptateur des modules sonores vers tb-synth.'),
  'sources/moteur-audio/26-plan-standard.js': entry(R, 'Plan du graphe standard', 'P3', 'Blue-print exact des 35 nœuds et 52 liens ; devient le plan statique C++.'),
  'sources/moteur-audio/27-plan-dj.js': entry(I, 'Plan DJ', 'hors v1', 'Extension platines/CROSSFADER hors v1.'),
  'sources/moteur-audio/28-index.js': entry(I, 'Assemblage Web Audio', 'hors v1', 'Enveloppe d’assemblage du moteur Web, remplacée par le moteur C++.'),
};

const workletFragments = [
  ['00-entete-ouverture.js', 'En-tête et ouverture de la fabrique de processeurs.'],
  ['01-catalogue-modules.js', 'Catalogue et DSP embarqués : à lire via worklet.js uniquement.'],
  ['02-socle-commun.js', 'Socle ADSR, filtres et fonctions communs, déjà dans worklet.js.'],
  ['03-voix.js', 'Moteur voix, déjà dans worklet.js.'],
  ['04-animaux.js', 'Moteur animal, déjà dans worklet.js.'],
  ['05-nappes.js', 'Moteur nappe, déjà dans worklet.js.'],
  ['06-fm.js', 'Moteur FM, déjà dans worklet.js.'],
  ['07-voix-polyphonie.js', 'Gestion des voix et événements de synthé, déjà dans worklet.js.'],
  ['08-processeur-synthe.js', 'Processeur tb-synth, déjà dans worklet.js.'],
  ['09-dyn.js', 'Processeur tb-dyn, déjà dans worklet.js.'],
  ['10-outils-filtrage.js', 'Fonctions de filtrage, déjà dans worklet.js.'],
  ['11-insert-piste.js', 'Processeur tb-ins, déjà dans worklet.js.'],
  ['13a-disque-magique.js', 'Effet disque magique : explicitement à ignorer.'],
  ['13b-restauration-vinyle.js', 'Restauration vinyle : explicitement à ignorer.'],
  ['13-mastering.js', 'Processeur tb-mst, déjà dans worklet.js.'],
  ['14-platine.js', 'Platine DJ : hors v1.'],
  ['15-enregistreur.js', 'Enregistreur d’échantillons : hors v1.'],
  ['16-sonde-fermeture.js', 'Sonde de mesure : non portée, remplacée par les mesures du cœur/AU.'],
];
for (const [name, note] of workletFragments) {
  map['sources/worklet/' + name] = entry(I, 'Fragment Worklet', name.startsWith('13a') || name.startsWith('13b') ? 'hors v1' : 'hors v1', note + ' Ne pas compter une seconde fois : la référence est worklet.js.');
}

function walk(dir) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walk(p));
    else out.push(p);
  }
  return out;
}

const files = walk(root).map((f) => path.relative(root, f).replace(/\\/g, '/')).sort();
const missing = files.filter((f) => !map[f]);
const extra = Object.keys(map).filter((f) => !files.includes(f));
if (missing.length || extra.length) {
  console.error('Classification incomplète.', { missing, extra });
  process.exit(1);
}

const rows = files.map((f) => {
  const content = fs.readFileSync(path.join(root, f));
  const lines = content.toString('utf8').replace(/\r\n/g, '\n').split('\n').length - (content[content.length - 1] === 10 ? 1 : 0);
  return { fichier: f, lignes: lines, octets: content.length, decision: map[f].decision, axe: map[f].axe, phase: map[f].phase, justification: map[f].note };
});

function esc(x) { return '"' + String(x).replace(/"/g, '""') + '"'; }
console.log('fichier,lignes,octets,decision,axe,phase,justification');
for (const r of rows) {
  console.log([r.fichier, r.lignes, r.octets, r.decision, r.axe, r.phase, r.justification].map(esc).join(','));
}

const counts = {};
for (const r of rows) {
  const c = counts[r.decision] || (counts[r.decision] = { fichiers: 0, lignes: 0, octets: 0 });
  c.fichiers++; c.lignes += r.lignes; c.octets += r.octets;
}
console.error(`Inventaire : ${rows.length} fichiers, ${rows.reduce((a, r) => a + r.lignes, 0)} lignes, ${rows.reduce((a, r) => a + r.octets, 0)} octets.`);
for (const [k, v] of Object.entries(counts)) console.error(`${k}: ${v.fichiers} fichiers / ${v.lignes} lignes / ${v.octets} octets.`);
