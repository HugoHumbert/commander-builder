// Plusieurs lignes pour une même carte (terrains de base avec des proxys différents) :
// séparer une copie, légalité, exports, import dans le deck courant, chargement à la table.
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { openApp, deckState } = require("./helpers");
const { openTable, editorDeck } = require("./table-helpers");

let app;
afterEach(() => app && app.close());
const cards = () => app.run("active()").cards;
const mountainRows = () =>
  app.rows().filter((r) => /Montagne|Mountain/.test(r.textContent));
const lines = () =>
  cards().map((c) => [c.name, c.qty, c.variant, c.proxyImg, c.status]);

test("séparer une copie : une nouvelle ligne du même nom, avec sa propre variante et son propre proxy", async () => {
  app = await openApp({
    stored: deckState([
      {
        name: "Mountain",
        qty: 3,
        variant: "Montagne A",
        proxyImg: "https://ex.com/a.png",
        status: "done",
        foil: true,
      },
      { name: "Sol Ring" },
    ]),
  });
  await app.waitFor(() => mountainRows().length === 1);
  const sp = mountainRows()[0].querySelector(".split");
  assert.ok(sp && !sp.hidden, "bouton visible dès 2 copies");
  assert.ok(
    app
      .rows()
      .find((r) => /Sol Ring|Anneau/.test(r.textContent))
      .querySelector(".split").hidden,
    "une seule copie : rien à séparer",
  );
  sp.click();
  assert.deepEqual(lines(), [
    ["Mountain", 2, "Montagne A", "https://ex.com/a.png", "done"],
    ["Mountain", 1, "", "", "todo"],
    ["Sol Ring", 1, "", "", "todo"],
  ]);
  assert.equal(cards()[1].foil, true, "le foil suit");
  assert.equal(mountainRows().length, 2, "deux lignes affichées");
  assert.equal(
    app.$("#count").textContent,
    "4 / 100",
    "le total ne change pas",
  );
  // la nouvelle ligne a sa propre variante et son propre proxy
  const inp = mountainRows()[1].querySelector(".vwrap input");
  inp.value = "Montagne B";
  inp.dispatchEvent(new app.window.Event("input"));
  app.run('active().cards[1].proxyImg = "https://ex.com/b.png"');
  assert.equal(cards()[0].variant, "Montagne A");
  assert.equal(cards()[1].variant, "Montagne B");
  // annulable
  await app.run("doUndo()");
  assert.deepEqual(lines()[0], [
    "Mountain",
    3,
    "Montagne A",
    "https://ex.com/a.png",
    "done",
  ]);
  assert.equal(cards().length, 2);
});

test("légalité : les copies d'une carte sont comptées sur toutes ses lignes", async () => {
  app = await openApp({
    stored: deckState([
      { name: "Judith, the Scourge Diva", cmd: true },
      { name: "Sol Ring" },
      { name: "Sol Ring" },
      { name: "Mountain", qty: 5 },
      { name: "Mountain", qty: 5 },
      { name: "Counterspell" },
      { name: "Counterspell" },
    ]),
  });
  await app.waitFor(() => app.rows().length === 7);
  const iss = app.run("legalityIssues()");
  assert.equal(
    iss.filter((x) => /Sol Ring|Anneau/.test(x)).length,
    1,
    "Sol Ring : un seul message",
  );
  assert.ok(
    iss.some((x) => /(Sol Ring|Anneau)[^]*2/.test(x)),
    "2 exemplaires",
  );
  assert.ok(
    !iss.some((x) => /Mountain|Montagne/.test(x)),
    "terrain de base : illimité",
  );
  // couleur hors identité : un seul message pour deux lignes
  assert.equal(
    iss.filter((x) => /Counterspell|Contresort/.test(x)).length,
    2,
    "Contresort : un message pour les copies, un pour la couleur",
  );
  assert.equal(new Set(iss).size, iss.length, "aucun message répété");
});

