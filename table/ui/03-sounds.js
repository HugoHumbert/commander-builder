// Table de jeu, interface : sons synthétisés (SOUNDS, sfx, renderSfx).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Sons ----------
         Bruits de cartes synthétisés (aucun fichier) : bruit blanc filtré et enveloppé.
         Chaque son est construit par SOUNDS[nom](a, out, t), sur un contexte temps réel
         ou hors ligne (OfflineAudioContext), ce qui permet de les écouter ou de les tester. */
let AC = null,
  master = null,
  muted = store("cmdtable-muted") === true,
  // volume général, de 0 à 1 (sons de la table et soundboard)
  vol = volOf(store("cmdtable-vol"), 1);
function volOf(v, def) {
  return typeof v === "number" && v >= 0 && v <= 1 ? v : def;
}
// sortie vers les haut-parleurs : le gain du volume général s'il existe (contexte temps réel)
const spk = (a) => a.vout || a.destination;
function setVol(v) {
  vol = volOf(v, vol);
  store("cmdtable-vol", vol === 1 ? null : vol);
  if (AC && AC.vout) AC.vout.gain.value = vol;
  const r = $("#bvol");
  if (r) r.value = String(Math.round(vol * 100));
  if (typeof sbVolSync === "function") sbVolSync();
}
const noiseBufs = new WeakMap();
function noiseBuf(a) {
  let b = noiseBufs.get(a);
  if (!b) {
    const n = a.sampleRate * 2;
    b = a.createBuffer(1, n, a.sampleRate);
    const d = b.getChannelData(0);
    let p = 0;
    // bruit un peu « rosé » : plus doux qu'un bruit blanc pur
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      p = 0.8 * p + 0.2 * w;
      d[i] = 0.6 * w + 0.9 * p;
    }
    noiseBufs.set(a, b);
  }
  return b;
}
const jit = (v, r) => v * (1 + (Math.random() * 2 - 1) * r);
// o : { f, f2 (fin de balayage), type, q, vol, att (montée), dur }
function nz(a, out, t, o) {
  const s = a.createBufferSource(),
    f = a.createBiquadFilter(),
    g = a.createGain(),
    dur = o.dur,
    att = Math.min(o.att || 0.002, dur * 0.8);
  s.buffer = noiseBuf(a);
  f.type = o.type || "bandpass";
  f.frequency.setValueAtTime(o.f, t);
  if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
  f.Q.value = o.q == null ? 0.8 : o.q;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.vol, t + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 1.5, dur + 0.05);
}
// choc sourd d'une carte ou d'un objet sur le tapis
function thump(a, out, t, vol, f) {
  const o = a.createOscillator(),
    g = a.createGain();
  o.frequency.setValueAtTime(f || 120, t);
  o.frequency.exponentialRampToValueAtTime((f || 120) * 0.5, t + 0.06);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.09);
}
function chime(a, out, t, f, dur, vol) {
  const o = a.createOscillator(),
    g = a.createGain();
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}
const cardTap = (a, out, t, v) => {
  nz(a, out, t, {
    type: "lowpass",
    f: jit(1700, 0.15),
    q: 0.5,
    vol: 0.5 * v,
    dur: 0.04,
  });
  nz(a, out, t, { f: jit(3800, 0.1), q: 1.2, vol: 0.12 * v, dur: 0.02 });
  thump(a, out, t, 0.18 * v, jit(110, 0.1));
};
const SOUNDS = {
  // carte tirée du dessus de la pile : frottement qui monte, puis petit claquement
  draw: (a, out, t) => {
    nz(a, out, t, {
      f: jit(1400, 0.1),
      f2: 3600,
      q: 0.7,
      vol: 0.3,
      att: 0.06,
      dur: 0.17,
    });
    nz(a, out, t + 0.15, {
      type: "highpass",
      f: 4500,
      vol: 0.12,
      dur: 0.012,
    });
  },
  // carte posée sur le tapis : court glissé puis claquement mat
  place: (a, out, t) => {
    nz(a, out, t, {
      f: 2600,
      f2: 1800,
      q: 0.6,
      vol: 0.08,
      att: 0.02,
      dur: 0.06,
    });
    cardTap(a, out, t + 0.05, 1);
  },
  // carte qu'on tourne sur le tapis
  tap: (a, out, t) => {
    nz(a, out, t, {
      f: jit(3200, 0.1),
      f2: 2000,
      q: 0.8,
      vol: 0.42,
      att: 0.015,
      dur: 0.08,
    });
  },
  // carte retournée : souffle puis claquement
  flip: (a, out, t) => {
    nz(a, out, t, {
      f: 800,
      f2: 2600,
      q: 0.6,
      vol: 0.14,
      att: 0.03,
      dur: 0.1,
    });
    nz(a, out, t + 0.09, {
      type: "highpass",
      f: 3500,
      vol: 0.2,
      dur: 0.01,
    });
    cardTap(a, out, t + 0.1, 0.6);
  },
  // mélange à l'américaine : crépitement des cartes, cascade, puis on tasse le paquet
  shuffle: (a, out, t) => {
    const n = 38,
      len = 0.55;
    nz(a, out, t, {
      f: 3800,
      q: 0.5,
      vol: 0.05,
      att: 0.2,
      dur: len + 0.05,
    });
    for (let i = 0; i < n; i++) {
      const x = i / n,
        at = t + len * (x + 0.35 * x * (1 - x)) + Math.random() * 0.006;
      nz(a, out, at, {
        type: "highpass",
        f: jit(3200, 0.35),
        vol: jit(0.18, 0.4),
        dur: jit(0.008, 0.3),
      });
    }
    nz(a, out, t + len + 0.05, {
      f: 2200,
      f2: 900,
      q: 0.6,
      vol: 0.13,
      att: 0.06,
      dur: 0.28,
    });
    cardTap(a, out, t + len + 0.4, 0.7);
    cardTap(a, out, t + len + 0.5, 0.5);
  },
  // dé qui rebondit puis roule
  dice: (a, out, t) => {
    let at = t,
      gap = 0.14,
      v = 0.32;
    for (let i = 0; i < 9; i++) {
      nz(a, out, at, { f: jit(3000, 0.3), q: 7, vol: v, dur: 0.035 });
      thump(a, out, at, v * 0.4, jit(220, 0.2));
      at += gap;
      gap *= 0.72;
      v *= 0.78;
    }
    nz(a, out, at, { f: 2500, q: 2, vol: 0.04, att: 0.02, dur: 0.15 });
  },
  // compteurs : petit clic de jeton
  tick: (a, out, t) =>
    nz(a, out, t, { f: jit(2400, 0.1), q: 5, vol: 0.75, dur: 0.025 }),
  up: (a, out, t) => {
    nz(a, out, t, { f: 2200, q: 6, vol: 0.6, dur: 0.03 });
    nz(a, out, t + 0.06, { f: 2900, q: 6, vol: 0.6, dur: 0.03 });
  },
  down: (a, out, t) => {
    nz(a, out, t, { f: 1500, q: 5, vol: 0.55, dur: 0.04 });
    thump(a, out, t, 0.12, 160);
  },
  turn: (a, out, t) => {
    chime(a, out, t, 660, 0.25, 0.05);
    chime(a, out, t + 0.12, 990, 0.35, 0.04);
  },
  // début de SON propre tour : arpège montant de quatre notes, plus long et plus brillant
  myturn: (a, out, t) => {
    [523, 659, 784].forEach((f, i) =>
      chime(a, out, t + i * 0.09, f, 0.3, 0.045),
    );
    chime(a, out, t + 0.27, 1047, 0.9, 0.055);
    chime(a, out, t + 0.27, 2094, 0.6, 0.015);
    thump(a, out, t, 0.08, 130);
  },
  // on me presse : réveil grinçant, deux notes carrées qui alternent vite
  hurry: (a, out, t) => {
    const o = a.createOscillator(),
      g = a.createGain();
    o.type = "square";
    for (let i = 0; i < 14; i++)
      o.frequency.setValueAtTime(i % 2 ? 740 : 988, t + i * 0.065);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.01);
    g.gain.setValueAtTime(0.05, t + 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 1);
    thump(a, out, t, 0.1, 90);
  },
  ping: (a, out, t) => {
    chime(a, out, t, 1250, 0.12, 0.05);
    chime(a, out, t + 0.15, 1250, 0.12, 0.04);
  },
  end: (a, out, t) =>
    [392, 494, 587, 784].forEach((f, i) =>
      chime(a, out, t + i * 0.12, f, 0.6, 0.045),
    ),
  // easter egg : tuyau métallique qui tombe par terre, jamais tout à fait le même
  // Sortie propre : saturation (waveshaper) puis haut-parleurs, sans le compresseur commun qui l'étoufferait.
  pipe: (a, out, t) => {
    // comme le mème « metal pipe falling » : un énorme CLANG brillant qui résonne,
    // puis quelques petits rebonds rapides du tuyau qui retombe
    const f0 = 380 + Math.random() * 320,
      hits = 3 + Math.floor(Math.random() * 3),
      pre = a.createGain(),
      ws = a.createWaveShaper(),
      post = a.createGain();
    pre.gain.value = jit(5, 0.25);
    ws.curve = pipeCurve(jit(6, 0.3));
    ws.oversample = "4x";
    post.gain.value = 0.66;
    pre.connect(ws).connect(post).connect(spk(a));
    let at = t,
      vol = 1;
    for (let i = 0; i < hits; i++) {
      pipeHit(a, pre, at, f0 * jit(1, i ? 0.05 : 0), vol, i === 0);
      at += jit(i ? 0.085 : 0.17, 0.3);
      vol = i ? vol * jit(0.6, 0.2) : jit(0.3, 0.2);
    }
  },
};
// courbe de saturation douce (tanh) : plus k est grand, plus le son « crache »
function pipeCurve(k) {
  const n = 2048,
    c = new Float32Array(n),
    m = Math.tanh(k);
  for (let i = 0; i < n; i++) c[i] = Math.tanh(k * ((i / (n - 1)) * 2 - 1)) / m;
  return c;
}
// un choc : attaque bruitée + partiels inharmoniques d'une barre libre (1 ; 2,76 ; 5,40 ; 8,93)
function pipeHit(a, out, t, f0, vol, first) {
  nz(a, out, t, {
    type: "highpass",
    f: jit(2500, 0.2),
    q: 0.7,
    vol: 0.9 * vol,
    dur: first ? 0.06 : 0.025,
  });
  thump(a, out, t, 0.7 * vol, jit(90, 0.15));
  [1, 2.76, 5.4, 8.93, 13.34].forEach((r, k) => {
    const dur = (first ? 3 : 0.5) / (1 + k * 0.45),
      amp = ((0.5 * vol) / (1 + k * 0.35)) * jit(1, 0.35);
    // deux oscillateurs légèrement désaccordés : le battement qui fait « vibrer » le métal
    [1, 1.004 + Math.random() * 0.004].forEach((d) =>
      chime(a, out, t, f0 * r * jit(1, 0.012) * d, dur, amp / 2),
    );
  });
}
// sortie commune : adoucit les aigus et limite les pics
function chain(a) {
  const lp = a.createBiquadFilter(),
    comp = a.createDynamicsCompressor(),
    g = a.createGain();
  lp.type = "lowpass";
  lp.frequency.value = 9000;
  g.gain.value = 0.8;
  lp.connect(comp).connect(g).connect(spk(a));
  return lp;
}
function sfx(name) {
  if (muted || !vol || !SOUNDS[name]) return;
  try {
    if (!AC) {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      AC.vout = AC.createGain();
      AC.vout.gain.value = vol;
      AC.vout.connect(AC.destination);
      master = chain(AC);
    }
    if (AC.state === "suspended") AC.resume();
    if (AC.state !== "running") return;
    SOUNDS[name](AC, master, AC.currentTime + 0.005);
  } catch (e) {}
}
// rendu hors ligne d'un son (tests, écoute)
async function renderSfx(name, secs) {
  const a = new OfflineAudioContext(1, Math.ceil(44100 * (secs || 1.5)), 44100);
  SOUNDS[name](a, chain(a), 0.01);
  return a.startRendering();
}
