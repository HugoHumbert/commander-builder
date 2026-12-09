// Éditeur : jetons perso d'un deck (nom, type, F/E, image comme un proxy), gardés,
// exportés et importés avec le deck.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { openApp, deckState } = require("./helpers");

const tokensOf = (app) => app.stored().decks[0].tokens;
const type = (inp, v) => {
  inp.value = v;
  inp.dispatchEvent(new inp.ownerDocument.defaultView.Event("input"));
};

test("ajouter des jetons perso : nom, type, F/E, image ; un jeton sans nom n'est pas gardé", async () => {
  const app = await openApp({ stored: deckState([{ name: "Sol Ring" }]) });
  assert.ok(!app.$("#tokBtn").classList.contains("on"));
  app.$("#tokBtn").click();
  assert.ok(app.$("#tokDlg").open);
  assert.match(app.$("#tlist").textContent, /Aucun jeton perso/);
  app.$("#tokAdd").click();
  const row = app.$$("#tlist .trow")[0];
  type(row.querySelector(".tn"), "Loup-esprit");
  type(row.querySelector(".tt"), "Créature — Loup");
  type(row.querySelector(".tp"), "2/2");
  // image : la fenêtre des proxys, cible le jeton
  row.querySelector(".timg").click();
  assert.ok(app.$("#imgDlg").open);
  assert.match(app.$("#imgTitle").textContent, /Image du jeton/);
  // un jeton peut avoir un verso : onglets recto / verso
  assert.equal(app.$("#imgSides").hidden, false);
  app.$("#imgInp").value = "https://ex.test/wolf.png";
  app.$("#imgOk").click();
  // un deuxième jeton laissé vide
  app.$("#tokAdd").click();
  assert.equal(app.$$("#tlist .trow").length, 2);
  app.$("#tokClose").click();
  app.$("#tokDlg").dispatchEvent(new app.window.Event("close"));
  assert.deepEqual(tokensOf(app), [
    {
      name: "Loup-esprit",
      tl: "Créature — Loup",
      pt: "2/2",
      img: "https://ex.test/wolf.png",
    },
  ]);
  assert.ok(app.$("#tokBtn").classList.contains("on"));
  assert.match(app.$("#tokBtn").title, /\(1\)/);
  // retirer
  app.$("#tokBtn").click();
  app.$("#tlist .trm").click();
  assert.equal(tokensOf(app).length, 0);
  app.close();
});

test("les jetons perso suivent le deck : export JSON, import en nouveau deck, ajout au deck courant, copie", async () => {
  const tk = { name: "Loup-esprit", tl: "Créature — Loup", pt: "2/2", img: "" };
  const app = await openApp({
    stored: deckState([{ name: "Sol Ring" }], { tokens: [tk] }),
  });
  const json = JSON.parse(app.run("exportJSON()"));
  assert.deepEqual(json.tokens, [tk]);
  // import en nouveau deck
  await app.run(
    `doImport(${JSON.stringify(JSON.stringify({ ...json, name: "Copie" }))}, null)`,
  );
  assert.deepEqual(app.run("active().tokens"), [tk]);
  // ajout au deck courant : un jeton de même nom n'est pas doublé, un nouveau s'ajoute
  const more = {
    cards: [{ name: "Sol Ring", qty: 1 }],
    tokens: [tk, { name: "Trésor", tl: "Artefact — Trésor" }],
  };
  await app.run(`doImport(${JSON.stringify(JSON.stringify(more))}, "add")`);
  assert.deepEqual(app.run("active().tokens.map((x) => x.name)"), [
    "Loup-esprit",
    "Trésor",
  ]);
  // copie du deck : jetons copiés, pas partagés
  app.$("#dupDeck").click();
  app.run("active().tokens[0].name = 'Autre'");
  assert.equal(
    app.run("decks[decks.length - 2].tokens[0].name"),
    "Loup-esprit",
  );
  app.close();
});

test("jeton recto verso : une image par face, nom « Recto // Verso »", async () => {
  const app = await openApp({ stored: deckState([{ name: "Sol Ring" }]) });
  app.$("#tokBtn").click();
  app.$("#tokAdd").click();
  const row = app.$("#tlist .trow");
  type(row.querySelector(".tn"), "L'Anneau // L'Anneau vous tente");
  row.querySelector(".timg").click();
  const tabs = app.$$("#imgSides button");
  assert.match(tabs[0].textContent, /L'Anneau$/);
  assert.match(tabs[1].textContent, /L'Anneau vous tente/);
  app.$("#imgInp").value = "https://ex.test/ring.png";
  tabs[1].click(); // verso
  app.$("#imgInp").value = "https://ex.test/ring-tempts.png";
  app.$("#imgOk").click();
  const tk = tokensOf(app)[0];
  assert.equal(tk.img, "https://ex.test/ring.png");
  assert.equal(tk.img2, "https://ex.test/ring-tempts.png");
  assert.ok(app.$("#tlist .timg").classList.contains("two"));
  app.close();
});
