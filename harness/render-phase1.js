#!/usr/bin/env node
/* Génère les références de la phase 1 :
 *   - 8 moteurs × {défaut, 2 presets, accord, glissé} = 40 rendus stéréo ;
 *   - 17 algorithmes de batterie, mode 0, réglages par défaut de drumDef().
 * Chaque cas est rendu deux fois ; une différence produit une erreur.
 *
 * Usage : node harness/render-phase1.js golden/phase1
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const rt = require('./reference-runtime');
const {
  buildSynthCases,
  buildDrumCases,
  buildPfxCases,
  buildProcessorCases,
} = require('./phase1-cases');

const outDir = process.argv[2] || path.join(__dirname, '..', 'golden', 'phase1');
fs.mkdirSync(outDir, { recursive: true });

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function writeFile(rel, bytes) {
  const dst = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, bytes);
}

function bytesOf(arr) {
  return Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
}

function stats(arr) {
  let peak = 0;
  let sumSq = 0;
  let nonFinite = 0;
  for (let i = 0; i < arr.length; ++i) {
    const v = arr[i];
    if (!Number.isFinite(v)) {
      nonFinite++;
      continue;
    }
    const a = Math.abs(v);
    if (a > peak) peak = a;
    sumSq += v * v;
  }
  return {
    peak: +peak.toFixed(9),
    peakDbfs: peak > 0 ? +(20 * Math.log10(peak)).toFixed(4) : null,
    rmsDbfs: sumSq > 0 ? +(10 * Math.log10(sumSq / arr.length)).toFixed(4) : null,
    nonFinite,
  };
}

function synthRender(c) {
  const r = rt.renderSynth(c.kind, {
    seconds: c.seconds,
    seed: c.seed,
    sr: c.sampleRate,
    params: c.params || undefined,
    events: c.events,
  });
  return rt.interleave(r.left, r.right);
}

function drumRender(c) {
  return rt.renderDrum({ params: c.params, seed: c.seed, sr: c.sampleRate }).mono;
}

const byKind = {};
const synthCases = buildSynthCases();
const drumCases = buildDrumCases();
const pfxCases = buildPfxCases();
const processorCases = buildProcessorCases();
const manifest = {
  format: 'tambour-au-phase1-reference-v1',
  referenceCommit: 'c054e6a1c1bdc4419f8f45d66a6e67fcfb5d166e',
  sampleRate: 48000,
  seed: 1,
  deterministic: { secondRenderByteEqual: true },
  interleaving: 'little-endian Float32; stéréo L,R entrelacé pour les synthés; mono pour la batterie',
  coverage: {
    synthKinds: 8,
    synthCasesPerKind: ['default', 'preset-1', 'preset-2', 'chord', 'glide'],
    drumAlgorithms: 17,
    drumModes: [0],
    playEffects: 18,
    processorsAlone: ['tb-dyn', 'tb-ins', 'tb-mst'],
  },
  cases: [],
};

let totalSynthFrames = 0;
let totalDrumFrames = 0;
let totalEffectFrames = 0;

for (const c of synthCases) {
  const file = `synth/${c.kind}/${path.basename(c.id.split('/').pop())}.f32`;
  const first = synthRender(c);
  const second = synthRender(c);
  if (!bytesOf(first).equals(bytesOf(second))) {
    throw new Error(`Deux rendus diffèrent pour ${c.id}`);
  }
  const s = stats(first);
  if (s.nonFinite) throw new Error(`Échantillon non fini dans ${c.id}`);
  if (s.peak === 0) throw new Error(`Rendu silencieux : ${c.id}`);
  const bytes = bytesOf(first);
  writeFile(file, bytes);
  const entry = {
    id: c.id,
    category: 'synth',
    kind: c.kind,
    preset: c.preset,
    seed: c.seed,
    sampleRate: c.sampleRate,
    seconds: c.seconds,
    frames: first.length / 2,
    channels: 2,
    bytes: bytes.length,
    sha256: sha256(bytes),
    ...s,
    file,
    events: c.events,
  };
  manifest.cases.push(entry);
  byKind[c.kind] = (byKind[c.kind] || 0) + 1;
  totalSynthFrames += first.length / 2;
  console.log(`${c.id.padEnd(34)} ${first.length / 2} trames  crête ${s.peakDbfs} dBFS`);
}

for (const c of drumCases) {
  const file = `drum/${c.algoId}.f32`;
  const first = drumRender(c);
  const second = drumRender(c);
  if (!bytesOf(first).equals(bytesOf(second))) {
    throw new Error(`Deux rendus diffèrent pour ${c.id}`);
  }
  const s = stats(first);
  if (s.nonFinite) throw new Error(`Échantillon non fini dans ${c.id}`);
  if (s.peak === 0) throw new Error(`Rendu silencieux : ${c.id}`);
  const bytes = bytesOf(first);
  writeFile(file, bytes);
  manifest.cases.push({
    id: c.id,
    category: 'drum',
    algorithmId: c.algoId,
    algorithmName: c.algorithmName,
    family: c.family,
    algorithmIndex: c.algorithmIndex,
    mode: 0,
    seed: c.seed,
    sampleRate: c.sampleRate,
    frames: first.length,
    channels: 1,
    bytes: bytes.length,
    sha256: sha256(bytes),
    ...s,
    file,
    params: c.params,
  });
  totalDrumFrames += first.length;
  console.log(`${c.id.padEnd(34)} ${first.length} trames  crête ${s.peakDbfs} dBFS`);
}

for (const c of pfxCases) {
  const file = `pfx/${String(c.index).padStart(2, '0')}-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.f32`;
  const render = () => rt.renderPfx(c.index, {
    x: c.x, bpm: c.bpm, seconds: c.seconds, seed: c.seed, inputSeed: c.inputSeed, sr: c.sampleRate,
  });
  const r1 = render();
  const r2 = render();
  const first = rt.interleave(r1.left, r1.right);
  const second = rt.interleave(r2.left, r2.right);
  if (!bytesOf(first).equals(bytesOf(second))) throw new Error(`Deux rendus diffèrent pour ${c.id}`);
  const s = stats(first);
  if (s.nonFinite) throw new Error(`Échantillon non fini dans ${c.id}`);
  if (s.peak === 0) throw new Error(`Rendu silencieux : ${c.id}`);
  const bytes = bytesOf(first);
  writeFile(file, bytes);
  manifest.cases.push({
    id: c.id,
    category: 'pfx',
    effectIndex: c.index,
    effectName: c.name,
    x: c.x,
    bpm: c.bpm,
    seed: c.seed,
    inputSeed: c.inputSeed,
    sampleRate: c.sampleRate,
    seconds: c.seconds,
    frames: first.length / 2,
    channels: 2,
    bytes: bytes.length,
    sha256: sha256(bytes),
    ...s,
    file,
  });
  totalEffectFrames += first.length / 2;
  console.log(`${c.id.padEnd(34)} ${first.length / 2} trames  crête ${s.peakDbfs} dBFS`);
}

for (const c of processorCases) {
  const file = `processor/${c.processor}.f32`;
  const render = () => rt[c.fn]({
    seconds: c.seconds, seed: c.seed, inputSeed: c.inputSeed, sr: c.sampleRate,
  });
  const r1 = render();
  const r2 = render();
  const first = rt.interleave(r1.left, r1.right);
  const second = rt.interleave(r2.left, r2.right);
  if (!bytesOf(first).equals(bytesOf(second))) throw new Error(`Deux rendus diffèrent pour ${c.id}`);
  const s = stats(first);
  if (s.nonFinite) throw new Error(`Échantillon non fini dans ${c.id}`);
  if (s.peak === 0) throw new Error(`Rendu silencieux : ${c.id}`);
  const bytes = bytesOf(first);
  writeFile(file, bytes);
  manifest.cases.push({
    id: c.id,
    category: 'processor',
    processor: c.processor,
    seed: c.seed,
    inputSeed: c.inputSeed,
    sampleRate: c.sampleRate,
    seconds: c.seconds,
    frames: first.length / 2,
    channels: 2,
    bytes: bytes.length,
    sha256: sha256(bytes),
    ...s,
    file,
    params: r1.params,
  });
  totalEffectFrames += first.length / 2;
  console.log(`${c.id.padEnd(34)} ${first.length / 2} trames  crête ${s.peakDbfs} dBFS`);
}

manifest.totals = {
  cases: manifest.cases.length,
  synthCases: synthCases.length,
  drumCases: drumCases.length,
  effectCases: pfxCases.length + processorCases.length,
  synthFrames: totalSynthFrames,
  drumFrames: totalDrumFrames,
  effectFrames: totalEffectFrames,
};
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`\nOK : ${manifest.totals.cases} cas, tous rendus deux fois à l’identique.`);
console.log(`Synthés : ${synthCases.length} cas, ${totalSynthFrames} trames stéréo. Batterie : ${drumCases.length} algorithmes, ${totalDrumFrames} trames mono.`);
console.log(`Effets : ${pfxCases.length} emplacements tb-pfx + ${processorCases.length} processeurs seuls, ${totalEffectFrames} trames stéréo.`);
console.log(`Manifeste : ${path.join(outDir, 'manifest.json')}`);
