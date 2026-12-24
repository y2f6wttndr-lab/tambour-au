#!/usr/bin/env node
/* Rend les deux signaux de référence de la phase 0 et vérifie le déterminisme.
 * Usage : node harness/render-reference.js golden
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const rt = require('./reference-runtime');

const outDir = process.argv[2] || path.join(__dirname, '..', 'golden');
fs.mkdirSync(outDir, { recursive: true });

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function peakAndRms(samples) {
  let peak = 0;
  let sumSq = 0;
  for (const x of samples) {
    const a = Math.abs(x);
    if (a > peak) peak = a;
    sumSq += x * x;
  }
  return {
    peak: +peak.toFixed(9),
    peakDbfs: peak > 0 ? +(20 * Math.log10(peak)).toFixed(4) : null,
    rmsDbfs: sumSq > 0 ? +(10 * Math.log10(sumSq / samples.length)).toFixed(4) : null,
  };
}

/* WAV IEEE float, entrelacé, utilisé seulement comme copie écoutable.
 * Le fichier .f32 brut est la référence exacte pour les comparaisons. */
function writeWavFloat(file, channels, sampleRate, interleaved) {
  const n = interleaved.length;
  const channelCount = channels.length;
  const dataBytes = n * 4;
  const b = Buffer.alloc(44 + dataBytes);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + dataBytes, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20);
  b.writeUInt16LE(channelCount, 22);
  b.writeUInt32LE(sampleRate, 24);
  b.writeUInt32LE(sampleRate * channelCount * 4, 28);
  b.writeUInt16LE(channelCount * 4, 32);
  b.writeUInt16LE(32, 34);
  b.write('data', 36);
  b.writeUInt32LE(dataBytes, 40);
  Buffer.from(interleaved.buffer, interleaved.byteOffset, dataBytes).copy(b, 44);
  fs.writeFileSync(file, b);
}

const fm1 = rt.renderSynth('fm', { seconds: 1, seed: 1, sr: 48000, note: 60, velocity: 1 });
const fm2 = rt.renderSynth('fm', { seconds: 1, seed: 1, sr: 48000, note: 60, velocity: 1 });
if (!rt.compare(fm1.left, fm2.left).equal || !rt.compare(fm1.right, fm2.right).equal) {
  throw new Error('FM : deux rendus avec la même graine diffèrent');
}
const fmInterleaved = rt.interleave(fm1.left, fm1.right);
const fmPath = path.join(outDir, 'fm-default-48k-seed1.f32');
fs.writeFileSync(fmPath, Buffer.from(fmInterleaved.buffer, fmInterleaved.byteOffset, fmInterleaved.byteLength));
writeWavFloat(path.join(outDir, 'fm-default-48k-seed1.wav'), [fm1.left, fm1.right], 48000, fmInterleaved);

const dr1 = rt.renderDrum({ seed: 1, sr: 48000, track: 0 });
const dr2 = rt.renderDrum({ seed: 1, sr: 48000, track: 0 });
if (!rt.compare(dr1.mono, dr2.mono).equal) {
  throw new Error('Batterie : deux rendus avec la même graine diffèrent');
}
const drPath = path.join(outDir, 'fold-default-48k-seed1.f32');
fs.writeFileSync(drPath, Buffer.from(dr1.mono.buffer, dr1.mono.byteOffset, dr1.mono.byteLength));
writeWavFloat(path.join(outDir, 'fold-default-48k-seed1.wav'), [dr1.mono], 48000, dr1.mono);

const fmBuf = fs.readFileSync(fmPath);
const drBuf = fs.readFileSync(drPath);
const manifest = {
  format: 'tambour-au-reference-v1',
  referenceCommit: 'c054e6a1c1bdc4419f8f45d66a6e67fcfb5d166e',
  sampleRate: 48000,
  seed: 1,
  interleaving: 'little-endian Float32; stéréo L,R entrelacé pour fm; mono pour la batterie',
  deterministic: { sameSeedRerenderByteEqual: true },
  signals: {
    fm: {
      file: path.basename(fmPath),
      note: 60,
      velocity: 1,
      heldSeconds: 1,
      frames: fm1.left.length,
      channels: 2,
      bytes: fmBuf.length,
      sha256: sha256(fmBuf),
      ...peakAndRms(fmInterleaved),
    },
    drum: {
      file: path.basename(drPath),
      algorithmIndex: 0,
      algorithmId: dr1.algorithm.id,
      algorithmName: dr1.algorithm.n,
      source: 'defKit().v[0], note de base, quant=0',
      frames: dr1.mono.length,
      channels: 1,
      bytes: drBuf.length,
      sha256: sha256(drBuf),
      ...peakAndRms(dr1.mono),
      params: dr1.params,
    },
  },
};
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(JSON.stringify(manifest, null, 2));
console.log(`OK : deux rendus identiques pour chaque signal. Sortie : ${outDir}`);
