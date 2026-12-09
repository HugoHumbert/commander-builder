// Éditeur de decks : aperçu des cartes et autocomplétion.
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= aperçu ================= */
const prev = $("#prev");
// image française : celle de l'impression choisie si elle existe en français (sinon
// l'impression choisie, en anglais), ou une impression française quelconque
function frImgOf(it) {
  return printKey(it)
    ? resolvePrintFr(it)
    : resolveFr(it.name).then((fd) => (fd && fd.img) || null);
}
function showPrev(it, e) {
  const c = printOf(it);
  if (!c) return;
  prev.src = enImg(c);
  prev.classList.add("show");
  movePrev(e);
  if (lang === "fr")
    frImgOf(it).then((u) => {
      if (u && prev.classList.contains("show")) prev.src = u;
    });
}
function showPrevSrc(src, e) {
  prev.src = src;
  prev.classList.add("show");
  movePrev(e);
}
function movePrev(e) {
  const w = 236,
    h = 330,
    pad = 14;
  let x = e.clientX + 18,
    y = e.clientY - h / 2;
  if (x + w + pad > innerWidth) x = e.clientX - w - 18;
  y = Math.max(pad, Math.min(y, innerHeight - h - pad));
  prev.style.left = x + "px";
  prev.style.top = y + "px";
}
function hidePrev() {
  prev.classList.remove("show");
}
const modal = $("#modal"),
  modalimg = $("#modalimg");
function showModal(it) {
  if (matchMedia("(hover:hover)").matches) return;
  const c = printOf(it);
  if (!c) return;
  modalimg.src = enImg(c);
  modal.classList.add("show");
  if (lang === "fr")
    frImgOf(it).then((u) => {
      if (u && modal.classList.contains("show")) modalimg.src = u;
    });
}
modal.onclick = () => modal.classList.remove("show");

/* ================= autocomplétion ================= */
const acBox = $("#ac"),
  addInp = $("#add");
let acItems = [],
  acIdx = -1,
  acTimer;
addInp.addEventListener("input", () => {
  clearTimeout(acTimer);
  const q = addInp.value.trim();
  if (q.length < 2) {
    closeAC();
    return;
  }
  acTimer = setTimeout(() => runAC(q), 240);
});
addInp.addEventListener("keydown", (e) => {
  if (!acBox.classList.contains("show")) {
    if (e.key === "Enter" && addInp.value.trim()) pickText(addInp.value.trim());
    return;
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    acIdx = Math.min(acIdx + 1, acItems.length - 1);
    paintAC();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    acIdx = Math.max(acIdx - 1, 0);
    paintAC();
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (acIdx >= 0 && acItems[acIdx])
      addCard(acItems[acIdx].name, acItems[acIdx].alt);
    else pickText(addInp.value.trim());
  } else if (e.key === "Escape") closeAC();
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".search")) closeAC();
});
async function runAC(q) {
  const seen = new Set(),
    out = [];
  const [a, b] = await Promise.allSettled([
    fetch(
      "https://api.scryfall.com/cards/autocomplete?q=" + encodeURIComponent(q),
    ).then((r) => (r.ok ? r.json() : null)),
    fetch(
      "https://api.scryfall.com/cards/search?include_multilingual=true&order=name&q=" +
        encodeURIComponent(q),
    ).then((r) => (r.ok ? r.json() : null)),
  ]);
  if (a.value && a.value.data)
    a.value.data.forEach((n) => {
      const k = normName(n);
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ name: n, alt: null });
      }
    });
  if (b.value && b.value.data)
    b.value.data.slice(0, 14).forEach((c) => {
      const n = c.name.split(" //")[0].trim();
      const k = normName(n);
      // la recherche multilingue renvoie aussi des impressions espagnoles, allemandes… :
      // seul un nom imprimé en français sert de nom alternatif, et seule une impression
      // anglaise sert de référence (image, données)
      const fr = c.printed_name && c.lang === "fr" ? c.printed_name : null;
      if (c.lang === "en" || !c.lang) cache[k] = cache[k] || c;
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ name: n, alt: fr });
      } else if (fr) {
        const ex = out.find((o) => normName(o.name) === k);
        if (ex && !ex.alt) ex.alt = fr;
      }
    });
  acItems = out.slice(0, 12);
  acIdx = out.length ? 0 : -1;
  paintAC();
  acBox.classList.add("show");
  if (!out.length)
    acBox.innerHTML = `<div class="empty">${esc(t("tNoResult"))}</div>`;
}
function paintAC() {
  if (!acItems.length) return;
  acBox.innerHTML = acItems
    .map((it, i) => {
      const main = lang === "fr" && it.alt ? it.alt : it.name;
      const sub = lang === "fr" && it.alt ? it.name : it.alt;
      return `<div class="it ${i === acIdx ? "on" : ""}" data-i="${i}"><span>${esc(main)}</span>${sub ? `<span class="alt">${esc(sub)}</span>` : ""}</div>`;
    })
    .join("");
  acBox
    .querySelectorAll(".it")
    .forEach(
      (el) =>
        (el.onclick = () =>
          addCard(acItems[+el.dataset.i].name, acItems[+el.dataset.i].alt)),
    );
  const on = acBox.querySelector(".it.on");
  if (on) on.scrollIntoView({ block: "nearest" });
}
function closeAC() {
  acBox.classList.remove("show");
  acBox.innerHTML = "";
  acItems = [];
  acIdx = -1;
}
async function pickText(q) {
  toast(t("tSearching"));
  const c = await searchOne(q);
  if (!c) {
    toast(t("tNotFound"));
    return;
  }
  addCard(c.name);
}
// alt : nom imprimé en français trouvé par l'autocomplétion (affiché tout de suite)
async function addCard(name, alt) {
  closeAC();
  addInp.value = "";
  $("#addClr").classList.remove("on");
  if (!cardOf(name)) await searchOne(name);
  pushUndo();
  const real = (cardOf(name) || {}).name || name;
  const k = normName(real);
  if (alt) frHint[k] = alt;
  // la carte ajoutée passe devant le reste du deck pour la traduction
  if (frData[k] === undefined) frFirst = [k, ...frFirst.filter((x) => x !== k)];
  const d = active();
  const ex = d.cards.find((i) => normName(i.name) === normName(real));
  if (ex) {
    ex.qty++;
    toast(t("tPlus")(displayName(ex)));
  } else {
    d.cards.push({
      name: real,
      qty: 1,
      variant: "",
      group: "",
      cmd: false,
      comp: false,
      status: "todo",
      foil: false,
      proxyImg: "",
    });
    toast(t("tAdded")(displayName({ name: real })));
  }
  render();
  saveAll();
  hydrateFr();
}
