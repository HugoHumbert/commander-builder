// Table de jeu, interface : fenêtres (cartes d'une zone, blessures de commandant, jetons, fin de partie).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Fenêtres ---------- */
function openModal(title, body, o) {
  o = o || {};
  closeModal();
  const m = $("#modal");
  m._close = o.onClose || null;
  modalFill = o.fill || null;
  m.replaceChildren(
    h(
      "div",
      { class: "win" + (o.small ? " small" : "") },
      h(
        "div",
        { class: "mh" },
        h("h2", {}, title),
        h("button", { id: "mclose", onclick: closeModal }, "Fermer"),
      ),
      h("div", { class: "mb" }, body),
    ),
  );
  m.style.display = "grid";
  if (modalFill) modalFill();
}
function closeModal() {
  const m = $("#modal");
  const f = m._close;
  m._close = null;
  modalFill = null;
  m.style.display = "none";
  m.replaceChildren();
  hidePreview();
  if (f) f();
}
// recherche sans casse ni accents : « epee » trouve « Épée »
const norm = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
const TYPES = [
  ["", "Tout"],
  ["land", "Terrains"],
  ["basic", "Terrains de base"],
  ["creature", "Créatures"],
  ["artifact", "Artefacts"],
  ["enchantment", "Enchantements"],
  ["instant", "Éphémères"],
  ["sorcery", "Rituels"],
  ["planeswalker", "Planeswalkers"],
];
function isType(c, t) {
  if (!t) return true;
  const tl = (c.tl || "").toLowerCase();
  if (t === "land") return isLand(c);
  if (t === "basic")
    return (tl.indexOf("basic") >= 0 && isLand(c)) || BASICS.test(c.name);
  return tl.split(" // ")[0].indexOf(t) >= 0;
}
// v : { pid, zone, n (N cartes du dessus), rev (elles sont révélées : titre),
//       search (tuteur : mélange à la fermeture),
//       type (type présélectionné), types (types cochés : une carte d'un des types), filter }
function openViewer(v) {
  const p = S.players[v.pid];
  if (!p) return;
  const mine = v.pid === myId;
  v.types = new Set(v.type ? [v.type] : []);
  const body = [],
    pills = h("div", { class: "rowf", id: "vtypes" });
  // « Tout » vide la sélection ; un type se coche ou se décoche, plusieurs à la fois
  const drawPills = () =>
    pills.replaceChildren.apply(
      pills,
      TYPES.map((t) =>
        h(
          "button",
          {
            class:
              "pill" +
              ((t[0] ? v.types.has(t[0]) : !v.types.size) ? " on" : ""),
            "data-type": t[0],
            "aria-pressed": String(t[0] ? v.types.has(t[0]) : !v.types.size),
            onclick: () => {
              if (!t[0]) v.types.clear();
              else if (v.types.has(t[0])) v.types.delete(t[0]);
              else v.types.add(t[0]);
              drawPills();
              fillViewer(v);
            },
          },
          t[1],
        ),
      ),
    );
  if (!v.n) {
    if (v.search) v.shuffle = true;
    body.push(
      h(
        "div",
        { class: "rowf" },
        h("input", {
          id: "vfilter",
          placeholder: "Filtrer par nom, nom du proxy ou type…",
          oninput: (e) => {
            v.filter = norm(e.target.value.trim());
            fillViewer(v);
          },
        }),
        v.search
          ? h(
              "label",
              {},
              h("input", {
                type: "checkbox",
                checked: true,
                onchange: (e) => {
                  v.shuffle = e.target.checked;
                },
              }),
              " Mélanger en fermant",
            )
          : null,
      ),
    );
    if (v.zone !== "command") {
      drawPills();
      body.push(pills);
    }
  }
  v.sel = new Set();
  v.done = new Set();
  if (mine) body.push(h("div", { class: "rowf", id: "vbar" }));
  body.push(h("div", { class: "grid", id: "vgrid" }));
  openModal(
    CAP[v.zone] +
      " de " +
      p.name +
      (v.n
        ? " (" +
          v.n +
          " du dessus" +
          (v.rev ? (v.n > 1 ? ", révélées" : ", révélée") : "") +
          ")"
        : ""),
    body,
    {
      fill: () => fillViewer(v),
      onClose: () => {
        if (curView === v) curView = null;
        if (v.search && v.shuffle && me())
          act({ type: "shuffle", pid: myId, order: libOrder() });
      },
    },
  );
  curView = v;
  if (mine && !v.n && $("#vfilter")) $("#vfilter").focus();
}
// fenêtre de cartes ouverte : le menu d'une de ses cartes passe par viewerMove, comme sa barre
let curView = null;
function viewOf(el) {
  return curView && el.closest("#vgrid [data-vcid]") ? curView : null;
}
function fillViewer(v) {
  const g = $("#vgrid");
  if (!g) return;
  const p = S.players[v.pid];
  if (!p) return;
  if (!v.sel) v.sel = new Set();
  if (!v.done) v.done = new Set();
  let ids = p.zones[v.zone].slice();
  if (v.n) {
    v.ids = v.ids || ids.slice(0, v.n);
    // une carte traitée depuis la fenêtre (dessus, dessous, main…) la quitte
    ids = v.ids.filter(
      (id) =>
        !v.done.has(id) &&
        S.cards[id] &&
        S.cards[id].zone === "library" &&
        S.cards[id].ctrl === v.pid,
    );
  } else if (v.zone === "graveyard" || v.zone === "exile") ids.reverse();
  // plus rien à montrer parce que tout a été déplacé : la fenêtre se ferme
  // (pas quand c'est un filtre qui masque tout)
  if (!ids.length && v.had) {
    closeModal();
    return;
  }
  if (ids.length) v.had = true;
  const mine = v.pid === myId,
    f = v.filter || "",
    shown = [];
  g.replaceChildren();
  ids.forEach((id) => {
    const c = S.cards[id];
    const types = v.types || new Set();
    if (
      !c ||
      (types.size && !Array.from(types).some((t) => isType(c, t))) ||
      (f &&
        norm(
          [c.name, c.name2, c.vn, c.fn, c.label, c.tl, c.pn].join(" "),
        ).indexOf(f) < 0)
    )
      return;
    shown.push(id);
    g.append(
      h(
        "div",
        {
          class:
            "cell" + (mine ? " pickable" : "") + (v.sel.has(id) ? " pick" : ""),
          "data-vcid": id,
          // clic sur la carte : la sélectionne ou la désélectionne
          onclick: (e) => {
            if (!mine || e.target.closest("button")) return;
            if (v.sel.has(id)) v.sel.delete(id);
            else v.sel.add(id);
            fillViewer(v);
          },
        },
        cardEl(c, { peek: true, face: true }),
        h(
          "small",
          { title: c.name + (c.tl ? " — " + c.tl : "") },
          Core.cardName(c),
        ),
      ),
    );
  });
  // la sélection survit aux filtres : elle ne perd que les cartes parties de la zone
  Array.from(v.sel).forEach((id) => {
    if (ids.indexOf(id) < 0) v.sel.delete(id);
  });
  if (!g.children.length)
    g.append(h("span", { class: "hint" }, "Aucune carte."));
  viewerBar(v, shown, ids);
}
// barre au-dessus des cartes : agit sur toutes les cartes sélectionnées, y compris
// celles qu'un filtre masque (signalées dans le compteur)
function viewerBar(v, shown, list) {
  const b = $("#vbar");
  if (!b) return;
  const ids = list.filter((id) => v.sel.has(id)),
    n = ids.length,
    hidden = n - shown.filter((id) => v.sel.has(id)).length,
    all = n > 0 && shown.every((id) => v.sel.has(id));
  const go = (zone, pos, t) =>
    zone === v.zone && !pos
      ? null
      : h(
          "button",
          {
            "data-vsel": zone + (pos ? ":" + pos : ""),
            disabled: !n,
            onclick: () => viewerMove(v, ids, zone, pos),
          },
          t,
        );
  // groupe de boutons avec son étiquette, omis s'il est vide
  const grp = (label, ...bs) =>
    bs.some(Boolean)
      ? h("span", { class: "bgrp" }, h("span", { class: "bgl" }, label), bs)
      : null;
  b.replaceChildren(
    h(
      "div",
      { class: "vsel" },
      h(
        "button",
        {
          "data-vall": "",
          disabled: !shown.length,
          onclick: () => {
            if (all) v.sel.clear();
            else shown.forEach((id) => v.sel.add(id));
            fillViewer(v);
          },
        },
        all ? "Tout désélectionner" : "Tout sélectionner",
      ),
      h(
        "span",
        { class: "hint" + (hidden ? " vhid" : ""), id: "vcount" },
        n
          ? n +
              (n > 1 ? " cartes sélectionnées" : " carte sélectionnée") +
              (hidden
                ? " (" +
                  hidden +
                  (hidden > 1 ? " masquées" : " masquée") +
                  " par le filtre)"
                : "")
          : "Clique sur des cartes pour les sélectionner",
      ),
    ),
    h(
      "div",
      { class: "vacts" },
      grp(
        "Vers",
        go("hand", null, "Main"),
        go("battlefield", null, "Champ"),
        go("graveyard", null, "Cimetière"),
        go("exile", null, "Exil"),
      ),
      grp(
        "Bibliothèque",
        go("library", "top", "Dessus"),
        go("library", "bottom", "Dessous"),
      ),
      v.zone === "library"
        ? h(
            "button",
            {
              "data-vsel": "reveal",
              disabled: !n,
              onclick: () =>
                act({
                  type: "reveal",
                  cids: ids,
                  what:
                    n > 1
                      ? n + " cartes de sa bibliothèque"
                      : "une carte de sa bibliothèque",
                }),
            },
            "Révéler",
          )
        : null,
    ),
  );
}
// déplacement depuis la fenêtre : les cartes gardent l'ordre affiché
// (au dessus, la première sélectionnée finit sur le dessus)
function viewerMove(v, ids, zone, pos) {
  ids.forEach((id) => {
    v.done.add(id);
    v.sel.delete(id);
  });
  if (zone === "battlefield") {
    const used = [];
    ids.forEach((id) => S.cards[id] && playCard(S.cards[id], false, 0, used));
  } else
    moveTo(
      zone === "library" && pos === "top" ? ids.slice().reverse() : ids,
      zone,
      pos,
    );
}
function openCmdDmg(pid) {
  let cur = S.players[pid] ? pid : myId;
  const box = h("div", { style: "display:grid;gap:10px", id: "cdbox" });
  const fill = () => {
    if (!S.players[cur]) cur = S.order[0];
    const p = S.players[cur];
    if (!p) {
      box.replaceChildren("Aucun joueur à table.");
      return;
    }
    const cmds = Object.keys(S.cards)
      .map((id) => S.cards[id])
      .filter((c) => c.cmd && c.owner !== cur);
    Object.keys(p.cmd || {}).forEach((k) => {
      if (!cmds.some((c) => c.id === k))
        cmds.push({ id: k, name: "Commandant parti", owner: "" });
    });
    const btn = (c, d, t) =>
      h(
        "button",
        {
          "data-cd": c.id + ":" + d,
          onclick: (e) =>
            act({
              type: "cmd",
              pid: cur,
              cid: c.id,
              d: e.shiftKey ? d * 5 : d,
            }),
        },
        t,
      );
    box.replaceChildren(
      h(
        "div",
        { class: "rowf" },
        S.order.map((id) =>
          h(
            "button",
            {
              class: "pill" + (id === cur ? " on" : ""),
              onclick: () => {
                cur = id;
                fill();
              },
            },
            S.players[id].name,
          ),
        ),
      ),
      h(
        "div",
        {},
        "Blessures de commandant reçues par ",
        h("b", {}, p.name),
        " (♥ " + p.life + ")",
      ),
      cmds.length
        ? h(
            "div",
            { style: "display:grid;gap:8px" },
            cmds.map((c) => {
              const n = (p.cmd || {})[c.id] || 0,
                th = h("div", { class: "th" });
              if (c.img) paintImg(th, faceImg(c));
              return h(
                "div",
                { class: "cdrow" },
                th,
                h(
                  "span",
                  {},
                  Core.cardName(c),
                  c.owner
                    ? h(
                        "small",
                        { style: "color:var(--mute)" },
                        " · " + pname(c.owner),
                      )
                    : null,
                ),
                btn(c, -1, "−"),
                h(
                  "b",
                  { class: n >= Core.CMD_LETHAL ? "lethal" : "" },
                  n + " / " + Core.CMD_LETHAL,
                ),
                btn(c, 1, "+"),
              );
            }),
          )
        : h(
            "span",
            { style: "color:var(--mute)" },
            "Aucun commandant adverse à table.",
          ),
      h(
        "small",
        { style: "color:var(--mute)" },
        "Chaque blessure retire aussi 1 PV (Maj : ×5). 21 blessures infligées par un même commandant éliminent le joueur, quel que soit son total de points de vie.",
      ),
    );
  };
  openModal("Blessures de commandant", box, { fill: fill, small: true });
}
function openToken() {
  if (!me()) {
    toast("Charge un deck d'abord.");
    return;
  }
  const res = h("div", { class: "grid" }),
    q = h("input", {
      placeholder: "Nom du jeton (Zombie, Trésor, Guerrier elfe…)",
      style: "flex:1",
    }),
    qty = h("input", {
      type: "number",
      value: 1,
      min: 1,
      max: 99,
      style: "width:70px",
    }),
    grpBox = h("input", { type: "checkbox", checked: true });
  const make = (d) => {
    // images locales d'un jeton perso : l'hôte doit les avoir pour les montrer
    shareImg(d.img);
    shareImg(d.img2);
    const n = clampN(parseInt(qty.value, 10) || 1, 1, 99),
      used = [],
      ids = [],
      together = n > 1 && grpBox.checked;
    // groupés : tous au même endroit, puis une seule pile « ×n »
    const p0 = together ? freeSpot(d, used) : null;
    for (let i = 0; i < n; i++) {
      const p = p0 || freeSpot(d, used),
        id = uid();
      ids.push(id);
      act({
        type: "token",
        pid: myId,
        card: Object.assign({}, d, { id: id, x: p.x, y: p.y }),
      });
    }
    if (together) act({ type: "group", cids: ids });
    closeModal();
  };
  const cellOf = (d) => {
    const k = tokenOf(d);
    if (!k.img) return null;
    const e = h(
      "div",
      { class: "cell", title: k.tl, onclick: () => make(k) },
      h("div", {
        class: "card",
        style: "position:relative;cursor:pointer",
      }),
      h(
        "small",
        { title: k.fn ? k.name : null },
        (k.fn || k.name) + (k.pt ? " " + k.pt : "") + (k.img2 ? " ◧" : ""),
      ),
    );
    setBg(e.firstChild, k.img);
    return e;
  };
  const search = async () => {
    res.replaceChildren("Recherche…");
    try {
      // un nom français est cherché sous son nom anglais
      const qv = enTokQuery(q.value);
      const r = await fetch(
        "https://api.scryfall.com/cards/search?unique=art&q=" +
          encodeURIComponent(TOKEN_Q + qv),
      );
      const j = await r.json();
      res.replaceChildren();
      // le nom exact d'abord : « Treasure » avant « Dinosaur // Treasure »
      const w = qv.trim().toLowerCase(),
        rank = (d) =>
          d.name.toLowerCase() === w
            ? 0
            : d.name.toLowerCase().split(" // ")[0] === w
              ? 1
              : 2;
      (j.data || [])
        .map((d, i) => [rank(d), i, d])
        .sort((x, y) => x[0] - y[0] || x[1] - y[1])
        .map((x) => x[2])
        .slice(0, 36)
        .forEach((d) => {
          const e = cellOf(d);
          if (e) res.append(e);
        });
      if (!res.children.length)
        res.append("Aucun jeton trouvé : utilise le jeton libre ci-dessous.");
    } catch (e) {
      res.replaceChildren(
        "Scryfall injoignable : utilise le jeton libre ci-dessous.",
      );
    }
  };
  // jetons perso du deck (éditeur) : nom, type, F/E, image de proxy (URL ou clé p:)
  const customCell = (t) => {
    const k = {
        name: t.name,
        tl: t.tl || "",
        pt: t.pt || "",
        img: t.img || "",
        // verso : se transforme comme une carte double face (nom « Recto // Verso »)
        img2: t.img2 || "",
        name2: t.img2 ? String(t.name).split(" // ")[1] || "" : "",
      },
      card = h(
        "div",
        { class: "card ctok", style: "position:relative;cursor:pointer" },
        // sans image : la carte texte, comme sur la table
        k.img ? null : txtEl(k),
      ),
      e = h(
        "div",
        {
          class: "cell",
          title: k.tl,
          "data-ctok": k.name,
          onclick: () => make(k),
        },
        card,
        h(
          "small",
          {},
          k.name + (k.pt ? " " + k.pt : "") + (k.img2 ? " ◧" : ""),
        ),
      );
    if (k.img) paintImg(card, k.img);
    return e;
  };
  // jetons et emblèmes que créent les cartes de mon deck, après les jetons perso
  const mine = h("div", { class: "grid", id: "tkdeck" }),
    custom = myCustomTokens.map(customCell),
    hasMine = myTokens.length || custom.length;
  mine.append(...custom);
  if (myTokens.length) {
    const wait = h("span", {}, "Chargement…");
    mine.append(wait);
    fetchTokens(myTokens.map((t) => t.id)).then((ds) => {
      wait.remove();
      ds.forEach((d) => {
        const e = cellOf(d);
        if (e) mine.append(e);
      });
      if (!mine.children.length)
        mine.append("Scryfall injoignable pour l'instant.");
    });
  }
  const cn = h("input", { placeholder: "Nom libre", id: "tkname" }),
    cpt = h("input", {
      placeholder: "F/E (ex. 2/2)",
      style: "width:110px",
    });
  openModal("Créer un jeton", [
    // options de toutes les créations de la fenêtre
    h(
      "div",
      { class: "rowf tkopts" },
      "Quantité",
      qty,
      h(
        "label",
        {
          class: "tkgrp",
          title:
            "Plusieurs jetons identiques n'occupent qu'une place, avec leur nombre (clic droit pour en sortir)",
        },
        grpBox,
        "groupés",
      ),
    ),
    hasMine
      ? h("h3", { class: "tkh" }, "Jetons et emblèmes de ton deck")
      : null,
    hasMine ? mine : null,
    hasMine ? h("h3", { class: "tkh" }, "Tous les jetons") : null,
    h(
      "div",
      { class: "rowf" },
      q,
      h("button", { class: "primary", onclick: search }, "Chercher"),
    ),
    h(
      "div",
      { class: "rowf" },
      [
        "Treasure",
        "Food",
        "Clue",
        "Blood",
        "Soldier",
        "Zombie",
        "Spirit",
        "Goblin",
        "Saproling",
        "Thopter",
        "The Ring",
        "The Monarch",
        "Initiative",
        "Emblem",
      ].map((n) =>
        h(
          "button",
          {
            class: "pill",
            "data-tq": n,
            onclick: () => {
              q.value = n;
              search();
            },
          },
          // libellé en français, recherche sous le nom anglais
          (frWanted() &&
            (frTokName(n) ||
              { Initiative: "Initiative", Emblem: "Emblème" }[n])) ||
            n,
        ),
      ),
    ),
    res,
    h(
      "div",
      { class: "rowf" },
      "Jeton libre :",
      cn,
      cpt,
      h(
        "button",
        {
          id: "tkfree",
          onclick: () => {
            if (cn.value.trim())
              make({ name: cn.value.trim(), pt: cpt.value.trim() });
          },
        },
        "Créer",
      ),
    ),
  ]);
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") search();
  });
  q.focus();
}
function openEnd() {
  if (!S.order.length) return;
  const alive = S.order.filter((id) => !S.players[id].out);
  const pick = h(
    "select",
    { id: "endwin" },
    h("option", { value: "" }, "Pas de vainqueur / égalité"),
    S.order.map((id) =>
      h(
        "option",
        { value: id, selected: alive.length === 1 && alive[0] === id },
        S.players[id].name,
      ),
    ),
  );
  openModal(
    "Finir la partie",
    [
      h(
        "div",
        {},
        "Désigne le vainqueur : le résultat s'affiche chez tous les joueurs, qui peuvent ensuite relancer une partie avec les mêmes decks. Pour abandonner seul (la partie continue pour les autres), déclare forfait.",
      ),
      h("label", {}, "Vainqueur ", pick),
      h(
        "div",
        { class: "rowf foot" },
        // forfait : seulement moi, la partie continue pour les autres (hôte compris)
        me() && !me().out
          ? h(
              "button",
              {
                class: "fl",
                id: "endforfeit",
                title: "Abandonner seul : la partie continue pour les autres",
                onclick: () => {
                  closeModal();
                  act({ type: "concede", pid: myId, v: true });
                },
              },
              "Déclarer forfait",
            )
          : null,
        h(
          "button",
          {
            class: "primary",
            id: "endok",
            onclick: () => {
              const w = pick.value || null;
              closeModal();
              act({ type: "endGame", winner: w });
            },
          },
          "Terminer la partie",
        ),
      ),
    ],
    { small: true },
  );
}
