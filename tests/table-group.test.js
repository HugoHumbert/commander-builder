// Table de jeu : groupes de cartes identiques (ex. 10 jetons Gobelin sur une seule pile).
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./table-helpers");

const Core = loadCore();
let ts = 0;
const act = (s, by, a) => Core.apply(s, { by, ts: ++ts, ...a });
const lastLog = (s) => s.log[s.log.length - 1].m;

// deux joueurs ; p1 a n jetons Gobelin 1/1 et un Ours en jeu
function table(n = 4) {
  const s = Core.newState();
  ["p1", "p2"].forEach((pid, i) => {
    const cards = [
      { id: pid + "-a", name: "Ours", tl: "Creature — Bear", pt: "2/2" },
      ...Array.from({ length: 5 }, (_, k) => ({
        id: pid + "-x" + k,
        name: "X" + k,
        tl: "Instant",
      })),
    ];
    act(s, pid, {
      type: "join",
      player: { id: pid, name: "J" + (i + 1), deck: "D" },
      cards,
      order: cards.map((c) => c.id),
    });
  });
  act(s, "p1", {
    type: "move",
    cid: "p1-a",
    to: { pid: "p1", zone: "battlefield" },
    x: 50,
    y: 10,
  });
  for (let k = 0; k < n; k++)
    act(s, "p1", {
      type: "token",
      pid: "p1",
      card: {
        id: "g" + k,
        name: "Goblin",
        tl: "Token Creature — Goblin",
        pt: "1/1",
        x: 5 + k * 9,
        y: 5,
      },
    });
  return s;
}
const gob = (n) => Array.from({ length: n }, (_, k) => "g" + k);
const grp = (s, id) =>
  Core.grpMembers(s, s.cards[id])
    .map((c) => c.id)
    .sort();

describe("groupes de cartes identiques", () => {
  test("grouper des jetons identiques : même position, une seule carte affichée", () => {
    const s = table(4);
    act(s, "p1", { type: "group", cids: ["g2", "g0", "g1", "g3", "p1-a"] });
    assert.deepEqual(grp(s, "g0"), gob(4)); // l'Ours, différent, reste à part
    assert.equal(s.cards["p1-a"].grp, null);
    gob(4).forEach((id) => {
      assert.equal(s.cards[id].x, s.cards.g2.x);
      assert.equal(s.cards[id].y, s.cards.g2.y);
    });
    // la carte choisie en premier est celle qu'on voit (au-dessus)
    assert.equal(Core.grpLead(s, s.cards.g0).id, "g2");
    assert.match(lastLog(s), /groupe 4 × Goblin/);
  });

  test("engager, marqueurs, bonus et déplacement s'appliquent à tout le groupe", () => {
    const s = table(3);
    act(s, "p1", { type: "group", cids: gob(3) });
    act(s, "p1", { type: "tap", cids: ["g0"] });
    assert.ok(gob(3).every((id) => s.cards[id].tapped));
    act(s, "p1", { type: "counter", cid: "g1", k: "+1/+1", d: 1 });
    assert.ok(gob(3).every((id) => s.cards[id].counters["+1/+1"] === 1));
    act(s, "p1", { type: "pt", cids: ["g2"], p: 1, t: 0, eot: true });
    assert.ok(gob(3).every((id) => s.cards[id].eot.p === 1));
    act(s, "p1", { type: "pos", cid: "g0", x: 40, y: 30 });
    assert.ok(
      gob(3).every((id) => s.cards[id].x === 40 && s.cards[id].y === 30),
    );
    assert.deepEqual(grp(s, "g0"), gob(3)); // toujours groupés
  });

  test("sortir une carte du groupe, puis dégrouper le reste", () => {
    const s = table(4);
    act(s, "p1", { type: "group", cids: gob(4) });
    act(s, "p1", { type: "ungroup", cids: ["g1"] });
    assert.equal(s.cards.g1.grp, null);
    assert.notEqual(s.cards.g1.x, s.cards.g0.x); // décalée pour se voir
    assert.deepEqual(grp(s, "g0"), ["g0", "g2", "g3"]);
    assert.match(lastLog(s), /sort 1 carte Goblin de son groupe/);
    act(s, "p1", { type: "ungroup", cids: ["g0", "g2", "g3"] });
    assert.ok(gob(4).every((id) => s.cards[id].grp === null));
    assert.match(lastLog(s), /dégroupe les 3 × Goblin/);
  });

  test("un groupe réduit à une carte disparaît ; une carte modifiée seule sort du groupe", () => {
    const s = table(3);
    act(s, "p1", { type: "group", cids: gob(3) });
    // retournée face cachée : elle ne ressemble plus aux autres
    act(s, "p1", { type: "face", cid: "g1" });
    assert.equal(s.cards.g1.grp, null);
    assert.deepEqual(grp(s, "g0"), ["g0", "g2"]);
    // un jeton qui quitte le champ de bataille disparaît : il ne reste qu'une carte
    act(s, "p1", {
      type: "move",
      cid: "g2",
      to: { pid: "p1", zone: "graveyard" },
    });
    assert.equal(s.cards.g2, undefined);
    assert.equal(s.cards.g0.grp, null);
  });

  test("seules les cartes identiques du même joueur sont groupées", () => {
    const s = table(2);
    act(s, "p1", { type: "tap", cids: ["g1"] });
    act(s, "p1", { type: "group", cids: ["g0", "g1"] });
    assert.equal(s.cards.g0.grp, null); // l'une est engagée, l'autre non
    act(s, "p1", { type: "tap", cids: ["g1"] });
    act(s, "p1", {
      type: "move",
      cid: "g1",
      to: { pid: "p2", zone: "battlefield" },
    });
    act(s, "p1", { type: "group", cids: ["g0", "g1"] });
    assert.equal(s.cards.g0.grp, null);
  });

  test("donner un groupe à un autre joueur le garde groupé", () => {
    const s = table(3);
    act(s, "p1", { type: "group", cids: gob(3) });
    act(s, "p1", {
      type: "moveMany",
      cids: gob(3),
      to: { pid: "p2", zone: "battlefield" },
    });
    assert.ok(gob(3).every((id) => s.cards[id].ctrl === "p2"));
    assert.deepEqual(grp(s, "g0"), gob(3));
  });

  test("en combat, un groupe attaque et bloque d'un bloc", () => {
    const s = table(3);
    act(s, "p1", { type: "group", cids: gob(3) });
    act(s, "p1", { type: "combat", op: "start", defs: ["p2"] });
    act(s, "p1", { type: "combat", op: "att", cids: ["g0"], to: "p2" });
    assert.deepEqual(Object.keys(s.combat.att).sort(), gob(3));
    act(s, "p1", { type: "combat", op: "ready" });
    act(s, "p2", { type: "combat", op: "ready" });
    // engagées ensemble : le groupe tient
    assert.ok(gob(3).every((id) => s.cards[id].tapped));
    assert.deepEqual(grp(s, "g0"), gob(3));
    assert.equal(Core.combatDamage(s).p2.n, 3);
  });
});

