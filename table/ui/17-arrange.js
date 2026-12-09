// Table de jeu, interface : ranger les cartes de son champ de bataille, par type ou en gardant sa disposition.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* Une « unité » = une carte (la carte visible d'un groupe) et les équipements / auras qui
   lui sont attachés : posMany la déplace d'un bloc, stackAtt replace ses attaches. Les tailles
   sont mesurées sur le plateau affiché (carte engagée, terrain réduit, zoom compris), en % du
   champ de bataille ; sans mise en page (jsdom), tailles de repli. Tout le calcul est fait
   par le joueur et envoyé en une seule action posMany. */
const ARR = {
  l: 1, // marges du plateau, en %
  r: 99,
  t: 2,
  b: 98,
  gx: 1, // écart entre deux cartes d'une rangée
  gk: 3, // écart en plus entre deux types différents
  gy: 2.5, // écart entre deux rangées
  w: 7.4, // taille de repli d'une carte
  h: 17,
};
function arrUnits() {
  const m = me();
  if (!m) return [];
  const bf = $('.bf[data-bf="' + myId + '"]'),
    R = bf && bf.getBoundingClientRect(),
    W = bf && bf.clientWidth,
    H = bf && bf.clientHeight,
    laid = !!(R && W > 0 && H > 0);
  const cards = m.zones.battlefield.map((id) => S.cards[id]).filter(Boolean),
    mine = new Set(cards.map((c) => c.id)),
    seen = new Set(),
    units = [];
  cards.forEach((c) => {
    // une attache suit sa créature (si elle est sur le même plateau)
    if (c.att && mine.has(c.att) && S.cards[c.att].ctrl === c.ctrl) return;
    const lead = c.grp ? Core.grpLead(S, c) : c;
    if (seen.has(lead.id)) return;
    seen.add(lead.id);
    // une pile (cartes différentes) : toutes ses cartes et leurs attaches sont visibles
    const under = Core.grpMixed(lead)
        ? Core.grpMembers(S, lead).filter((x) => x !== lead)
        : [],
      atts = [lead]
        .concat(under)
        .flatMap((h) => Core.attachedTo(S, h.id))
        .filter((x) => x.ctrl === lead.ctrl && mine.has(x.id));
    let u = null;
    if (laid) {
      const el = (x) => bf.querySelector('.card[data-cid="' + x.id + '"]'),
        host = el(lead),
        els = [host, ...under.map(el), ...atts.map(el)].filter(Boolean);
      if (host) {
        let l = Infinity,
          t = Infinity,
          r = -Infinity,
          b = -Infinity;
        els.forEach((e) => {
          const q = e.getBoundingClientRect();
          l = Math.min(l, q.left);
          t = Math.min(t, q.top);
          r = Math.max(r, q.right);
          b = Math.max(b, q.bottom);
        });
        const x0 = R.left + bf.clientLeft,
          y0 = R.top + bf.clientTop,
          px = (v) => (v / W) * 100,
          py = (v) => (v / H) * 100;
        // décalage de la boîte par rapport à la position de la carte (left / top CSS,
        // sans la rotation d'une carte engagée ni les attaches)
        u = {
          w: px(r - l),
          h: py(b - t),
          ox: px(l - x0 - host.offsetLeft),
          oy: py(t - y0 - host.offsetTop),
        };
      }
    }
    if (!u) {
      const k = atts.length + Math.min(under.length, GPILE_MAX);
      u = { w: ARR.w + 1.2 * k, h: ARR.h + 5 * k, ox: 0, oy: -5 * k };
    }
    u.id = lead.id;
    u.c = lead;
    u.cx = lead.x + u.ox + u.w / 2;
    u.cy = lead.y + u.oy + u.h / 2;
    u.top = lead.y + u.oy;
    u.bot = u.top + u.h;
    // hauteur de la carte seule (les attaches dépassent au-dessus)
    u.hc = u.h + Math.min(0, u.oy);
    u.solo = !atts.length && !under.length;
    units.push(u);
  });
  return arrPiles(units, cards);
}
/* Piles posées à la main : des cartes seules (sans attache) qui se recouvrent aux trois cinquièmes au moins
   forment une pile, rangée d'un bloc et redressée en pile régulière (comme une pile
   du menu : la carte du dessus devant, les autres dépassent vers le haut, un peu à droite).
   La carte du dessus est la dernière dans l'ordre du champ de bataille (affichée devant). */
