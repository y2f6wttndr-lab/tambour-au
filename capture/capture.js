/* Capture Safari/iPad de la phase 1. À servir en HTTPS (GitHub Pages) pour
 * qu’AudioWorklet et crypto.subtle soient disponibles. Le Zip est un simple
 * archivage « store » : les .f32 qu’il contient sont la référence exacte.
 */
'use strict';
(function () {
  const TA = globalThis.TB_AUDIO;
  if (!TA) throw new Error('TB_AUDIO absent : les scripts de reference/sources/moteur-audio ne sont pas chargés');
  const SR = 48000;
  const SEED = 1;
  const logEl = document.getElementById('log');
  const runBtn = document.getElementById('run');
  const downloadLink = document.getElementById('download');

  function log(message, cls) {
    const line = document.createElement('span');
    if (cls) line.className = cls;
    line.textContent = message + '\n';
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function nextTurn() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function seeded(seed) {
    let etat = seed | 0;
    return function () {
      etat = (etat + 0x6D2B79F5) | 0;
      let t = Math.imul(etat ^ (etat >>> 15), etat | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seedMain(seed) {
    Math.random = seeded(seed);
  }

  function seededWorkletSource(source, seed) {
    return '(() => {\n' +
      "  'use strict';\n" +
      '  let etat = (' + (seed | 0) + ');\n' +
      '  const mulberry = function () {\n' +
      '    etat = (etat + 0x6D2B79F5) | 0;\n' +
      '    let t = Math.imul(etat ^ (etat >>> 15), etat | 1);\n' +
      '    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);\n' +
      '    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;\n' +
      '  };\n' +
      "  Object.defineProperty(Math, 'random', { value: mulberry, writable: true, configurable: true });\n" +
      '})();\n' + source;
  }

  let workletText = null;
  async function getWorkletText() {
    if (workletText != null) return workletText;
    const url = new URL('../reference/moteur/engine/worklet.js', location.href).href;
    const r = await fetch(url, { cache: 'force-cache' });
    if (!r.ok) throw new Error('fetch worklet : HTTP ' + r.status + ' ' + url);
    workletText = await r.text();
    return workletText;
  }

  // Même signal que makePfxInput() du harnais Node : deux sinusoïdes par canal,
  // un léger bruit déterministe et quatre impulsions.
  function makeInput(seconds, seed) {
    const frames = Math.round(seconds * SR);
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    const random = seeded(seed);
    const active = 1.28;
    const clicks = [0.25, 0.5, 0.75, 1.0];
    for (let i = 0; i < frames; ++i) {
      const t = i / SR;
      if (t >= active) continue;
      const env = Math.min(1, t / 0.004) * Math.min(1, (active - t) / 0.04);
      let l = 0.18 * Math.sin(2 * Math.PI * 220 * t) + 0.08 * Math.sin(2 * Math.PI * 1760 * t);
      let r = 0.18 * Math.sin(2 * Math.PI * 330 * t) + 0.08 * Math.sin(2 * Math.PI * 1320 * t);
      const noise = (random() * 2 - 1) * 0.05;
      l = env * (l + noise);
      r = env * (r + noise);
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
    return { left, right, frames };
  }

  function interleave(left, right) {
    const out = new Float32Array(left.length * 2);
    for (let i = 0; i < left.length; ++i) {
      out[2 * i] = left[i];
      out[2 * i + 1] = right[i];
    }
    return out;
  }

  function interleaveBuffer(buffer) {
    return interleave(buffer.getChannelData(0), buffer.getChannelData(1));
  }

  function f32Bytes(arr) {
    const copy = new Float32Array(arr);
    return new Uint8Array(copy.buffer);
  }

  function bytesEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; ++i) if (a[i] !== b[i]) return false;
    return true;
  }

  function makeAudioBuffer(ctx, input) {
    const b = ctx.createBuffer(2, input.frames, SR);
    b.copyToChannel(input.left, 0);
    b.copyToChannel(input.right, 1);
    return b;
  }

  function stats(arr) {
    let peak = 0, sumSq = 0, nonFinite = 0;
    for (let i = 0; i < arr.length; ++i) {
      const v = arr[i];
      if (!Number.isFinite(v)) { nonFinite++; continue; }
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

  // Compare deux rendus successifs. Le navigateur peut différer de quelques
  // ulps (FFT parallèle) sans que le son change : on rapporte l'écart en dBFS
  // du résidu, avec le seuil de reproductibilité de la phase 1 (−80 dBFS).
  function repeatStats(a, b) {
    if (a.length !== b.length) {
      return { bitExact: false, repeatWithinTolerance: false, repeatResidualDbfs: null };
    }
    let maxAbs = 0, sumSq = 0, changed = 0;
    for (let i = 0; i < a.length; ++i) {
      const d = a[i] - b[i];
      if (d !== 0) changed++;
      const ad = Math.abs(d);
      if (ad > maxAbs) maxAbs = ad;
      sumSq += d * d;
    }
    const rms = Math.sqrt(sumSq / a.length);
    const residualDbfs = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
    return {
      bitExact: changed === 0,
      changedSamples: changed,
      repeatMaxAbs: maxAbs,
      repeatResidualDbfs: Number.isFinite(residualDbfs) ? +residualDbfs.toFixed(3) : null,
      repeatWithinTolerance: residualDbfs <= -80,
    };
  }

  const NATIVE_CASES = [
    {
      id: 'native/drive', brick: 'traitement.drive', seconds: 2.56, worklet: false,
      params: { drive: 0.65 },
    },
    {
      id: 'native/bbd', brick: 'traitement.bbd', seconds: 2.56, worklet: false,
      params: { time: 0.45, fb: 0.4, tone: 0.5, ret: 0.6, mrate: 0.3, mdepth: 0.2, sync: 1, bpm: 120 },
    },
    {
      id: 'native/reverb', brick: 'traitement.reverb', seconds: 2.56, worklet: false,
      params: { size: 0.45, damp: 0.5, pre: 0.15, ret: 0.35 },
    },
    {
      id: 'native/tranche', brick: 'traitement.tranche', seconds: 2.56, worklet: true,
      options: { kind: 'drum' }, connectFx: true,
      params: {
        drive: 0.35, send: 0.3, level: 0.6, pan: 0.25, cutoff: 2400, filtre: 0,
        pfx: 0.4, bpm: 120,
        fx: { lo: 0.25, mid: 0.2, mf: 0.5, hi: 0.2, flt: -0.3, res: 0.4, lfr: 0.5,
              lfd: 0.2, bits: 0.3, sr: 0.3, drv: 0.25, cmp: 0.4, crel: 0.35, out: 0.5 },
      },
    },
  ];

  async function renderNative(spec, input) {
    const ctx = new OfflineAudioContext(2, input.frames, SR);
    seedMain(SEED);
    if (spec.worklet) {
      await TA.worklet.chargerWorklet(ctx, {
        source: seededWorkletSource(await getWorkletText(), SEED),
      });
    }
    const brick = TA.contrat.obtenir(spec.brick);
    const params = Object.assign({}, TA.contrat.valeursParDefaut(brick), spec.params || {});
    if (params.fx) params.fx = Object.assign({}, params.fx);
    const inst = brick.creer(ctx, Object.assign({ params, qualite: 'haute', horsLigne: true }, spec.options || {}));
    const src = ctx.createBufferSource();
    src.buffer = makeAudioBuffer(ctx, input);
    src.connect(inst.entree);
    inst.sorties.out.connect(ctx.destination);
    if (spec.connectFx && inst.sorties.fx) inst.sorties.fx.connect(ctx.destination);
    src.start(0);
    const rendered = await ctx.startRendering();
    try { inst.liberer(); } catch (e) {}
    return rendered;
  }

  async function renderFullMix(seconds, activeSynthTracks, allFm) {
    const activeSynth = activeSynthTracks || ['s5', 's6', 's7', 's8'];
    const workletSource = seededWorkletSource(await getWorkletText(), SEED);
    const frames = Math.ceil(seconds * SR);
    const ctx = new OfflineAudioContext(2, frames, SR);
    // Charger le worklet AVANT de remettre Math.random à la graine : le rendu
    // complet construira son IR de réverbération et ses batteries ensuite.
    await TA.worklet.chargerWorklet(ctx, { source: workletSource });
    seedMain(SEED);
    const moteur = new TA.Moteur(ctx, { qualite: 'haute', horsLigne: true });
    const plan = TA.plan.standard();
    // 20-sources-reglages.js omet `det` dans ses `ops` FM : sans ce champ le
    // calcul de fréquence devient NaN et la source FM est silencieuse. On
    // fournit ici les valeurs de l'application (02-reglages-par-defaut.js)
    // sans modifier la référence.
    const fixedFm = JSON.parse(JSON.stringify(TA.reglagesSynth.pour('fm')));
    fixedFm.ops.forEach((op, i) => {
      op.det = 0;
      op.fhz = 440;
      op.r = 0.3;
      op.vel = i === 1 ? 0.6 : 0.3;
    });
    const eventsByTrack = {
      s5: [{ y: 'on', n: 57, v: 0.9, t: 0.10 }, { y: 'off', n: 57, t: 1.30 }],
      s6: [{ y: 'on', n: 60, v: 1, t: 0.20 }, { y: 'on', n: 67, v: 0.9, t: 0.20 },
           { y: 'off', n: 60, t: 1.60 }, { y: 'off', n: 67, t: 1.60 }],
      s7: [{ y: 'on', n: 74, v: 0.9, t: 0.35 }, { y: 'off', n: 74, t: 1.90 }],
      s8: [{ y: 'on', n: 48, v: 0.85, t: 0.05 }, { y: 'off', n: 48, t: 2.80 }],
    };
    for (const node of plan.noeuds) {
      if (node.brique !== 'source.synthe') continue;
      const opts = Object.assign({}, node.opts || {});
      if (allFm) {
        // Variante déterministe : même graphe et huit pistes actives, mais les
        // quatre sources synthé sont de type FM. Les événements sont passés
        // dans processorOptions.events, pas par postMessage après le montage :
        // un message envoyé avant startRendering() peut arriver trop tard en
        // offline et rendre le placement des notes non déterministe.
        opts.kind = 'fm';
      }
      if (activeSynth.includes(node.id)) opts.events = eventsByTrack[node.id] || [];
      if (opts.kind === 'fm') opts.reglages = fixedFm;
      node.opts = opts;
    }
    moteur.monter(plan);
    try {
      // Batterie : lecture des one-shots déjà rendus par la référence.
      const drum = TB_DRUM_DSP();
      const algoIds = ['fold', 'complex', 'reso', 'achat'];
      for (let i = 0; i < 4; ++i) {
        const index = drum.ALGOS.findIndex((a) => a.id === algoIds[i]);
        const P = {
          algo: index, mode: 0, tune: 0.5, decay: 0.4, p1: 0.5, p2: 0.5,
          click: 0.2, punch: 0.2, pcurve: 0.5, sat: 0.1, noise: 0, ndec: 0.3,
          ncol: 0.6, crush: 0, nt: 0, q: 0,
        };
        const data = drum.render(P, SR);
        const audioBuf = ctx.createBuffer(1, data.length, SR);
        audioBuf.copyToChannel(data, 0);
        const node = moteur.noeud('s' + (i + 1));
        node.brancher(() => ({ buffer: audioBuf, rate: 1 }));
      }
      const s1 = moteur.noeud('s1'), s2 = moteur.noeud('s2');
      const s3 = moteur.noeud('s3'), s4 = moteur.noeud('s4');
      for (const t of [0.05, 0.55, 1.05, 1.55, 2.05, 2.55, 3.05, 3.55]) s1.coup(60, 1, t);
      for (const t of [0.30, 0.80, 1.30, 1.80, 2.30, 2.80, 3.30]) s2.coup(60, 0.8, t);
      for (const t of [0.45, 1.45, 2.45, 3.45]) s3.coup(60, 1, t);
      for (const t of [0.10, 0.35, 0.60, 0.85, 1.10, 1.35, 1.60, 1.85, 2.10, 2.35, 2.60,
                        2.85, 3.10, 3.35, 3.60, 3.85]) s4.coup(60, 0.7, t);
      return await ctx.startRendering();
    } finally {
      try { moteur.liberer(); } catch (e) {}
    }
  }

  function crc32(bytes) {
    // Table CRC32 standard (polynôme 0xEDB88320).
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; ++i) {
      crc ^= bytes[i];
      for (let k = 0; k < 8; ++k) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // Archive ZIP sans compression (méthode 0), suffisante pour quelques Mo.
  function makeZip(files) {
    const enc = new TextEncoder();
    const locals = [], centrals = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
    const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = f.data;
      const crc = crc32(data);
      const lh = new Uint8Array(30 + name.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0, true);
      lv.setUint16(8, 0, true); lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
      lh.set(name, 30);
      locals.push(lh, data);
      const ch = new Uint8Array(46 + name.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true); cv.setUint16(10, 0, true); cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true); cv.setUint16(34, 0, true); cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true); cv.setUint32(42, offset, true); ch.set(name, 46);
      centrals.push(ch);
      offset += lh.length + data.length;
    }
    let centralSize = 0;
    for (const c of centrals) centralSize += c.length;
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
    ev.setUint16(8, centrals.length, true); ev.setUint16(10, centrals.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
    const blob = new Blob(locals.concat(centrals, [end]));
    return blob.arrayBuffer();
  }

  async function sha256Hex(bytes) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function bytesToBase64(bytes) {
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(s);
  }

  async function runCapture() {
    if (runBtn.disabled) return;
    runBtn.disabled = true;
    downloadLink.style.display = 'none';
    logEl.textContent = '';
    try {
      if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1')
        log('Attention : HTTPS est recommandé (AudioWorklet/crypto.subtle).', 'bad');
      const input = makeInput(2.56, 1);
      const inputBytes = f32Bytes(interleave(input.left, input.right));
      const files = [];
      const cases = [];

      log('Signal d’entrée déterministe créé.');
      files.push({ name: 'input/pfx-test.f32', data: inputBytes });
      let allRepeatable = true;

      // Variante déterministe du mix complet : le graphe standard, les huit
      // pistes actives, mais les quatre synthés jouent en FM avec les défauts
      // de l'application (det=0). Les événements sont dans processorOptions.
      log('Mix complet, variante déterministe 4 batteries + 4 FM : premier rendu (4 s)…');
      await nextTurn();
      const detA = interleaveBuffer(await renderFullMix(4.0, undefined, true));
      log('Mix complet déterministe : second rendu…');
      await nextTurn();
      const detB = interleaveBuffer(await renderFullMix(4.0, undefined, true));
      const detRepeat = repeatStats(detA, detB);
      allRepeatable = allRepeatable && detRepeat.repeatWithinTolerance;
      const detBytes = f32Bytes(detA);
      files.push({ name: 'fullmix/standard-fm.f32', data: detBytes });
      const detStats = stats(detA);
      cases.push({
        id: 'fullmix/standard-fm', category: 'fullmix-deterministic',
        plan: 'TA.plan.standard(); s5..s8 kind=fm; reglages FM de l’application',
        seed: SEED, sampleRate: SR, frames: detA.length / 2, channels: 2,
        bytes: detBytes.length, sha256: await sha256Hex(detBytes),
        ...detRepeat, ...detStats, file: 'fullmix/standard-fm.f32',
      });
      log((detRepeat.repeatWithinTolerance ? 'OK   ' : 'ÉCART') + ' fullmix/standard-fm — crête ' +
          (detStats.peakDbfs == null ? 'silence' : detStats.peakDbfs + ' dBFS') +
          (detRepeat.repeatResidualDbfs == null ? ' — deux rendus identiques' : ' — résidu de répétition ' + detRepeat.repeatResidualDbfs + ' dBFS'),
          detRepeat.repeatWithinTolerance ? 'ok' : 'bad');

      // Mix standard d'origine (voix, FM, animal, nappe) : ses voix aléatoires
      // partagent Math.random entre plusieurs AudioWorkletNodes ; l'ordre de
      // traitement des nœuds n'est pas garanti, donc ce rendu sert de référence
      // d'écoute et de niveau, pas de test de répétabilité stricte.
      log('Mix standard d’origine (voix, FM, animal, nappe) : premier rendu…');
      await nextTurn();
      const mixA = interleaveBuffer(await renderFullMix(4.0));
      log('Mix standard d’origine : second rendu…');
      await nextTurn();
      const mixB = interleaveBuffer(await renderFullMix(4.0));
      const mixRepeat = repeatStats(mixA, mixB);
      const mixBytes = f32Bytes(mixA);
      files.push({ name: 'fullmix/standard.f32', data: mixBytes });
      const ms = stats(mixA);
      cases.push({
        id: 'fullmix/standard', category: 'fullmix-reference',
        plan: 'TA.plan.standard()', referenceOnly: true, seed: SEED,
        sampleRate: SR, frames: mixA.length / 2, channels: 2, bytes: mixBytes.length,
        sha256: await sha256Hex(mixBytes), ...mixRepeat, ...ms,
        file: 'fullmix/standard.f32',
      });
      log((mixRepeat.repeatWithinTolerance ? 'OK   ' : 'INFO ') + ' fullmix/standard (référence d’écoute) — crête ' +
          (ms.peakDbfs == null ? 'silence' : ms.peakDbfs + ' dBFS') +
          (mixRepeat.repeatResidualDbfs == null ? ' — deux rendus identiques' : ' — résidu de répétition ' + mixRepeat.repeatResidualDbfs + ' dBFS'),
          mixRepeat.repeatWithinTolerance ? 'ok' : 'bad');

      for (const spec of NATIVE_CASES) {
        log(spec.id + ' : premier rendu…');
        await nextTurn();
        const a = interleaveBuffer(await renderNative(spec, input));
        log(spec.id + ' : second rendu (contrôle de répétabilité)…');
        await nextTurn();
        const b = interleaveBuffer(await renderNative(spec, input));
        const rep = repeatStats(a, b);
        allRepeatable = allRepeatable && rep.repeatWithinTolerance;
        const bytes = f32Bytes(a);
        files.push({ name: spec.id + '.f32', data: bytes });
        const s = stats(a);
        cases.push({
          id: spec.id, category: 'native', brick: spec.brick, params: spec.params,
          options: spec.options || {}, seed: SEED, sampleRate: SR, frames: a.length / 2,
          channels: 2, bytes: bytes.length, sha256: await sha256Hex(bytes),
          ...rep, ...s, file: spec.id + '.f32',
        });
        log((rep.repeatWithinTolerance ? 'OK   ' : 'ÉCART') + ' ' + spec.id + ' — ' +
            (s.peakDbfs == null ? 'silence' : s.peakDbfs + ' dBFS') +
            (rep.repeatResidualDbfs == null ? ' — deux rendus identiques' : ' — résidu de répétition ' + rep.repeatResidualDbfs + ' dBFS'),
          rep.repeatWithinTolerance ? 'ok' : 'bad');
      }

      const manifest = {
        format: 'tambour-au-phase1-safari-capture-v1',
        referenceCommit: 'c054e6a1c1bdc4419f8f45d66a6e67fcfb5d166e',
        sampleRate: SR, seed: SEED,
        repeatabilityToleranceDbfs: -80,
        allRepeatableWithin80Dbfs: allRepeatable,
        repeatabilityGateCases: ['fullmix/standard-fm', 'native/drive', 'native/bbd', 'native/reverb', 'native/tranche'],
        standardReferenceExcludedFromGate: 'fullmix/standard',
        browserUserAgent: navigator.userAgent,
        pageUrl: location.href,
        interleaving: 'little-endian Float32; stéréo L,R entrelacé; 48000 Hz',
        cases,
      };
      files.push({ name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(manifest, null, 2) + '\n') });
      log('Création du ZIP…');
      await nextTurn();
      const zipBuffer = await makeZip(files);
      const zipBytes = new Uint8Array(zipBuffer);
      const blob = new Blob([zipBuffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      downloadLink.href = url;
      downloadLink.download = 'tambour-capture-safari-ipad.zip';
      downloadLink.style.display = 'inline-block';
      downloadLink.textContent = 'Télécharger le ZIP (' + (zipBytes.length / 1048576).toFixed(1) + ' Mo)';
      window.__lastCapture = { manifest, bytes: zipBytes, zipBuffer };
      log(allRepeatable ? '\nTERMINÉ — tous les cas de comparaison sont reproductibles à mieux que −80 dBFS (éventuellement avec un écart de quelques ulps).' :
          '\nTERMINÉ avec au moins un écart entre deux rendus : signale-le.', allRepeatable ? 'ok' : 'bad');
      log('Appuie sur le bouton vert pour enregistrer le ZIP dans Fichiers.');
      runBtn.disabled = false;
      return { ok: allRepeatable, manifest, zipBytesLength: zipBytes.length };
    } catch (err) {
      log('ERREUR : ' + (err && err.stack ? err.stack : String(err)), 'bad');
      runBtn.disabled = false;
      throw err;
    }
  }

  runBtn.addEventListener('click', () => { runCapture().catch(() => {}); });
  window.runCapture = runCapture;
  window.getLastCaptureBase64 = () => {
    if (!window.__lastCapture) return null;
    return bytesToBase64(window.__lastCapture.bytes);
  };
  window.getLastCaptureManifest = () => window.__lastCapture ? window.__lastCapture.manifest : null;

  // Diagnostic local (non utilisé par la capture) : vérifie que le préambule
  // remplace bien Math.random dans une portée AudioWorklet.
  window.__testWorkletSeededRandom = async function (seed) {
    const ctx = new OfflineAudioContext(1, 128, SR);
    const src = "class RTambourTest extends AudioWorkletProcessor {\n" +
      "  constructor() { super(); this.port.postMessage([Math.random(), Math.random()]); }\n" +
      "}\nregisterProcessor('rtambour-test', RTambourTest);\n";
    await TA.worklet.chargerWorklet(ctx, { source: seededWorkletSource(src, seed == null ? SEED : seed) });
    const node = new AudioWorkletNode(ctx, 'rtambour-test', { numberOfInputs: 0, numberOfOutputs: 1 });
    const result = new Promise((resolve) => { node.port.onmessage = (e) => resolve(e.data); });
    node.connect(ctx.destination);
    await ctx.startRendering();
    return await result;
  };
  window.__debugSynthSource = async function (kind) {
    const ctx = new OfflineAudioContext(2, 2 * SR, SR);
    await TA.worklet.chargerWorklet(ctx, { source: seededWorkletSource(await getWorkletText(), SEED) });
    const node = TA.contrat.obtenir('source.synthe').creer(ctx, {
      kind,
      params: {},
      events: [{ y: 'on', n: 60, v: 1, t: 0.05 }, { y: 'off', n: 60, t: 1.0 }],
    });
    node.sorties.out.connect(ctx.destination);
    const buffer = await ctx.startRendering();
    const arr = interleaveBuffer(buffer);
    const s = stats(arr);
    node.liberer();
    return { kind, peakDbfs: s.peakDbfs, rmsDbfs: s.rmsDbfs, nonFinite: s.nonFinite };
  };
  window.__debugMixDeterminism = async function (activeSynthTracks, withTurns, allFm) {
    const a = interleaveBuffer(await renderFullMix(4.0, activeSynthTracks, allFm));
    if (withTurns) { await nextTurn(); log('pause de contrôle entre deux rendus'); }
    const b = interleaveBuffer(await renderFullMix(4.0, activeSynthTracks, allFm));
    let maxAbs = 0, sumSq = 0, changed = 0;
    for (let i = 0; i < a.length; ++i) {
      const d = a[i] - b[i];
      if (d !== 0) changed++;
      if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
      sumSq += d * d;
    }
    const rms = Math.sqrt(sumSq / a.length);
    return {
      deterministic: bytesEqual(a, b), changed,
      maxAbs, maxDbfs: maxAbs > 0 ? 20 * Math.log10(maxAbs) : -Infinity,
      residualDbfs: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
      peakDbfs: stats(a).peakDbfs, rmsDbfs: stats(a).rmsDbfs,
    };
  };
})();
