// Table de jeu, interface : glisser-déposer, clics, lasso, appui long, placement (freeSpot, playCard).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Glisser-déposer, clics, sélection au lasso, appui long ---------- */
let drag = null,
  marq = null;
function clearSel() {
  if (!sel.size) return;
  sel.clear();
  $$(".card.sel").forEach((e) => e.classList.remove("sel"));
}
function cardNode(id) {
  return $('#table .card[data-cid="' + id + '"]');
}
document.addEventListener("pointerdown", (e) => {
  const t = e.target;
  if (!t.closest) return;
  if (!t.closest("#menu")) closeMenu();
  if (e.button !== 0 || t.closest("[data-ctr]")) return;
  const el = t.closest(".card[data-cid]");
  if (!el) {
    if (t.closest("#modal,#ask,#over,#reveal,#top,#logp,#logtab,.bhead,#menu"))
      return;
    if (!e.shiftKey) clearSel();
    if (t.classList.contains("bf") && t.dataset.bf === myId)
      marq = { x: e.clientX, y: e.clientY, on: false };
    return;
  }
  if (el.closest("#modal,#reveal")) return;
  const c = S.cards[el.dataset.cid];
  if (!c) return;
  const mod = e.ctrlKey || e.metaKey || e.shiftKey;
  if (!sel.has(c.id) && !mod) clearSel();
  drag = {
    c: c,
    el: el,
    x: e.clientX,
    y: e.clientY,
    moved: false,
    mine: c.ctrl === myId,
    pile: el.closest("[data-pile]:not(#handbar)"),
    mod: mod,
    // une carte groupée part avec tout son groupe
    group: Core.grpMembers(S, c).map((x) => x.id),
  };
  if (e.pointerType === "touch")
    drag.lp = setTimeout(() => {
      if (drag && !drag.moved) {
        const d = drag;
        drag = null;
        ctx(d.el, d.x, d.y);
      }
    }, 550);
});
document.addEventListener("pointermove", (e) => {
  if (marq) {
    if (!marq.on && Math.hypot(e.clientX - marq.x, e.clientY - marq.y) < 6)
      return;
    marq.on = true;
    const m = $("#marquee");
    m.style.cssText =
      "display:block;left:" +
      Math.min(e.clientX, marq.x) +
      "px;top:" +
      Math.min(e.clientY, marq.y) +
      "px;width:" +
      Math.abs(e.clientX - marq.x) +
      "px;height:" +
      Math.abs(e.clientY - marq.y) +
      "px";
    return;
  }
  if (!drag || !drag.mine) return;
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
    drag.moved = true;
    clearTimeout(drag.lp);
    hidePreview();
    const r = drag.el.getBoundingClientRect();
    drag.w = drag.el.offsetWidth || r.width;
    drag.hh = drag.el.offsetHeight || r.height;
    // point saisi, mesuré depuis le centre : une carte engagée tourne autour de son centre,
    // le fantôme (engagé lui aussi) reste donc sous le curseur au même endroit
    const big = Math.max(drag.w, drag.hh);
    drag.ox = clampN(
      e.clientX - (r.left + r.width / 2) + drag.w / 2,
      (drag.w - big) / 2,
      (drag.w + big) / 2,
    );
    drag.oy = clampN(
      e.clientY - (r.top + r.height / 2) + drag.hh / 2,
      (drag.hh - big) / 2,
      (drag.hh + big) / 2,
    );
    const g = drag.el.cloneNode(true);
    g.classList.remove("sel", "top");
    g.classList.add("ghost");
    g.style.width = drag.w + "px";
    g.style.setProperty("--cw", drag.w + "px");
    document.body.append(g);
    drag.ghost = g;
    if (sel.has(drag.c.id) && sel.size > 1 && drag.c.zone === "battlefield")
      drag.group = Core.expandGrp(S, Array.from(sel));
    drag.group.forEach((id) => {
      const x = cardNode(id);
      if (x) x.style.opacity = ".3";
    });
  }
  // propriété `translate` (appliquée avant `rotate`) : avec `transform`, le décalage
  // d'une carte engagée serait tourné de 90° et le fantôme partirait hors de l'écran
  drag.ghost.style.translate =
    e.clientX - drag.ox + "px " + (e.clientY - drag.oy) + "px";
  $$(".over").forEach((x) => x.classList.remove("over"));
  const t = document.elementFromPoint(e.clientX, e.clientY);
  const dz = t && t.closest("[data-drop]");
  if (dz) dz.classList.add("over");
});
function moveTo(ids, zone, pos) {
  // une carte groupée emmène tout son groupe
  ids = Core.expandGrp(S, ids);
  const to = { pid: myId, zone: zone, pos: pos };
  if (ids.length > 1) act({ type: "moveMany", cids: ids, to: to });
  else act({ type: "move", cid: ids[0], to: to });
}
function libDrop(ids, x, y) {
  showMenu(
    [
      { h: "Remettre dans la bibliothèque" },
      ["Dessus", () => moveTo(ids, "library", "top")],
      ["Dessous", () => moveTo(ids, "library", "bottom")],
      [
        "Mélanger dedans",
        () => {
          moveTo(ids, "library", "top");
          act({
            type: "shuffle",
            pid: myId,
            order: shuffled(me().zones.library.concat(ids)),
          });
        },
      ],
    ],
    x,
    y,
  );
}
document.addEventListener("pointerup", (e) => {
  if (marq) {
    const q = marq;
    marq = null;
    $("#marquee").style.display = "none";
    if (!q.on) return;
    const x1 = Math.min(q.x, e.clientX),
      x2 = Math.max(q.x, e.clientX),
      y1 = Math.min(q.y, e.clientY),
      y2 = Math.max(q.y, e.clientY);
    $$('.bf[data-bf="' + myId + '"] .card[data-cid]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.right > x1 && r.left < x2 && r.bottom > y1 && r.top < y2)
        sel.add(el.dataset.cid);
    });
    render();
    return;
  }
  if (!drag) return;
  const d = drag;
  drag = null;
  clearTimeout(d.lp);
  $$(".over").forEach((x) => x.classList.remove("over"));
  if (!d.moved) {
    clickCard(d);
    return;
  }
  const gr = d.ghost.getBoundingClientRect();
  d.ghost.remove();
  const restore = () =>
    d.group.forEach((id) => {
      const x = cardNode(id);
      if (x) x.style.opacity = "";
    });
  const t = document.elementFromPoint(e.clientX, e.clientY),
    dz = t && t.closest("[data-drop]");
  if (!dz) {
    restore();
    return;
  }
  dropFrom = {
    cid: d.c.id,
    ids: d.group,
    cx: gr.left + gr.width / 2,
    cy: gr.top + gr.height / 2,
    w: d.w,
    h: d.hh,
  };
  const zone = dz.dataset.drop,
    c = d.c,
    many = d.group.length > 1,
    // décalage entre cartes posées ailleurs : nul à l'intérieur d'un même groupe
    off = (id) => {
      const x = S.cards[id];
      return x && x.grp ? 0 : 2;
    };
  if (zone === "battlefield" && !many && isEquip(c)) {
    const under = (
        document.elementsFromPoint
          ? document.elementsFromPoint(e.clientX, e.clientY)
          : []
      )
        .map((x) => x.closest && x.closest(".bf .card[data-cid]"))
        .find((x) => x && x.dataset.cid !== c.id),
      host = under && S.cards[under.dataset.cid];
    if (host && Core.isCreature(host)) {
      restore();
      if (c.zone !== "battlefield")
        act({
          type: "move",
          cid: c.id,
          to: { pid: myId, zone: "battlefield" },
          x: host.x,
          y: host.y,
        });
      act({ type: "attach", cid: c.id, to: host.id });
      return;
    }
  }
  if (zone === "battlefield") {
    const pid = dz.dataset.bf,
      r = dz.getBoundingClientRect();
    const x = clampN(
        ((e.clientX - d.ox - r.left) / r.width) * 100,
        0,
        100 - (d.w / r.width) * 100,
      ),
      y = clampN(
        ((e.clientY - d.oy - r.top) / r.height) * 100,
        0,
        100 - (d.hh / r.height) * 100,
      );
    if (c.zone === "battlefield" && pid === c.ctrl) {
      if (many)
        act({
          type: "posMany",
          items: d.group.map((id) => ({
            cid: id,
            x: S.cards[id].x + x - c.x,
            y: S.cards[id].y + y - c.y,
          })),
        });
      else act({ type: "pos", cid: c.id, x: x, y: y });
    } else if (pid === myId && !e.shiftKey) {
      // posée sur mon champ de bataille depuis une autre zone : rangée d'office
      // (terrains en bas, le reste en haut) ; Maj en lâchant : à l'endroit exact
      const used = [];
      d.group.forEach((id) => {
        const p = freeSpot(S.cards[id], used);
        act({
          type: "move",
          cid: id,
          to: { pid: pid, zone: "battlefield" },
          x: p.x,
          y: p.y,
        });
      });
    } else
      d.group.forEach((id, i) =>
        act({
          type: "move",
          cid: id,
          to: { pid: pid, zone: "battlefield" },
          x: x + i * off(id),
          y: y + i * off(id),
        }),
      );
  } else if (zone === "hand") {
    if (c.zone !== "hand") moveTo(d.group, "hand");
    else {
      const idx = $$("#handbar .card[data-cid]").filter(
        (el) =>
          el !== d.el &&
          ((r) => r.left + r.width / 2 < e.clientX)(el.getBoundingClientRect()),
      ).length;
      act({
        type: "move",
        cid: c.id,
        to: { pid: myId, zone: "hand", pos: idx },
      });
    }
  } else if (zone === c.zone) restore();
  else if (zone === "library") {
    // par défaut sur le dessus ; Maj en lâchant : choisir (dessous, mélanger dedans)
    if (e.shiftKey) {
      restore();
      libDrop(d.group, e.clientX, e.clientY);
    } else moveTo(d.group, "library", "top");
  } else moveTo(d.group, zone);
});
document.addEventListener("pointercancel", () => {
  marq = null;
  $("#marquee").style.display = "none";
  if (drag) {
    clearTimeout(drag.lp);
    if (drag.ghost) drag.ghost.remove();
    drag.group.forEach((id) => {
      const x = cardNode(id);
      if (x) x.style.opacity = "";
    });
    drag = null;
  }
});
function clickCard(d) {
  const c = d.c;
  if (picking) {
    const pk = picking;
    endPick();
    if (c && c.zone === "battlefield" && pk.ok(c)) pk.cb(c);
    else toast("Cette carte ne convient pas.");
    return;
  }
  if (!d.mod && combatClick(d)) return;
  if (d.pile) {
    const a = d.pile.dataset.pile.split(":");
    pileClick(a[0], a[1]);
    return;
  }
  if (!d.mine) return;
  // un clic sur une carte de la main la met en jeu
  if (c.zone === "hand" && !d.mod) {
    hidePreview();
    playCard(c);
    return;
  }
  if (c.zone !== "battlefield") return;
  // second clic d'un double-clic par habitude : on n'engage pas la carte qui vient d'arriver
  if (justPlayed.id === c.id && Date.now() - justPlayed.t < 500) return;
  if (d.mod) {
    if (sel.has(c.id)) sel.delete(c.id);
    else sel.add(c.id);
    render();
    return;
  }
  if (sel.has(c.id) && sel.size > 1)
    act({ type: "tap", cids: Array.from(sel), v: !c.tapped });
  else act({ type: "tap", cids: [c.id] });
}
function pileClick(pid, zone) {
  if (zone === "library") {
    if (pid === myId) act({ type: "draw", pid: myId, n: 1 });
    else toast("La bibliothèque des autres joueurs est cachée.");
  } else if (zone === "hand") toast("La main des autres joueurs est cachée.");
  else openViewer({ pid: pid, zone: zone });
}
document.addEventListener("click", (e) => {
  const t = e.target;
  if (!t.closest) return;
  const ctr = t.closest("[data-ctr]");
  if (ctr) {
    const c = S.cards[ctr.closest(".card").dataset.cid];
    if (c && c.ctrl === myId)
      act({ type: "counter", cid: c.id, k: ctr.dataset.ctr, d: 1 });
    return;
  }
  const ct = t.closest("[data-ctile]");
  if (ct) {
    cmdTile(ct, e.shiftKey ? 5 : 1);
    return;
  }
  const pc = t.closest("[data-pctr]");
  if (pc) {
    if (pc.dataset.pid === myId)
      act({ type: "pctr", pid: myId, k: pc.dataset.pctr, d: 1 });
    return;
  }
  if (t.closest("[data-setlife]")) {
    setLife();
    return;
  }
  const cd = t.closest("[data-cmdd]");
  if (cd) {
    openCmdDmg(cd.dataset.cmdd);
    return;
  }
  const hb = t.closest("[data-hurry]");
  if (hb) {
    hurry(hb.dataset.hurry);
    return;
  }
  if (t.closest("[data-arrange]")) {
    arrange(arrMode);
    return;
  }
  const amb = t.closest("[data-arrmode]");
  if (amb) {
    const r = amb.parentNode.getBoundingClientRect();
    openArrangeMenu(r.left, r.bottom + 2);
    return;
  }
  const pzb = t.closest("[data-pzoom]");
  if (pzb) {
    setPz(pzb.dataset.pzoom, 1);
    return;
  }
  const more = t.closest("[data-more]");
  if (more) {
    const r = more.getBoundingClientRect();
    openPlayerMenu(more.dataset.more, r.left, r.bottom + 2);
    return;
  }
  const pile = t.closest("[data-pile]");
  if (pile && pile.id !== "handbar" && !t.closest(".card")) {
    const a = pile.dataset.pile.split(":");
    pileClick(a[0], a[1]);
  }
});
const BASICS =
  /^(snow-covered )?(plains|island|swamp|mountain|forest|wastes)$/i;