const ARR_PILE = { cover: 0.6, dx: 0.05, dy: 0.15 };
function arrPiles(units, cards) {
  const solo = units.filter((u) => u.solo),
    box = (u) => ({ x: u.c.x + u.ox, y: u.c.y + u.oy, w: u.w, h: u.h }),
    over = (a, b) => {
      const p = box(a),
        q = box(b),
        ix = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x),
        iy = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
      return (
        ix > 0 &&
        iy > 0 &&
        ix * iy >= ARR_PILE.cover * Math.min(p.w * p.h, q.w * q.h)
      );
    };
  const root = new Map(solo.map((u) => [u, u])),
    find = (u) => (root.get(u) === u ? u : find(root.get(u)));
  solo.forEach((a, i) =>
    solo.slice(i + 1).forEach((b) => {
      if (over(a, b)) root.set(find(a), find(b));
    }),
  );
  const piles = new Map();
  solo.forEach((u) => {
    const r = find(u);
    piles.set(r, (piles.get(r) || []).concat(u));
  });
  const order = new Map(cards.map((c, i) => [c.id, i])),
    gone = new Set(),
    out = [];
  piles.forEach((ms) => {
    if (ms.length < 2) return;
    ms.sort((a, b) => order.get(b.id) - order.get(a.id)); // dessus d'abord
    const top = ms[0],
      // taille d'une carte droite de la pile (sinon celle du dessus)
      ref = ms.find((m) => !m.c.tapped) || top,
      dx = ref.w * ARR_PILE.dx,
      dy = ref.hc * ARR_PILE.dy;
    // place de chaque carte par rapport au dessus, puis boîte de toute la pile
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    const members = ms.map((m, gi) => {
      const ox = gi * dx,
        oy = -gi * dy;
      l = Math.min(l, ox + m.ox);
      t = Math.min(t, oy + m.oy);
      r = Math.max(r, ox + m.ox + m.w);
      b = Math.max(b, oy + m.oy + m.h);
      return { id: m.id, ox, oy };
    });
    const u = {
      id: top.id,
      c: top.c,
      w: r - l,
      h: b - t,
      ox: l,
      oy: t,
      hc: Math.max(...ms.map((m) => m.hc)),
      members,
    };
    u.cx = top.c.x + u.ox + u.w / 2;
    u.cy = top.c.y + u.oy + u.h / 2;
    u.top = top.c.y + u.oy;
    u.bot = u.top + u.h;
    ms.forEach((m) => gone.add(m));
    out.push(u);
  });
  return units.filter((u) => !gone.has(u)).concat(out);
}
// positions envoyées pour une unité (toutes les cartes d'une pile posée à la main)
const arrItemsOf = (u, p) =>
  (u.members || [{ id: u.id, ox: 0, oy: 0 }]).map((m) => ({
    cid: m.id,
    x: +(p.x + m.ox).toFixed(2),
    y: +(p.y + m.oy).toFixed(2),
  }));
// Rangées telles que le joueur les a posées : une carte en fait partie si sa hauteur (sans
// ses attaches, qui dépassent au-dessus) recouvre au moins à moitié celle de la rangée. Une
// carte engagée, moins haute, reste ainsi dans sa rangée. De gauche à droite dans chaque rangée.
function arrRows(units) {
  const rows = [];
  units
    .slice()
    .sort((a, b) => a.bot - a.hc / 2 - (b.bot - b.hc / 2))
    .forEach((u) => {
      const r = rows.find((r) => {
        const ov =
          Math.min(r.bot, u.bot) - Math.max(r.bot - r.hc, u.bot - u.hc);
        return ov >= Math.min(r.hc, u.hc) * 0.5;
      });
      if (r) {
        // la rangée = la moyenne de ses cartes (pas sa première, posée un peu de travers)
        const n = r.items.push(u);
        r.bot += (u.bot - r.bot) / n;
        r.hc += (u.hc - r.hc) / n;
        r.top = Math.min(r.top, u.top);
      } else rows.push({ bot: u.bot, hc: u.hc, top: u.top, items: [u] });
    });
  rows.sort((a, b) => a.bot - b.bot);
  rows.forEach((r) => r.items.sort((a, b) => a.cx - b.cx));
  return rows;
}
function arrKind(c) {
  if (c.faceDown || Core.isCreature(c)) return 0;
  if (isLand(c, c.side)) return 9;
  const tl = Core.faceTl(c);
  if (/planeswalker/i.test(tl)) return 1;
  if (/battle|bataille/i.test(tl)) return 2;
  if (/artifact|artefact/i.test(tl)) return 3;
  if (/enchantment|enchantement/i.test(tl)) return 4;
  return 5;
}
// Écart avant la carte i d'une rangée (plus large quand le type change)
const arrGap = (items, i) =>
  i ? ARR.gx + (items[i].k !== items[i - 1].k ? ARR.gk : 0) : 0;
