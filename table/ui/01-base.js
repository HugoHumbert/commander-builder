// Table de jeu, interface : constantes, état global (S, myId…), h(), store(), icônes, fonds perdus.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
const PREFIX = "cmdtable-v2-";
const COLORS = [
  "#d43348",
  "#c9a45c",
  "#5f8fd4",
  "#5fae7a",
  "#b06fd0",
  "#e08a3c",
  "#4fc2c2",
  "#d46fa0",
];
const CAP = {
  command: "Commandement",
  library: "Bibliothèque",
  graveyard: "Cimetière",
  exile: "Exil",
  hand: "Main",
};
const EASE = "cubic-bezier(.2,.8,.2,1)";
// Icône du sprite #i-<nom> (le texte des boutons reste lisible par les lecteurs d'écran)
function ico(name) {
  const NS = "http://www.w3.org/2000/svg",
    svg = document.createElementNS(NS, "svg"),
    use = document.createElementNS(NS, "use");
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}
function decorate() {
  [
    ["#bdeck", "book"],
    ["#battack", "swords"],
    ["#buntap", "untap"],
    ["#btoken", "coin"],
    ["#bdice", "dice"],
    ["#bsb", "speaker"],
    ["#bturn", "hourglass"],
    ["#bend", "flag"],
    ["#bleave", "door"],
    ["#brules", "scales"],
    ["#bset", "gear"],
  ].forEach(([sel, n]) => {
    const b = $(sel);
    if (!b || b.querySelector(".ico")) return;
    // libellé dans un span : masquable quand la barre manque de place (l'infobulle reste)
    const lb = h("span", { class: "lb" }, b.textContent.trim());
    if (!b.title) b.title = lb.textContent;
    b.replaceChildren(ico(n), lb);
  });
  const hm = $("#bhome");
  if (hm) hm.replaceChildren(ico("home"));
  const hp = $("#bhelp");
  if (hp) {
    hp.replaceChildren(ico("help"));
    hp.setAttribute("aria-label", "Aide et raccourcis");
  }
  soundIcon();
}
// case « Sons » des réglages
function soundIcon() {
  const b = $("#bsound");
  if (b) b.checked = !muted;
}
const ZICO = {
  command: "crown",
  library: "stack",
  graveyard: "tomb",
  exile: "vortex",
  hand: "stack",
};
// Onde d'impact quand une carte se pose sur le champ de bataille
function impact(el) {
  if (!el || !el.isConnected || reduceMotion()) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const w = h("div", {
    class: "impact",
    style:
      "left:" +
      (r.left + r.width / 2) +
      "px;top:" +
      (r.top + r.height / 2) +
      "px;--iw:" +
      r.width * 1.9 +
      "px",
  });
  document.body.append(w);
  setTimeout(() => w.remove(), 700);
}
function reduceMotion() {
  return !!(
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
let S = Core.newState(),
  myId = "",
  myName = "",
  code = "",
  isHost = false,
  peer = null,
  hostConn = null,
  conns = [];
let raf = 0,
  modalFill = null,
  left = false,
  ended = false,
  paused = false,
  retry = 0,
  retryT = 0,
  stuckN = 0,
  lastPong = 0,
  saveT = 0,
  logSig = "",
  overSeen = 0,
  dropFrom = null,
  askedDeck = false;
const lethalSeen = {};
const sel = new Set(),
  prev = new Map();
const fxq = {
  shuf: new Set(),
  pop: new Set(),
  ping: new Map(),
};

function h(tag, attrs) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style") e.style.cssText = v;
    else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (let i = 2; i < arguments.length; i++)
    [arguments[i]].flat(Infinity).forEach((kid) => {
      if (kid == null || kid === false) return;
      e.append(kid.nodeType ? kid : document.createTextNode(kid));
    });
  return e;
}
const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
const rnd = (n) => Math.floor(Math.random() * n);
function shuffled(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}
function toast(m, ms) {
  const t = $("#toast");
  t.textContent = m;
  t.style.display = "block";
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.style.display = "none"), ms || 3600);
}
function store(k, v) {
  try {
    if (v === undefined) return JSON.parse(localStorage.getItem(k));
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) {
    return null;
  }
}
function setBg(e, url) {
  e.style.backgroundImage =
    'url("' + String(url).replace(/["\s()]/g, encodeURIComponent) + '")';
  markBleed(e, url);
}
/* Image avec fonds perdus (proxy prêt à imprimer, ~69 × 94 mm) : plus large que le
         format carte (63 × 88, comme les scans Scryfall 488 × 680). On la repère à ses
         proportions, une fois chargée, et on lui met la classe .px (rognée si réglage actif). */
const isBleed = (w, h) => w > 0 && h > 0 && w / h > 0.726;
const BLEED = new Map(),
  // image en cours de mesure → éléments qui l'attendent : une seule mesure par image,
  // alors que chaque rendu reconstruit les cartes
  BLEED_WAIT = new Map();
function markBleed(e, url) {
  e._bg = url;
  const known = BLEED.get(url);
  if (known !== undefined) return e.classList.toggle("px", known);
  e.classList.remove("px");
  if (typeof Image === "undefined") return;
  const wait = BLEED_WAIT.get(url);
  if (wait) return wait.push(e);
  BLEED_WAIT.set(url, [e]);
  const im = new Image();
  im.onload = () => {
    const b = isBleed(im.naturalWidth, im.naturalHeight),
      els = BLEED_WAIT.get(url) || [];
    BLEED.set(url, b);
    BLEED_WAIT.delete(url);
    els.forEach((x) => {
      if (x._bg === url) x.classList.toggle("px", b);
    });
  };
  // image introuvable : pas de nouvel essai à chaque rendu
  im.onerror = () => {
    BLEED.set(url, false);
    BLEED_WAIT.delete(url);
  };
  im.src = url;
}
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const me = () => S.players[myId];
const loc = (c) => c.ctrl + ":" + c.zone;
const pname = (id) => (S.players[id] || {}).name || "?";
