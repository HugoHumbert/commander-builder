// Compagnon : hors des 100 cartes, désigné dans l'éditeur.
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { openApp, deckState } = require("./helpers");

let app;
afterEach(() => app && app.close());
const OBOSH = "Obosh, the Preypiercer";
const deck = (comp) =>
  deckState([
    { name: "Judith, the Scourge Diva", cmd: true },
    { name: OBOSH, comp: comp },
    { name: "Sol Ring" },
    { name: "Mountain", qty: 98 },
  ]);

test("bouton compagnon : seulement sur une carte compagnon ; un seul compagnon, pas commandant à la fois", async () => {
  app = await openApp({ stored: deck(false) });
  assert.ok(app.row("Obosh").querySelector(".crown.comp"));
  assert.equal(app.row("Sol Ring").querySelector(".crown.comp"), null);
  assert.equal(app.$("#count").textContent, "101 / 100");
  app.row("Obosh").querySelector(".crown.comp").click();
  const ob = () => app.run("active().cards").find((c) => c.name === OBOSH);
  assert.equal(ob().comp, true);
  assert.equal(app.stored().decks[0].cards[1].comp, true, "sauvegardé");
  assert.deepEqual(app.groupNames().slice(0, 2), ["Commandant", "Compagnon"]);
  assert.equal(app.$("#count").textContent, "100 / 100", "hors des 100");
  assert.deepEqual(app.run("legalityIssues()"), []);
  // la couronne de commandant retire le statut de compagnon
  app.row("Obosh").querySelector(".crown:not(.comp)").click();
  assert.equal(ob().cmd, true);
  assert.equal(ob().comp, false);
});

test("compagnon : export texte en section Companion, réimport", async () => {
  app = await openApp({ stored: deck(true) });
  const txt = app.run("exportPlain()");
  assert.match(
    txt,
    /^Commander\n1 Judith, the Scourge Diva\n\nCompanion\n1 Obosh, the Preypiercer\n\nDeck\n1 Sol Ring/,
  );
  assert.match(app.run("exportArchidekt()"), /1x Obosh.*\[Companion\]/);
  await app.run(`doImport(${JSON.stringify(txt)})`);
  const cards = app.run("active().cards");
  const ob = cards.find((c) => c.name === OBOSH);
  assert.equal(ob.comp, true);
  assert.equal(ob.cmd, false);
  assert.equal(cards.find((c) => c.name === "Sol Ring").comp, false);
  assert.equal(app.$("#count").textContent, "100 / 100");
});

test("compagnon : deux compagnons signalés par la légalité", async () => {
  app = await openApp({
    stored: deckState([
      { name: "Judith, the Scourge Diva", cmd: true },
      { name: OBOSH, comp: true, qty: 2 },
      { name: "Mountain", qty: 99 },
    ]),
  });
  assert.ok(
    app.run("legalityIssues()").some((m) => /Un seul compagnon/.test(m)),
  );
});
