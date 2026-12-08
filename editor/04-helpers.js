// Éditeur de decks : petites fonctions communes.
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= helpers ================= */
const cardOf = (name) => cache[normName(name)];
const STLABEL = { todo: "stTodo", wip: "stWip", done: "stDone" };
const statusTip = (s) => t(STLABEL[s] || "stTodo");
function enImg(c) {
  const f = c.image_uris ? c : c.card_faces && c.card_faces[0];
  return f && f.image_uris ? f.image_uris.normal || f.image_uris.large : "";
}
function manaOf(c) {
  if (c.mana_cost) return c.mana_cost;
  if (c.card_faces && c.card_faces[0] && c.card_faces[0].mana_cost)
    return c.card_faces[0].mana_cost;
  return "";
}
function typeOf(c) {
  const tl = c.type_line || (c.card_faces && c.card_faces[0].type_line) || "";
  return tl.split("//")[0];
}
function primType(c) {
  const tl = typeOf(c),
    o = [
      "Creature",
      "Planeswalker",
      "Instant",
      "Sorcery",
      "Artifact",
      "Enchantment",
      "Battle",
      "Land",
    ];
  for (const x of o) if (tl.includes(x)) return x;
  return "Other";
}
function colorCat(c) {
  if (typeOf(c).includes("Land")) return "Lands";
  const cols = c.colors || (c.card_faces && c.card_faces[0].colors) || [];
  if (!cols.length) return "Colorless";
  if (cols.length > 1) return "Multicolor";
  return { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green" }[cols[0]];
}
function hasX(c) {
  return /\{X\}/.test(manaOf(c));
}
const NUMW = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};
function maxCopies(c) {
  if (!c) return 1;
  if ((c.type_line || "").includes("Basic Land")) return Infinity;
  const o =
    (c.oracle_text || "") +
    (c.card_faces
      ? " " + c.card_faces.map((f) => f.oracle_text || "").join(" ")
      : "");
  if (/any number of cards named/i.test(o)) return Infinity;
  const m = o.match(/up to (\w+) cards named/i);
  if (m) {
    const w = m[1].toLowerCase();
    return NUMW[w] || parseInt(w) || 1;
  }
  return 1;
}
function commanderIdentity() {
  const ids = new Set();
  for (const it of active().cards)
    if (it.cmd) {
      const c = cardOf(it.name);
      if (c) (c.color_identity || []).forEach((x) => ids.add(x));
    }
  return ids;
}
