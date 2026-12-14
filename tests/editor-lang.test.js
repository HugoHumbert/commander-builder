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

// Faux Scryfall dont les versions FR (/cards/:set/:num/fr) attendent un feu vert :
// w.frGo(set) libère la réponse de cette édition, w.frAsked liste les éditions demandées.
const FR_NAMES = { cmm: "Anneau solaire", m10: "Foudre", mh2: "Contresort" };
function gatedFr(w) {
  w.Element.prototype.scrollIntoView = () => {};
  const base = w.fetch;
  const gates = {};
  const gate = (s) =>
    (gates[s] =
      gates[s] ||
      (() => {
        let go;
        const p = new Promise((r) => (go = r));
        return { p, go };
      })());
  w.frAsked = [];
  w.frGo = (s) => gate(s).go();
  w.fetch = async (url, opts) => {
    const u = new URL(url);
    const m = u.pathname.match(/^\/cards\/(\w+)\/[^/]+\/fr$/);
    if (m) {
      w.frAsked.push(m[1]);
      await gate(m[1]).p;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          lang: "fr",
          printed_name: FR_NAMES[m[1]],
          image_uris: { normal: `https://img.test/${m[1]}-fr.jpg` },
        }),
      };
    }
    // recherche multilingue : une impression française de Sol Ring (nom FR connu d'avance)
    if (u.pathname === "/cards/search" && /include_multilingual/.test(url))
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [{ ...SOL, lang: "fr", printed_name: "Anneau solaire" }],
        }),
      };
    return base(url, opts);
  };
}
const nmOf = (app, en) => app.$(`#list .nm[data-k="${en.toLowerCase()}"]`);

test("ajout d'une carte en FR : reflet sur le nom pendant la traduction, progression globale, puis nom FR", async () => {
  const app = await openApp({
    setup: gatedFr,
    stored: deckState([{ name: "Lightning Bolt" }, { name: "Mountain" }]),
  });
  // les cartes du deck sont en cours de traduction : reflet + « Traduction 0 / 2 »
  await app.waitFor(() => app.window.frAsked.includes("m10"));
  assert.ok(nmOf(app, "Lightning Bolt").classList.contains("tr"));
  assert.ok(nmOf(app, "Mountain").classList.contains("tr"));
  assert.equal(app.$("#trchip").hidden, false);
  assert.match(app.$("#trtxt").textContent, /Traduction 0 \/ 2/);

  await app.run("addCard('Counterspell')");
  assert.ok(nmOf(app, "Counterspell").classList.contains("tr"));
  assert.match(app.$("#trtxt").textContent, /0 \/ 3/);

  app.window.frGo("m10");
  // la carte ajoutée passe avant Mountain, déjà dans le deck
  await app.waitFor(() => app.window.frAsked.length === 2);
  assert.deepEqual([...app.window.frAsked], ["m10", "mh2"]);
  await app.waitFor(
    () => !nmOf(app, "Lightning Bolt").classList.contains("tr"),
  );
  assert.equal(nmOf(app, "Lightning Bolt").textContent, "Foudre");
  assert.match(app.$("#trtxt").textContent, /1 \/ 3/);
  assert.equal(app.$("#trbar").style.width, "33%");

  app.window.frGo("mh2");
  await app.waitFor(() => app.row("Contresort"), { msg: "nom FR ajouté" });
  assert.ok(!app.row("Contresort").querySelector(".nm.tr"));
  assert.match(app.$("#trtxt").textContent, /2 \/ 3/);
  app.window.frGo("fdn");
  await app.waitFor(() => app.$("#trchip").hidden, {
    msg: "progression cachée",
  });
  app.close();
});

test("ajout depuis l'autocomplétion : le nom FR connu s'affiche tout de suite", async () => {
  const app = await openApp({ setup: gatedFr });
  await app.run("runAC('sol')");
  const i = app.run("acItems.findIndex((x) => x.name === 'Sol Ring')");
  assert.equal(app.run(`acItems[${i}].alt`), "Anneau solaire");
  app.$(`#ac .it[data-i="${i}"]`).click();
  await app.waitFor(() => app.row("Anneau solaire"), { msg: "nom FR" });
  assert.match(app.toast(), /Ajouté : Anneau solaire/);
  // image FR encore attendue : le reflet reste jusqu'à la réponse
  assert.ok(nmOf(app, "Sol Ring").classList.contains("tr"));
  app.window.frGo("cmm");
  await app.waitFor(() => !nmOf(app, "Sol Ring").classList.contains("tr"));
  app.close();
});

test("en anglais : ni reflet ni progression", async () => {
  const app = await openApp({
    setup: gatedFr,
    stored: { ...deckState([{ name: "Lightning Bolt" }]), lang: "en" },
  });
  assert.ok(!nmOf(app, "Lightning Bolt").classList.contains("tr"));
  assert.equal(app.$("#trchip").hidden, true);
  app.close();
});

test("régression : une impression française sans vraie image (« Localized Image Not Available ») n'est pas montrée", async () => {
  const PH = "https://img.test/placeholder.jpg";
  let onlyBlank = false;
  const app = await openApp({
    setup(w) {
      w.Element.prototype.scrollIntoView = () => {};
      const base = w.fetch;
      const res = (body) => ({
        ok: true,
        status: 200,
        json: async () => JSON.parse(JSON.stringify(body)),
      });
      const fr = (img, status, set) => ({
        ...print("fr", "Anneau solaire", set),
        image_status: status,
        image_uris: { normal: img },
      });
      w.fetch = async (url, opts) => {
        const u = new URL(url);
        // même édition en français : un cadre vide
        if (/\/fr$/.test(u.pathname)) return res(fr(PH, "placeholder"));
        // la plus récente impression française est vide, une plus ancienne non
        if (
          u.pathname === "/cards/search" &&
          /lang:fr/.test(u.searchParams.get("q") || "")
        )
          return res({
            data: onlyBlank
              ? [fr(PH, "placeholder", "aaa")]
              : [
                  fr(PH, "missing", "new"),
                  fr("https://img.test/sol-fr-old.jpg", "highres_scan", "old"),
                ],
          });
        return base(url, opts);
      };
    },
  });
  await app.run("fetchCollection(['Sol Ring'])");
  let fd = await app.run("resolveFr('Sol Ring')");
  assert.equal(fd.name, "Anneau solaire");
  assert.equal(fd.img, "https://img.test/sol-fr-old.jpg");
  // aucune vraie image française : le nom seulement (l'image anglaise reste)
  onlyBlank = true;
  app.run("delete frData['sol ring']");
  fd = await app.run("resolveFr('Sol Ring')");
  assert.equal(fd.name, "Anneau solaire");
  assert.equal(fd.img, null);
  app.close();
});

test("régression : un ancien cache de noms FR (sans vérification des images) est revu", async () => {
  const app = await openApp({
    setup(w) {
      w.localStorage.setItem(
        "mtg-cmdr-fr",
        JSON.stringify({
          "sol ring": {
            img: "https://img.test/placeholder.jpg",
            name: "Anneau solaire",
          },
          counterspell: {
            img: "https://img.test/cs.jpg",
            name: "Contresort",
            v: 2,
          },
        }),
      );
    },
  });
  assert.equal(app.run("frData['sol ring']"), undefined, "à revoir");
  assert.equal(app.run("frData.counterspell.name"), "Contresort");
  app.close();
});
