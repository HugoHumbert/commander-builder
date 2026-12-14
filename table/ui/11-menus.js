// Table de jeu, interface : menus contextuels (showMenu), boîtes de saisie, entrées communes.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Menus contextuels ---------- */
function closeMenu() {
  $("#menu").style.display = "none";
}
// items : [libellé, action, raccourci] | '-' | { h: titre } | { sub: libellé, items } | null
// Un sous-menu s'ouvre au survol (ou d'un clic, au doigt) à côté de son entrée ; ses
// entrées sont dans le DOM du menu, fermées par défaut.
function menuEls(items) {
  const out = [];
  items.forEach((it) => {
    if (!it) return;
    if (it === "-") {
      // pas de séparateur en tête ni deux de suite
      if (out.length && out[out.length - 1].tagName !== "HR") out.push(h("hr"));
    } else if (it.h) out.push(h("div", { class: "mh" }, it.h));
    else if (it.sub) {
      const kids = menuEls(it.items || []);
      if (
        !kids.some(
          (k) => k.tagName === "BUTTON" || k.classList.contains("smenu"),
        )
      )
        return;
      const box = h("div", { class: "subm" }, kids),
        s = h(
          "div",
          {
            class: "smenu",
            onmouseenter: () => subEnter(s),
            onmouseleave: () => subLeave(s),
          },
          h(
            "button",
            {
              class: "subt",
              "aria-haspopup": "true",
              onclick: () =>
                s.classList.contains("open")
                  ? s.classList.remove("open")
                  : openSub(s),
            },
            h("span", {}, it.sub),
            h("kbd", {}, "▸"),
          ),
          box,
        );
      out.push(s);
    } else
      out.push(
        h(
          "button",
          {
            onclick: () => {
              closeMenu();
              it[1]();
            },
          },
          h("span", {}, it[0]),
          it[2] ? h("kbd", {}, it[2]) : null,
        ),
      );
  });
  while (out.length && out[out.length - 1].tagName === "HR") out.pop();
  return out;
}
/* Survol des sous-menus avec un délai (SUB_MS) : la souris qui file en diagonale vers
   un sous-menu ouvert passe sur les titres voisins sans le fermer ni ouvrir le leur. */
