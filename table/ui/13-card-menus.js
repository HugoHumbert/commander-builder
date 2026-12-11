// Table de jeu, interface : menus des cartes, de la bibliothèque, de la main, des piles et des joueurs ; mulligan.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
function plist(ids) {
  const n = ids.map(pname);
  return n.length > 1
    ? n.slice(0, -1).join(", ") + " et " + n[n.length - 1]
    : n[0] || "";
}
let picking = null;
function pickTarget(msg, ok, cb) {
  picking = { ok: ok, cb: cb };
  document.body.classList.add("picking");
  toast(msg + " — Échap pour annuler");
}
function endPick() {
  picking = null;
  document.body.classList.remove("picking");
}
function myCreatures() {
  const m = me();
  return m
    ? m.zones.battlefield.filter((id) => Core.isCreature(S.cards[id]))
    : [];
}
function allCreatures() {
  return S.order.reduce(
    (a, pid) =>
      a.concat(
        S.players[pid].zones.battlefield.filter((id) =>
          Core.isCreature(S.cards[id]),
        ),
      ),
    [],
  );
}
// Toutes les créatures, seulement les jetons, ou seulement les cartes (non-jetons).
function massItems(ids, who, x, y) {
  const tok = ids.filter((id) => S.cards[id].token),
    real = ids.filter((id) => !S.cards[id].token),
    mine = who === "mes";
  return [
    [
      mine ? "Toutes mes créatures…" : "Toutes les créatures…",
      () =>
        massMenu(ids, mine ? "mes créatures" : "toutes les créatures", x, y),
    ],
    [
      mine ? "Mes jetons…" : "Tous les jetons…",
      () => massMenu(tok, mine ? "mes jetons" : "tous les jetons", x, y),
    ],
    [
      mine ? "Mes créatures non-jetons…" : "Toutes les créatures non-jetons…",
      () =>
        massMenu(
          real,
          mine ? "mes créatures non-jetons" : "les créatures non-jetons",
          x,
          y,
        ),
    ],
  ];
}
function massMenu(ids, what, x, y) {
  if (!ids.length) return toast("Aucune créature concernée.");
  showMenu(bulkItems(ids, " — " + what + " (" + ids.length + ")"), x, y);
}
async function askPt(c, eot) {
  const v = await askBox(
    "Bonus de force / endurance" +
      (eot ? " jusqu'à la fin du tour" : " permanent") +
      " (négatif pour un malus)",
    null,
    { pt: ["+1", "+1"] },
  );
  if (!v) return;
  const n = (x) => (x === "" ? 0 : parseInt(x, 10));
  const p = n(v[0]),
    t = n(v[1]);
  if (isNaN(p) || isNaN(t)) return toast("Entre des nombres, ex. +2 et -1");
  act({
    type: "pt",
    cids: Array.isArray(c) ? c : [c.id],
    p: p,
    t: t,
    eot: eot,
  });
}
// Valeur absolue de force / endurance (« devient 0/1 ») : remplace l'imprimée.
async function askFix(ids, eot) {
  const c = S.cards[ids[0]],
    cur = c && c.fix ? [c.fix.p, c.fix.t] : null,
    printed = c ? String((c.side && c.pt2 != null ? c.pt2 : c.pt) || "") : "",
    m = /^(-?\d+)\/(-?\d+)$/.exec(printed);
  const v = await askBox(
    "Nouvelle force / endurance" +
      (eot ? " jusqu'à la fin du tour" : "") +
      " (remplace la valeur imprimée ; marqueurs, bonus et équipements s'y ajoutent)",
    null,
    {
      pt: cur ? cur.map(String) : m ? [m[1], m[2]] : ["", ""],
    },
  );
  if (!v) return;
  const p = parseInt(v[0], 10),
    t = parseInt(v[1] === "" ? v[0] : v[1], 10);
  if (isNaN(p) || isNaN(t)) return toast("Entre des nombres, ex. 0 et 1");
  act({ type: "fixpt", cids: ids, p: p, t: t, eot: eot });
}
// cartes identiques à c sur mon champ de bataille, hors de son groupe
function twinsOf(c) {
  const m = me();
  if (!m || c.zone !== "battlefield" || c.ctrl !== myId) return [];
  const sig = Core.grpSig(c);
  return m.zones.battlefield.filter((id) => {
    const x = S.cards[id];
    return (
      x && x !== c && (!c.grp || x.grp !== c.grp) && Core.grpSig(x) === sig
    );
  });
}
// Touche X : une sélection groupe ses cartes identiques ; une carte seule rejoint ses
// jumelles, une carte groupée sort du groupe (Maj : tout le groupe se défait).
function groupKey(ids, all) {
  const c = S.cards[ids[0]];
  if (!c || c.ctrl !== myId || c.zone !== "battlefield") return;
  if (ids.length > 1) {
    const by = {};
    Core.expandGrp(S, ids).forEach((id) => {
      const x = S.cards[id];
      if (x && x.ctrl === myId && x.zone === "battlefield")
        (by[Core.grpSig(x)] = by[Core.grpSig(x)] || []).push(x);
    });
    let n = 0;
    Object.keys(by).forEach((k) => {
      const l = by[k];
      if (l.length < 2 || l.every((x) => x.grp && x.grp === l[0].grp)) return;
      act({ type: "group", cids: l.map((x) => x.id) });
      n++;
    });
    if (!n) toast("Aucune carte identique à grouper dans la sélection.");
    return;
  }
  const g = Core.grpMembers(S, c).map((x) => x.id);
  // dans une pile de cartes différentes, c'est la carte visée qui sort
  if (g.length > 1)
    act({
      type: "ungroup",
      cids: all ? g : [Core.grpMixed(c) ? c.id : g[0]],
    });
  else {
    const tw = twinsOf(c);
    if (tw.length) act({ type: "group", cids: [c.id].concat(tw) });
    else toast("Aucune carte identique à grouper.");
  }
}
// Entrées « groupe » du menu d'une carte de mon champ de bataille.
function grpItems(c, gIds) {
  const tw = twinsOf(c),
    n = gIds.length,
    out = [];
  if (n > 1 && Core.grpMixed(c))
    return [
      { h: "Groupe de " + n + " cartes" },
      [
        "Sortir cette carte du groupe",
        () => act({ type: "ungroup", cids: [c.id] }),
        "X",
      ],
      ["Dégrouper tout", () => act({ type: "ungroup", cids: gIds }), "Maj+X"],
      "-",
    ];
  if (n > 1) {
    out.push(
      { h: "Groupe de " + n + " cartes identiques" },
      [
        "Sortir une carte du groupe",
        () => act({ type: "ungroup", cids: [gIds[0]] }),
        "X",
      ],
      n > 2
        ? [
            "Sortir plusieurs cartes…",
            async () => {
              const k = await askN(
                "Combien de cartes sortir du groupe ? (sur " + n + ")",
                1,
              );
              if (k)
                act({
                  type: "ungroup",
                  cids: gIds.slice(0, Math.min(k, n)),
                });
            },
          ]
        : null,
      ["Dégrouper tout", () => act({ type: "ungroup", cids: gIds }), "Maj+X"],
    );
    if (tw.length)
      out.push([
        "Ajouter les cartes identiques au groupe (+" + tw.length + ")",
        () => act({ type: "group", cids: [c.id].concat(tw) }),
      ]);
    out.push("-");
  } else if (tw.length)
    out.push(
      [
        "Grouper les cartes identiques (" + (tw.length + 1) + ")",
        () => act({ type: "group", cids: [c.id].concat(tw) }),
        "X",
      ],
      "-",
    );
  return out;
}
// view : la fenêtre de cartes d'où vient la carte (ses déplacements passent par viewerMove)
function openCardMenu(c, x, y, view) {
  const m = me(),
    others = S.order.filter((id) => id !== myId);
  if (c.ctrl !== myId) {
    const hidden = c.faceDown || c.zone === "library" || c.zone === "hand";
    showMenu(
      [
        ["Pointer cette carte", () => act({ type: "ping", cid: c.id }), "P"],
        m && c.zone === "battlefield"
          ? [
              "Prendre le contrôle",
              () => {
                const p = freeSpot(c);
                act({
                  type: "move",
                  cid: c.id,
                  to: { pid: myId, zone: "battlefield" },
                  x: p.x,
                  y: p.y,
                });
              },
            ]
          : null,
        m && c.zone === "battlefield" && !hidden
          ? [
              "Créer une copie (jeton) chez moi",
              () =>
                act({
                  type: "token",
                  pid: myId,
                  card: cloneOf(c, freeSpot(c)),
                }),
            ]
          : null,
        m && c.cmd && !hidden ? "-" : null,
        m && c.cmd && !hidden
          ? [
              "Je subis 1 blessure de ce commandant",
              () => act({ type: "cmd", pid: myId, cid: c.id, d: 1 }),
            ]
          : null,
        m && c.cmd && !hidden
          ? [
              "Je subis X blessures de ce commandant…",
              async () => {
                const n = await askN(
                  "Blessures de commandant subies (" + Core.cardName(c) + ")",
                  3,
                );
                if (n) act({ type: "cmd", pid: myId, cid: c.id, d: n });
              },
            ]
          : null,
      ],
      x,
      y,
    );
    return;
  }
  const group =
    c.zone === "battlefield" && sel.has(c.id) && sel.size > 1
      ? Array.from(sel)
      : null;
  if (group) {
    showMenu(
      [
        { h: group.length + " cartes sélectionnées" },
        ["Engager", () => act({ type: "tap", cids: group, v: true }), "T"],
        ["Dégager", () => act({ type: "tap", cids: group, v: false })],
        ["Grouper les cartes identiques", () => groupKey(group, false), "X"],
        [
          "Grouper toute la sélection (cartes différentes)",
          // la carte du clic droit reste au-dessus de la pile
          () => {
            act({
              type: "group",
              mix: true,
              cids: [c.id].concat(group.filter((id) => id !== c.id)),
            });
            clearSel();
          },
        ],
        "-",
      ]
        .concat(loyItems(group), subItems(group), ["-"])
        .concat([
          ["Vers la main", () => moveTo(group, "hand"), "H"],
          ["Vers le cimetière", () => moveTo(group, "graveyard"), "G"],
          ["Vers l'exil", () => moveTo(group, "exile"), "E"],
          ["Dessus de la bibliothèque", () => moveTo(group, "library", "top")],
          [
            "Dessous de la bibliothèque",
            () => moveTo(group, "library", "bottom"),
            "B",
          ],
          "-",
          [
            "Désélectionner",
            () => {
              clearSel();
            },
          ],
        ]),
      x,
      y,
    );
    return;
  }
  const mv = (zone, pos) => () =>
    view ? viewerMove(view, [c.id], zone, pos) : moveTo([c.id], zone, pos);
  const moves = [
    c.zone !== "hand" ? ["Vers la main", mv("hand"), "H"] : null,
    c.zone !== "graveyard"
      ? [
          c.zone === "hand" ? "Défausser (cimetière)" : "Vers le cimetière",
          mv("graveyard"),
          "G",
        ]
      : null,
    c.zone !== "exile" ? ["Vers l'exil", mv("exile"), "E"] : null,
    ["Dessus de la bibliothèque", mv("library", "top")],
    ["Dessous de la bibliothèque", mv("library", "bottom"), "B"],
    (c.cmd || c.comp) && c.zone !== "command"
      ? ["Vers la zone de commandement", mv("command")]
      : null,
  ];
  const cmdItems = !c.cmd
    ? []
    : [].concat(
        c.zone === "battlefield"
          ? others.map((id) => [
              "Infliger 1 blessure de commandant à " + pname(id),
              () => act({ type: "cmd", pid: id, cid: c.id, d: 1 }),
            ])
          : [],
        c.zone === "battlefield" && others.length
          ? [
              [
                "Infliger X blessures de commandant…",
                async () => {
                  const n = await askN(
                    "Blessures de commandant infligées par " + Core.cardName(c),
                    3,
                  );
                  if (!n) return;
                  if (others.length === 1)
                    return act({
                      type: "cmd",
                      pid: others[0],
                      cid: c.id,
                      d: n,
                    });
                  showMenu(
                    [{ h: n + " blessures à…" }].concat(
                      others.map((id) => [
                        pname(id),
                        () => act({ type: "cmd", pid: id, cid: c.id, d: n }),
                      ]),
                    ),
                    x,
                    y,
                  );
                },
              ],
            ]
          : [],
        [
          [
            "Taxe de commandant : +2 (actuelle : +" + (c.casts || 0) * 2 + ")",
            () => act({ type: "tax", cid: c.id, d: 1 }),
          ],
          c.casts
            ? [
                "Taxe de commandant : −2",
                () => act({ type: "tax", cid: c.id, d: -1 }),
              ]
            : null,
          "-",
        ],
      );
  let items;
  const gIds = Core.grpMembers(S, c).map((x) => x.id),
    giveItems = () =>
      others.map((id) => [
        (others.length > 1 ? "À " : "Donner le contrôle à ") + pname(id),
        () =>
          gIds.length > 1
            ? act({
                type: "moveMany",
                cids: gIds,
                to: { pid: id, zone: "battlefield" },
              })
            : act({
                type: "move",
                cid: c.id,
                to: { pid: id, zone: "battlefield" },
                x: 40,
                y: 30,
              }),
      ]);
  if (c.zone === "battlefield") {
    items = [
      [
        c.tapped ? "Dégager" : "Engager",
        () => act({ type: "tap", cids: [c.id] }),
        "T",
      ],
      ["Pointer cette carte", () => act({ type: "ping", cid: c.id }), "P"],
      "-",
    ]
      .concat(loyItems([c.id]), subItems([c.id], c), specialItems(c))
      .concat([
        "-",
        [
          c.faceDown ? "Retourner face visible" : "Retourner face cachée",
          () => act({ type: "face", cid: c.id }),
          "F",
        ],
        c.img2
          ? [
              "Transformer (autre face)",
              () => act({ type: "transform", cid: c.id }),
              "R",
            ]
          : null,
        [
          "Créer une copie (jeton)",
          () =>
            act({
              type: "token",
              pid: myId,
              card: cloneOf(c, {
                x: Math.min(90, c.x + 3),
                y: Math.min(85, c.y + 4),
              }),
            }),
        ],
        "-",
      ])
      .concat(
        c.cmd ? [{ sub: "Commandant", items: cmdItems }, "-"] : [],
        moves,
        others.length ? ["-"] : [],
        others.length > 1
          ? [{ sub: "Donner le contrôle", items: giveItems() }]
          : giveItems(),
      );
    items = grpItems(c, gIds).concat(items);
  } else if (c.zone === "hand") {
    items = [
      ["Jouer sur le champ de bataille", () => playCard(c), "clic"],
      c.img2
        ? [
            "Jouer l'autre face (" +
              (c.name2 || c.name.split(" // ")[1] || "verso") +
              ")",
            () => playCard(c, false, 1),
          ]
        : null,
      ["Jouer face cachée", () => playCard(c, true)],
      [
        "Révéler à la table",
        () =>
          act({
            type: "reveal",
            cids: [c.id],
            what: "une carte de sa main",
          }),
      ],
      "-",
    ].concat(
      moves,
      c.ctrl === myId ? ["-", { h: "Toute ma main" }] : [],
      c.ctrl === myId ? handItems() : [],
    );
  } else {
    items = [
      c.comp && c.zone === "command" && c.owner === myId
        ? { h: "Compagnon" }
        : null,
      c.comp && c.zone === "command" && c.owner === myId
        ? [
            "Payer {3} : mettre le compagnon en main",
            () => act({ type: "companion", cid: c.id }),
          ]
        : null,
      c.comp && c.zone === "command" ? "-" : null,
      [
        "Mettre sur le champ de bataille",
        view ? mv("battlefield") : () => playCard(c),
      ],
      c.zone === "library"
        ? [
            "Révéler à la table",
            () =>
              act({
                type: "reveal",
                cids: [c.id],
                what: "une carte de sa bibliothèque",
              }),
          ]
        : null,
      "-",
    ].concat(c.cmd ? [{ sub: "Commandant", items: cmdItems }, "-"] : [], moves);
  }
  showMenu(items, x, y);
}
// ordre mélangé de ma bibliothèque, avec les cartes qui y entrent (groupes compris ;
// chez l'hôte, elles y sont déjà : pas de doublon)
const libOrder = (ids) =>
  shuffled(
    Array.from(
      new Set(me().zones.library.concat(ids ? Core.expandGrp(S, ids) : [])),
    ),
  );
