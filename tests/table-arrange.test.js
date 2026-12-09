// Table de jeu : ranger les cartes de son champ de bataille (par type ou en gardant sa disposition).
const { describe, test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { openTable, editorDeck } = require("./table-helpers");

const opened = [];
const open = async (o) => {
  const t = await openTable(o);
  opened.push(t);
  return t;
};
afterEach(() => opened.splice(0).forEach((t) => t.close()));

const JUDITH = "Judith, the Scourge Diva";
const DECK = editorDeck([
  { name: JUDITH, cmd: true },
  { name: "Lord of Extinction" },
  { name: "Relentless Rats", qty: 3 },
  { name: "Sol Ring" },
  { name: "Bonesplitter" },
  { name: "Call of the Ring" },
  { name: "Smuggler's Copter" },
  { name: "Mountain", qty: 5 },
]);

async function table() {
  const t = await open({ editor: DECK });
  await t.host();
  await t.pickEditorDeck("Rakdos");
  await t.play();
  const me = t.run("myId");
  const ids = (name) =>
    Object.values(t.run("S.cards"))
      .filter((c) => c.name === name)
      .map((c) => c.id);
  const put = (cid, x, y) =>
    t.act({ type: "move", cid, to: { pid: me, zone: "battlefield" }, x, y });
  const pos = (cid) => {
    const c = t.run(`S.cards[${JSON.stringify(cid)}]`);
    return { x: c.x, y: c.y };
  };
  return { t, me, ids, put, pos };
}
// boîtes des unités (carte + ses attaches) après rangement : aucune ne doit en chevaucher une autre
function overlaps(t) {
  const us = t.run(
    "arrUnits().map((u) => ({ id: u.id, w: u.w, h: u.h, x: S.cards[u.id].x + u.ox, y: S.cards[u.id].y + u.oy }))",
  );
  const bad = [];
  us.forEach((a, i) =>
    us.slice(i + 1).forEach((b) => {
      if (
        a.x < b.x + b.w - 0.01 &&
        b.x < a.x + a.w - 0.01 &&
        a.y < b.y + b.h - 0.01 &&
        b.y < a.y + a.h - 0.01
      )
        bad.push(a.id + " / " + b.id);
    }),
  );
  return { us, bad };
}

describe("ranger mes cartes", () => {
  test("par type : créatures en haut, autres permanents ensuite, terrains en bas, sans chevauchement", async () => {
    const { t, ids, put, pos } = await table();
    const rats = ids("Relentless Rats"),
      lands = ids("Mountain"),
      [lord] = ids("Lord of Extinction"),
      [sol] = ids("Sol Ring"),
      [bone] = ids("Bonesplitter"),
      [ring] = ids("Call of the Ring"),
      [copter] = ids("Smuggler's Copter");
    // en vrac, terrains mêlés au reste
    await put(rats[0], 60, 70);
    await put(lands[0], 10, 10);
    await put(sol, 30, 40);
    await put(rats[1], 20, 50);
    await put(lands[1], 70, 20);
    await put(ring, 45, 5);
    await put(lord, 80, 60);
    await put(copter, 5, 75);
    await put(bone, 50, 50);
    await t.act({ type: "attach", cid: bone, to: lord });
    t.run('arrange("type")');
    await t.painted();
    const y = (id) => pos(id).y;
    // créatures sur une même rangée, dans leur ordre horizontal d'avant (x : 20, 60, 80)
    assert.equal(y(rats[1]), y(rats[0]));
    assert.equal(y(rats[0]), y(lord));
    assert.ok(pos(rats[1]).x < pos(rats[0]).x && pos(rats[0]).x < pos(lord).x);
    // puis les autres permanents, puis les terrains
    for (const o of [sol, ring, copter]) assert.ok(y(o) > y(lord), o);
    for (const l of [lands[0], lands[1]])
      assert.ok(y(l) > y(sol) && y(l) > y(ring), l);
    // l'équipement reste attaché à sa créature, et la suit
    const b = t.run(`S.cards[${JSON.stringify(bone)}]`);
    assert.equal(b.att, lord);
    assert.ok(Math.abs(b.x - pos(lord).x) < 5);
    assert.deepEqual(overlaps(t).bad, []);
  });

  test("en gardant ma disposition : mêmes rangées, même ordre, espacement régulier", async () => {
    const { t, ids, put, pos } = await table();
    const rats = ids("Relentless Rats"),
      lands = ids("Mountain"),
      [sol] = ids("Sol Ring");
    // rangée du haut un peu de travers, chevauchements ; rangée du bas : terrains
    await put(rats[2], 41, 12);
    await put(sol, 3, 8);
    await put(rats[0], 6, 10);
    await put(rats[1], 22, 6);
    await put(lands[2], 33, 72);
    await put(lands[0], 12, 70);
    await put(lands[1], 14, 75);
    t.run('arrange("keep")');
    await t.painted();
    const top = [sol, rats[0], rats[1], rats[2]],
      bottom = [lands[0], lands[1], lands[2]];
    // chaque rangée reste une rangée, alignée
    top.forEach((id) => assert.equal(pos(id).y, pos(top[0]).y));
    bottom.forEach((id) => assert.equal(pos(id).y, pos(bottom[0]).y));
    assert.ok(pos(bottom[0]).y > pos(top[0]).y);
    // ordre de gauche à droite gardé, écarts réguliers
    const gaps = (row) =>
      row.slice(1).map((id, i) => +(pos(id).x - pos(row[i]).x).toFixed(2));
    const g = gaps(top);
    g.forEach((d) => assert.ok(d > 0 && Math.abs(d - g[0]) < 0.01, g.join()));
    const gb = gaps(bottom);
    gb.forEach((d) => assert.ok(d > 0 && Math.abs(d - gb[0]) < 0.01));
    // les terrains restent en bas du plateau
    assert.ok(pos(bottom[0]).y > 50);
    assert.deepEqual(overlaps(t).bad, []);
  });

  test("une pile posée à la main reste une pile, redressée en pile régulière", async () => {
    const { t, ids, put, pos } = await table();
    const lands = ids("Mountain"),
      rats = ids("Relentless Rats");
    // trois terrains posés en vrac les uns sur les autres, un terrain seul, deux créatures
    await put(lands[0], 40, 70);
    await put(lands[1], 42, 71);
    await put(lands[2], 39, 68.5);
    await put(lands[3], 70, 70);
    await put(rats[0], 10, 10);
    await put(rats[1], 30, 12);
    for (const mode of ["keep", "type"]) {
      t.run(`arrange(${JSON.stringify(mode)})`);
      await t.painted();
      // la dernière posée est dessus (devant) ; les autres dépassent vers le haut, à droite
      const [a, b, c] = [lands[2], lands[1], lands[0]].map(pos);
      const d1 = { x: b.x - a.x, y: a.y - b.y },
        d2 = { x: c.x - b.x, y: b.y - c.y };
      assert.ok(d1.x > 0 && d1.x < 2 && d1.y > 0 && d1.y < 5, mode);
      assert.ok(Math.abs(d1.x - d2.x) < 0.02 && Math.abs(d1.y - d2.y) < 0.02);
      // une seule unité pour la pile : le terrain seul et les créatures ne la chevauchent pas
      assert.equal(t.run("arrUnits().length"), 4, mode);
      assert.deepEqual(overlaps(t).bad, [], mode);
      assert.equal(pos(lands[3]).y, a.y, mode); // même rangée, alignés par le bas
    }
    // ranger à nouveau ne bouge plus rien
    const before = lands.slice(0, 4).map(pos);
    t.run('arrange("type")');
    await t.painted();
    assert.deepEqual(lands.slice(0, 4).map(pos), before);
  });

  test("rangées : une carte engagée (moins haute) un peu décalée reste dans sa rangée", async () => {
    const { t } = await table();
    // mesures relevées dans Chromium : cartes de 10 % de haut, carte engagée de 7 %
    const rows = t.run(`arrRows([
      { id: "a", top: 5, bot: 15.1, hc: 10.1, cx: 10, cy: 10 },
      { id: "b", top: 7, bot: 17.1, hc: 10.1, cx: 20, cy: 12 },
      { id: "c", top: 9, bot: 19.1, hc: 10.1, cx: 30, cy: 14 },
      { id: "t", top: 11.9, bot: 19.1, hc: 7.2, cx: 40, cy: 15.5 },
      { id: "d", top: 19.4, bot: 29.5, hc: 10.1, cx: 10, cy: 24 },
    ]).map((r) => r.items.map((u) => u.id).join(""))`);
    assert.deepEqual(rows, ["abct", "d"]);
  });

  test("beaucoup de cartes : tout reste dans le plateau", async () => {
    const { t, ids, put, pos } = await table();
    const all = [
      ...ids("Relentless Rats"),
      ...ids("Mountain"),
      ...ids("Sol Ring"),
      ...ids("Call of the Ring"),
      ...ids("Smuggler's Copter"),
      ...ids("Lord of Extinction"),
    ];
    for (const [i, id] of all.entries()) await put(id, (i * 7) % 90, 10);
    for (const mode of ["type", "keep"]) {
      t.run(`arrange(${JSON.stringify(mode)})`);
      await t.painted();
      const us = overlaps(t).us;
      us.forEach((u) => {
        assert.ok(u.x >= 0 && u.x + u.w <= 100.01, mode + " x " + u.id);
        assert.ok(u.y >= 0 && u.y + u.h <= 100.01, mode + " y " + u.id);
      });
      all.forEach((id) => assert.ok(pos(id).y >= 0));
    }
  });

  test("le bouton range selon le dernier mode choisi (par défaut : garder ma disposition) ; la flèche change de mode", async () => {
    const { t, me, ids, put } = await table();
    const rats = ids("Relentless Rats"),
      [land] = ids("Mountain");
    await put(rats[0], 50, 10);
    await put(land, 10, 12);
    const y = (id) => t.run(`S.cards[${JSON.stringify(id)}].y`);
    const b = t.$(".board.me [data-arrange]");
    assert.ok(b, "bouton Ranger dans l'en-tête de mon plateau");
    assert.match(b.title, /disposition/i);
    // par défaut : la disposition du joueur, directement, sans menu
    b.click();
    await t.painted();
    assert.notEqual(t.$("#menu").style.display, "block");
    assert.ok(y(land) < 30, "rangée gardée en haut");
    // la flèche ouvre le choix, le mode courant est coché
    t.$(".board.me [data-arrmode]").click();
    const labels = () => t.$$("#menu button").map((x) => x.textContent);
    assert.ok(
      labels().some((l) => /✓.*Garder ma disposition/.test(l)),
      labels().join(" | "),
    );
    const typ = t
      .$$("#menu button")
      .find((x) => /Par type/.test(x.textContent));
    // choisir un mode range tout de suite et le retient
    typ.click();
    await t.painted();
    assert.ok(y(land) > 50, "terrain envoyé en bas");
    assert.equal(t.run("store('cmdtable-arrange')"), "type");
    assert.match(t.$(".board.me [data-arrange]").title, /par type/i);
    // le bouton (et la touche O) reprennent ce mode
    await put(land, 12, 14);
    t.$(".board.me [data-arrange]").click();
    await t.painted();
    assert.ok(y(land) > 50);
    await put(land, 14, 16);
    t.run(
      'document.dispatchEvent(new KeyboardEvent("keydown", { key: "o", bubbles: true }))',
    );
    await t.painted();
    assert.ok(y(land) > 50);
    // menu du champ de bataille : les deux modes, qui deviennent aussi le mode retenu
    t.rightClick(t.$(`.bf[data-bf="${me}"]`));
    const keep = t
      .$$("#menu button")
      .find((x) => /Ranger en gardant ma disposition/.test(x.textContent));
    assert.ok(keep, labels().join(" | "));
    keep.click();
    await t.painted();
    assert.equal(t.run("store('cmdtable-arrange')"), "keep");
    // pas de bouton sur le plateau d'un autre
    assert.equal(t.$$("[data-arrange]").length, 1);
  });

  test("une nouvelle carte se pose à la suite des cartes du même type déjà en jeu", async () => {
    const { t, me, ids, put, pos } = await table();
    const rats = ids("Relentless Rats"),
      lands = ids("Mountain"),
      [sol] = ids("Sol Ring"),
      [copter] = ids("Smuggler's Copter"),
      [ring] = ids("Call of the Ring");
    await put(rats[0], 40, 30);
    await put(rats[1], 10, 32);
    await put(lands[0], 30, 60);
    await put(lands[1], 5, 62);
    await put(sol, 70, 5);
    t.run('arrangeAs("type")');
    await t.painted();
    const row = (id) => pos(id).y;
    // la carte posée depuis la main (clic) ou un dépôt : même rangée, juste après
    const play = async (id) => {
      t.run(`playCard(S.cards[${JSON.stringify(id)}])`);
      await t.painted();
      return pos(id);
    };
    const r2 = await play(rats[2]);
    assert.equal(r2.y, row(rats[0]), "rangée des créatures");
    assert.ok(r2.x > pos(rats[0]).x, "après la dernière créature");
    const l2 = await play(lands[2]);
    assert.equal(l2.y, row(lands[0]), "rangée des terrains");
    assert.ok(l2.x > pos(lands[0]).x);
    // une salve (plusieurs cartes d'un coup) : l'une après l'autre, sans s'empiler
    t.run(`(() => {
      const used = [];
      playCard(S.cards[${JSON.stringify(copter)}], false, 0, used);
      playCard(S.cards[${JSON.stringify(ring)}], false, 0, used);
    })()`);
    await t.painted();
    assert.equal(pos(copter).y, row(sol), "artefact après l'artefact");
    assert.ok(pos(copter).x > pos(sol).x);
    assert.equal(pos(ring).y, row(sol), "même rangée des autres permanents");
    assert.ok(pos(ring).x > pos(copter).x, "après, pas par-dessus");
    assert.deepEqual(overlaps(t).bad, []);
    // sans carte de ce type en jeu : le placement habituel (créatures en haut)
    const t2 = (await table()).t;
    const r = Object.values(t2.run("S.cards")).find(
      (c) => c.name === "Relentless Rats",
    );
    t2.run(`playCard(S.cards[${JSON.stringify(r.id)}])`);
    await t2.painted();
    assert.ok(t2.run(`S.cards[${JSON.stringify(r.id)}].y`) < 30);
    void me;
  });
});
