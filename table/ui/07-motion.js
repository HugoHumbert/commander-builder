// Table de jeu, interface : animations FLIP, zoom (commun et par plateau), loupe.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Animations de déplacement (FLIP) ---------- */
const isLibBack = (el) =>
  el.classList.contains("back") && !!el.closest(".pile.library");
function rectOf(el, keep) {
  const r = el.getBoundingClientRect();
  return {
    cx: r.left + r.width / 2,
    cy: r.top + r.height / 2,
    w: el.offsetWidth || r.width,
    h: el.offsetHeight || r.height,
    el: keep ? el : null,
  };
}
function pileRects() {
  const m = new Map();
  $$("#table [data-pile]").forEach((el) =>
    m.set(el.dataset.pile, rectOf(el.querySelector(".slot") || el)),
  );
  return m;
}
function snapshot() {
  if (!document.body.animate || document.hidden || !prev.size) return null;
  const cards = new Map();
  $$("#table .card[data-cid]").forEach((el) => {
    if (!isLibBack(el)) cards.set(el.dataset.cid, rectOf(el, true));
  });
  return { cards: cards, piles: pileRects() };
}
function fly(g, o, t) {
  g.className =
    g.className.replace(/\b(tapped|sel|ping|top)\b/g, "") + " ghost";
  g.removeAttribute("data-cid");
  g.style.cssText +=
    ";width:" +
    o.w +
    "px;--cw:" +
    o.w +
    "px;left:" +
    (o.cx - o.w / 2) +
    "px;top:" +
    (o.cy - o.h / 2) +
    "px;opacity:1";
  document.body.append(g);
  const an = g.animate(
    t
      ? {
          translate: ["0px 0px", t.cx - o.cx + "px " + (t.cy - o.cy) + "px"],
          scale: [1, t.w / o.w],
          opacity: [1, 1, 0.3],
        }
      : { scale: [1, 0.5], opacity: [1, 0] },
    { duration: 300, easing: EASE },
  );
  an.onfinish = an.oncancel = () => g.remove();
}
function animate(b) {
  const df = dropFrom;
  dropFrom = null;
  if (!b) return;
  const after = pileRects(),
    seen = new Set(),
    jobs = [];
  $$("#table .card[data-cid]").forEach((el) => {
    if (isLibBack(el)) return;
    const id = el.dataset.cid,
      c = S.cards[id];
    seen.add(id);
    if (!c) return;
    const pv = prev.get(id),
      here = loc(c);
    let o =
      df && df.ids.indexOf(id) >= 0
        ? df.cid === id
          ? df
          : null
        : b.cards.get(id);
    if (!o && pv && pv.loc !== here && !(df && df.ids.indexOf(id) >= 0))
      o = b.piles.get(pv.loc);
    if (!o) {
      if (!pv)
        jobs.push(() => {
          if (c.zone === "battlefield") {
            el.animate(
              {
                scale: [1.45, 0.94, 1],
                translate: ["0 -26px", "0 0", "0 0"],
                opacity: [0, 1, 1],
                offset: [0, 0.72, 1],
              },
              { duration: 360, easing: "cubic-bezier(.5,0,.75,0)" },
            ).onfinish = () => impact(el);
          } else
            el.animate(
              { scale: [0.4, 1], opacity: [0, 1] },
              { duration: 220, easing: EASE },
            );
        });
      return;
    }
    const r = rectOf(el),
      dx = o.cx - r.cx,
      dy = o.cy - r.cy,
      sc = r.w ? o.w / r.w : 1;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || Math.abs(sc - 1) > 0.03)
      jobs.push(() => {
        el.style.zIndex = 50;
        const land = c.zone === "battlefield" && pv && pv.loc !== here;
        el.animate(
          land
            ? {
                translate: [
                  dx + "px " + dy + "px",
                  dx * 0.15 + "px " + (dy * 0.15 - 30) + "px",
                  "0px 0px",
                ],
                scale: [sc, 1.22, 1],
                offset: [0, 0.6, 1],
              }
            : {
                translate: [dx + "px " + dy + "px", "0px 0px"],
                scale: [sc, 1],
              },
          { duration: land ? 420 : 280, easing: EASE },
        ).onfinish = () => {
          el.style.zIndex = "";
          if (land) impact(el);
        };
      });
    if (
      pv &&
      pv.loc === here &&
      pv.tapped !== c.tapped &&
      c.zone === "battlefield"
    )
      jobs.push(() =>
        el.animate(
          {
            rotate: [pv.tapped ? "90deg" : "0deg", c.tapped ? "90deg" : "0deg"],
          },
          { duration: 170, easing: "ease-out" },
        ),
      );
  });
  b.cards.forEach((o, id) => {
    if (seen.has(id) || !o.el) return;
    const c = S.cards[id],
      pv = prev.get(id);
    if (c && pv && pv.loc === loc(c)) return;
    const from = df && df.cid === id ? df : o;
    jobs.push(() =>
      fly(o.el.cloneNode(true), from, c ? after.get(loc(c)) : null),
    );
  });
  let k = 0;
  Object.keys(S.cards).forEach((id) => {
    const c = S.cards[id],
      pv = prev.get(id);
    if (!pv || seen.has(id) || b.cards.has(id) || pv.loc === loc(c)) return;
    const from = b.piles.get(pv.loc),
      to = after.get(loc(c));
    if (from && to && k++ < 5)
      jobs.push(() =>
        fly(paintBack(h("div", { class: "card back" }), c.owner), from, to),
      );
  });
  if (jobs.length <= 40) jobs.forEach((f) => f());
}

