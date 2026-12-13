// Table de jeu, interface : rendu complet (render, paint, boardEl, cardEl, grille).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Rendu ---------- */
function render() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    paint();
  });
}
function txtEl(c, noPt) {
  return h(
    "div",
    { class: "txt" },
    h("b", {}, Core.faceName(c)),
    c.tl ? h("i", {}, c.tl) : null,
    c.pt && !noPt ? h("span", {}, c.pt) : null,
  );
}
// Pastille force / endurance d'une carte du champ de bataille (blanc : imprimée, doré : modifiée).
function ptBadge(c) {
  if (c.zone !== "battlefield" || c.faceDown) return null;
  const v = Core.ptOf(c, S);
  if (!v) return null;
  const up = v.dp > 0 || v.dt > 0,
    down = v.dp < 0 || v.dt < 0;
  return h(
    "div",
    {
      class:
        "ptb" +
        (up && down ? " mix" : up ? " up" : down ? " down" : "") +
        (v.fixed && !up && !down ? " fix" : "") +
        (v.off ? " off" : "") +
        (v.star ? " star" : ""),
      title: v.off
        ? "Pas une créature pour l'instant"
        : v.star
          ? "Valeur de * à fixer (clic droit)"
          : null,
    },
    v.txt,
  );
}
// Dos personnalisé du deck de son propriétaire, s'il en a un (sinon le dos dessiné en CSS).
function paintBack(e, owner) {
  const ref = (S.players[owner] || {}).back;
  if (!ref) return e;
  e.classList.add("cb");
  paintImg(e, ref);
  return e;
}
// terrain réduit en grille : pas une créature, pas face cachée, sans pièce attachée
function smallLand(c, hosts) {
  return (
    !c.faceDown &&
    !c.att &&
    !hosts[c.id] &&
    /\bLand\b/.test(Core.faceTl(c)) &&
    !Core.isCreature(c)
  );
}
// Ordre des tours en partant de moi (spectateur : du premier joueur)
// pile : au-delà de ce rang, les cartes du dessous ne s'écartent plus
const GPILE_MAX = 6;
function turnSeq() {
  const o = S.order,
    i = o.indexOf(myId);
  return i < 0 ? o.slice() : o.slice(i).concat(o.slice(0, i));
}
/* Grille : les plateaux tournent dans le sens horaire selon l'ordre des tours. Mon
         plateau (ou celui du spectateur) en bas à gauche, le joueur suivant en haut à gauche,
         puis la rangée du haut de gauche à droite et celle du bas de droite à gauche. Sur une
         seule rangée : de gauche à droite à partir de moi. */
function gridCells(n, cols) {
  if (n <= cols) return Array.from({ length: n }, (_, i) => [1, i + 1]);
  const cyc = [[2, 1]];
  for (let c = 1; c <= cols; c++) cyc.push([1, c]);
  for (let c = cols; c >= 2; c--) cyc.push([2, c]);
  return cyc.slice(0, n);
}
// Étoile vue de ma place (sens horaire) : moi en bas au centre, mon voisin suivant en
// bas à gauche, mes deux ennemis en haut, l'autre voisin en bas à droite (6 colonnes)
const STAR_CELLS = [
  [2, "3 / 5"],
  [2, "1 / 3"],
  [1, "1 / 4"],
  [1, "4 / 7"],
  [2, "5 / 7"],
];
// À 3 : moi sur toute la hauteur à gauche, les deux autres l'un sur l'autre à droite
const THREE_CELLS = [
  ["1 / 3", 1],
  [1, 2],
  [2, 2],
];
const starOn = () =>
  !!S.star && !!me() && S.star.seats.indexOf(myId) >= 0 && side;
function placeBoards(grid, cols, seq) {
  const els = $$("#opps > .board, #mine > .board");
  els.forEach((e) => {
    e.style.gridRow = "";
    e.style.gridColumn = "";
  });
  if (!grid) return;
  // le spectateur occupe la place « moi »
  const ids = me() ? seq : [null].concat(seq),
    cells =
      starOn() && ids.length === 5
        ? STAR_CELLS
        : ids.length === 3
          ? THREE_CELLS
          : gridCells(ids.length, cols);
  ids.forEach((id, i) => {
    const e =
      id === myId || id === null
        ? $("#mine > .board")
        : $('#opps > .board[data-board="' + id + '"]');
    if (!e || !cells[i]) return;
    e.style.gridRow = String(cells[i][0]);
    e.style.gridColumn = String(cells[i][1]);
  });
}
/* En grille, les cartes ont la même taille sur tous les plateaux : celle du plus petit
         (sinon, en mode Étoile, les plateaux du haut, plus larges, ont de plus grosses cartes). */
