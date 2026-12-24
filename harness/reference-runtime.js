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
  // Sans opts.events, comportement historique de la phase 0 : une note tenue
  // à t=0. Avec opts.events, chaque événement porte `at` en secondes et est
  // placé à l'échantillon près par le processeur tb-synth (on/off, changements).
  let events;
  if (opts.events) {
    events = opts.events.map((e) => {
      const m = Object.assign({}, e);
      if (m.at != null) {
        m.t = m.at;
        delete m.at;
      }
      return m;
    });
  } else {
    events = [{ t: 0, y: 'on', n: note, v: velocity }];
  }
  const P = new procs['tb-synth']({ processorOptions: { kind, params, events } });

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
  return { left: Lout, right: Rout, sampleRate: sr, seconds, seed, params, kind };
}

/* Construit les paramètres d'un preset nommé de la référence.
 * Les presets FM et NAPPE sont dans STY.FPRE / STY.NPRE sous {p, root}.
 * Les presets ANIMAL et VOIX sont des surcharges directes (avec root éventuel).
 * Les modules ont leur table presets dans TB_MODULES[kind].
 */
function getSynthPreset(kind, name) {
  const { app, reglages } = defaults();
  const base = JSON.parse(JSON.stringify(Object.assign({}, reglages('fm'), reglages(kind))));
  let preset = null;
  let root = null;
  const q = JSON.stringify(name);
  if (kind === 'fm' || kind === 'nappe') {
    const table = kind === 'fm' ? 'STY.FPRE' : 'STY.NPRE';
    const entry = vm.runInContext(`${table}[${q}]`, app);
    if (!entry) throw new Error(`Preset ${kind}/${name} inconnu`);
    preset = entry.p;
    if (entry.root != null) root = entry.root;
  } else if (kind === 'animal') {
    const entry = vm.runInContext(`STY.APRE[${q}]`, app);
    if (!entry) throw new Error(`Preset ${kind}/${name} inconnu`);
    preset = Object.assign({}, entry);
    if (preset.root != null) {
      root = preset.root;
      delete preset.root;
    }
  } else if (kind === 'voix') {
    const entry = vm.runInContext(`STY.VPRE[${q}]`, app);
    if (!entry) throw new Error(`Preset ${kind}/${name} inconnu`);
    preset = entry;
  } else {
    const entry = vm.runInContext(
      `TB_MODULES[${JSON.stringify(kind)}] && TB_MODULES[${JSON.stringify(kind)}].presets && TB_MODULES[${JSON.stringify(kind)}].presets[${q}]`,
      app
    );
    if (!entry) throw new Error(`Preset ${kind}/${name} inconnu`);
    preset = entry;
  }
  Object.assign(base, JSON.parse(JSON.stringify(preset)));
  return { params: base, root };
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

/* Signal d'entrée déterministe des effets seuls : deux tonalités stéréo,
 * un souffle léger et des impulsions courtes, présents pendant 1,28 s, puis
 * 1,28 s de silence pour laisser sortir les queues (réverbe, délais). */
function makePfxInput(sr = SR_DEFAULT, seconds = 2.56, seed = 1) {
  const left = new Float32Array(Math.round(seconds * sr));
  const right = new Float32Array(Math.round(seconds * sr));
  const M = seededMath(seed);
  const active = 1.28;
  const clicks = [0.25, 0.5, 0.75, 1.0];
  for (let i = 0; i < left.length; ++i) {
    const t = i / sr;
    if (t >= active) continue;
    const env = Math.min(1, t / 0.004) * Math.min(1, (active - t) / 0.04);
    let l = 0.18 * Math.sin(2 * Math.PI * 220 * t) + 0.08 * Math.sin(2 * Math.PI * 1760 * t);
    let r = 0.18 * Math.sin(2 * Math.PI * 330 * t) + 0.08 * Math.sin(2 * Math.PI * 1320 * t);
    const n = (M.random() * 2 - 1) * 0.05;
    l = env * (l + n);
    r = env * (r + n);
    for (const tc of clicks) {
      const dt = t - tc;
      if (dt >= 0 && dt < 0.012) {
        const c = 0.35 * Math.exp(-dt / 0.002);
        l += c;
        r -= c;
      }
    }
    left[i] = l;
    right[i] = r;
  }
  return { left, right };
}

/* Rend un seul emplacement d'effet de jeu (tb-pfx) sur le signal d'entrée
 * ci-dessus. Par défaut : x = 0,8 pour tous les emplacements, ef x seul actif,
 * BPM 120 et réglages humains par défaut. Le RNG du worklet est remis à la
 * graine 1 avant chaque rendu, car la dérive HUMAIN utilise Math.random(). */
function renderPfx(index, opts = {}) {
  if (!Number.isInteger(index) || index < 0 || index >= 18)
    throw new Error('Index d’effet invalide : ' + index);
  const sr = opts.sr || SR_DEFAULT;
  const seed = opts.seed == null ? 1 : opts.seed;
  const seconds = opts.seconds == null ? 2.56 : opts.seconds;
  const input = opts.input || makePfxInput(sr, seconds, opts.inputSeed == null ? 1 : opts.inputSeed);
  if (input.left.length !== Math.round(seconds * sr)) throw new Error('Longueur d’entrée inattendue');
  const on = new Array(18).fill(0);
  on[index] = 1;
  const x = new Array(18).fill(opts.x == null ? 0.8 : opts.x);
  if (opts.xs) for (let k = 0; k < 18; ++k) if (opts.xs[k] != null) x[k] = opts.xs[k];
  const cf = Object.assign({ mix: 0.8, att: 0.35, hum: 0.5, sw: 1, shuf: 0 }, opts.cf || {});
  const { wk, procs } = createWorklet(seed, sr);
  const P = new procs['tb-pfx']({
    processorOptions: { bpm: opts.bpm || 120, t0: 0, run: 1, on, x, cf },
  });
  const total = input.left.length;
  const outL = new Float32Array(total);
  const outR = new Float32Array(total);
  for (let frame = 0; frame < total; frame += 128) {
    wk.currentTime = frame / sr;
    wk.currentFrame = frame;
    const inL = input.left.subarray(frame, frame + 128);
    const inR = input.right.subarray(frame, frame + 128);
    const L = new Float32Array(128);
    const R = new Float32Array(128);
    P.process([[inL, inR]], [[L, R]]);
    const n = Math.min(128, total - frame);
    outL.set(L.subarray(0, n), frame);
    outR.set(R.subarray(0, n), frame);
  }
  return { left: outL, right: outR, sampleRate: sr, seed, seconds, index, input };
}

function runEffectProcessor(name, makeProcessor, invoke, opts = {}) {
  const sr = opts.sr || SR_DEFAULT;
  const seed = opts.seed == null ? 1 : opts.seed;
  const seconds = opts.seconds == null ? 2.56 : opts.seconds;
  const input = opts.input || makePfxInput(sr, seconds, opts.inputSeed == null ? 1 : opts.inputSeed);
  const total = input.left.length;
  const { wk, procs } = createWorklet(seed, sr);
  const P = makeProcessor(procs[name]);
  const outL = new Float32Array(total);
  const outR = new Float32Array(total);
  for (let frame = 0; frame < total; frame += 128) {
    wk.currentTime = frame / sr;
    wk.currentFrame = frame;
    const inL = input.left.subarray(frame, frame + 128);
    const inR = input.right.subarray(frame, frame + 128);
    const L = new Float32Array(128);
    const R = new Float32Array(128);
    invoke(P, inL, inR, L, R, wk);
    const n = Math.min(128, total - frame);
    outL.set(L.subarray(0, n), frame);
    outR.set(R.subarray(0, n), frame);
  }
  return { left: outL, right: outR, sampleRate: sr, seed, seconds, input };
}

/* Compresseur/limiteur tb-dyn, réglages non neutres, k-rate. */
function renderDyn(opts = {}) {
  const params = Object.assign(
    { threshold: -18, knee: 6, ratio: 4, attack: 0.005, release: 0.2, autoMakeup: 1 },
    opts.params || {}
  );
  const P = (cls) => {
    const p = new cls({ processorOptions: { clip: !!opts.clip } });
    const arrays = {};
    for (const k of Object.keys(params)) arrays[k] = new Float32Array([params[k]]);
    const orig = p.process.bind(p);
    p.process = (ins, outs) => orig(ins, outs, arrays);
    return p;
  };
  const r = runEffectProcessor('tb-dyn', P,
    (p, inL, inR, L, R) => p.process([[inL, inR]], [[L, R]]), opts);
  r.params = params;
  return r;
}

/* Insert de piste tb-ins avec EQ, filtre+LFO, grain, drive, compresseur et
 * sortie tous non neutres. Le temps de référence du LFO est 0. */
function renderIns(opts = {}) {
  const params = Object.assign({
    lo: 0.25, mid: 0.2, mf: 0.5, hi: 0.2, flt: -0.35, res: 0.5, lfr: 0.5,
    lfd: 0.3, bits: 0.35, sr: 0.35, drv: 0.35, cmp: 0.45, crel: 0.35, out: 0.5,
  }, opts.params || {});
  const P = (cls) => new cls({ processorOptions: { p: params, bpm: 120, t0: 0 } });
  const r = runEffectProcessor('tb-ins', P,
    (p, inL, inR, L, R) => p.process([[inL, inR]], [[L, R]]), opts);
  r.params = params;
  return r;
}

/* Mastering tb-mst actif, réglages d'un préréglage intermédiaire explicite. */
function renderMst(opts = {}) {
  const params = Object.assign({
    on: 1, tB: [1, -1, 0, -5], auto: 0.5, rng: 4, st: [0, 1.5, 0, -4],
    thr: -14, ra: 3, at: 0.02, rl: 0.2, kn: 6, cmix: 0.7, schp: 90,
    drv: 0.2, smix: 0.5, wid: 1.1, mono: 120, monoA: 0.8, lu: -13, ag: 1,
    ceil: -1, lrl: 0.08,
  }, opts.params || {});
  const P = (cls) => new cls({ processorOptions: { p: params } });
  const r = runEffectProcessor('tb-mst', P,
    (p, inL, inR, L, R) => p.process([[inL, inR]], [[L, R]]), opts);
  r.params = params;
  return r;
}

module.exports = {
  ROOT,
  SR_DEFAULT,
  read,
  seededMath,
  defaults,
  createWorklet,
  renderSynth,
  getSynthPreset,
  createDrum,
  renderDrum,
  compare,
  interleave,
  makePfxInput,
  renderPfx,
  renderDyn,
  renderIns,
  renderMst,
};
