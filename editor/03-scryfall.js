// Éditeur de decks : Scryfall (cache, /cards/collection, cartes double face).
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= Scryfall ================= */
async function fetchCollection(names) {
  const uniq = [...new Set(names)].filter((n) => !cache[normName(n)]);
  for (let i = 0; i < uniq.length; i += 70) {
    // /cards/collection ne trouve pas « Face A // Face B » : on cherche par la face avant
    const batch = uniq
      .slice(i, i + 70)
      .map((n) => ({ name: n.split(" //")[0].trim() }));
    let ok = false;
    try {
      const res = await fetch("https://api.scryfall.com/cards/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers: batch }),
      });
      if (res.ok) {
        const j = await res.json();
        (j.data || []).forEach((c) => (cache[normName(c.name)] = c));
        ok = true;
      }
    } catch (e) {}
    // repli carte par carte : requête échouée ou cartes « not_found »
    const left = ok
      ? uniq.slice(i, i + 70).filter((n) => !cache[normName(n)])
      : uniq.slice(i, i + 70);
    if (left.length) {
      for (const n of left) {
        try {
          const r = await fetch(
            "https://api.scryfall.com/cards/named?exact=" +
              encodeURIComponent(n),
          );
          if (r.ok) {
            const c = await r.json();
            cache[normName(c.name)] = c;
          }
        } catch (e) {}
        await sleep(60);
      }
    }
    await sleep(110);
  }
}
/* Impression choisie : it.set (code d'édition en minuscules) et it.cn (numéro de
   collection), lus dans une liste importée. Sans elles, l'impression par défaut. */
const printKey = (it) =>
  it && it.set && it.cn ? String(it.set).toLowerCase() + "/" + it.cn : "";
function printOf(it) {
  return prints[printKey(it)] || cardOf(it.name);
}
async function fetchPrints(items) {
  const want = [];
  for (const it of items) {
    const k = printKey(it);
    if (k && !prints[k] && !want.some((w) => w.k === k)) want.push({ k, it });
  }
  for (let i = 0; i < want.length; i += 70) {
    const part = want.slice(i, i + 70);
    try {
      const res = await fetch("https://api.scryfall.com/cards/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifiers: part.map((w) => ({
            set: w.k.split("/")[0],
            collector_number: w.it.cn,
          })),
        }),
      });
      if (res.ok) {
        const j = await res.json();
        for (const c of j.data || []) {
          const w = part.find(
            (x) =>
              x.k === String(c.set).toLowerCase() + "/" + c.collector_number,
          );
          // une édition ou un numéro erroné qui désigne une autre carte : ignoré
          if (
            w &&
            normName(c.name.split(" //")[0]) ===
              normName(w.it.name.split(" //")[0])
          )
            prints[w.k] = c;
        }
      }
    } catch (e) {}
    await sleep(110);
  }
}
// image française de l'impression choisie (même édition), sinon null
async function resolvePrintFr(it) {
  const k = printKey(it);
  if (!k) return null;
  if (printFr[k] !== undefined) return printFr[k];
  try {
    const r = await fetch("https://api.scryfall.com/cards/" + k + "/fr");
    if (r.ok) {
      const c = await r.json();
      // sans scan (« Localized Image Not Available ») : l'image anglaise de l'édition
      if (/^(placeholder|missing)$/.test(c.image_status || ""))
        return (printFr[k] = null);
      return (printFr[k] = enImg(c) || null);
    }
  } catch (e) {}
  return (printFr[k] = null);
}
async function searchOne(q) {
  for (const u of [
    "https://api.scryfall.com/cards/named?exact=" + encodeURIComponent(q),
    "https://api.scryfall.com/cards/named?fuzzy=" + encodeURIComponent(q),
    "https://api.scryfall.com/cards/search?include_multilingual=true&q=" +
      encodeURIComponent(q),
  ]) {
    try {
      const r = await fetch(u);
      if (r.ok) {
        const j = await r.json();
        let c = j.data ? j.data[0] : j;
        // impression dans une autre langue (recherche multilingue) : on prend l'anglaise
        if (c && c.lang && c.lang !== "en") {
          try {
            const r2 = await fetch(
              "https://api.scryfall.com/cards/named?exact=" +
                encodeURIComponent(c.name),
            );
            if (r2.ok) c = await r2.json();
          } catch (e) {}
        }
        if (c) {
          cache[normName(c.name)] = c;
          return c;
        }
      }
    } catch (e) {}
    await sleep(50);
  }
  return null;
}
/* Noms et images FR : gardés dans le navigateur (seulement les réponses trouvées), et
         chargés en arrière-plan pour tout le deck actif, pas seulement au survol. */
const FR_KEY = "mtg-cmdr-fr",
  // version des entrées : avant la 2, une image pouvait être un cadre vide de Scryfall
  // (« Localized Image Not Available ») ; elles sont cherchées à nouveau
  FR_V = 2;