describe("groupes et attaches", () => {
  test("régression : deux équipements identiques attachés à des créatures différentes ne se groupent pas", () => {
    const s = table(2);
    ["e0", "e1"].forEach((id, k) =>
      act(s, "p1", {
        type: "token",
        pid: "p1",
        card: {
          id,
          name: "Hache",
          tl: "Token Artifact — Equipment",
          x: 40 + k * 9,
          y: 40,
        },
      }),
    );
    act(s, "p1", { type: "attach", cid: "e0", to: "g0" });
    act(s, "p1", { type: "attach", cid: "e1", to: "g1" });
    act(s, "p1", { type: "group", cids: ["e0", "e1"] });
    assert.equal(s.cards.e0.grp || null, null);
    assert.equal(s.cards.e1.grp || null, null);
    // groupées avant d'être attachées : celle qu'on attache sort du groupe
    act(s, "p1", { type: "attach", cid: "e0", to: null });
    act(s, "p1", { type: "attach", cid: "e1", to: null });
    act(s, "p1", { type: "group", cids: ["e0", "e1"] });
    assert.ok(s.cards.e0.grp);
    act(s, "p1", { type: "attach", cid: "e0", to: "g0" });
    assert.equal(s.cards.e0.grp || null, null);
    assert.equal(
      s.cards.e1.grp || null,
      null,
      "groupe d'une seule carte défait",
    );
  });
});

describe("groupes de cartes au choix (pile)", () => {
  test("des cartes différentes se groupent en pile, bougent et s'engagent ensemble", () => {
    const s = table(2);
    act(s, "p1", { type: "group", cids: ["p1-a", "g0", "g1"], mix: true });
    assert.deepEqual(grp(s, "g0"), ["g0", "g1", "p1-a"]);
    assert.ok(Core.grpMixed(s.cards["p1-a"]));
    assert.equal(
      Core.grpLead(s, s.cards.g0).id,
      "p1-a",
      "la carte choisie en dessus",
    );
    assert.match(lastLog(s), /J1 groupe 3 cartes : Ours, Goblin, Goblin\./);
    // pas de signature commune : un marqueur ou un engagement ne défait rien
    act(s, "p1", { type: "counter", cid: "g0", k: "+1/+1", d: 1 });
    act(s, "p1", { type: "tap", cids: ["g1"], v: true });
    assert.equal(grp(s, "g0").length, 3);
    assert.ok(["p1-a", "g0", "g1"].every((id) => s.cards[id].tapped));
    act(s, "p1", { type: "pos", cid: "g1", x: 30, y: 40 });
    assert.ok(["p1-a", "g0", "g1"].every((id) => s.cards[id].x === 30));
    // sortir une carte, puis tout dégrouper
    act(s, "p1", { type: "ungroup", cids: ["p1-a"] });
    assert.match(lastLog(s), /J1 sort Ours de son groupe\./);
    assert.deepEqual(grp(s, "g0"), ["g0", "g1"]);
    act(s, "p1", { type: "ungroup", cids: ["g0", "g1"] });
    assert.match(lastLog(s), /J1 dégroupe 2 cartes\./);
    assert.equal(s.cards.g0.grp, null);
  });

  test("une pile garde un seul contrôleur et laisse les attaches à leur créature", () => {
    const s = table(2);
    act(s, "p1", { type: "attach", cid: "g1", to: "p1-a" });
    act(s, "p1", { type: "group", cids: ["g0", "g1", "p1-a"], mix: true });
    assert.deepEqual(grp(s, "g0"), ["g0", "p1-a"]);
    assert.equal(s.cards.g1.grp, null);
    assert.equal(s.cards.g1.att, "p1-a");
    // une seule carte valable : rien
    const n = s.log.length;
    act(s, "p1", { type: "group", cids: ["g1"], mix: true });
    assert.equal(s.log.length, n);
  });
});
