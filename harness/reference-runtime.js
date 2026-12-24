#!/usr/bin/env node
/* Exécution de la référence JS dans Node, sans navigateur.
 * Point de départ : annexe du brief. Sert uniquement aux essais de phase 0.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', 'reference');
const SR_DEFAULT = 48000;

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

/* Même mulberry32 que TB_RNG (moteur/schema-params.js) et que l'annexe du brief.
 * La remise à la graine 1 est locale à chaque rendu. */
function seededMath(seed = 1) {
  let etat = seed | 0;
  const M = Object.create(Math);
  M.random = () => {
    etat = (etat + 0x6D2B79F5) | 0;
    let t = Math.imul(etat ^ (etat >>> 15), etat | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  M.getSeedState = () => etat;
  return M;
}

const DEFAULTS_FILES = [
  'interface/outils-communs',
  'moteur/schema-params',
  'moteur/anti-repetition',
  'moteur/batterie',
  'moteur/aleatoire',
  'moteur/dnb-presets',
  'moteur/instruments',
  'moteur/modules',
  ...['303', 'bassline', 'tts', 'echantillons', 'voix', 'acoustique'].map((m) => 'moteur/modules/module-' + m),
  'sources/moteur/01-constantes',
  'sources/moteur/02-reglages-par-defaut',
  'sources/moteur/30-demarquage',
  'sources/moteur/21-arpegiateur',
  'sources/moteur/13-aleatoire',
];

let _defaults = null;

function defaults() {
  if (_defaults) return _defaults;
  const app = vm.createContext({ Math, console, self: {} });
  const src = DEFAULTS_FILES.map((f) => read(f + '.js')).join('\n;\n');
  vm.runInContext(src, app, { filename: 'reference-defaults-assembly.js' });
  const reglages = vm.runInContext(
    '(k) => (typeof DEFS !== "undefined" && DEFS[k] ? DEFS[k]() : TB_MODULES[k] && TB_MODULES[k].defaults())',
    app
  );
  _defaults = { app, reglages };
  return _defaults;
}

function createWorklet(seed = 1, sr = SR_DEFAULT) {
  const M = seededMath(seed);
  const procs = {};
  const wk = vm.createContext({
    Math: M,
    sampleRate: sr,
    currentTime: 0,
    currentFrame: 0,
    console,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = { postMessage() {}, onmessage: null };
      }
    },
    registerProcessor: (name, Class) => {
      procs[name] = Class;
    },
  });
  vm.runInContext(read('moteur/engine/worklet.js'), wk, { filename: 'reference/moteur/engine/worklet.js' });
  return { wk, procs, M };
}

/* Rendu d'une note de synthé, par blocs de 128, comme l'annexe du brief.
 * Le note-on est délivré à currentTime = 0. La note n'est pas relâchée.
 * Retourne des Float32Array stéréo séparés. */
function renderSynth(kind = 'fm', opts = {}) {
  const sr = opts.sr || SR_DEFAULT;
  const seconds = opts.seconds == null ? 1 : opts.seconds;
  const seed = opts.seed == null ? 1 : opts.seed;
  const note = opts.note == null ? 60 : opts.note;
  const velocity = opts.velocity == null ? 1 : opts.velocity;
  const { app, reglages } = defaults();
  const params = JSON.parse(JSON.stringify(Object.assign({}, reglages('fm'), reglages(kind))));
  if (opts.params) {
    for (const [k, v] of Object.entries(opts.params)) params[k] = v;
  }
  const { wk, procs } = createWorklet(seed, sr);
  const P = new procs['tb-synth']({ processorOptions: { kind, params } });
  P.port.onmessage({ data: { y: 'on', n: note, v: velocity } });

  const total = Math.ceil(seconds * sr);
  const Lout = new Float32Array(total);
  const Rout = new Float32Array(total);
  const L = new Float32Array(128);
  const R = new Float32Array(128);
  let written = 0;
  for (let b = 0; written < total; b++) {
    const frame = b * 128;
    wk.currentTime = frame / sr;
    wk.currentFrame = frame;
    L.fill(0);
    R.fill(0);
    P.process([], [[L, R]]);
    const n = Math.min(128, total - written);
    Lout.set(L.subarray(0, n), written);
    Rout.set(R.subarray(0, n), written);
    written += n;
  }
  return { left: Lout, right: Rout, sampleRate: sr, seconds, seed };
}

function createDrum(seed = 1) {
  const M = seededMath(seed);
  const context = vm.createContext({ Math: M, console, self: {} });
  vm.runInContext(read('moteur/batterie.js'), context, { filename: 'reference/moteur/batterie.js' });
  const drum = vm.runInContext('TB_DRUM_DSP()', context);
  return { drum, context, M };
}

/* Rendu d'une batterie. Par défaut : piste 1 du kit de démonstration
 * (algorithme « fold »), mêmes réglages de base que defKit(). Les réglages
 * supplémentaires sont transmis à TB_DRUM_DSP().render. */
function renderDrum(opts = {}) {
  const sr = opts.sr || SR_DEFAULT;
  const seed = opts.seed == null ? 1 : opts.seed;
  const { app } = defaults();
  const kit = vm.runInContext('defKit()', app);
  const kv = kit.v[opts.track == null ? 0 : opts.track];
  const RK = ['tune', 'decay', 'p1', 'p2', 'click', 'punch', 'pcurve', 'sat', 'noise', 'ndec', 'ncol', 'crush'];
  const P = Object.assign({}, opts.params || {});
  for (const k of ['algo', 'mode']) if (P[k] == null) P[k] = kv[k];
  for (const k of RK) if (P[k] == null) P[k] = kv.p[k];
  if (P.nt == null) P.nt = 0;
  if (P.q == null) P.q = 0;
  if (opts.algoId) {
    const { drum } = createDrum(seed);
    const idx = drum.ALGOS.findIndex((a) => a.id === opts.algoId);
    if (idx < 0) throw new Error('Algorithme inconnu : ' + opts.algoId);
    P.algo = idx;
  }
  const { drum } = createDrum(seed);
  const samples = drum.render(P, sr);
  return {
    mono: samples,
    sampleRate: sr,
    seed,
    algorithm: drum.ALGOS[P.algo],
    params: P,
  };
}

function compare(a, b) {
  if (a.length !== b.length) throw new Error(`Longueurs différentes : ${a.length} contre ${b.length}`);
  let peakAbs = 0;
  let sumSq = 0;
  let firstDiff = -1;
  let maxIndex = -1;
  let equal = true;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    if (d !== 0) {
      equal = false;
      if (firstDiff < 0) firstDiff = i;
    }
    const ad = Math.abs(d);
    if (ad > peakAbs) {
      peakAbs = ad;
      maxIndex = i;
    }
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) {
      return { equal: false, nonFinite: true, firstDiff: i, maxIndex: i, peakAbs: Infinity, rmsDbfs: Infinity };
    }
    sumSq += d * d;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, a.length));
  return {
    equal,
    length: a.length,
    firstDiff,
    maxIndex,
    peakAbs,
    peakDbfs: peakAbs > 0 ? 20 * Math.log10(peakAbs) : -Infinity,
    rms,
    rmsDbfs: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
  };
}

function interleave(left, right) {
  const out = new Float32Array(left.length * 2);
  for (let i = 0; i < left.length; i++) {
    out[2 * i] = left[i];
    out[2 * i + 1] = right[i];
  }
  return out;
}

module.exports = {
  ROOT,
  SR_DEFAULT,
  read,
  seededMath,
  defaults,
  createWorklet,
  renderSynth,
  createDrum,
  renderDrum,
  compare,
  interleave,
};
