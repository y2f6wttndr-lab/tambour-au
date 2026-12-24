#!/usr/bin/env node
/* Définition unique des cas de référence de la phase 1.
 * Les cas sont déterministes : graine 1, notes et événements explicites.
 */
'use strict';

const vm = require('vm');
const rt = require('./reference-runtime');

const SYNTH_KINDS = ['fm', 'nappe', 'acid', 'bassline', 'animal', 'acoustique', 'voix', 'tts'];

// Deux presets documentés par moteur, en plus du son par défaut, d'un accord
// (3 voix) et d'un cas de glissé legato. Les noms viennent des tables figées.
const SYNTH_PRESETS = {
  fm: ['CLOCHE', 'BASSE FM'],
  nappe: ['CORDES', 'SUPERSAW'],
  acid: ['ACID 1', 'SQUELCH'],
  bassline: ['BASIC', 'DISTORTED'],
  animal: ['CMOS BUG', 'KATYDID'],
  acoustique: ['PIANO-FELT-01', 'MARIMBA-08'],
  voix: ['ROBOT EN', 'CHŒUR FR'],
  tts: ['NATURELLE', 'ROBOT'],
};

function on(at, n, v = 1) { return { at, y: 'on', n, v }; }
function off(at, n) { return { at, y: 'off', n }; }

function chordEvents(notes, offAt = 0.9) {
  return notes.map((n) => on(0, n)).concat(notes.map((n) => off(offAt, n)));
}

function synthEventsDefault() { return [on(0, 60), off(0.8, 60)]; }

function buildSynthCases() {
  const cases = [];
  for (const kind of SYNTH_KINDS) {
    cases.push({
      id: `synth/${kind}/default`,
      kind,
      preset: null,
      root: 60,
      params: null,
      events: synthEventsDefault(),
      seconds: 1.6,
      seed: 1,
      sampleRate: 48000,
    });

    const names = SYNTH_PRESETS[kind];
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      const p = rt.getSynthPreset(kind, name);
      const note = p.root == null ? 60 : p.root;
      cases.push({
        id: `synth/${kind}/preset-${i + 1}`,
        kind,
        preset: name,
        root: note,
        params: p.params,
        events: [on(0, note), off(0.9, note)],
        seconds: 2.0,
        seed: 1,
        sampleRate: 48000,
      });
    }

    const first = rt.getSynthPreset(kind, names[0]);
    const chordParams = JSON.parse(JSON.stringify(first.params));
    chordParams.vmode = 0;
    chordParams.poly = 8;
    cases.push({
      id: `synth/${kind}/chord`,
      kind,
      preset: `chord(${names[0]}) + vmode=0 poly=8`,
      root: 60,
      params: chordParams,
      events: chordEvents([60, 64, 67], 0.9),
      seconds: 1.8,
      seed: 1,
      sampleRate: 48000,
    });

    const glideParams = JSON.parse(JSON.stringify(first.params));
    glideParams.vmode = 2;
    glideParams.glide = 0.12;
    glideParams.poly = 1;
    cases.push({
      id: `synth/${kind}/glide`,
      kind,
      preset: `glide(${names[0]}) + vmode=2 glide=0.12`,
      root: 60,
      params: glideParams,
      events: [on(0, 48), on(0.45, 60), off(0.95, 60), off(0.97, 48)],
      seconds: 1.8,
      seed: 1,
      sampleRate: 48000,
    });
  }
  return cases;
}

function buildDrumCases() {
  const { app } = rt.defaults();
  const drumInfo = rt.createDrum(1).drum;
  const getDef = vm.runInContext('(id) => drumDef(id, 0, 0, {})', app);
  return drumInfo.ALGOS.map((algo, index) => {
    const d = getDef(algo.id);
    const params = Object.assign({}, d.p, { algo: index, mode: 0, nt: 0, q: 0 });
    return {
      id: `drum/${algo.id}/mode-0`,
      algoId: algo.id,
      algorithmName: algo.n,
      family: algo.fam,
      algorithmIndex: index,
      params,
      seed: 1,
      sampleRate: 48000,
    };
  });
}

const PFX_NAMES = [
  'CRUSH', 'PITCH', 'REVERB', 'STUTTER', 'FILTER', 'REVERSE', 'DIRTY', 'COMPRESSOR',
  'COMB', 'RING', 'CUTTER', 'TALKBOX', 'VIBROFLANGE', 'DUB', 'TEMPO DELAY', 'GATE',
  'ROLL', 'SLICE',
];

function buildPfxCases() {
  return PFX_NAMES.map((name, index) => ({
    id: `pfx/${String(index).padStart(2, '0')}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    index,
    name,
    x: 0.8,
    bpm: 120,
    seconds: 2.56,
    seed: 1,
    inputSeed: 1,
    sampleRate: 48000,
  }));
}

const PROCESSOR_CASES = [
  { id: 'processor/tb-dyn', processor: 'tb-dyn', fn: 'renderDyn', seconds: 2.56, seed: 1, inputSeed: 1, sampleRate: 48000 },
  { id: 'processor/tb-ins', processor: 'tb-ins', fn: 'renderIns', seconds: 2.56, seed: 1, inputSeed: 1, sampleRate: 48000 },
  { id: 'processor/tb-mst', processor: 'tb-mst', fn: 'renderMst', seconds: 2.56, seed: 1, inputSeed: 1, sampleRate: 48000 },
];

function buildProcessorCases() {
  return PROCESSOR_CASES.map((c) => Object.assign({}, c));
}

module.exports = {
  SYNTH_KINDS,
  SYNTH_PRESETS,
  PFX_NAMES,
  buildSynthCases,
  buildDrumCases,
  buildPfxCases,
  buildProcessorCases,
};
