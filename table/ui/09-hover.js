// Table de jeu, interface : main en éventail (carte soulevée), aperçu agrandi et détail des modificateurs.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
// Main en éventail : la carte soulevée dépend de la position de la souris sur les cartes
// au repos (offsetLeft ignore les transformations), sinon la carte qui monte échappe
// à la souris, redescend, et ainsi de suite.
let handLift = null;
// Au-dessus de la barre, seule la carte déjà soulevée garde le survol (la souris est
// encore sur elle) : le bas du plateau, juste au-dessus, reste au plateau.
function handPick(x, y, t) {
  const hb = $("#handbar");
  if (!hb || $("#app").hidden || (drag && drag.moved)) return null;
  const r = hb.getBoundingClientRect();
  if (x < r.left || x > r.right || y > r.bottom || y < r.top - 50) return null;
  if (
    y < r.top &&
    !(handLift && t && t.closest && t.closest("#handbar .card.lift"))
  )
    return null;
  const lx = x - r.left - hb.clientLeft;
  let pick = null;
  $$("#handbar .card[data-cid]").forEach((el) => {
    if (lx >= el.offsetLeft && lx < el.offsetLeft + el.offsetWidth) pick = el;
  });
  return pick;
}
function handHover(x, y, t) {
  // au-dessus des barres de mulligan / de combat : pas de carte soulevée
  const bar = t && t.closest && t.closest("#mullbar,#combatbar");
  const el = bar ? null : handPick(x, y, t),
    id = el ? el.dataset.cid : null;
  // même carte soulevée : rien à faire, sauf si son aperçu a été fermé entre-temps
  if (id === handLift && (!el || hover === el)) return;
  if (el && $("#menu").style.display === "block") return;
  handLift = id;
  $$("#handbar .card.lift").forEach((c) => c.classList.remove("lift"));
  if (!el) {
    // la carte redescend : son aperçu se ferme avec elle
    if (hover && hover.closest && hover.closest("#handbar")) hidePreview();
    return;
  }
  el.classList.add("lift");
  if (hover === el) return;
  hover = el;
  clearTimeout(pvT);
  pvT = setTimeout(() => {
    if (hover === el) showPreview(el);
  }, 140);
}
document.addEventListener("keyup", (e) => {
  if (e.key === "z" || e.key === "Z") loupe(false);
  if (e.key === "Alt") {
    // relâcher Alt seul : sans ça, le navigateur passe le focus à son menu
    e.preventDefault();
    setOrigKey(false);
  }
});
window.addEventListener("blur", () => {
  loupe(false);
  setOrigKey(false);
});
// Alt maintenu : l'aperçu d'un proxy perso montre la carte originale (Scryfall)
let origKey = false;
function setOrigKey(on) {
  if (origKey === on) return;
  origKey = on;
  const pv = $("#preview");
  if (hover && hover.isConnected && pv.style.display === "block") {
    showPreview(hover);
    if (loupeOn) loupe(true);
  }
}
document.addEventListener(
  "wheel",
  (e) => {
    if (!e.ctrlKey || $("#app").hidden) return;
    if (!(e.target.closest && e.target.closest("#table"))) return;
    e.preventDefault();
    // un cran tous les WHEEL_STEP px cumulés : un pincement au pavé tactile envoie des
    // dizaines de petits deltaY (Firefox compte en lignes : deltaMode 1)
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : 1);
    if (Math.sign(dy) !== Math.sign(wheelAcc)) wheelAcc = 0;
    wheelAcc += dy;
    if (Math.abs(wheelAcc) < WHEEL_STEP) return;
    const dir = wheelAcc < 0 ? 1 : -1;
    wheelAcc = 0;
    // sur un plateau : le zoom de ce plateau ; ailleurs sur la table : le zoom commun
    const b = e.target.closest(".board[data-board]");
    if (b) pzStep(b.dataset.board, dir);
    else zoomStep(dir);
  },
  { passive: false },
);
// Liste des modificateurs d'une carte du champ de bataille, affichée à côté de l'aperçu.
function modsEl(c) {
  if (c.zone !== "battlefield" || c.faceDown) return null;
  const k = c.counters || {},
    m = c.mod,
    e = c.eot,
    stolen = c.ctrl !== c.owner && S.players[c.owner],
    atts = Core.attachedTo(S, c.id),
    host = c.att ? S.cards[c.att] : null,
    tl = Core.faceTl(c),
    sc = /spacecraft|vaisseau/i.test(tl) && c.st,
    veh = /vehicle|véhicule/i.test(tl),
    base = (c.side && c.pt2 != null ? c.pt2 : c.pt) || "",
    star = /\*/.test(base);
  if (
    !Object.keys(k).length &&
    !m &&
    !e &&
    !c.fix &&
    !c.anim &&
    !c.orig &&
    !stolen &&
    !atts.length &&
    !host &&
    !c.crew &&
    !sc &&
    !veh &&
    !star
  )
    return null;
  const sg = (n) => (n >= 0 ? "+" : "") + n,
    row = (label, v, cls) =>
      h(
        "li",
        cls ? { class: cls } : {},
        h("span", {}, label),
        " ",
        v ? h("b", {}, v) : null,
      ),
    rows = [];
  if (sc)
    rows.push(
      row(
        Core.isCreature(c)
          ? "Vaisseau : c'est une créature"
          : "Vaisseau : pas encore une créature",
        "charge " + (k.charge || 0) + "/" + c.st,
      ),
    );
  if (veh)
    rows.push(
      row(
        c.crew
          ? "Véhicule piloté : créature jusqu'à la fin du tour"
          : "Véhicule non piloté : pas une créature",
      ),
    );
  else if (c.crew && !sc) rows.push(row("Créature jusqu'à la fin du tour"));
  if (c.orig)
    rows.push(
      row("Copie de " + Core.cardName(c), "carte : " + Core.origName(c)),
    );
  if (c.anim)
    rows.push(
      row(
        (c.anim.cr ? "Devenue une créature" : "N'est plus une créature") +
          (c.anim.eot ? " jusqu'à la fin du tour" : ""),
      ),
    );
  if (base) rows.push(row("Imprimée", base));
  if (c.fix)
    rows.push(
      row(
        c.fix.eot ? "Fixée jusqu'à la fin du tour" : "Fixée",
        c.fix.p + "/" + c.fix.t,
      ),
    );
  if (star && !c.fix) {
    rows.push(
      row(
        c.base ? "Valeur de *" : "Valeur de * à fixer (clic droit)",
        c.base ? c.base.p + "/" + c.base.t : "",
      ),
    );
    if (c.stx) rows.push(h("li", { class: "stx" }, c.stx));
  }
  Object.keys(k).forEach((n) => {
    const d = n === "+1/+1" ? k[n] : n === "-1/-1" ? -k[n] : null;
    rows.push(
      row("Marqueurs " + n + " ×" + k[n], d == null ? "" : sg(d) + "/" + sg(d)),
    );
  });
  atts.forEach((x) =>
    rows.push(
      row(
        (/equipment|équipement/i.test(Core.faceTl(x))
          ? "Équipement "
          : "Attachée : ") + Core.cardName(x),
        x.eqb || "",
      ),
    ),
  );
  if (host) rows.push(row("Attachée à", Core.cardName(host)));
  if (m) rows.push(row("Bonus permanent", sg(m.p) + "/" + sg(m.t)));
  if (e) rows.push(row("Jusqu'à la fin du tour", sg(e.p) + "/" + sg(e.t)));
  if (stolen)
    rows.push(row("Contrôlée par " + pname(c.ctrl), "à " + pname(c.owner)));
  const v = Core.ptOf(c, S);
  if (v && (v.dp || v.dt || m || e || c.base || c.fix)) {
    const pb = ptBadge(c);
    rows.push(
      row(
        "Total",
        v.txt,
        "tot " + (pb ? pb.className.replace("ptb", "").trim() : ""),
      ),
    );
  }
  return h(
    "div",
    { class: "pmods" },
    h("h4", {}, "Modificateurs"),
    h("ul", {}, rows),
  );
}
function showPreview(el) {
  const pv = $("#preview"),
    c = el.isConnected ? S.cards[el.dataset.cid] : null;
  if (!c || el.classList.contains("back")) {
    pv.style.display = "none";
    return;
  }
  pv.replaceChildren();
  pv.classList.toggle("foil", !!c.foil && !c.faceDown);
  pv.style.backgroundImage = "";
  pv.removeAttribute("data-wait");
  pv.classList.remove("px");
  pv._bg = null;
  const back = !!(c.side && c.img2),
    oimg = c.faceDown ? "" : origImg(c, back),
    orig = !!oimg && origKey;
  if (!paintImg(pv, orig ? oimg : faceImg(c, back))) pv.append(txtEl(c, true));
  const pb = ptBadge(c);
  if (pb) pv.append(pb);
  const mods = modsEl(c);
  // avec l'encadré des modificateurs, les marqueurs n'ont pas besoin d'être répétés dessous
  const other = c.img2
    ? (c.side ? "Face avant : " : "Autre face : ") +
      (c.side
        ? c.name.split(" // ")[0]
        : c.name2 || c.name.split(" // ")[1] || "?") +
      " (R)"
    : "";
  const info = [
    orig
      ? "Carte originale : " + Core.cardName(Object.assign({}, c, { vn: "" }))
      : oimg
        ? "Alt : carte originale"
        : "",
    c.label,
    c.faceDown ? "" : other,
    c.foil && !c.faceDown ? "✦ Foil" : "",
  ]
    .concat(
      mods
        ? []
        : Object.keys(c.counters || {}).map((k) => k + " ×" + c.counters[k]),
    )
    .filter(Boolean)
    .join(" · ");
  if (info) pv.append(h("div", { class: "pinfo" }, info));
  if (mods) pv.append(mods);
  pv.style.display = "block";
  const r = el.getBoundingClientRect(),
    w = pv.offsetWidth,
    side = mods ? (mods.offsetWidth || 200) + 8 : 0,
    hh = pv.offsetHeight + (info ? 22 : 0),
    gap = 10;
  let x,
    y,
    right = true;
  if (el.closest("#handbar") && r.top - hh - gap > 4) {
    x = r.left + r.width / 2 - w / 2;
    y = r.top - hh - gap;
    right = x + w + side <= innerWidth - 4;
  } else {
    // l'encadré se place du côté opposé à la carte survolée
    x = r.right + gap;
    if (x + w + side > innerWidth - 4 && r.left - gap - w - side >= 4) {
      x = r.left - gap - w;
      right = false;
    }
    y = r.top + r.height / 2 - hh / 2;
  }
  if (mods) mods.classList.toggle("left", !right);
  const lo = right ? 4 : 4 + side,
    hi = innerWidth - w - 4 - (right ? side : 0);
  pv.style.left = clampN(x, lo, Math.max(lo, hi)) + "px";
  pv.style.top = clampN(y, 4, Math.max(4, innerHeight - hh - 4)) + "px";
}
document.addEventListener("mouseover", (e) => {
  const el = e.target.closest ? e.target.closest(".card[data-cid]") : null;
  // dans la main, c'est handHover qui choisit la carte
  // (même quand aucune n'est soulevée : sur le dépassement incliné d'une carte du bord,
  // hors de sa place au repos, ouvrir l'aperçu sans la soulever serait incohérent)
  if (el && el.closest("#handbar")) return;
  if (!el || (drag && drag.moved) || $("#menu").style.display === "block") {
    hidePreview();
    return;
  }
  if (el === hover) return;
  hover = el;
  clearTimeout(pvT);
  pvT = setTimeout(() => {
    if (hover === el) showPreview(el);
  }, 140);
});