const SUB_MS = 250;
function subEnter(s) {
  clearTimeout(s._close);
  clearTimeout(s._open);
  if (s.classList.contains("open")) return;
  const busy = Array.from(s.parentNode.children).some(
    (x) => x !== s && x.classList && x.classList.contains("open"),
  );
  if (busy) s._open = setTimeout(() => openSub(s), SUB_MS);
  else openSub(s);
}
function subLeave(s) {
  clearTimeout(s._open);
  s._close = setTimeout(() => s.classList.remove("open"), SUB_MS);
}
// sous-menu à droite de son entrée, à gauche s'il n'y a pas la place
function openSub(s) {
  const p = s.parentNode;
  clearTimeout(s._close);
  Array.from(p.children).forEach((x) => {
    if (x !== s && x.classList) {
      clearTimeout(x._open);
      x.classList.remove("open");
    }
  });
  s.classList.add("open");
  const box = s.querySelector(":scope > .subm"),
    r = s.getBoundingClientRect();
  box.style.left = box.style.top = "0px";
  const w = box.offsetWidth,
    hh = box.offsetHeight;
  box.style.left =
    (r.right + w + 4 <= innerWidth
      ? r.right - 2
      : Math.max(4, r.left - w + 2)) + "px";
  box.style.top = Math.max(4, Math.min(r.top - 4, innerHeight - hh - 6)) + "px";
}
function showMenu(items, x, y) {
  const m = $("#menu");
  hidePreview();
  m.replaceChildren(...menuEls(items));
  if (!m.children.length) return;
  m.style.display = "block";
  m.style.left =
    Math.max(4, Math.min(x, innerWidth - m.offsetWidth - 6)) + "px";
  m.style.top =
    Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 6)) + "px";
}
function askBox(label, def, o) {
  o = o || {};
  return new Promise((res) => {
    const box = $("#ask");
    if (box._done) box._done(o.confirm ? false : null);
    const num = (id, v, title) =>
      h("input", {
        id: id,
        value: v,
        title: title,
        inputmode: "numeric",
        autocomplete: "off",
      });
    const inp = o.confirm
      ? null
      : o.pt
        ? h(
            "div",
            { class: "ptin" },
            h("label", {}, "Force", num("askp", o.pt[0], "Force (ex. +2, -1)")),
            h("span", {}, "/"),
            h(
              "label",
              {},
              "Endurance",
              num("askt", o.pt[1], "Endurance (ex. +2, -1)"),
            ),
          )
        : h("input", {
            value: def == null ? "" : def,
            style: "width:100%",
          });
    const done = (v) => {
      box._done = null;
      box.style.display = "none";
      box.replaceChildren();
      res(v);
    };
    const ok = () =>
      done(
        o.confirm
          ? true
          : o.pt
            ? [$("#askp").value.trim(), $("#askt").value.trim()]
            : inp.value.trim(),
      );
    box._done = done;
    box.replaceChildren(
      h(
        "div",
        { class: "win small" },
        h(
          "div",
          { class: "mb" },
          h("div", {}, label),
          inp,
          h(
            "div",
            { class: "rowf foot" },
            h(
              "button",
              {
                id: "askno",
                onclick: () => done(o.confirm ? false : null),
              },
              "Annuler",
            ),
            h(
              "button",
              { class: "primary", id: "askok", onclick: ok },
              o.ok || "OK",
            ),
          ),
        ),
      ),
    );
    box.style.display = "grid";
    if (inp) {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") ok();
      });
      const f = o.pt ? $("#askp") : inp;
      f.focus();
      f.select();
    } else $("#askok").focus();
  });
}
const confirmBox = (text, ok) => askBox(text, null, { confirm: true, ok: ok });
async function askN(label, def) {
  const v = await askBox(label, def);
  if (v == null) return null;
  const n = parseInt(v, 10);
  return n > 0 ? n : null;
}
async function setLife() {
  const m = me();
  if (!m) return;
  const v = await askBox("Points de vie", m.life);
  if (v == null || v === "" || isNaN(parseInt(v, 10))) return;
  act({ type: "life", pid: myId, set: parseInt(v, 10) });
}
function cloneOf(c, at) {
  return {
    id: uid(),
    name: Core.faceName(c),
    foil: c.foil,
    mv: c.mv,
    mc: c.side && c.img2 ? c.mc2 : c.mc,
    fn: c.img2 ? "" : c.fn,
    eqb: c.eqb,
    st: c.st,
    stx: c.stx,
    vig: c.vig,
    loy: Core.faceLoy(c),
    img: c.side && c.img2 ? c.img2 : c.img,
    oimg: (c.side && c.img2 ? c.oimg2 : c.oimg) || "",
    fimg: (c.side && c.img2 ? c.fimg2 : c.fimg) || "",
    label: c.label,
    pt: c.side && c.pt2 != null ? c.pt2 : c.pt,
    tl: c.tl,
    x: at.x,
    y: at.y,
  };
}
function bonusTxt(c) {
  const m = c.mod || {},
    e = c.eot || {},
    sg = (n) => (n >= 0 ? "+" : "") + n;
  return sg((m.p || 0) + (e.p || 0)) + "/" + sg((m.t || 0) + (e.t || 0));
}
// Marqueurs et bonus de force / endurance, pour une carte ou plusieurs à la fois.
function bulkItems(ids, label) {
  label = label || "";
  return [{ h: "Marqueurs" + label }]
    .concat(loyItems(ids), ctrItems(ids, true))
    .concat([{ h: "Force / endurance" + label }], ptItems(ids));
}
// planeswalkers : la loyauté d'abord, et les touches + / − la changent
function loyItems(ids) {
  const one = ids.length === 1,
    cs = ids.map((id) => S.cards[id]).filter(Boolean),
    ct = (k, d) => () => act({ type: "counter", cids: ids, k: k, d: d });
  if (!cs.length || !cs.every(Core.isPw)) return [];
  const loy = one ? (cs[0].counters || {})[Core.LOY] || 0 : null;
  return [
    [
      "Loyauté +1" + (loy != null ? " (" + loy + ")" : ""),
      ct(Core.LOY, 1),
      one ? "+" : null,
    ],
    ["Loyauté −1", ct(Core.LOY, -1), one ? "−" : null],
  ];
}
// Marqueurs courants, ajoutés d'un clic (clé = nom affiché sur la carte ; « charge »
// est aussi celui des vaisseaux à stationner).
const COMMON_CTRS = [
  "charge",
  "histoire",
  "temps",
  "bouclier",
  "étourdissement",
  "quête",
  "huile",
  "défense",
];
// few : sans les marqueurs courants (menu à plat de massMenu)
function ctrItems(ids, few) {
  const one = ids.length === 1,
    cs = ids.map((id) => S.cards[id]).filter(Boolean),
    ct = (k, d) => () => act({ type: "counter", cids: ids, k: k, d: d }),
    pw = cs.length && cs.every(Core.isPw);
  return [
    pw
      ? [
          "Loyauté : activer une capacité…",
          async () => {
            const n = parseInt(
              String(
                (await askBox("Coût de loyauté (ex. +2, −3)", "-1")) || "",
              ).replace("−", "-"),
              10,
            );
            if (n) act({ type: "counter", cids: ids, k: Core.LOY, d: n });
          },
        ]
      : null,
    ["+1/+1 : ajouter", ct("+1/+1", 1), one && !pw ? "+" : null],
    ["-1/-1 : ajouter", ct("-1/-1", 1), one && !pw ? "−" : null],
    few ? null : { h: "Ajouter un marqueur" },
  ].concat(
    (few ? [] : COMMON_CTRS).map((k) => [
      k[0].toUpperCase() + k.slice(1),
      ct(k, 1),
    ]),
    [
      [
        "Autre marqueur…",
        async () => {
          const k = await askBox("Nom du marqueur (ex. vol, rage, sort)", "");
          if (!k) return;
          const n = parseInt(
            await askBox("Quantité à ajouter (négatif pour retirer)", "1"),
            10,
          );
          if (n) act({ type: "counter", cids: ids, k: k, d: n });
        },
      ],
    ],
  );
}
function ptItems(ids) {
  const one = ids.length === 1,
    cs = ids.map((id) => S.cards[id]).filter(Boolean);
  return [
    [
      "+1/+1 jusqu'à la fin du tour",
      () => act({ type: "pt", cids: ids, p: 1, t: 1, eot: true }),
    ],
    [
      "-1/-1 jusqu'à la fin du tour",
      () => act({ type: "pt", cids: ids, p: -1, t: -1, eot: true }),
    ],
    ["Autre bonus jusqu'à la fin du tour…", () => askPt(ids, true)],
    ["+1/+1 permanent", () => act({ type: "pt", cids: ids, p: 1, t: 1 })],
    ["-1/-1 permanent", () => act({ type: "pt", cids: ids, p: -1, t: -1 })],
    ["Autre bonus permanent…", () => askPt(ids, false)],
    ["Fixer la force / endurance…", () => askFix(ids, false)],
    ["Fixer jusqu'à la fin du tour…", () => askFix(ids, true)],
    cs.some((c) => c.fix)
      ? [
          "Rendre la force / endurance imprimée",
          () => act({ type: "fixpt", cids: ids, reset: true }),
        ]
      : null,
    cs.some((c) => c.mod || c.eot)
      ? [
          "Retirer les bonus" + (one ? " (" + bonusTxt(cs[0]) + ")" : ""),
          () => act({ type: "pt", cids: ids, reset: true }),
        ]
      : null,
  ];
}
// Sous-menus d'une carte ou d'une sélection : marqueurs, force / endurance, type (et copie)
function subItems(ids, c) {
  const ty = typeItems(ids),
    cp = c ? copyItems(c) : [];
  return [
    { sub: "Marqueurs", items: ctrItems(ids) },
    { sub: "Force / endurance", items: ptItems(ids) },
    {
      sub: cp.length ? (ty.length ? "Type et copie" : "Copie") : "Type",
      items: cp.length ? ty.concat(cp) : ty.slice(1),
    },
  ];
}
// Devenir une créature (artefact, enchantement, terrain animé…) ou cesser d'en être une.
function typeItems(ids) {
  const cs = ids.map((id) => S.cards[id]).filter((c) => c && !c.faceDown);
  if (!cs.length) return [];
  const one = cs.length === 1,
    out = [];
  if (cs.some((c) => !Core.isCreature(c)))
    out.push(
      ["Devenir une créature…", () => askAnimate(ids, false)],
      [
        "Devenir une créature jusqu'à la fin du tour…",
        () => askAnimate(ids, true),
      ],
    );
  if (cs.some((c) => c.anim))
    out.push([
      one
        ? cs[0].anim.cr
          ? "Ne plus être une créature"
          : "Redevenir une créature"
        : "Rendre leur type d'origine",
      () => act({ type: "animate", cids: ids, reset: true }),
    ]);
  if (cs.some((c) => !c.anim && Core.natCreature(c)))
    out.push([
      "Ne plus être une créature (ex. dieu de Theros)",
      () => act({ type: "animate", cids: ids, cr: false }),
    ]);
  return out.length ? [{ h: "Type" }].concat(out) : [];
}
// Devenir une copie d'un autre permanent (Clone, Image fantasmatique…), ou redevenir soi
function copyItems(c) {
  if (c.faceDown || c.ctrl !== myId) return [];
  const out = [
    [
      "Devenir une copie de…",
      () =>
        pickTarget(
          "Clique sur le permanent que " + Core.cardName(c) + " copie",
          (x) => x.id !== c.id && !x.faceDown,
          (x) => act({ type: "copy", cid: c.id, of: x.id }),
        ),
    ],
  ];
  if (c.orig)
    out.push([
      "Redevenir " + Core.origName(c),
      () => act({ type: "copy", cid: c.id, reset: true }),
    ]);
  return [{ h: "Copie" }].concat(out);
}
async function askAnimate(ids, eot) {
  const c = S.cards[ids[0]],
    printed = c ? String((c.side && c.pt2 != null ? c.pt2 : c.pt) || "") : "",
    m = /^(-?\d+)\/(-?\d+)$/.exec(printed);
  const v = await askBox(
    "Force / endurance de la créature" +
      (eot ? " jusqu'à la fin du tour" : "") +
      (printed ? " (vide : garder " + printed + ")" : ""),
    null,
    { pt: m ? [m[1], m[2]] : ["", ""] },
  );
  if (!v) return;
  const a = { type: "animate", cids: ids, cr: true, eot: eot };
  if (v[0] !== "" || v[1] !== "") {
    const p = parseInt(v[0], 10),
      t = parseInt(v[1] === "" ? v[0] : v[1], 10);
    if (isNaN(p) || isNaN(t)) return toast("Entre des nombres, ex. 3 et 3");
    // même valeur que l'imprimée : rien à fixer
    if (!(m && p === +m[1] && t === +m[2])) {
      a.p = p;
      a.t = t;
    }
  }
  act(a);
}
const isEquip = (c) =>
  /equipment|aura|fortification|équipement/i.test(Core.faceTl(c));