// Découvrir N : on exile du dessus jusqu'à un non-terrain de valeur de mana ≤ N.
function discover(n) {
  const m = me();
  if (!m || !m.zones.library.length) return toast("Bibliothèque vide.");
  const ids = [];
  let hit = null;
  for (const id of m.zones.library) {
    const c = S.cards[id];
    ids.push(id);
    if (!/\bland\b|terrain/i.test(Core.faceTl(c)) && (c.mv || 0) <= n) {
      hit = id;
      break;
    }
  }
  const rest = shuffled(ids.filter((id) => id !== hit)),
    hc = hit ? S.cards[hit] : null,
    spell = hc && /instant|sorcery|éphémère|rituel/i.test(Core.faceTl(hc));
  const go = (to) => {
    closeModal();
    const p = to === "battlefield" ? freeSpot(hc) : {};
    act({
      type: "discover",
      pid: myId,
      n: n,
      ids: ids,
      hit: hit,
      to: to,
      rest: rest,
      x: p.x,
      y: p.y,
    });
  };
  openModal(
    "Découvrir " + n,
    [
      h(
        "div",
        {},
        hc
          ? "Cartes exilées jusqu'à " +
              Core.cardName(hc) +
              " (valeur " +
              (hc.mv || 0) +
              "). Tu peux la lancer sans payer son coût ou la mettre dans ta main ; les autres iront sous ta bibliothèque, dans un ordre aléatoire."
          : "Aucune carte non-terrain de valeur " +
              n +
              " ou moins : toutes les cartes exilées vont sous ta bibliothèque, dans un ordre aléatoire.",
      ),
      h(
        "div",
        { class: "disc" },
        ids.map((id) =>
          h(
            "div",
            { class: "cell" + (id === hit ? " hit" : "") },
            cardEl(S.cards[id], { peek: true, face: true }),
          ),
        ),
      ),
      h(
        "div",
        { class: "rowf foot" },
        hc
          ? [
              h(
                "button",
                { id: "dischand", onclick: () => go("hand") },
                "Mettre dans ma main",
              ),
              h(
                "button",
                {
                  class: "primary",
                  id: "discast",
                  onclick: () => go(spell ? "graveyard" : "battlefield"),
                },
                spell
                  ? "Lancer (résolu → cimetière)"
                  : "Lancer (champ de bataille)",
              ),
            ]
          : h(
              "button",
              {
                class: "primary",
                id: "discok",
                onclick: () => go("hand"),
              },
              "Tout mettre dessous",
            ),
      ),
    ],
    { small: true },
  );
}
// Révéler les n cartes du dessus : les autres les voient (#reveal) ; moi, j'ouvre la
// fenêtre de cartes pour agir dessus comme quand je regarde (look : pas de #reveal).
function revealTop(n) {
  const ids = me().zones.library.slice(0, n);
  if (!ids.length) return;
  act({
    type: "reveal",
    cids: ids,
    look: true,
    what:
      ids.length > 1
        ? "les " + ids.length + " cartes du dessus de sa bibliothèque"
        : "la carte du dessus de sa bibliothèque",
  });
  openViewer({ pid: myId, zone: "library", n: ids.length, rev: true });
}
function openLibMenu(x, y) {
  const m = me();
  if (!m) return;
  const top = () => me().zones.library[0];
  const search = (type, what) => () => {
    act({
      type: "note",
      text: myName + " cherche " + what + " dans sa bibliothèque.",
    });
    openViewer({ pid: myId, zone: "library", search: true, type: type });
  };
  showMenu(
    [
      ["Piocher une carte", () => act({ type: "draw", pid: myId, n: 1 }), "D"],
      [
        "Piocher X cartes…",
        async () => {
          const n = await askN("Combien de cartes piocher ?", 2);
          if (n) act({ type: "draw", pid: myId, n: n });
        },
      ],
      "-",
      { h: "Chercher (tuteur)" },
      ["Chercher une carte…", search("", "une carte")],
      ["Chercher un terrain…", search("land", "un terrain")],
      ["Chercher un terrain de base…", search("basic", "un terrain de base")],
      "-",
      { h: "Dessus de la bibliothèque" },
      [
        "Regarder la carte du dessus",
        () => {
          if (!top()) return;
          act({
            type: "note",
            text: myName + " regarde la carte du dessus de sa bibliothèque.",
          });
          openViewer({ pid: myId, zone: "library", n: 1 });
        },
      ],
      [
        "Regarder les X cartes du dessus…",
        async () => {
          const n = await askN("Combien de cartes regarder ?", 3);
          if (n) {
            act({
              type: "note",
              text:
                myName +
                " regarde les " +
                n +
                " cartes du dessus de sa bibliothèque.",
            });
            openViewer({ pid: myId, zone: "library", n: n });
          }
        },
      ],
      [
        "Révéler la carte du dessus",
        () => {
          if (top()) revealTop(1);
        },
      ],
      [
        "Révéler les X cartes du dessus…",
        async () => {
          const n = await askN("Combien de cartes révéler ?", 3);
          if (n) revealTop(n);
        },
      ],
      [
        "Jouer la carte du dessus",
        () => {
          if (top()) playCard(S.cards[top()]);
        },
      ],
      [
        "Découvrir X…",
        async () => {
          const n = await askN(
            "Découvrir : valeur de mana maximale de la carte trouvée ?",
            3,
          );
          if (n) discover(n);
        },
      ],
      [
        "Mettre la carte du dessus en dessous",
        () => {
          if (top()) moveTo([top()], "library", "bottom");
        },
      ],
      [
        "Meuler X cartes…",
        async () => {
          const n = await askN("Combien de cartes mettre au cimetière ?", 1);
          if (n) act({ type: "mill", pid: myId, n: n });
        },
      ],
      [
        "Exiler X cartes du dessus…",
        async () => {
          const n = await askN("Combien de cartes exiler ?", 1);
          if (n) act({ type: "mill", pid: myId, n: n, to: "exile" });
        },
      ],
      "-",
      [
        "Mélanger",
        () => act({ type: "shuffle", pid: myId, order: libOrder() }),
        "S",
      ],
      deciding() ? ["Mulligan", mulligan] : null,
    ],
    x,
    y,
  );
}
// main de départ : tant que le joueur n'a pas gardé, il peut faire un mulligan
const deciding = () => !!me() && me().kept === false;
function mulligan() {
  const m = me();
  if (!deciding()) return;
  act({
    type: "mulligan",
    pid: myId,
    order: shuffled(m.zones.library.concat(m.zones.hand)),
  });
}
// joueur tiré au sort, envoyé avec chaque « garder » : seul le dernier sert (drawFirst)
function pickFirst() {
  const live = S.order.filter((id) => !S.players[id].out);
  return live[rnd(live.length)] || null;
}
// garder : choisir les cartes à mettre sous la bibliothèque (une par mulligan payant)
function keepHand() {
  const m = me();
  if (!deciding()) return;
  const n = Math.min(Core.mullBottom(m), m.zones.hand.length);
  if (!n) return act({ type: "keep", pid: myId, cids: [], first: pickFirst() });
  const picked = [],
    grid = h("div", { class: "grid", id: "keepgrid" }),
    info = h("div", {}),
    ok = h(
      "button",
      { class: "primary", id: "keepok", disabled: true },
      "Garder",
    );
  const fill = () => {
    const hand = me() ? me().zones.hand : [];
    for (let i = picked.length - 1; i >= 0; i--)
      if (hand.indexOf(picked[i]) < 0) picked.splice(i, 1);
    grid.replaceChildren(
      ...hand.map((id) => {
        const c = S.cards[id];
        return h(
          "div",
          {
            class: "cell pickable" + (picked.indexOf(id) >= 0 ? " pick" : ""),
            "data-keep": id,
            onclick: () => {
              const i = picked.indexOf(id);
              if (i >= 0) picked.splice(i, 1);
              else if (picked.length < n) picked.push(id);
              else picked.splice(0, 1, id);
              fill();
            },
          },
          cardEl(c, { peek: true, face: true }),
          h("small", {}, Core.cardName(c)),
        );
      }),
    );
    info.textContent =
      "Mulligan de Londres : choisis " +
      Core.pl(n, "carte") +
      " à mettre sous ta bibliothèque (" +
      picked.length +
      " / " +
      n +
      ").";
    ok.disabled = picked.length !== n;
  };
  ok.onclick = () => {
    act({
      type: "keep",
      pid: myId,
      cids: picked.slice(),
      first: pickFirst(),
    });
    closeModal();
  };
  openModal(
    "Garder ma main",
    [info, grid, h("div", { class: "rowf foot" }, ok)],
    {
      fill: fill,
    },
  );
}
// actions sur toute sa main : menu du fond de la main, et menu d'une carte de la main
// (une main pleine ne laisse plus de fond où cliquer)
function handItems() {
  return [
    [
      "Révéler ma main à la table",
      () =>
        act({
          type: "reveal",
          cids: me().zones.hand.slice(),
          what: "sa main",
        }),
    ],
    [
      "Défausser une carte au hasard",
      () => {
        const hd = me().zones.hand;
        if (hd.length) moveTo([hd[rnd(hd.length)]], "graveyard");
      },
    ],
    [
      "Défausser toute ma main",
      () =>
        act({
          type: "zoneAll",
          pid: myId,
          from: "hand",
          to: "graveyard",
        }),
    ],
    deciding() ? ["Mulligan", mulligan] : null,
  ];
}
function openHandMenu(x, y) {
  if (me()) showMenu(handItems(), x, y);
}
function openPileMenu(pid, zone, x, y) {
  const p = S.players[pid];
  if (!p) return;
  const mine = pid === myId,
    ids = p.zones[zone] || [],
    n = ids.length;
  if (zone === "library") {
    if (mine) openLibMenu(x, y);
    return;
  }
  if (zone === "hand") return;
  const items = [
    [
      "Voir : " + CAP[zone].toLowerCase() + " de " + p.name + " (" + n + ")",
      () => openViewer({ pid: pid, zone: zone }),
    ],
  ];
  if (mine && n && zone !== "command") {
    const top = S.cards[ids[n - 1]],
      other = zone === "graveyard" ? "exile" : "graveyard";
    items.push(
      "-",
      { h: "Carte du dessus : " + Core.cardName(top) },
      ["Vers la main", () => moveTo([top.id], "hand")],
      ["Sur le champ de bataille", () => playCard(top)],
      [
        other === "exile" ? "Vers l'exil" : "Vers le cimetière",
        () => moveTo([top.id], other),
      ],
      ["Dessus de la bibliothèque", () => moveTo([top.id], "library", "top")],
      "-",
      [
        "Tout remettre dans la bibliothèque et mélanger",
        () =>
          act({
            type: "zoneAll",
            pid: myId,
            from: zone,
            to: "library",
            order: libOrder(ids),
          }),
      ],
      [
        other === "exile" ? "Tout exiler" : "Tout mettre au cimetière",
        () => act({ type: "zoneAll", pid: myId, from: zone, to: other }),
      ],
    );
  }
  showMenu(items, x, y);
}
function openPlayerMenu(pid, x, y) {
  const p = S.players[pid];
  if (!p) return;
  const mine = pid === myId;
  const pc = (k, d) => () => act({ type: "pctr", pid: myId, k: k, d: d });
  showMenu(
    [
      { h: p.name + (p.deck ? " · " + p.deck : "") },
      ["Blessures de commandant…", () => openCmdDmg(pid)],
      S.turn !== pid
        ? [
            mine ? "C'est mon tour" : "C'est son tour",
            () => act({ type: "turn", pid: pid }),
          ]
        : null,
      "-",
      ["Agrandir les cartes de ce plateau", () => pzStep(pid, 1)],
      ["Réduire les cartes de ce plateau", () => pzStep(pid, -1)],
      pzoom[pid]
        ? [
            "Zoom commun pour ce plateau (" +
              Math.round(pzOf(pid) * 100) +
              " % → 100 %)",
            () => setPz(pid, 1),
          ]
        : null,
      mine ? "-" : null,
      mine ? ["Fixer mes points de vie…", setLife] : null,
      mine ? ["Compteur énergie +1", pc("énergie", 1)] : null,
      mine ? ["Compteur expérience +1", pc("expérience", 1)] : null,
      mine
        ? [
            "Autre compteur…",
            async () => {
              const k = await askBox("Nom du compteur (ex. tickets, rad)", "");
              if (k) act({ type: "pctr", pid: myId, k: k, d: 1 });
            },
          ]
        : null,
      mine ? "-" : null,
      mine
        ? [
            "Révéler ma main",
            () =>
              act({
                type: "reveal",
                cids: me().zones.hand.slice(),
                what: "sa main",
              }),
          ]
        : null,
      mine && deciding() ? ["Garder ma main", keepHand] : null,
      mine && deciding() ? ["Mulligan", mulligan] : null,
      mine
        ? [
            "Recommencer avec mon deck",
            async () => {
              if (
                await confirmBox(
                  "Recommencer avec ton deck ? Tes cartes retournent dans la bibliothèque et tes points de vie reviennent à 40.",
                )
              )
                act({
                  type: "reset",
                  pid: myId,
                  order: shuffled(
                    Object.keys(S.cards).filter(
                      (id) =>
                        S.cards[id].owner === myId &&
                        !S.cards[id].cmd &&
                        !S.cards[id].token,
                    ),
                  ),
                });
            },
          ]
        : null,
      mine
        ? [
            p.out ? "Revenir dans la partie" : "Concéder (je suis éliminé)",
            () => act({ type: "concede", pid: myId, v: !p.out }),
          ]
        : null,
      !mine && isHost ? "-" : null,
      !mine && isHost
        ? [
            "Retirer " + p.name + " de la table",
            async () => {
              if (
                await confirmBox(
                  "Retirer " + p.name + " et toutes ses cartes de la table ?",
                  "Retirer",
                )
              )
                act({ type: "leave", pid: pid });
            },
          ]
        : null,
    ],
    x,
    y,
  );
}
function cmdTile(el, d) {
  const a = el.dataset.ctile.split("|"),
    c = S.cards[a[1]];
  if (!c || !S.players[a[0]]) return;
  if (!canEditCmd(a[0], c))
    return toast(
      "Seuls " + pname(a[0]) + " et " + pname(c.owner) + " tiennent ce compte.",
    );
  act({ type: "cmd", pid: a[0], cid: c.id, d: d });
}
function ctx(t, x, y) {
  if (!t.closest || t.closest("input,textarea,#log,#lobby")) return false;
  const ctr = t.closest("[data-ctr]"),
    cardE = t.closest(".card[data-cid]"),
    pile = t.closest("[data-pile]"),
    head = t.closest("[data-head]"),
    bf = t.closest(".bf"),
    pc = t.closest("[data-pctr]");
  const pz = pile ? pile.dataset.pile.split(":") : null;
  const ctile = t.closest("[data-ctile]");
  if (ctile) cmdTile(ctile, -1);
  else if (ctr && cardE) {
    const c = S.cards[cardE.dataset.cid];
    if (c && c.ctrl === myId)
      act({ type: "counter", cid: c.id, k: ctr.dataset.ctr, d: -1 });
  } else if (pc) {
    if (pc.dataset.pid === myId)
      act({ type: "pctr", pid: myId, k: pc.dataset.pctr, d: -1 });
  } else if (pile && pile.id !== "handbar" && !(cardE && pz[1] === "command"))
    openPileMenu(pz[0], pz[1], x, y);
  else if (cardE) {
    const c = S.cards[cardE.dataset.cid];
    if (c) openCardMenu(c, x, y, viewOf(cardE));
  } else if (pile) openHandMenu(x, y);
  else if (head) openPlayerMenu(head.dataset.head, x, y);
  else if (bf && bf.dataset.bf === myId)
    showMenu(
      [
        ["Créer un jeton…", openToken],
        [
          "Dégager tous mes permanents",
          () => act({ type: "untapAll", pid: myId }),
          "U",
        ],
        ...arrItems(true),
        [
          "Tout sélectionner",
          () => {
            me().zones.battlefield.forEach((id) => sel.add(id));
            render();
          },
        ],
        [
          "Sélectionner mes créatures",
          () => {
            clearSel();
            myCreatures().forEach((id) => sel.add(id));
            render();
          },
        ],
        "-",
        { sub: "Mes créatures", items: massItems(myCreatures(), "mes", x, y) },
        {
          sub: "Créatures de la table",
          items: massItems(allCreatures(), "toutes", x, y),
        },
      ],
      x,
      y,
    );
  return true;
}
document.addEventListener("contextmenu", (e) => {
  if (!$("#app").hidden && ctx(e.target, e.clientX, e.clientY))
    e.preventDefault();
});
