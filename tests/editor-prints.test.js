// Éditeur : l'édition (SET) et le numéro de collection donnés dans une liste choisissent
// l'impression affichée, au lieu de l'impression par défaut de Scryfall.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { openApp, deckState } = require("./helpers");

const hover = (app, name) => {
  const nm = app.row(name).querySelector(".nm");
  nm.dispatchEvent(
    new app.window.MouseEvent("mouseenter", { clientX: 10, clientY: 10 }),
  );
  return app.$("#prev").src;
};

test("régression : l'édition donnée dans la liste importée est celle affichée", async () => {
  const app = await openApp();
  await app.run(
    `doImport(${JSON.stringify(
      "1x Lightning Bolt (2X2) 117 [Instant]\n1 Sol Ring (C21) 263\n1 Counterspell",
    )}, null)`,
  );
  await app.waitFor(() => app.row("Lightning Bolt") || app.row("Foudre"));
  const c = app.run("active().cards");
  assert.equal(c[0].set, "2x2");
  assert.equal(c[0].cn, "117");
  assert.equal(c[1].set, "c21");
  assert.equal(c[2].set, undefined, "sans édition dans la liste : rien");
  await app.waitFor(() => /bolt-2x2/.test(hover(app, "Lightning Bolt")), {
    msg: "image de l'édition 2X2",
  });
  assert.match(hover(app, "Sol Ring"), /sol-c21/);
  assert.match(hover(app, "Counterspell"), /counterspell\.jpg/);
  // l'édition est gardée à l'export
  assert.match(app.run("exportArchidekt()"), /1x Lightning Bolt \(2X2\) 117/);
  app.close();
});

test("régression : un deck enregistré avec une édition l'affiche au rechargement", async () => {
  const app = await openApp({
    stored: deckState([{ name: "Lightning Bolt", set: "2x2", cn: "117" }]),
  });
  await app.waitFor(() => /bolt-2x2/.test(hover(app, "Lightning Bolt")), {
    msg: "image de l'édition 2X2",
  });
  app.close();
});

test("importer dans le deck courant : l'édition de la liste remplace celle de la carte", async () => {
  const app = await openApp({
    stored: deckState([{ name: "Lightning Bolt" }]),
  });
  await app.run(
    `doImport(${JSON.stringify("1 Lightning Bolt (2X2) 117")}, "replace")`,
  );
  const c = app.run("active().cards[0]");
  assert.equal(c.set, "2x2");
  assert.equal(c.cn, "117");
  app.close();
});

test("édition choisie, éditeur en français : aperçu de la version française de cette édition, sinon son image anglaise", async () => {
  const app = await openApp({
    stored: deckState([
      { name: "Lightning Bolt", set: "2x2", cn: "117" },
      { name: "Sol Ring", set: "c21", cn: "263" },
    ]),
    setup(w) {
      const base = w.fetch;
      const res = (body, ok = true) => ({
        ok,
        status: ok ? 200 : 404,
        json: async () => body,
      });
      w.fetch = async (url, o) => {
        const u = new URL(url);
        if (u.pathname === "/cards/c21/263/fr")
          return res({
            lang: "fr",
            image_uris: { normal: "https://img.test/sol-c21-fr.jpg" },
          });
        // Foudre existe en français, mais dans une autre édition
        if (u.pathname === "/cards/m10/146/fr")
          return res({
            lang: "fr",
            printed_name: "Foudre",
            image_uris: { normal: "https://img.test/bolt-m10-fr.jpg" },
          });
        if (/\/fr$/.test(u.pathname)) return res({}, false);
        return base(url, o);
      };
    },
  });
  // le nom est traduit, l'image reste celle de l'édition 2X2
  await app.waitFor(() => app.row("Foudre"), { msg: "nom FR" });
  hover(app, "Foudre");
  await new Promise((r) => setTimeout(r, 30));
  assert.match(app.$("#prev").src, /bolt-2x2/);
  hover(app, "Sol Ring");
  await app.waitFor(() => /sol-c21-fr/.test(app.$("#prev").src), {
    msg: "Sol Ring C21 en français",
  });
  app.close();
});

test("régression : édition choisie dont la version française est un cadre vide : son image anglaise", async () => {
  const app = await openApp({
    stored: deckState([{ name: "Sol Ring", set: "c21", cn: "263" }]),
    setup(w) {
      const base = w.fetch;
      w.fetch = async (url, o) => {
        const u = new URL(url);
        if (u.pathname === "/cards/c21/263/fr")
          return {
            ok: true,
            status: 200,
            json: async () => ({
              lang: "fr",
              image_status: "placeholder",
              image_uris: { normal: "https://img.test/placeholder.jpg" },
            }),
          };
        return base(url, o);
      };
    },
  });
  const img = await app.run("resolvePrintFr(active().cards[0])");
  assert.equal(img, null, "pas de cadre vide : l'image anglaise de C21 reste");
  app.close();
});