// Équiper, piloter, stationner, valeur de * : selon le type de la carte.
function specialItems(c) {
  const tl = Core.faceTl(c),
    out = [],
    host = c.att ? S.cards[c.att] : null,
    base = (c.side && c.pt2 != null ? c.pt2 : c.pt) || "";
  if (isEquip(c) || host) {
    const eq = /equipment|équipement/i.test(tl);
    out.push({ h: eq ? "Équipement" : "Attacher" });
    out.push([
      (eq ? "Équiper" : "Attacher à") + " une créature…",
      () =>
        pickTarget(
          "Clique sur la créature à " + (eq ? "équiper" : "enchanter"),
          (x) => x.id !== c.id && Core.isCreature(x),
          (x) => act({ type: "attach", cid: c.id, to: x.id }),
        ),
    ]);
    if (host)
      out.push([
        "Détacher de " + Core.faceName(host),
        () => act({ type: "attach", cid: c.id, to: null }),
      ]);
  }
  if (/spacecraft|vaisseau/i.test(tl) && c.st) {
    out.push({
      h:
        "Vaisseau : créature à " +
        c.st +
        "+ (" +
        ((c.counters || {}).charge || 0) +
        ")",
    });
    out.push([
      "Stationner avec une créature…",
      () =>
        pickTarget(
          "Clique sur la créature qui stationne (elle s'engage)",
          (x) =>
            x.id !== c.id &&
            x.ctrl === c.ctrl &&
            !x.tapped &&
            Core.isCreature(x),
          (x) => act({ type: "station", cid: c.id, with: x.id }),
        ),
    ]);
    out.push([
      "Ajouter des marqueurs charge…",
      async () => {
        const n = await askN("Combien de marqueurs charge ?", 1);
        if (n) act({ type: "station", cid: c.id, n: n });
      },
    ]);
  }
  if (/vehicle|véhicule/i.test(tl))
    out.push([
      c.crew
        ? "Arrêter de piloter"
        : "Piloter (créature jusqu'à la fin du tour)",
      () => act({ type: "crew", cid: c.id }),
    ]);
  if (/\*/.test(base))
    out.push([
      "Valeur de * …" + (c.base ? " (" + c.base.p + "/" + c.base.t + ")" : ""),
      () => askStar(c),
    ]);
  return out.length ? ["-"].concat(out) : [];
}
async function askStar(c) {
  const v = await askBox(
    "Force / endurance de " +
      Core.faceName(c) +
      (c.stx ? " — " + c.stx : "") +
      " (vide pour effacer)",
    null,
    { pt: c.base ? [String(c.base.p), String(c.base.t)] : ["", ""] },
  );
  if (!v) return;
  if (v[0] === "" && v[1] === "")
    return act({ type: "base", cid: c.id, reset: true });
  const p = parseInt(v[0], 10),
    t = parseInt(v[1] === "" ? v[0] : v[1], 10);
  if (isNaN(p) || isNaN(t)) return toast("Entre des nombres, ex. 4 et 5");
  act({ type: "base", cid: c.id, p: p, t: t });
}
// Choisir une carte du plateau d'un clic (équiper, stationner…).
