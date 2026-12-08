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
const FR_KEY = "mtg-cmdr-fr";
try {
  Object.assign(frData, JSON.parse(localStorage.getItem(FR_KEY) || "{}"));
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
async function hydrateFr() {
  if (lang !== "fr" || frBusy) return;
  frBusy = true;
  try {
    let found = 0;
    // une carte à la fois, en relisant le deck : les cartes ajoutées entre-temps suivent
    for (;;) {
      if (lang !== "fr") break;
      const it = active().cards.find(
        (x) => frData[normName(x.name)] === undefined && cardOf(x.name),
      );
      if (!it) break;
      if (await resolveFr(it.name)) found++;
      if (found && found % 12 === 0) softRender();
      await sleep(80); // rythme conseillé par Scryfall
    }
    if (found) softRender();
  } finally {
    frBusy = false;
  }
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
    img:
      (fc.image_uris && (fc.image_uris.normal || fc.image_uris.large)) ||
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
  // 1) la même impression en français
  try {
    const r = await fetch(
      `https://api.scryfall.com/cards/${c.set}/${c.collector_number}/fr`,
    );
    if (r.ok) {
      frData[k] = frOf(await r.json());
      saveFr();
      return frData[k];
    }
  } catch (e) {}
  // 2) sinon (édition jamais imprimée en français : decks Commander, Secret Lair,
  //    promos…), la plus récente impression française de la carte
  try {
    const r = await fetch(
      "https://api.scryfall.com/cards/search?unique=prints&order=released&dir=desc&q=" +
        encodeURIComponent('!"' + c.name + '" lang:fr'),
    );
    if (r.ok) {
      const j = await r.json();
      const fc = (j.data || []).find((x) => x.lang === "fr");
      if (fc) {
        frData[k] = frOf(fc);
        saveFr();
        return frData[k];
      }
    }
  } catch (e) {}
  frData[k] = null;
  return null;
}