function syncCardSize(grid) {
  const t = $("#table");
  let base = Infinity;
  if (grid)
    $$(".board .bf").forEach((b) => {
      const w = b.clientWidth,
        hh = b.clientHeight;
      if (w > 0 && hh > 0) base = Math.min(base, 0.08 * w, 0.3 * hh);
    });
  if (isFinite(base)) t.style.setProperty("--cwb", base.toFixed(1) + "px");
  else t.style.removeProperty("--cwb");
}
// grille à tailles égales : disposition côte à côte et au moins 3 joueurs
const gridOn = () => side && S.order.length >= 3;
function cardEl(c, o) {
  o = o || {};
  const hidden = o.back || (c.faceDown && !o.peek);
  const e = h("div", {
    class:
      "card" +
      (c.tapped && o.bf ? " tapped" : "") +
      (hidden ? " back" : "") +
      (c.token ? " token" : "") +
      (c.faceDown && o.peek && !hidden && !o.face ? " peek" : "") +
      (o.bf && sel.has(c.id) ? " sel" : "") +
      (c.cmd && !hidden ? " cmdr" : "") +
      (c.comp && !hidden ? " comp" : "") +
      (c.foil && !hidden && !c.faceDown ? " foil" : "") +
      ((fxq.ping.get(c.id) || 0) > Date.now() ? " ping" : ""),
    "data-cid": c.id,
  });
  if (hidden) paintBack(e, c.owner);
  else {
    if (!paintImg(e, c.side && c.img2 ? c.img2 : c.img))
      e.append(txtEl(c, o.bf));
    if (c.label) e.append(h("div", { class: "lbl" }, c.label));
    if (c.orig && o.bf)
      e.append(
        h(
          "span",
          {
            class: "cpy",
            title:
              "Copie de " +
              Core.cardName(c) +
              " — carte d'origine : " +
              Core.origName(c),
          },
          "copie",
        ),
      );
    const pb = o.bf && ptBadge(c);
    if (pb) e.append(pb);
    if (o.bf) combatMark(c, e);
  }
  const ks = Object.keys(c.counters || {});
  if (ks.length && o.bf)
    e.append(
      h(
        "div",
        { class: "ctrs" },
        ks.map((k) =>
          // loyauté : un écusson avec le nombre seul, comme sur la carte imprimée
          k === Core.LOY
            ? h(
                "span",
                {
                  "data-ctr": k,
                  class: "loy",
                  title:
                    "Loyauté · clic : +1 · clic droit : −1 (touches + / −)",
                },
                String(c.counters[k]),
              )
            : h(
                "span",
                { "data-ctr": k, title: "Clic : +1 · clic droit : −1" },
                k +
                  " ×" +
                  c.counters[k] +
                  (k === "charge" && c.st ? "/" + c.st : ""),
              ),
        ),
      ),
    );
  if (o.bf && o.n > 1) {
    if (!o.mix) e.classList.add("grouped");
    e.append(
      h(
        "span",
        {
          class: "gcount",
          title: o.mix
            ? o.n + " cartes groupées (clic droit : sortir du groupe)"
            : o.n +
              " cartes identiques groupées (clic droit : sortir du groupe)",
        },
        "×" + o.n,
      ),
    );
  }
  if (o.bf) {
    e.style.setProperty("--x", c.x);
    e.style.setProperty("--y", c.y);
  }
  return e;
}
function pileEl(p, zone, mine) {
  const ids = p.zones[zone],
    n = ids.length,
    slot = h("div", { class: "slot" });
  let cls = "pile " + zone;
  if (zone === "library") {
    if (n) {
      const e = cardEl(S.cards[ids[0]], { back: true });
      e.classList.add("top");
      slot.append(e);
    }
    if (fxq.shuf.has(p.id)) cls += " shuf";
  } else if (zone === "command")
    ids.slice(0, 3).forEach((id) => slot.append(cardEl(S.cards[id], {})));
  else if (n) {
    const e = cardEl(S.cards[ids[n - 1]], {});
    e.classList.add("top");
    slot.append(e);
  }
  if (zone !== "command")
    cls += " s" + (n > 60 ? 3 : n > 25 ? 2 : n > 3 ? 1 : 0);
  if (zone === "command") {
    const tax = Object.keys(S.cards)
      .map((id) => S.cards[id])
      .filter((c) => c.cmd && c.owner === p.id && c.casts > 0);
    if (tax.length)
      slot.append(
        h(
          "span",
          { class: "tax", title: "Taxe de commandant" },
          tax.map((c) => "+" + c.casts * 2).join(" "),
        ),
      );
    if (n > 1) slot.append(h("span", { class: "n" }, n));
  } else if (n) slot.append(h("span", { class: "n" }, n));
  return h(
    "div",
    {
      class: cls,
      "data-pile": p.id + ":" + zone,
      "data-drop": mine ? zone : null,
      title: CAP[zone] + " de " + p.name + " : " + n + " carte(s)",
    },
    slot,
    h("span", { class: "cap" }, ico(ZICO[zone] || "stack"), CAP[zone]),
  );
}
// tous les commandants de la table qui n'appartiennent pas à pid (partenaires compris)
const opposingCommanders = (pid) =>
  S.order
    .filter((id) => id !== pid)
    .reduce(
      (acc, id) =>
        acc.concat(
          Object.keys(S.cards)
            .map((k) => S.cards[k])
            .filter((c) => c.cmd && c.owner === id),
        ),
      [],
    );
