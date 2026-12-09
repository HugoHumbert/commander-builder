// Table de jeu, interface : curseurs des autres joueurs (messages cur).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Curseurs des autres joueurs ---------- */
// La position de la souris voyage relativement à un élément que tout le monde voit
// (carte du champ de bataille, pile, champ de bataille, en-tête d'un joueur), jamais
// en pixels : chacun voit la table dans une disposition différente. Au-dessus de sa
// main, on envoie la carte survolée, que les autres voient soulevée dans l'éventail.
const CUR_ATTR = ["data-cid", "data-pile", "data-bf", "data-head"],
  CUR_MS = 50,
  curs = {},
  curEls = {};
let curShow = store("cmdtable-cursors") !== false,
  curLast = "null",
  curT = 0,
  curAt = 0;
const frac = (v, w) => Math.round(clampN(v / (w || 1), 0, 1) * 1000) / 1000;
function curTarget(x, y, t) {
  if (!me() || $("#app").hidden || !t || !t.closest) return null;
  if (t.closest("#modal,#menu,#ask,#over,#reveal,#top")) return null;
  const hb = $("#handbar");
  if (handLift || t.closest("#handbar")) {
    const ids = me().zones.hand,
      r = hb.getBoundingClientRect();
    return {
      a: "hand",
      i: handLift ? ids.indexOf(handLift) : -1,
      n: ids.length,
      fx: frac(x - r.left, r.width),
    };
  }
  const el = t.closest(
    ".bf .card[data-cid],[data-pile],.bf[data-bf],[data-head]",
  );
  if (!el) return null;
  const a = CUR_ATTR.find((k) => el.hasAttribute(k));
  if (a === "data-head") return headTarget(x, y, el);
  const r = el.getBoundingClientRect();
  return {
    a: a,
    v: el.getAttribute(a),
    fx: frac(x - r.left, r.width),
    fy: frac(y - r.top, r.height),
  };
}
// L'en-tête d'un plateau n'a pas le même contenu chez chacun (boutons −/+, poison,
// rangement chez soi, sablier chez les autres) : on se repère sur un de ses éléments
// communs (k), le plus proche de la souris, plutôt que sur toute sa largeur.
const HEAD_ANCH = [
  ".pname",
  ".grp.life > b",
  "[data-ctile]",
  "[data-cmdd]",
  ".pz",
  "[data-pctr]",
  ".dv",
  "[data-more]:not(.hurry):not(.arrange):not(.arrmode)",
  ".tag:not(.ctr)",
];
function headKey(e) {
  const i = HEAD_ANCH.findIndex((s) => e.matches(s));
  // étiquette : son genre seulement (« ennemi » chez l'un est « moi » chez l'autre)
  return (
    i +
    ":" +
    (e.getAttribute("data-ctile") ||
      e.getAttribute("data-pctr") ||
      e.getAttribute("data-c") ||
      (i === 8 ? e.classList[1] || "" : ""))
  );
}
function headAnchors(head) {
  return Array.from(head.querySelectorAll(HEAD_ANCH.join(",")));
}
function headTarget(x, y, head) {
  let best = null,
    bd = Infinity;
  headAnchors(head).forEach((e) => {
    const r = e.getBoundingClientRect(),
      dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0,
      dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0,
      d = dx * dx + dy * dy;
    if (d < bd) {
      bd = d;
      best = e;
    }
  });
  const v = head.getAttribute("data-head");
  if (!best) return { a: "data-head", v: v, fx: 0, fy: 0.5 };
  const r = best.getBoundingClientRect();
  return {
    a: "data-head",
    v: v,
    k: headKey(best),
    fx: frac(x - r.left, r.width),
    fy: frac(y - r.top, r.height),
  };
}
function curSend(z) {
  const s = JSON.stringify(z);
  if (s === curLast) return;
  curLast = s;
  try {
    if (isHost) bcast({ t: "cur", p: myId, z: z });
    else if (hostConn && hostConn.open) hostConn.send({ t: "cur", z: z });
  } catch (e) {}
}
// au plus un message toutes les CUR_MS, le dernier mouvement part toujours
function curMove(x, y, t) {
  if (!me() || !(isHost ? conns.length : hostConn && hostConn.open)) return;
  const z = curTarget(x, y, t),
    wait = CUR_MS - (Date.now() - curAt);
  clearTimeout(curT);
  const go = () => {
    curAt = Date.now();
    curSend(z);
  };
  if (wait <= 0) go();
  else curT = setTimeout(go, wait);
}
const isNum = (v) => typeof v === "number" && isFinite(v);
function curOk(z) {
  return (
    !!z &&
    typeof z === "object" &&
    isNum(z.fx) &&
    (z.a === "hand"
      ? isNum(z.i) && isNum(z.n)
      : CUR_ATTR.indexOf(z.a) >= 0 &&
        typeof z.v === "string" &&
        isNum(z.fy) &&
        (z.k === undefined || typeof z.k === "string"))
  );
}
// renvoie la version vérifiée, que l'hôte retransmet
function curRecv(pid, z) {
  if (!pid || pid === myId) return null;
  curs[pid] = curOk(z) ? z : null;
  placeCursors();
  return curs[pid];
}
function curFind(sel, a, v) {
  return $$(sel).find((e) => e.getAttribute(a) === v) || null;
}
// point visé à l'écran (et carte de l'éventail à soulever)
function curPoint(pid, z) {
  let el,
    fx = z.fx,
    fy = z.fy,
    lift = null;
  if (z.a === "hand") {
    const chip = curFind("[data-pile]", "data-pile", pid + ":hand");
    if (!chip) return null;
    const fan = chip.querySelector(".ofan"),
      obs = fan ? fan.children : [];
    el = obs.length ? fan : chip;
    fy = 0.5;
    if (z.i >= 0 && z.n > 0 && obs.length) {
      lift =
        obs[Math.min(obs.length - 1, Math.floor((z.i * obs.length) / z.n))];
      el = lift;
      fx = 0.5;
      fy = 0.15;
    }
  } else
    el = curFind(
      z.a === "data-cid" ? ".bf .card[data-cid]" : "[" + z.a + "]",
      z.a,
      z.v,
    );
  if (el && z.a === "data-head" && typeof z.k === "string") {
    // élément de l'en-tête ; absent chez moi : à droite des PV
    const anchors = headAnchors(el),
      k = anchors.find((e) => headKey(e) === z.k);
    if (k) el = k;
    else {
      el = anchors.find((e) => e.matches(".grp.life > b")) || el;
      fx = 1;
    }
  }
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return {
    x: r.left + clampN(fx, 0, 1) * r.width,
    y: r.top + clampN(fy, 0, 1) * r.height,
    lift: lift,
  };
}
function placeCursors() {
  $$(".ofan .ob.lift").forEach((e) => e.classList.remove("lift"));
  Object.keys(curs).forEach((pid) => {
    const p = S.players[pid],
      z = curs[pid];
    let e = curEls[pid];
    if (!p) {
      if (e) e.remove();
      delete curs[pid];
      delete curEls[pid];
      return;
    }
    const pt =
      curShow && p.online && !$("#app").hidden && z ? curPoint(pid, z) : null;
    if (!pt) {
      if (e) e.hidden = true;
      return;
    }
    if (pt.lift) pt.lift.classList.add("lift");
    if (!e || !e.isConnected) {
      e = curEls[pid] = h("div", { class: "rcur", hidden: true });
      e.innerHTML =
        '<svg viewBox="0 0 16 22" width="16" height="22"><path d="M1.5 1.5v16l4.2-3.9 3 6.6 2.6-1.2-3-6.4h5.9z"/></svg><span></span>';
      document.body.append(e);
    }
    e.lastChild.textContent = p.name;
    e.style.setProperty("--pc", p.color);
    // il réapparaît directement à sa place, sans glisser depuis l'ancienne
    const jump = e.hidden;
    e.classList.toggle("nt", jump);
    e.hidden = false;
    e.style.transform =
      "translate(" + Math.round(pt.x) + "px," + Math.round(pt.y) + "px)";
    if (jump) {
      void e.offsetWidth;
      e.classList.remove("nt");
    }
  });
}
function setCursors(on) {
  curShow = !!on;
  store("cmdtable-cursors", curShow ? null : false);
  placeCursors();
}
function clearCursors() {
  Object.keys(curs).forEach((k) => delete curs[k]);
  Object.keys(curEls).forEach((k) => {
    curEls[k].remove();
    delete curEls[k];
  });
  curLast = "null";
}
