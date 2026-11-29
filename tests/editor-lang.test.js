// Langue des cartes dans l'éditeur : la recherche multilingue de Scryfall renvoie aussi
// des impressions espagnoles, allemandes… qui ne doivent servir ni de référence ni de nom FR.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { openApp, deckState } = require("./helpers");
const { CARDS } = require("./fixtures/cards");

const SOL = CARDS.find((c) => c.name === "Sol Ring");
const print = (lang, printed_name, set) => ({
  ...SOL,
  lang,
  printed_name,
  set: set || SOL.set,
  image_uris: { normal: `https://img.test/sol-${lang}.jpg` },
});

// Faux Scryfall enrichi : impressions étrangères dans la recherche multilingue,
// pas de version française pour l'édition de référence, une ailleurs.
function withPrints(w) {
  w.Element.prototype.scrollIntoView = () => {}; // absent de jsdom
  const base = w.fetch;
  w.fetch = async (url, opts) => {
    const u = new URL(url);
    const res = (body, status = 200) => ({
      ok: status < 300,
      status,
      json: async () => JSON.parse(JSON.stringify(body)),
    });
    const q = u.searchParams.get("q") || "";
    if (u.pathname === "/cards/search" && /lang:fr/.test(q))
      return res({ data: [print("fr", "Anneau solaire", "soc")] });
    if (u.pathname === "/cards/search" && /sol/i.test(q))
      return res({
        data: [print("es", "Anillo solar"), print("de", "Sonnenring")],
      });
    return base(url, opts);
  };
}

test("autocomplétion : une impression espagnole ne devient ni le nom FR ni la référence", async () => {
  const app = await openApp({ setup: withPrints });
  await app.run("runAC('sol')");
  const items = app.run("acItems");
  const sol = items.find((it) => it.name === "Sol Ring");
  assert.ok(sol);
  assert.equal(sol.alt, null);
  // aucune impression étrangère gardée en cache comme carte de référence
  const c = app.run("cardOf('Sol Ring')");
  assert.ok(!c || !c.lang || c.lang === "en");
  app.close();
});

test("deck déjà en mémoire : les noms FR se chargent seuls (sans survol) et sont gardés en cache", async () => {
  const app = await openApp({
    setup: withPrints,
    stored: deckState([{ name: "Sol Ring" }]),
  });
  await app.waitFor(() => app.row("Anneau solaire"), {
    msg: "nom FR dans la liste",
  });
  const saved = JSON.parse(app.window.localStorage.getItem("mtg-cmdr-fr"));
  assert.equal(saved["sol ring"].name, "Anneau solaire");
  app.close();
});

test("nom et image FR : repli sur une autre édition quand l'édition de référence n'existe pas en français", async () => {
  const app = await openApp({ setup: withPrints });
  await app.run("fetchCollection(['Sol Ring'])");
  const fd = await app.run("resolveFr('Sol Ring')");
  assert.equal(fd.name, "Anneau solaire");
  assert.equal(fd.img, "https://img.test/sol-fr.jpg");
  app.close();
});