/* ---------- Aperçu agrandi, placé contre la carte survolée ---------- */
let hover = null,
  pvT = 0;
function hidePreview() {
  hover = null;
  clearTimeout(pvT);
  $("#preview").style.display = "none";
  loupe(false);
}

/* ---------- Zoom du plateau (propre à chaque joueur) et loupe de l'aperçu ---------- */
const ZMIN = 0.4,
  ZMAX = 3;
let bz = 1;
function setZoom(z) {
  bz = Math.round(clampN(+z || 1, ZMIN, ZMAX) * 20) / 20;
  document.documentElement.style.setProperty("--bz", bz);
  $("#bzval").textContent = Math.round(bz * 100) + " %";
  $("#bzout").disabled = bz <= ZMIN;
  $("#bzin").disabled = bz >= ZMAX;
  store("cmdtable-zoom", bz === 1 ? null : bz);
}
// pas de 10 % jusqu'à 150 %, puis de 25 % (le zoom monte jusqu'à 300 %)
const nextZoom = (z, dir) =>
  z + dir * ((dir > 0 ? z >= 1.5 : z > 1.5) ? 0.25 : 0.1);
function zoomStep(dir) {
  setZoom(nextZoom(bz, dir));
}
/* Zoom propre à un plateau (variable --pz, multipliée au zoom commun --bz), par joueur,
         gardé dans cmdtable-pzoom. Ctrl + molette sur un plateau, ou menu du joueur. */
let pzoom = store("cmdtable-pzoom");
if (!pzoom || typeof pzoom !== "object") pzoom = {};
const pzOf = (pid) => +pzoom[pid] || 1;
function setPz(pid, z) {
  z = Math.round(clampN(+z || 1, ZMIN, ZMAX) * 20) / 20;
  if (z === 1) delete pzoom[pid];
  else pzoom[pid] = z;
  // les joueurs des tables précédentes ne s'accumulent pas
  Object.keys(pzoom).forEach((k) => {
    if (!S.players[k]) delete pzoom[k];
  });
  store("cmdtable-pzoom", Object.keys(pzoom).length ? pzoom : null);
  render();
}
const pzStep = (pid, dir) => setPz(pid, nextZoom(pzOf(pid), dir));
const WHEEL_STEP = 50;
let wheelAcc = 0;
// le bouton « 100 % » remet tout le monde au même niveau : zoom commun et plateaux
function resetZoom() {
  setZoom(1);
  if (Object.keys(pzoom).length) {
    pzoom = {};
    store("cmdtable-pzoom", null);
    render();
  }
}
// Maintenir Z au-dessus d'une carte : l'aperçu grossit la zone sous la souris.
let loupeOn = false,
  mouseX = 0,
  mouseY = 0;
function loupe(on) {
  const pv = $("#preview");
  loupeOn = !!on && !!hover && pv.style.display === "block";
  pv.classList.toggle("loupe", loupeOn);
  if (!loupeOn) return;
  // image Scryfall : version grande pour un texte lisible
  const bg = pv.style.backgroundImage;
  if (bg.indexOf("cards.scryfall.io/normal/") >= 0)
    pv.style.backgroundImage = bg.replace("/normal/", "/large/");
  loupeMove();
}
function loupeMove() {
  if (!loupeOn || !hover) return;
  const r = hover.getBoundingClientRect();
  let fx = clampN((mouseX - r.left) / (r.width || 1), 0, 1),
    fy = clampN((mouseY - r.top) / (r.height || 1), 0, 1);
  // carte engagée : tournée d'un quart de tour vers la droite
  if (hover.classList.contains("tapped")) [fx, fy] = [fy, 1 - fx];
  const pv = $("#preview");
  pv.style.setProperty("--lx", (fx * 100).toFixed(1) + "%");
  pv.style.setProperty("--ly", (fy * 100).toFixed(1) + "%");
}
document.addEventListener("mousemove", (e) => {
  mouseX = e.clientX;
  mouseY = e.clientY;
  if (loupeOn) loupeMove();
  handHover(e.clientX, e.clientY, e.target);
  curMove(e.clientX, e.clientY, e.target);
});
document.documentElement.addEventListener("mouseleave", () => curSend(null));
window.addEventListener("blur", () => curSend(null));
