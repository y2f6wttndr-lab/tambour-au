#!/usr/bin/env node
/* Comparateur automatique des références de la phase 1.
 *
 *   node harness/compare.js --golden golden/phase1 --candidate DIR
 *       [--mode rms|spectral|exact] [--threshold -80] [--tol-db 0.5]
 *       [--filter pfx/] [--json rapport.json]
 *
 * rms      : même longueur, écart RMS du résidu en dBFS (défaut ≤ −80).
 * exact    : égalité octet pour octet.
 * spectral : énergie par tiers d'octave (20 Hz–20 kHz), écart max ≤ tol-db.
 *            Option destinée aux remplacements de nœuds Web Audio natifs.
 * Le manifeste de golden sert de liste de cas et de format (canaux).
 * Aucun alignement automatique : une longueur différente est un échec explicite.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function usage(msg) {
  if (msg) console.error(msg);
  console.error('Usage : node harness/compare.js --golden DIR --candidate DIR [--mode rms|spectral|exact] [--threshold -80] [--tol-db 0.5] [--filter substr] [--json fichier]');
  process.exit(2);
}

const args = process.argv.slice(2);
let golden = null, candidate = null, mode = 'rms', threshold = -80, tolDb = 0.5, filter = '', jsonOut = null;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--golden') golden = args[++i];
  else if (a === '--candidate') candidate = args[++i];
  else if (a === '--mode') mode = args[++i];
  else if (a === '--threshold') threshold = Number(args[++i]);
  else if (a === '--tol-db') tolDb = Number(args[++i]);
  else if (a === '--filter') filter = args[++i] || '';
  else if (a === '--json') jsonOut = args[++i];
  else usage('Argument inconnu : ' + a);
}
if (!golden || !candidate) usage('--golden et --candidate sont requis.');
if (!['rms', 'spectral', 'exact'].includes(mode)) usage('Mode inconnu : ' + mode);
if (!Number.isFinite(threshold) || !Number.isFinite(tolDb)) usage('Seuil invalide.');

function readF32(file) {
  const b = fs.readFileSync(file);
  if (b.length % 4 !== 0) throw new Error('Taille non multiple de 4 : ' + file);
  const a = new Float32Array(b.length / 4);
  for (let i = 0; i < a.length; i++) a[i] = b.readFloatLE(i * 4);
  return { samples: a, bytes: b };
}
function sha256(b) { return crypto.createHash('sha256').update(b).digest('hex'); }
function db(x) { return x > 0 ? 10 * Math.log10(x) : -Infinity; }

function rmsCompare(a, b) {
  if (a.length !== b.length) return { pass: false, error: `longueurs ${a.length} / ${b.length}` };
  let sum = 0, peak = 0, nonFinite = 0, maxIndex = -1, firstDifferent = -1;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) { nonFinite++; continue; }
    const d = a[i] - b[i];
    if (d !== 0 && firstDifferent < 0) firstDifferent = i;
    const ad = Math.abs(d);
    if (ad > peak) { peak = ad; maxIndex = i; }
    sum += d * d;
  }
  const rms = Math.sqrt(sum / Math.max(1, a.length));
  const rmsDbfs = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
  return {
    pass: nonFinite === 0 && rmsDbfs <= threshold,
    nonFinite, rms, rmsDbfs, peak, peakDbfs: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
    firstDifferent, maxIndex,
    ...(nonFinite ? { error: `${nonFinite} échantillons non finis` } : {}),
    ...(rmsDbfs > threshold ? { error: `résidu ${rmsDbfs.toFixed(3)} dBFS > ${threshold} dBFS` } : {}),
  };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wRe = Math.cos(ang), wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let r = 1, m = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + len / 2] * r - im[i + j + len / 2] * m;
        const vIm = re[i + j + len / 2] * m + im[i + j + len / 2] * r;
        re[i + j] = uRe + vRe; im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe; im[i + j + len / 2] = uIm - vIm;
        const nr = r * wRe - m * wIm;
        m = r * wIm + m * wRe;
        r = nr;
      }
    }
  }
}

function thirdOctaveCenters() {
  // Les fréquences normalisées usuelles du 1/3 d'octave, de 20 Hz à 20 kHz.
  return [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400,
    500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300,
    8000, 10000, 12500, 16000, 20000];
}

function bandPowers(samples, channels, sr) {
  const frames = samples.length / channels;
  let n = 1;
  while (n * 2 <= Math.min(16384, frames)) n *= 2;
  if (n < 256) return { n, bands: [], note: 'signal trop court' };
  const centers = thirdOctaveCenters();
  const bands = centers.map((c) => ({
    center: c, lo: c * Math.pow(2, -1 / 6), hi: c * Math.pow(2, 1 / 6),
    power: 0, bins: 0,
  }));
  const binHz = sr / n;
  const binBand = new Int16Array(n / 2 + 1).fill(-1);
  for (let k = 1; k <= n / 2; k++) {
    const f = k * binHz;
    for (let b = 0; b < bands.length; b++) {
      if (f >= bands[b].lo && f < bands[b].hi) { binBand[k] = b; bands[b].bins++; break; }
    }
  }
  const win = new Float64Array(n);
  let sumW2 = 0;
  for (let i = 0; i < n; i++) {
    win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
    sumW2 += win[i] * win[i];
  }
  const hop = Math.max(1, n >> 1);
  const re = new Float64Array(n), im = new Float64Array(n);
  let frameCount = 0;
  for (let ch = 0; ch < channels; ch++) {
    for (let start = 0; start + n <= frames; start += hop) {
      for (let i = 0; i < n; i++) {
        re[i] = samples[(start + i) * channels + ch] * win[i];
        im[i] = 0;
      }
      fft(re, im);
      frameCount++;
      for (let k = 1; k < n / 2; k++) {
        const b = binBand[k];
        if (b >= 0) bands[b].power += 2 * (re[k] * re[k] + im[k] * im[k]) / (n * sumW2);
      }
    }
  }
  const framesPerChannel = frameCount / channels;
  for (const b of bands) b.power = framesPerChannel > 0 ? b.power / (framesPerChannel * channels) : 0;
  return {
    n, frames, channels,
    bands: bands.filter((b) => b.bins > 0).map((b) => ({ center: b.center, power: b.power, db: db(b.power) })),
  };
}

function spectralCompare(a, b, channels, sr) {
  if (a.length !== b.length) return { pass: false, error: `longueurs ${a.length} / ${b.length}` };
  const A = bandPowers(a, channels, sr);
  const B = bandPowers(b, channels, sr);
  if (A.n !== B.n) return { pass: false, error: 'fenêtres FFT différentes' };
  const mapB = new Map(B.bands.map((x) => [x.center, x]));
  const floor = 1e-12; // −120 dB de puissance moyenne
  let worst = null, compared = 0;
  for (const x of A.bands) {
    const y = mapB.get(x.center);
    if (!y) continue;
    if (x.power < floor && y.power < floor) continue;
    compared++;
    const diff = Math.abs(db(Math.max(x.power, 1e-30)) - db(Math.max(y.power, 1e-30)));
    if (!worst || diff > worst.diff) worst = { center: x.center, diff, goldenDb: db(x.power), candidateDb: db(y.power) };
  }
  const pass = compared > 0 && worst != null && worst.diff <= tolDb;
  return {
    pass, compared, nfft: A.n,
    worst: worst ? {
      centerHz: worst.center,
      diffDb: +worst.diff.toFixed(4),
      goldenDb: +worst.goldenDb.toFixed(3),
      candidateDb: +worst.candidateDb.toFixed(3),
    } : null,
    ...(worst == null ? { error: 'aucune bande commune au-dessus du plancher' } : {}),
    ...(worst && worst.diff > tolDb ? { error: `écart ${worst.diff.toFixed(3)} dB > ${tolDb} dB (${worst.center} Hz)` } : {}),
  };
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(path.join(golden, 'manifest.json'), 'utf8'));
} catch (e) {
  console.error('Manifeste illisible dans --golden : ' + e.message);
  process.exit(2);
}

const cases = manifest.cases.filter((c) => !filter || c.id.includes(filter));
const report = {
  mode, threshold, tolDb, filter,
  golden: path.resolve(golden), candidate: path.resolve(candidate),
  total: cases.length, passed: 0, failed: 0, missing: [], failures: [], results: [],
};

for (const c of cases) {
  const gPath = path.join(golden, c.file);
  const cPath = path.join(candidate, c.file);
  if (!fs.existsSync(cPath)) {
    report.missing.push(c.id);
    report.failed++;
    report.results.push({ id: c.id, category: c.category, pass: false, error: 'fichier candidat absent' });
    console.error(`FAIL ${c.id} : fichier absent`);
    continue;
  }
  let A, B;
  try {
    A = readF32(gPath);
    B = readF32(cPath);
  } catch (e) {
    report.failed++;
    report.failures.push({ id: c.id, error: e.message });
    console.error(`FAIL ${c.id} : ${e.message}`);
    continue;
  }
  if (sha256(A.bytes) !== c.sha256) {
    report.failed++;
    report.failures.push({ id: c.id, error: 'golden ne correspond pas au manifeste' });
    console.error(`FAIL ${c.id} : golden altéré`);
    continue;
  }
  let res;
  if (mode === 'exact') {
    const pass = A.bytes.equals(B.bytes);
    res = { pass, error: pass ? undefined : 'octets différents' };
  } else if (mode === 'spectral') {
    res = spectralCompare(A.samples, B.samples, c.channels, c.sampleRate);
  } else {
    res = rmsCompare(A.samples, B.samples);
  }
  if (res.pass) report.passed++; else report.failed++;
  report.results.push({ id: c.id, category: c.category, ...res });
  let detail = '';
  if (mode === 'rms') detail = res.rmsDbfs == null ? '' : `résidu ${Number.isFinite(res.rmsDbfs) ? res.rmsDbfs.toFixed(2) : '-inf'} dBFS`;
  if (mode === 'spectral' && res.worst) detail = `max ${res.worst.diffDb} dB à ${res.worst.centerHz} Hz (${res.compared} bandes, N=${res.nfft})`;
  console.log(`${res.pass ? 'PASS' : 'FAIL'} ${c.id.padEnd(34)} ${detail}${res.error ? ' — ' + res.error : ''}`);
}

report.ok = report.failed === 0 && report.total > 0;
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(`\n${report.ok ? 'OK' : 'ÉCHEC'} : ${report.passed}/${report.total} cas conformes (mode ${mode}, seuil ${threshold} dBFS, tolérance ${tolDb} dB).`);
process.exit(report.ok ? 0 : 1);