// lines : [{ items, at }] dans l'ordre, at = haut souhaité de la première rangée.
// Renvoie { id: { x, y } }.
function arrLay(lines) {
  const W = ARR.r - ARR.l,
    avail = ARR.b - ARR.t,
    height = (rows) =>
      rows.reduce((s, r) => s + r.h, 0) + ARR.gy * (rows.length - 1);
  const mk = (items, at) => ({
    items,
    at,
    h: Math.max(...items.map((u) => u.h)),
  });
  // 1. rangées trop longues : à la ligne
  let rows = [];
  lines.forEach((ln) => {
    let cur = [],
      x = 0;
    ln.items.forEach((u, i) => {
      const g = cur.length ? arrGap(ln.items, i) : 0;
      if (cur.length && x + g + u.w > W) {
        rows.push(mk(cur, ln.at));
        cur = [];
        x = 0;
      }
      x += (cur.length ? g : 0) + u.w;
      cur.push(u);
    });
    if (cur.length) rows.push(mk(cur, ln.at));
  });
  // 2. pas la place en hauteur : une rangée par ligne, cartes resserrées (elles se chevauchent)
  if (height(rows) > avail) rows = lines.map((ln) => mk(ln.items, ln.at));
  // 3. toujours pas : rangées resserrées
  const n = rows.length,
    over = Math.max(0, height(rows) - avail),
    gy = ARR.gy - (n > 1 ? over / (n - 1) : over);
  // placement vertical : au plus près du haut souhaité, sans chevauchement, dans le plateau
  const ys = [];
  let lo = ARR.t;
  rows.forEach((r, i) => {
    ys[i] = Math.max(lo, Math.min(r.at, ARR.b - r.h));
    lo = ys[i] + r.h + gy;
  });
  let hi = ARR.b;
  for (let i = n - 1; i >= 0; i--) {
    ys[i] = Math.min(ys[i], hi - rows[i].h);
    hi = ys[i] - gy;
  }
  if (n && ys[0] < ARR.t) {
    const d = ARR.t - ys[0];
    for (let i = 0; i < n; i++) ys[i] += d;
  }
  const out = {};
  rows.forEach((r, i) => {
    const its = r.items,
      natural = its.reduce((s, u, j) => s + u.w + arrGap(its, j), 0),
      squeeze =
        natural > W && its.length > 1 ? (natural - W) / (its.length - 1) : 0;
    let x = ARR.l;
    // alignées par le bas : les cartes d'une rangée sont sur une même ligne, leurs attaches
    // dépassent au-dessus
    const bottom = ys[i] + r.h;
    its.forEach((u, j) => {
      if (j) x += arrGap(its, j) - squeeze;
      out[u.id] = {
        x: +(x - u.ox).toFixed(2),
        y: +(bottom - u.h - u.oy).toFixed(2),
      };
      x += u.w;
    });
  });
  return out;
}
// mode : "type" (créatures, autres permanents, terrains, dans l'ordre de gauche à droite
// d'avant) ou "keep" (mêmes rangées, même ordre, espacées proprement)
function arrange(mode) {
  if (!me()) return;
  const us = arrUnits();
  if (!us.length) return;
  let lines;
  if (mode === "type") {
    us.forEach((u) => (u.k = arrKind(u.c)));
    // dans chaque type, l'ordre de gauche à droite d'avant (rangées confondues)
    const pick = (f) =>
      us.filter(f).sort((a, b) => a.k - b.k || a.cx - b.cx || a.cy - b.cy);
    lines = [
      { items: pick((u) => u.k === 0), at: ARR.t },
      { items: pick((u) => u.k > 0 && u.k < 9), at: ARR.t },
      // les terrains en bas du plateau
      { items: pick((u) => u.k === 9), at: ARR.b },
    ];
  } else lines = arrRows(us).map((r) => ({ items: r.items, at: r.top }));
  const pos = arrLay(lines.filter((l) => l.items.length));
  act({
    type: "posMany",
    items: us.flatMap((u) => arrItemsOf(u, pos[u.id])),
  });
}
// Mode retenu (clé cmdtable-arrange, « keep » par défaut : la disposition du joueur) : le
// bouton et la touche O rangent directement ainsi ; la flèche du bouton (ou le menu du champ
// de bataille) en change, et range aussitôt.
let arrMode = store("cmdtable-arrange") === "type" ? "type" : "keep";
const ARR_MODES = {
  type: "par type",
  keep: "en gardant ma disposition",
};
function arrangeAs(mode) {
  arrMode = mode === "type" ? "type" : "keep";
  store("cmdtable-arrange", arrMode);
  arrange(arrMode);
  render();
}
const arrItems = (long) =>
  [
    ["type", long ? "Ranger par type" : "Par type"],
    [
      "keep",
      long ? "Ranger en gardant ma disposition" : "Garder ma disposition",
    ],
  ].map(([m, label]) => [
    (m === arrMode ? "✓ " : "") + label,
    () => arrangeAs(m),
  ]);