// le joueur blessé et le propriétaire du commandant peuvent tenir le compte
const canEditCmd = (pid, c) => pid === myId || c.owner === myId;
function boardEl(p, mine) {
  const z = p.zones;
  // ± agit dès l'appui : les actions des autres joueurs redessinent l'en-tête,
  // et un bouton remplacé entre l'appui et le relâchement perdrait son clic.
  // Le clic ne sert plus qu'au clavier (detail 0).
  const go = (type, d, e) =>
    act({ type: type, pid: p.id, d: e.shiftKey ? d * 5 : d });
  const pm = (type, d, t) =>
    h(
      "button",
      {
        onpointerdown: (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          go(type, d, e);
        },
        onclick: (e) => {
          if (e.detail === 0) go(type, d, e);
        },
        title: "Maj : ×5",
      },
      t,
    );
  // Une pastille par commandant adverse : blessures reçues de lui (21 = mortel).
  const cmdTags = opposingCommanders(p.id).map((c) => {
    const n = (p.cmd || {})[c.id] || 0,
      edit = canEditCmd(p.id, c),
      th = h("i", {});
    if (c.img) paintImg(th, c.img);
    return h(
      "span",
      {
        class:
          "ctile" +
          (n ? "" : " zero") +
          (n >= Core.CMD_LETHAL ? " lethal" : "") +
          (edit ? " edit" : ""),
        "data-ctile": p.id + "|" + c.id,
        title:
          "Blessures de commandant infligées à " +
          p.name +
          " par " +
          Core.cardName(c) +
          " (" +
          pname(c.owner) +
          ") : " +
          n +
          " / " +
          Core.CMD_LETHAL +
          (edit ? "\nClic : +1 · clic droit : −1 · Maj : ×5" : ""),
      },
      th,
      h("b", {}, n),
    );
  });
  const stTags = [];
  if (p.kept === false && !mine)
    stTags.push(
      h(
        "span",
        {
          class: "tag mull",
          title: "Ce joueur choisit sa main de départ",
        },
        "choisit sa main" + (p.mull ? " · mulligan ×" + p.mull : ""),
      ),
    );
  // terrain du tour : affiché pour le joueur actif, et pour un autre s'il en a joué un
  const nl = Core.landsPlayed(S, p.id);
  if (S.turn === p.id || nl)
    stTags.push(
      h(
        "span",
        {
          class: "tag land" + (nl ? " done" : ""),
          title: nl
            ? nl +
              (nl > 1 ? " terrains joués" : " terrain joué") +
              " depuis la main ce tour-ci"
            : "Pas encore de terrain joué depuis la main ce tour-ci",
        },
        nl
          ? "⛰ " + (nl > 1 ? nl + " terrains joués" : "terrain joué")
          : "⛰ terrain à jouer",
      ),
    );
  // Étoile : rôle de ce joueur pour moi, ou mes ennemis sur mon plateau
  if (S.star && me()) {
    const role = Core.starRole(S, myId, p.id);
    if (role)
      stTags.push(
        h(
          "span",
          {
            class: "tag star " + role,
            title:
              role === "enemy"
                ? "Mode Étoile : ton ennemi (élimine tes deux ennemis pour gagner)"
                : "Mode Étoile : ton voisin, pas ton ennemi",
          },
          role === "enemy" ? "⚔ ennemi" : "voisin",
        ),
      );
    else if (mine) {
      const foes = Core.starFoes(S, myId);
      if (foes.length)
        stTags.push(
          h(
            "span",
            {
              class: "tag star me",
              title:
                "Mode Étoile : tu gagnes quand tes deux ennemis sont éliminés",
            },
            "★ ennemis : " + foes.map(pname).join(" et "),
          ),
        );
    }
  }
  if (S.first && S.first.pid === p.id && S.turnNo === 1)
    stTags.push(
      h(
        "span",
        {
          class: "tag first",
          title:
            "Premier joueur, tiré au sort entre les " + S.first.n + " joueurs",
        },
        "🎲 tiré au sort",
      ),
    );
  const dead = !p.out && Core.lethal(S, p);
  if (dead)
    stTags.push(
      h(
        "span",
        {
          class: "tag dead",
          title: "Ce joueur a perdu selon les règles",
        },
        "☠ " + dead,
        mine
          ? h(
              "button",
              {
                class: "concede",
                onclick: () => act({ type: "concede", pid: myId, v: true }),
              },
              "Je suis éliminé",
            )
          : null,
      ),
    );
  const ctrTags = Object.keys(p.ctr || {}).map((k) =>
    h(
      "span",
      {
        class: "tag ctr",
        "data-pctr": k,
        "data-pid": p.id,
        title: mine ? "Clic : +1 · clic droit : −1" : "",
      },
      k + " " + p.ctr[k],
    ),
  );
  const head = h(
    "div",
    { class: "bhead", "data-head": p.id },
    h(
      "span",
      { class: "pname" },
      h("i", { class: "dot" }),
      p.name +
        (p.out ? " ☠" : "") +
        (p.online ? "" : " (hors ligne)") +
        (S.turn === p.id ? " · son tour" : ""),
    ),
    h(
      "span",
      { class: "grp life", "data-life": p.id },
      mine ? pm("life", -1, "−") : null,
      h(
        "b",
        {
          class:
            (p.life <= 10 ? "low" : "") + (fxq.pop.has(p.id) ? " pop" : ""),
          "data-setlife": mine ? "1" : null,
          title: mine ? "Clic : fixer les points de vie" : "Points de vie",
        },
        ico("heart"),
        String(p.life),
      ),
      mine ? pm("life", 1, "+") : null,
      threatEl(p),
    ),
    // blessures de commandant : le bouton du détail et une pastille par commandant adverse
    h(
      "span",
      { class: "grp cmdg" },
      h(
        "button",
        { "data-cmdd": p.id, title: "Blessures de commandant" },
        ico("swords"),
      ),
      cmdTags,
    ),
    mine || p.poison
      ? h(
          "span",
          {
            class: "grp poison",
            title: "Marqueurs poison (10 = mortel)",
          },
          mine ? pm("poison", -1, "−") : null,
          h("span", { class: "pz" }, ico("skull"), String(p.poison)),
          mine ? pm("poison", 1, "+") : null,
        )
      : null,
    ctrTags,
    devEl(p),
    h(
      "button",
      { class: "more", "data-more": p.id, title: "Options du joueur" },
      ico("more"),
    ),
    mine || p.out || !me()
      ? null
      : h(
          "button",
          {
            class: "more hurry",
            "data-hurry": p.id,
            title:
              "Presser " +
              p.name +
              " : bruit désagréable et petit mot garantis",
            "aria-label": "Presser " + p.name,
          },
          ico("hourglass"),
        ),
    stTags,
    mine && me()
      ? h(
          "span",
          { class: "arrbtn" },
          h(
            "button",
            {
              class: "more arrange",
              "data-arrange": p.id,
              title: "Ranger mes cartes " + ARR_MODES[arrMode] + " (O)",
              "aria-label": "Ranger mes cartes " + ARR_MODES[arrMode],
            },
            ico("arrange"),
          ),
          h(
            "button",
            {
              class: "more arrmode",
              "data-arrmode": p.id,
              title: "Changer le mode de rangement",
              "aria-label": "Changer le mode de rangement",
            },
            "▾",
          ),
        )
      : null,
    pzoom[p.id]
      ? h(
          "button",
          {
            class: "tag pzoom",
            "data-pzoom": p.id,
            title:
              "Zoom de ce plateau (Ctrl + molette dessus). Clic : revenir au zoom commun",
          },
          "🔍 " + Math.round(pzOf(p.id) * 100) + " %",
        )
      : null,
    mine ? null : h("span", { class: "r" }, ohandEl(p)),
  );
  const bf = h("div", {
    class: "bf",
    "data-bf": p.id,
    "data-drop": me() ? "battlefield" : null,
  });
  // un groupe ne montre que sa dernière carte, avec le nombre de cartes
  const gn = {},
    gl = {};
  z.battlefield.forEach((id) => {
    const c = S.cards[id];
    if (c && c.grp) {
      gn[c.grp] = (gn[c.grp] || 0) + 1;
      gl[c.grp] = id;
    }
  });
  // plateaux en grille (3 joueurs et plus) : les terrains restent à leur place, en
  // plus petit que le reste (classe .sland)
  const small = gridOn(),
    hosts = {};
  if (small)
    z.battlefield.forEach((id) => {
      const c = S.cards[id];
      if (c && c.att) hosts[c.att] = true;
    });
  // une pile (groupe de cartes différentes) montre toutes ses cartes, en éventail
  // vers le haut derrière celle du dessus (--gi = rang sous elle)
  const gseen = {};
  z.battlefield.forEach((id) => {
    const c = S.cards[id];
    const mix = Core.grpMixed(c);
    if (!c || (c.grp && gl[c.grp] !== id && !mix)) return;
    const lead = !c.grp || gl[c.grp] === id;
    const e = cardEl(c, {
      bf: true,
      peek: c.ctrl === myId,
      n: c.grp && lead ? gn[c.grp] : 0,
      mix: mix,
    });
    if (mix) {
      gseen[c.grp] = (gseen[c.grp] || 0) + 1;
      e.classList.add("gpile");
      e.style.setProperty(
        "--gi",
        Math.min(GPILE_MAX, gn[c.grp] - gseen[c.grp]),
      );
    }
    if (small && smallLand(c, hosts)) e.classList.add("sland");
    bf.append(e);
  });
  return h(
    "section",
    {
      class:
        "board" +
        (mine ? " me" : "") +
        (S.turn === p.id ? " active" : "") +
        (p.out ? " out" : "") +
        (p.online ? "" : " offline") +
        (S.combat && S.combat.defs.indexOf(p.id) >= 0 ? " cbdef" : ""),
      style: "--pc:" + p.color + (pzoom[p.id] ? ";--pz:" + pzOf(p.id) : ""),
      "data-board": p.id,
    },
    head,
    h(
      "div",
      { class: "bbody" },
      bf,
      h(
        "div",
        { class: "zones" },
        pileEl(p, "command", mine),
        pileEl(p, "library", mine),
        pileEl(p, "graveyard", mine),
        pileEl(p, "exile", mine),
      ),
    ),
  );
}
// Dévotion de chaque couleur (seulement celles qui comptent), calculée par Core.devotion.
const DEV_NAMES = {
  W: "au blanc",
  U: "au bleu",
  B: "au noir",
  R: "au rouge",
  G: "au vert",
};
function devEl(p) {
  const d = Core.devotion(S, p.id),
    ks = Object.keys(DEV_NAMES).filter((k) => d[k]);
  if (!ks.length) return null;
  return h(
    "span",
    {
      class: "grp dev",
      "data-dev": p.id,
      title:
        "Dévotion (symboles de mana des permanents) : " +
        ks.map((k) => DEV_NAMES[k] + " " + d[k]).join(", "),
    },
    ks.map((k) =>
      h("span", { class: "dv", "data-c": k }, h("i", {}), String(d[k])),
    ),
  );
}
// Main d'un adversaire : un éventail de dos de cartes (au plus OHAND_MAX), et le nombre.
const OHAND_MAX = 12;
function ohandEl(p) {
  const n = p.zones.hand.length,
    k = Math.min(n, OHAND_MAX),
    fan = h("span", { class: "ofan", style: "--n:" + k });
  for (let i = 0; i < k; i++)
    fan.append(paintBack(h("i", { class: "ob", style: "--i:" + i }), p.id));
  return h(
    "span",
    {
      class: "tag handchip" + (n ? "" : " none"),
      "data-pile": p.id + ":hand",
      title: n + (n > 1 ? " cartes" : " carte") + " en main",
    },
    fan,
    h("b", {}, n),
  );
}
// Cumul des variations de PV récentes de chaque joueur (affiché à côté des PV).
const lifeSeen = {},
  lifeBuf = {},
  LIFE_BUF_MS = 3500,
  LIFE_FADE_MS = 600;