try {
  const o = JSON.parse(localStorage.getItem(FR_KEY) || "{}");
  for (const k in o) if (o[k] && o[k].v === FR_V) frData[k] = o[k];
} catch (e) {}
function saveFr() {
  const o = {};
  for (const k in frData) if (frData[k]) o[k] = frData[k];
  try {
    localStorage.setItem(FR_KEY, JSON.stringify(o));
  } catch (e) {}
}
// redessine sans couper une saisie en cours dans la liste
function softRender() {
  const a = document.activeElement;
  if (a && a.closest && a.closest("#list") && /INPUT|SELECT/.test(a.tagName))
    return void setTimeout(softRender, 800);
  render();
}
let frBusy = false;
// carte du deck actif encore à traduire : connue de Scryfall, sans réponse FR
const frPending = (name) =>
  lang === "fr" && frData[normName(name)] === undefined && !!cardOf(name);
async function hydrateFr() {
  if (lang !== "fr" || frBusy) return;
  frBusy = true;
  paintTrProg();
  try {
    let found = 0;
    // une carte à la fois, en relisant le deck : les cartes ajoutées entre-temps suivent,
    // et passent devant (frFirst)
    for (;;) {
      if (lang !== "fr") break;
      const cards = active().cards;
      frFirst = frFirst.filter((k) => frData[k] === undefined);
      const first = frFirst.length
        ? cards.find((x) => normName(x.name) === frFirst[0] && cardOf(x.name))
        : null;
      if (frFirst.length && !first) frFirst.shift();
      const it = first || cards.find((x) => frPending(x.name));
      if (!it) break;
      if (await resolveFr(it.name)) found++;
      if (!document) break; // page fermée pendant la requête
      paintFrName(it.name);
      paintTrProg();
      await sleep(80); // rythme conseillé par Scryfall
    }
    // nouveau tri par nom FR
    if (found) softRender();
  } finally {
    frBusy = false;
    paintTrProg();
  }
}
// met à jour le nom d'une carte dans la liste sans tout redessiner
function paintFrName(name) {
  const k = normName(name);
  for (const nm of $("#list").querySelectorAll(".nm")) {
    if (nm.dataset.k !== k) continue;
    const it = active().cards.find((x) => normName(x.name) === k);
    if (!it) continue;
    const dfc = nm.querySelector(".dfc");
    nm.textContent = displayName(it);
    if (dfc) nm.append(" ", dfc);
    nm.classList.toggle("tr", frPending(it.name));
  }
}
// progression globale de la traduction du deck actif (cachée en anglais ou une fois finie)
function paintTrProg() {
  if (!document) return; // page fermée
  const chip = $("#trchip");
  if (!chip) return;
  const keys = new Set();
  for (const x of active().cards)
    if (cardOf(x.name)) keys.add(normName(x.name));
  let done = 0;
  for (const k of keys) if (frData[k] !== undefined) done++;
  const show = lang === "fr" && done < keys.size;
  chip.hidden = !show;
  if (!show) return;
  $("#trtxt").textContent = t("trProg")(done, keys.size);
  chip.title = t("trTip");
  $("#trbar").style.width = Math.round((100 * done) / keys.size) + "%";
}
async function resolveFr(name) {
  const k = normName(name);
  if (frData[k] !== undefined) return frData[k];
  const c = cache[k];
  if (!c || !c.set || !c.collector_number) {
    frData[k] = null;
    return null;
  }
  const frOf = (fc) => ({
    v: FR_V,
    img: /^(placeholder|missing)$/.test(fc.image_status || "")
      ? null
      : (fc.image_uris && (fc.image_uris.normal || fc.image_uris.large)) ||
        (fc.card_faces &&
          fc.card_faces[0].image_uris &&
          fc.card_faces[0].image_uris.normal) ||
        null,
    name:
      fc.printed_name ||
      (fc.card_faces &&
        fc.card_faces
          .map((f) => f.printed_name)
          .filter(Boolean)
          .join(" // ")) ||
      null,
  });
  // 1) la même impression en français (sans vraie image : on garde le nom)
  let named = null;
  try {
    const r = await fetch(
      `https://api.scryfall.com/cards/${c.set}/${c.collector_number}/fr`,
    );
    if (r.ok) {
      const v = frOf(await r.json());
      if (v.img) {
        frData[k] = v;
        saveFr();
        return frData[k];
      }
      named = v;
    }
  } catch (e) {}
  // 2) sinon (édition jamais imprimée en français : decks Commander, Secret Lair,
  //    promos… ; ou sans scan), la plus récente impression française qui a une vraie image
  try {
    const r = await fetch(
      "https://api.scryfall.com/cards/search?unique=prints&order=released&dir=desc&q=" +
        encodeURIComponent('!"' + c.name + '" lang:fr'),
    );
    if (r.ok) {
      const j = await r.json();
      const frs = (j.data || []).filter((x) => x.lang === "fr").map(frOf),
        v = frs.find((x) => x.img);
      if (v) {
        frData[k] = Object.assign(v, { name: v.name || (named || {}).name });
        saveFr();
        return frData[k];
      }
      named = named || frs.find((x) => x.name) || null;
    }
  } catch (e) {}
  // nom français sans image : l'image anglaise reste
  frData[k] = named && named.name ? named : null;
  if (frData[k]) saveFr();
  return frData[k];
}