// terrain, d'après la face jouée (« Éphémère // Terrain » n'est un terrain que côté verso)
const isLand = (c, side) => {
  const f = String(c.tl || "").split(" // ");
  return /\bland\b/i.test(f[side && f[1] ? 1 : 0] || "") || BASICS.test(c.name);
};
// Emplacement libre : les terrains se rangent en bas, le reste en haut.
// Place libre sur mon champ de bataille ; plus le plateau est dézoomé, plus la grille est serrée.
function freeSpot(c, used, side) {
  // d'abord : à la suite des cartes du même type (17-arrange.js)
  const ts = typeSpot(c, used, side);
  if (ts) {
    if (used) used.push(ts);
    return { x: ts.x, y: ts.y };
  }
  const m = me(),
    z = bz * pzOf(myId),
    taken = (
      m ? m.zones.battlefield.map((id) => S.cards[id]).filter(Boolean) : []
    ).concat(used || []),
    rows = [];
  if (c && isLand(c, side == null ? c.side : side)) {
    for (let y = 56; y <= Math.max(56, 100 - 42 * z); y += 14 * z) rows.push(y);
    rows.push(42);
  } else
    for (let y = 5; y <= Math.max(24, 56 - 42 * z); y += 19 * z) rows.push(y);
  const cols = Math.floor(97 / (8.9 * z)) + 1;
  let p = null;
  for (const y of rows) {
    for (let i = 0; i < cols && !p; i++) {
      const x = 1.5 + i * 8.9 * z;
      if (
        !taken.some(
          (t) => Math.abs(t.x - x) < 5 * z && Math.abs(t.y - y) < 12 * z,
        )
      )
        p = { x: +x.toFixed(2), y: +y.toFixed(2) };
    }
    if (p) break;
  }
  p = p || { x: 2 + rnd(80), y: rows[0] + rnd(12) };
  if (used) used.push(p);
  return p;
}
let justPlayed = {};
// used : places déjà prises par les cartes posées dans la même salve (chez un invité,
// l'état ne change qu'au retour de l'hôte : sans ça, elles prendraient toutes la même place)
function playCard(c, faceDown, side, used) {
  if (!c || !me()) return;
  justPlayed = { id: c.id, t: Date.now() };
  const p = freeSpot(faceDown ? null : c, used || null, side ? 1 : 0);
  act({
    type: "move",
    cid: c.id,
    to: { pid: myId, zone: "battlefield" },
    x: p.x,
    y: p.y,
    faceDown: !!faceDown,
    side: side ? 1 : 0,
  });
}