function trackLife() {
  const now = Date.now();
  S.order.forEach((id) => {
    const L = S.players[id].life;
    if (lifeSeen[id] == null) {
      lifeSeen[id] = L;
      return;
    }
    if (L === lifeSeen[id]) return;
    const b =
      lifeBuf[id] && now - lifeBuf[id].t < LIFE_BUF_MS
        ? lifeBuf[id]
        : { sum: 0, el: lifeBuf[id] && lifeBuf[id].el };
    b.sum += L - lifeSeen[id];
    b.t = now;
    lifeBuf[id] = b;
    lifeSeen[id] = L;
    b.bump = true;
    clearTimeout(b.tm);
    clearTimeout(b.tf);
    b.tf = setTimeout(render, LIFE_BUF_MS - LIFE_FADE_MS);
    b.tm = setTimeout(render, LIFE_BUF_MS + 50);
  });
}
// L'éclat flottant au-dessus des PV : un seul par joueur, il ne bouge pas, son chiffre
// se met à jour (petit « pop ») et il s'efface après LIFE_BUF_MS sans changement.
function lifeFloats() {
  const now = Date.now();
  Object.keys(lifeBuf).forEach((pid) => {
    const b = lifeBuf[pid],
      age = now - b.t,
      gem = $('[data-life="' + pid + '"] b');
    if (!b.sum || age >= LIFE_BUF_MS || !gem) {
      if (b.el) b.el.remove();
      b.el = null;
      return;
    }
    if (!b.el || !b.el.isConnected) {
      b.el = h("div", { "data-lbuf": pid });
      document.body.append(b.el);
    }
    const r = gem.getBoundingClientRect(),
      el = b.el;
    el.className =
      "lfloat " +
      (b.sum < 0 ? "neg" : "pos") +
      (age >= LIFE_BUF_MS - LIFE_FADE_MS - 20 ? " fade" : "");
    el.style.left = r.left + r.width / 2 + "px";
    el.style.top = r.top - 2 + "px";
    el.textContent = (b.sum > 0 ? "+" : "") + b.sum;
    if (b.bump && !el.classList.contains("fade")) {
      void el.offsetWidth;
      el.classList.add("bump");
    }
    b.bump = false;
  });
}
function paint() {
  trackLife();
  const grid = gridOn(),
    nb = S.order.length + (me() ? 0 : 1),
    star = starOn() && nb === 5,
    gc = star ? 6 : nb < 3 ? nb : Math.ceil(nb / 2);
  document.body.classList.toggle("eqgrid", grid);
  $("#table").style.setProperty("--gcols", gc);
  $("#table").style.setProperty("--grows", star ? 2 : Math.ceil(nb / gc));
  const before = snapshot(),
    m = me();
  const opps = $("#opps");
  opps.replaceChildren();
  // adversaires dans l'ordre des tours, à partir du joueur qui joue après moi
  const seq = turnSeq();
  seq
    .filter((id) => id !== myId)
    .forEach((id) => opps.append(boardEl(S.players[id], false)));
  if (!opps.children.length)
    opps.append(
      h(
        "div",
        { class: "empty board" },
        "Aucun autre joueur à table. Partage le code " +
          code +
          " : chacun ouvre cette page, clique sur « Rejoindre » puis charge son deck.",
      ),
    );
  $("#mine").replaceChildren(
    m
      ? boardEl(m, true)
      : h(
          "div",
          { class: "empty board" },
          "Tu es spectateur. Clique sur « Charger un deck » pour t'installer à la table.",
        ),
  );
  placeBoards(grid, gc, seq);
  syncCardSize(grid);
  const hb = $("#handbar");
  hb.replaceChildren();
  hb.dataset.pile = myId + ":hand";
  if (m) {
    m.zones.hand.forEach((id) => {
      const c = S.cards[id];
      if (c) hb.append(cardEl(c, { peek: true }));
    });
    const n = hb.children.length,
      step = Math.min(2.6, 22 / Math.max(n, 1));
    // éventail et carte levée posés AVANT toute mesure : sinon le navigateur calcule
    // d'abord les cartes droites, puis anime leur inclinaison à chaque rendu (la main tremble)
    if (handLift) {
      const lifted = hb.querySelector('.card[data-cid="' + handLift + '"]');
      if (lifted) lifted.classList.add("lift");
      else handLift = null;
    }
    // éventail : chaque carte tourne un peu autour d'un point sous la main
    Array.from(hb.children).forEach((el, i) => {
      const f = i - (n - 1) / 2;
      el.style.setProperty("--fr", (f * step).toFixed(2) + "deg");
      el.style.setProperty(
        "--fy",
        Math.min(12, f * f * step * 0.22).toFixed(1) + "px",
      );
    });
    const cw = n ? hb.firstChild.offsetWidth : 0,
      avail = hb.clientWidth - 24;
    hb.style.setProperty(
      "--ov",
      (n > 1 && cw && n * (cw + 4) > avail
        ? Math.max(-cw * 0.82, (avail - n * cw) / (n - 1))
        : 4) + "px",
    );
    if (m.kept === false) {
      const b = Core.mullBottom(m);
      hb.append(
        h(
          "div",
          { id: "mullbar" },
          h(
            "span",
            {},
            "Main de départ",
            h(
              "small",
              {},
              m.mull
                ? " · " +
                    Core.pl(m.mull, "mulligan") +
                    (b
                      ? " · " + Core.pl(b, "carte") + " à remettre dessous"
                      : " (gratuit)")
                : "",
            ),
          ),
          h(
            "button",
            { class: "primary", id: "bkeep", onclick: keepHand },
            "Garder",
          ),
          h("button", { id: "bmull", onclick: mulligan }, "Mulligan"),
        ),
      );
    }
    if (!n && !S.combat)
      hb.append(
        h(
          "span",
          { class: "hint" },
          "Main vide. Clique sur ta bibliothèque pour piocher ; clic droit dessus pour plus d'options.",
        ),
      );
  }
  const cb = combatBar();
  if (cb) hb.append(cb);
  if (S.combat && !arrowRaf) arrowRaf = requestAnimationFrame(arrowLoop);
  const on = S.order.filter((id) => S.players[id].online).length,
    off = S.order.length - on;
  $("#pcount").textContent =
    Core.pl(on, "joueur") +
    " à table" +
    (off ? " · " + off + " hors ligne" : "");
  const ti = $("#turninfo");
  ti.replaceChildren();
  if (S.turn && S.players[S.turn])
    ti.append("Tour " + S.turnNo + " · ", h("b", {}, pname(S.turn)));
  soundIcon();
  $("#bturn").classList.toggle("mine", !!m && S.turn === myId);
  ["#buntap", "#btoken", "#bturn", "#bend"].forEach((s) => {
    $(s).disabled = !m;
  });
  $("#battack").disabled = !m || m.out || !!S.combat;
  $("#battack").classList.toggle("on", !!S.combat);
  const sig =
    S.log.length +
    ":" +
    (S.log.length ? S.log[S.log.length - 1].t + S.log[S.log.length - 1].m : "");
  if (sig !== logSig) {
    logSig = sig;
    const lg = $("#log");
    lg.replaceChildren.apply(
      lg,
      S.log.slice(-150).map((l) => h("p", {}, l.m)),
    );
    lg.scrollTop = lg.scrollHeight;
  }
  S.order.forEach((id) => {
    const p = S.players[id],
      r = p.out ? "" : Core.lethal(S, p);
    if (r && lethalSeen[id] !== r && logSig) {
      banner(p.name + " : " + r);
      sfx("down");
    }
    lethalSeen[id] = r;
  });
  paintOver();
  if (modalFill) modalFill();
  Array.from(sel).forEach((id) => {
    const c = S.cards[id];
    if (!c || c.ctrl !== myId || c.zone !== "battlefield") sel.delete(id);
  });
  animate(before);
  lifeFloats();
  placeCursors();
  syncGameSet();
  aiSync();
  fxq.shuf.clear();
  fxq.pop.clear();
  prev.clear();
  Object.keys(S.cards).forEach((id) => {
    const c = S.cards[id];
    prev.set(id, { loc: loc(c), tapped: c.tapped });
  });
  // la carte survolée vient d'être reconstruite : on suit la nouvelle (dans la main,
  // c'est la carte soulevée, pas forcément celle sous la souris), aperçu compris
  // Le navigateur ne recalcule :hover qu'au prochain mouvement de la souris : quand
  // c'est un autre joueur qui agit, on regarde donc ce qui est sous la souris.
  if (hover && !hover.isConnected) {
    const id = hover.dataset.cid,
      under =
        document.elementFromPoint && document.elementFromPoint(mouseX, mouseY),
      card = under && under.closest && under.closest(".card[data-cid]"),
      again =
        id &&
        ((handLift === id && $('#handbar .card[data-cid="' + id + '"]')) ||
          (card && card.dataset.cid === id && card) ||
          $('.card[data-cid="' + id + '"]:hover'));
    if (again) {
      const shown = $("#preview").style.display === "block";
      hover = again;
      clearTimeout(pvT);
      if (shown && !loupeOn) showPreview(again);
      else if (!shown)
        pvT = setTimeout(() => {
          if (hover === again) showPreview(again);
        }, 140);
    } else hidePreview();
  }
}
function paintOver() {
  const o = $("#over");
  if (!S.over || overSeen === S.over.ts) {
    o.style.display = "none";
    return;
  }
  const w = S.players[S.over.winner];
  o.replaceChildren(
    h(
      "div",
      { class: "win small" },
      h("div", { class: "mh" }, h("h2", {}, "Partie terminée")),
      h(
        "div",
        { class: "mb" },
        h(
          "div",
          { style: "font-size:17px" },
          w
            ? "🏆 Victoire de " +
                w.name +
                " !" +
                (S.over.star ? " Ses deux ennemis sont éliminés." : "")
            : "Pas de vainqueur désigné.",
        ),
        h(
          "div",
          { class: "score" },
          S.order.map((id) => {
            const p = S.players[id];
            return [
              h(
                "span",
                { class: id === S.over.winner ? "w" : "" },
                p.name + (p.out ? " ☠" : ""),
              ),
              h("span", {}, "♥ " + p.life),
              h("span", {}, p.deck),
            ];
          }),
        ),
        h(
          "small",
          { style: "color:var(--mute)" },
          "Partie en " + S.turnNo + " tour(s).",
        ),
        h(
          "div",
          { class: "rowf foot" },
          h(
            "button",
            { class: "fl", id: "oleave", onclick: leaveTable },
            "Quitter la table",
          ),
          h(
            "button",
            {
              id: "ostay",
              onclick: () => {
                overSeen = S.over.ts;
                paintOver();
              },
            },
            "Voir la table",
          ),
          S.order.length > 1
            ? h(
                "button",
                {
                  id: "onewshuf",
                  title: "Nouvelle partie avec un nouvel ordre des joueurs",
                  onclick: () => {
                    act({ type: "seats", order: seatsOrder() });
                    newGame();
                  },
                },
                "🔀 Nouvelle partie, ordre mélangé",
              )
            : null,
          h(
            "button",
            { class: "primary", id: "onew", onclick: newGame },
            "Nouvelle partie",
          ),
        ),
      ),
    ),
  );
  o.style.display = "grid";
}
function newGame() {
  const orders = {};
  S.order.forEach((id) => {
    orders[id] = shuffled(
      Object.keys(S.cards).filter(
        (k) => S.cards[k].owner === id && !S.cards[k].cmd && !S.cards[k].token,
      ),
    );
  });
  act({
    type: "newGame",
    orders: orders,
    first: S.order[rnd(S.order.length)],
  });
}