function openArrangeMenu(x, y) {
  showMenu([{ h: "Mode de rangement" }, ...arrItems(false)], x, y);
}

/* Place d'une nouvelle carte : à la suite des cartes du même type déjà en jeu (même rangée,
   juste après la dernière, alignée par le bas), pour garder la disposition choisie par le
   joueur ou laissée par un rangement. Sans carte de ce type (ni, pour un artefact ou un
   enchantement, d'autre permanent non-terrain non-créature), renvoie null : freeSpot
   reprend son placement habituel. used : places de la même salve ({ x, y, w, h, k }). */
function typeSpot(c, used, side) {
  if (!me()) return null;
  const card = c
      ? Object.assign({}, c, side == null ? {} : { side: side })
      : null,
    k = card ? arrKind(card) : 0,
    us = arrUnits();
  us.forEach((u) => (u.k = arrKind(u.c)));
  const boxes = us
    .map((u) => ({
      x: u.c.x + u.ox,
      y: u.top,
      w: u.w,
      h: u.h,
      k: u.k,
    }))
    .concat(
      (used || []).map((p) => ({
        x: p.x,
        y: p.y,
        w: p.w || ARR.w,
        h: p.h || ARR.h,
        k: p.k,
      })),
    );
  const same = boxes.filter((b) => b.k === k),
    grp = same.length
      ? same
      : k > 0 && k < 9
        ? boxes.filter((b) => b.k > 0 && b.k < 9)
        : [];
  if (!grp.length) return null;
  // taille de la nouvelle carte : celle d'une carte du même type, droite et sans attache
  const plain = us.filter((u) => !u.c.tapped && Math.abs(u.oy) < 0.05),
    ref = plain.find((u) => u.k === k) || plain[0],
    w = ref ? ref.w : ARR.w,
    h = ref ? ref.hc : ARR.h;
  const rows = arrRows(
      grp.map((b) => ({
        b: b,
        bot: b.y + b.h,
        hc: b.h,
        top: b.y,
        cx: b.x + b.w / 2,
      })),
    ),
    // les terrains : la rangée du bas est la dernière ; sinon, la plus basse aussi
    last = rows[rows.length - 1],
    tail = last.items[last.items.length - 1].b,
    y = tail.y + tail.h - h,
    gap = ARR.gx + (tail.k !== k ? ARR.gk : 0);
  const free = (x, y) =>
    x >= ARR.l - 0.01 &&
    x + w <= ARR.r + 0.01 &&
    y >= 0 &&
    y + h <= 100 &&
    !boxes.some(
      (b) =>
        x < b.x + b.w - 0.01 &&
        b.x < x + w - 0.01 &&
        y < b.y + b.h - 0.01 &&
        b.y < y + h - 0.01,
    );
  const at = (x, y) => ({
    x: +x.toFixed(2),
    y: +y.toFixed(2),
    w: w,
    h: h,
    k: k,
  });
  // 1. juste après la dernière carte du type
  let x = tail.x + tail.w + gap;
  if (free(x, y)) return at(x, y);
  // 2. après la dernière carte de cette rangée, quel que soit son type
  const band = boxes.filter((b) => b.y < y + h && y < b.y + b.h);
  x = Math.max(...band.map((b) => b.x + b.w)) + gap;
  if (free(x, y)) return at(x, y);
  // 3. rangée suivante (au-dessus pour les terrains, en dessous sinon), de gauche à droite
  const top = Math.min(...band.map((b) => b.y)),
    bot = Math.max(...band.map((b) => b.y + b.h)),
    y2 = k === 9 ? top - ARR.gy - h : bot + ARR.gy;
  for (x = ARR.l; x + w <= ARR.r; x += w + ARR.gx)
    if (free(x, y2)) return at(x, y2);
  return null;
}
