// Éditeur de decks : état (decks, activeId, lang), sauvegarde, annuler.
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= state ================= */
let decks = [],
  activeId = null,
  groupBy = "type",
  filterQ = "";
const collapsed = new Set();
let lastKeys = [];
let dragItem = null;
let undoStack = [];
function pushUndo() {
  try {
    undoStack.push(JSON.stringify({ decks, activeId }));
    if (undoStack.length > 40) undoStack.shift();
  } catch (e) {}
}
async function doUndo() {
  if (!undoStack.length) {
    toast(t("nothingUndo"));
    return;
  }
  const snap = JSON.parse(undoStack.pop());
  decks = snap.decks;
  activeId = snap.activeId;
  decks.forEach((d) => {
    d.groups = d.groups || [];
  });
  await hydrateActive();
  saveAll();
  toast(t("undone"));
}
document.addEventListener("keydown", (e) => {
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.shiftKey &&
    (e.key === "z" || e.key === "Z")
  ) {
    if (e.target.closest("input,textarea,select")) return;
    e.preventDefault();
    doUndo();
  }
});
const cache = {}; // normName -> EN card
const frData = {}; // normName -> {img, name} (lazy FR)
// impression choisie (édition + numéro donnés par une liste importée) : "set/cn" -> carte
const prints = {};
const printFr = {}; // "set/cn" -> image française de cette impression, ou null
// nom FR déjà connu par l'autocomplétion, affiché en attendant la réponse complète
const frHint = {}; // normName -> nom imprimé en français
let frFirst = []; // normName des cartes à traduire en priorité (ajoutées à l'instant)
// window.storage n'existe que dans l'environnement d'artefacts Claude ;
// dans un navigateur classique on utilise localStorage.
async function saveAll() {
  const v = JSON.stringify({ decks, activeId, lang });
  try {
    if (window.storage) await window.storage.set(STORE_KEY, v);
    else localStorage.setItem(STORE_KEY, v);
  } catch (e) {}
}
async function loadAll() {
  try {
    let raw = null;
    if (window.storage) {
      const r = await window.storage.get(STORE_KEY);
      raw = r && r.value;
    } else raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      if (o.decks && o.decks.length) return o;
    }
  } catch (e) {}
  return null;
}
const active = () => decks.find((d) => d.id === activeId) || decks[0];