test("exports : liste simple et Archidekt regroupent les lignes identiques, la liste avec variantes et le JSON les gardent", async () => {
  app = await openApp({
    stored: deckState([
      { name: "Mountain", qty: 4, variant: "Montagne A" },
      { name: "Mountain", qty: 3, variant: "Montagne B" },
      {
        name: "Mountain",
        qty: 2,
        variant: "Montagne C",
        set: "dmu",
        cn: "269",
      },
      { name: "Sol Ring" },
    ]),
  });
  await app.waitFor(() => app.rows().length === 4);
  assert.deepEqual(app.run("exportPlain()").split("\n"), [
    "9 Mountain",
    "1 Sol Ring",
  ]);
  const arch = app.run("exportArchidekt()").split("\n");
  assert.equal(arch.length, 3, arch.join("\n"));
  assert.match(arch[0], /^7x Mountain/);
  assert.doesNotMatch(arch[0], /\(DMU\)/);
  assert.match(
    arch.find((l) => /DMU/.test(l)),
    /^2x Mountain \(DMU\) 269/,
  );
  assert.deepEqual(app.run("exportVariant()").split("\n"), [
    "4 Mountain  //  Montagne A",
    "3 Mountain  //  Montagne B",
    "2 Mountain  //  Montagne C",
    "1 Sol Ring",
  ]);
  assert.equal(JSON.parse(app.run("exportJSON()")).cards.length, 4);
  // la liste avec variantes se réimporte en lignes séparées
  await app.run(`doImport(${JSON.stringify(app.run("exportVariant()"))})`);
  assert.deepEqual(
    cards().map((c) => [c.name, c.qty, c.variant]),
    [
      ["Mountain", 4, "Montagne A"],
      ["Mountain", 3, "Montagne B"],
      ["Mountain", 2, "Montagne C"],
      ["Sol Ring", 1, ""],
    ],
  );
});

test("import dans le deck courant : une seule ligne importée pour une carte séparée en plusieurs lignes", async () => {
  const deck = () =>
    deckState([
      {
        name: "Mountain",
        qty: 3,
        variant: "A",
        proxyImg: "https://ex.com/a.png",
      },
      {
        name: "Mountain",
        qty: 2,
        variant: "B",
        proxyImg: "https://ex.com/b.png",
      },
    ]);
  const merge = (txt, mode) =>
    app.run(
      `mergeInto(active(), ${JSON.stringify(txt)}, [], "", "${mode}", [])`,
    );
  const mtn = (qty) => [
    {
      name: "Mountain",
      qty,
      variant: "",
      group: "",
      cmd: false,
      comp: false,
      status: "todo",
      foil: false,
      proxyImg: "",
    },
  ];
  const q = () => cards().map((c) => [c.variant, c.qty]);
  app = await openApp({ stored: deck() });
  // ajout : la plus grande des deux quantités, comparée au total de ses lignes
  merge(mtn(10), "add");
  assert.deepEqual(q(), [
    ["A", 8],
    ["B", 2],
  ]);
  app.close();
  app = await openApp({ stored: deck() });
  merge(mtn(4), "add");
  assert.deepEqual(
    q(),
    [
      ["A", 3],
      ["B", 2],
    ],
    "déjà plus : rien ne change",
  );
  app.close();
  // remplacement : le total devient celui de l'import, en retirant d'abord sur la dernière ligne
  app = await openApp({ stored: deck() });
  merge(mtn(4), "replace");
  assert.deepEqual(q(), [
    ["A", 3],
    ["B", 1],
  ]);
  app.close();
  app = await openApp({ stored: deck() });
  merge(mtn(2), "replace");
  assert.deepEqual(q(), [["A", 2]], "ligne vidée : retirée");
  app.close();
  app = await openApp({ stored: deck() });
  merge(mtn(9), "replace");
  assert.deepEqual(q(), [
    ["A", 7],
    ["B", 2],
  ]);
});

test("table : chaque ligne d'une même carte garde son image de proxy", async () => {
  app = null;
  const t = await openTable({
    editor: editorDeck([
      { name: "Judith, the Scourge Diva", cmd: true },
      { name: "Mountain", qty: 3, proxyImg: "https://ex.test/m-a.png" },
      { name: "Mountain", qty: 2, proxyImg: "https://ex.test/m-b.png" },
      { name: "Mountain", qty: 1 },
    ]),
  });
  try {
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    const imgs = t
      .run(
        `Object.values(S.cards).filter((c) => c.name === "Mountain").map((c) => c.img)`,
      )
      .sort();
    assert.equal(imgs.length, 6);
    assert.equal(imgs.filter((u) => /m-a/.test(u)).length, 3);
    assert.equal(imgs.filter((u) => /m-b/.test(u)).length, 2);
    assert.equal(
      imgs.filter((u) => /img\.test/.test(u)).length,
      1,
      "sans proxy : Scryfall",
    );
  } finally {
    t.close();
  }
});
