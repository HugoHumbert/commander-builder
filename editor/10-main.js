// Éditeur de decks : boîte de saisie, toast, textes statiques, langue et démarrage.
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= prompt ================= */
const pdlg = $("#prompt");
let pcb = null;
function askPrompt(title, val, cb) {
  $("#pTitle").textContent = title;
  $("#pInput").value = val;
  pcb = cb;
  pdlg.showModal();
  setTimeout(() => $("#pInput").focus(), 30);
}
$("#pOk").onclick = () => {
  pdlg.close();
  if (pcb) pcb($("#pInput").value.trim());
};
$("#pCancel").onclick = () => pdlg.close();
$("#pInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("#pOk").click();
  }
});

/* ================= toast ================= */
let tt;
function toast(m) {
  const el = $("#toast");
  el.textContent = m;
  el.classList.add("show");
  clearTimeout(tt);
  tt = setTimeout(() => el.classList.remove("show"), 1700);
}

/* ================= i18n statique + langue ================= */
function applyStaticI18n() {
  document.documentElement.lang = lang;
  document.title = t("app");
  const set = (id, txt) => {
    const e = $("#" + id);
    if (e) e.textContent = txt;
  };
  const tip = (id, txt) => {
    const e = $("#" + id);
    if (e) e.title = txt;
  };
  tip("newDeck", t("ttNew"));
  tip("renDeck", t("ttRen"));
  tip("dupDeck", t("ttDup"));
  tip("delDeck", t("ttDel"));
  tip("importBtn", t("ttImp"));
  tip("exportBtn", t("ttExp"));
  paintQuickSave();
  tip("collapseAll", t("ttCollapse"));
  tip("bulkStatus", t("bulkStatusTip"));
  tip("bulkFoil", t("bulkFoilTip"));
  set("chlbl", t("colheadLbl"));
  tip("undoBtn", t("undoTip"));
  tip("playBtn", t("ttPlay"));
  paintBackBtn();
  paintTokBtn();
  set("tokTitle", t("tokTitle"));
  set("tokDesc", t("tokDesc"));
  set("tokAdd", t("tokAdd"));
  set("tokClose", t("close"));
  tip("homeLink", t("ttHome"));
  set("groupsBtnLbl", t("ttGroups"));
  set("customHint", t("dragHint"));
  set("lblGroup", t("grp"));
  set("gbType", t("gType"));
  set("gbCost", t("gCost"));
  set("gbColor", t("gColor"));
  set("gbCustom", t("gCustom"));
  $("#add").placeholder = t("addPh");
  $("#filter").placeholder = t("filterPh");
  set("importTitle", t("importTitle"));
  set("importDesc", t("importDesc"));
  set("fileBtn", t("uploadFile"));
  set("doImportBtn", t("doImport"));
  set("imNew", t("imNew"));
  set("imAdd", t("imAdd"));
  set("imReplace", t("imReplace"));
  paintImMode();
  set("importClose", t("close"));
  set("exportTitle", t("exportTitle"));
  set("fmtTxt", t("fmtTxt"));
  set("fmtVar", t("fmtVar"));
  set("fmtArchidekt", t("fmtArchidekt"));
  set("fmtJson", t("fmtJson"));
  set("exCopy", t("copy"));
  set("exDlTxt", t(canPickFile ? "saveTxt" : "dlTxt"));
  set("exDlJson", t(canPickFile ? "saveJson" : "dlJson"));
  set("exportClose", t("close"));
  set("groupsTitle", t("groupsTitle"));
  if ($("#newGroupInp")) $("#newGroupInp").placeholder = t("newGroupPh");
  set("groupsClose", t("close"));
  set("legDlgTitle", t("legTitle"));
  set("legClose", t("close"));
  set("imgTitle", t("imgTitle"));
  set("imgOrLink", t("imgOrLink"));
  imgInp.placeholder = t("imgPh");
  set("libTitle", t("libTitle"));
  set("libAdd", t("libAdd"));
  set("libClose", t("close"));
  paintLibBtn();
  set("imgRemove", t("imgRemove"));
  set("imgCancel", t("cancel"));
  set("imgOk", t("imgSave"));
  set("pCancel", t("cancel"));
  set("pOk", t("ok"));
  [...$("#langseg").children].forEach((b) =>
    b.classList.toggle("on", b.dataset.l === lang),
  );
}
$("#langseg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  setEdLang(b.dataset.l);
  saveAll();
});
// Langue commune à l'éditeur et à la table (« mtg-lang ») ; la table peut la changer
function sharedLang() {
  try {
    const v = localStorage.getItem("mtg-lang");
    return v === "fr" || v === "en" ? v : null;
  } catch (e) {
    return null;
  }
}
function setEdLang(l) {
  lang = l;
  try {
    localStorage.setItem("mtg-lang", l);
  } catch (e) {}
  render();
  hydrateFr();
}
window.addEventListener("storage", (e) => {
  if (e.key === "mtg-lang" && sharedLang() && sharedLang() !== lang) {
    lang = sharedLang();
    render();
    hydrateFr();
  }
});

/* ================= init ================= */
async function hydrateActive() {
  const d = active();
  d.groups = d.groups || [];
  const missing = d.cards.map((c) => c.name).filter((n) => !cardOf(n));
  if (missing.length) {
    $("#status").style.display = "flex";
    $("#status").innerHTML =
      '<span class="spin"></span> ' + esc(t("loadingCards"));
    try {
      await fetchCollection(missing);
    } catch (e) {}
  }
  // impressions choisies (édition + numéro)
  if (d.cards.some((c) => printKey(c) && !prints[printKey(c)]))
    try {
      await fetchPrints(d.cards);
    } catch (e) {}
  if (d.cards.length && !d.cards.some((c) => cardOf(c.name))) {
    $("#status").style.display = "flex";
    $("#status").innerHTML = esc(t("scryfallDown"));
  } else $("#status").style.display = "none";
  render();
  hydrateFr();
}
(async function init() {
  const saved = await loadAll();
  if (saved) {
    decks = saved.decks;
    activeId = saved.activeId || decks[0].id;
    if (saved.lang) lang = saved.lang;
  }
  if (sharedLang()) lang = sharedLang();
  if (!saved) {
    decks = [{ id: "d0", name: "Deck 1", groups: [], cards: [] }];
    activeId = "d0";
  }
  decks.forEach((d) => {
    d.groups = d.groups || [];
    delete d.proxyDir; // ancien « dossier des proxys » par deck, remplacé par lib
    d.cards.forEach((c) => {
      if (c.cmd === undefined) c.cmd = false;
      if (c.comp === undefined) c.comp = false;
      if (c.group === undefined) c.group = "";
      if (c.status === undefined) c.status = "todo";
      if (c.foil === undefined) c.foil = false;
      if (c.proxyImg === undefined) c.proxyImg = "";
    });
  });
  if (!decks.find((d) => d.id === activeId)) activeId = decks[0].id;
  await lib.load();
  applyStaticI18n();
  renderDeckSel();
  await hydrateActive();
})();
