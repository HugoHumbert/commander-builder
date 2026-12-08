// Table de jeu : déclaration d'attaque en étapes (attaquants, bloqueurs, blessures).
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./table-helpers");

const Core = loadCore();
let ts = 0;
const act = (s, by, a) => Core.apply(s, { by, ts: ++ts, ...a });
const cb = (s, by, a) => act(s, by, { type: "combat", ...a });
const lastLog = (s) => s.log[s.log.length - 1].m;

// n joueurs ; chacun a 3 créatures (2/2, 3/3 vigilance, 4/4) et son commandant 5/5 en jeu
function table(n = 3) {
  const s = Core.newState();
  for (let i = 1; i <= n; i++) {
    const pid = "p" + i;
    const cards = [
      {
        id: pid + "-cmd",
        name: "Chef " + i,
        cmd: true,
        tl: "Legendary Creature — Elf",
        pt: "5/5",
      },
      { id: pid + "-a", name: "Ours " + i, tl: "Creature — Bear", pt: "2/2" },
      {
        id: pid + "-b",
        name: "Garde " + i,
        tl: "Creature — Soldier",
        pt: "3/3",
        vig: true,
      },
      { id: pid + "-c", name: "Géant " + i, tl: "Creature — Giant", pt: "4/4" },
      { id: pid + "-l", name: "Forêt", tl: "Basic Land — Forest" },
      ...Array.from({ length: 10 }, (_, k) => ({
        id: pid + "-x" + k,
        name: "X" + k,
        tl: "Instant",
      })),
    ];
    act(s, pid, {
      type: "join",
      player: { id: pid, name: "J" + i, deck: "D" },
      cards,
      order: cards.filter((c) => !c.cmd).map((c) => c.id),
    });
    ["-cmd", "-a", "-b", "-c", "-l"].forEach((x) =>
      act(s, pid, {
        type: "move",
        cid: pid + x,
        to: { pid, zone: "battlefield" },
        x: 10,
        y: 10,
      }),
    );
  }
  return s;
}
const readyAll = (s) =>
  Core.combatants(s).forEach((id) => cb(s, id, { op: "ready" }));

describe("combat", () => {
  test("attaque complète : attaquants engagés (sauf vigilance), blocage, blessures et blessures de commandant", () => {
    const s = table(3);
    cb(s, "p1", { op: "start", defs: ["p2", "p3"] });
    assert.equal(s.combat.step, "attack");
    assert.deepEqual(s.combat.defs, ["p2", "p3"]);
    cb(s, "p1", { op: "att", cids: ["p1-cmd", "p1-a"], to: "p2" });
    cb(s, "p1", { op: "att", cids: ["p1-b", "p1-l"], to: "p3" }); // un terrain ne peut pas attaquer
    assert.deepEqual(s.combat.att, {
      "p1-cmd": "p2",
      "p1-a": "p2",
      "p1-b": "p3",
    });
    // un défenseur ne peut pas déclarer d'attaquant
    cb(s, "p2", { op: "att", cids: ["p1-c"], to: "p2" });
    assert.equal(s.combat.att["p1-c"], undefined);
    cb(s, "p1", { op: "ready" });
    cb(s, "p2", { op: "ready" });
    assert.equal(s.combat.step, "attack", "il manque p3");
    cb(s, "p3", { op: "ready" });
    assert.equal(s.combat.step, "block");
    assert.equal(s.cards["p1-cmd"].tapped, true);
    assert.equal(s.cards["p1-a"].tapped, true);
    assert.equal(s.cards["p1-b"].tapped, false, "vigilance");
    assert.match(
      lastLog(s),
      /J1 attaque J2 avec Chef 1 et Ours 1, J3 avec Garde 1/,
    );
    // p2 bloque l'ours ; p3 ne peut pas bloquer un attaquant qui vise p2
    cb(s, "p2", { op: "blk", cids: ["p2-c"], on: "p1-a" });
    cb(s, "p3", { op: "blk", cids: ["p3-a"], on: "p1-cmd" });
    assert.deepEqual(s.combat.blk, { "p2-c": "p1-a" });
    readyAll(s);
    assert.equal(s.combat.step, "damage");
    assert.deepEqual(Core.combatDamage(s), {
      p2: { n: 5, cmd: { "p1-cmd": 5 } },
      p3: { n: 3, cmd: {} },
    });
    cb(s, "p1", { op: "dmg" });
    cb(s, "p1", { op: "dmg" }); // une seule fois
    assert.equal(s.players.p2.life, 35);
    assert.equal(s.players.p2.cmd["p1-cmd"], 5);
    assert.equal(s.players.p3.life, 37);
    readyAll(s);
    assert.equal(s.combat, null);
    assert.equal(lastLog(s), "Fin du combat.");
  });

  test("terminer : l'attaquant inflige les blessures et termine le combat en une fois", () => {
    const s = table(2);
    cb(s, "p1", { op: "start", defs: ["p2"] });
    cb(s, "p1", { op: "att", cids: ["p1-cmd", "p1-a"], to: "p2" });
    readyAll(s);
    readyAll(s);
    assert.equal(s.combat.step, "damage");
    cb(s, "p2", { op: "finish" });
    assert.ok(s.combat, "seul l'attaquant termine");
    cb(s, "p1", { op: "finish" });
    assert.equal(s.combat, null);
    assert.equal(s.players.p2.life, 33);
    assert.equal(s.players.p2.cmd["p1-cmd"], 5);
    assert.match(s.log[s.log.length - 2].m, /inflige ses blessures de combat/);
    assert.equal(lastLog(s), "Fin du combat.");
  });

  test("terminer sans blessures : aucun PV retiré ; blessures déjà infligées : pas deux fois", () => {
    const s = table(2);
    cb(s, "p1", { op: "start", defs: ["p2"] });
    cb(s, "p1", { op: "att", cids: ["p1-a"], to: "p2" });
    readyAll(s);
    readyAll(s);
    cb(s, "p1", { op: "finish", nodmg: true });
    assert.equal(s.combat, null);
    assert.equal(s.players.p2.life, 40);
    cb(s, "p1", { op: "start", defs: ["p2"] });
    cb(s, "p1", { op: "att", cids: ["p1-c"], to: "p2" });
    readyAll(s);
    readyAll(s);
    cb(s, "p1", { op: "dmg" });
    cb(s, "p1", { op: "finish" });
    assert.equal(s.players.p2.life, 36);
    assert.equal(s.combat, null);
  });

  test("modifier les attaquants retire les « prêt » déjà donnés", () => {
    const s = table(2);
    cb(s, "p1", { op: "start", defs: ["p2"] });
    cb(s, "p2", { op: "ready" });
    cb(s, "p1", { op: "att", cids: ["p1-a"], to: "p2" });
    assert.deepEqual(s.combat.ready, {});
    cb(s, "p1", { op: "ready" });
    assert.equal(s.combat.step, "attack");
  });

  test("annuler l'attaque dégage les créatures engagées par elle", () => {
    const s = table(2);
    act(s, "p1", { type: "tap", cids: ["p1-c"] }); // déjà engagée avant : reste engagée
    cb(s, "p1", { op: "start", defs: ["p2"] });
    cb(s, "p1", { op: "att", cids: ["p1-a", "p1-c"], to: "p2" });
    assert.deepEqual(
      Object.keys(s.combat.att),
      ["p1-a"],
      "une créature engagée n'attaque pas",
    );
    readyAll(s);
    assert.equal(s.cards["p1-a"].tapped, true);
    cb(s, "p2", { op: "cancel" }); // seul l'attaquant annule
    assert.ok(s.combat);
    cb(s, "p1", { op: "cancel" });
    assert.equal(s.combat, null);
    assert.equal(s.cards["p1-a"].tapped, false);
    assert.equal(s.cards["p1-c"].tapped, true);
    assert.match(lastLog(s), /annule son attaque/);
  });

  test("aucune créature déclarée : le combat se termine ; un attaquant qui quitte le champ sort du combat", () => {
    const s = table(2);
    cb(s, "p1", { op: "start", defs: ["p2"] });
    readyAll(s);
    assert.equal(s.combat, null);
    cb(s, "p1", { op: "start", defs: ["p2"] });
    cb(s, "p1", { op: "att", cids: ["p1-a", "p1-c"], to: "p2" });
    readyAll(s);
    cb(s, "p2", { op: "blk", cids: ["p2-a"], on: "p1-c" });
    act(s, "p1", {
      type: "move",
      cid: "p1-c",
      to: { pid: "p1", zone: "graveyard" },
    });
    assert.deepEqual(Object.keys(s.combat.att), ["p1-a"]);
    assert.deepEqual(s.combat.blk, {});
  });

  test("passer le tour met fin au combat ; on ne s'attaque pas soi-même", () => {
    const s = table(2);
    cb(s, "p1", { op: "start", defs: ["p1"] });
    assert.equal(s.combat, undefined);
    cb(s, "p1", { op: "start", defs: ["p2"] });
    act(s, "p1", { type: "turn" });
    assert.equal(s.combat, null);
  });
});

describe("blessures menaçantes", () => {
  test("PV perdus sans blocage, avec les blocages choisis, commandant et blessure mortelle", () => {
    const s = table(3);
    assert.equal(Core.combatThreat(s, "p2"), null, "pas de combat");
    cb(s, "p1", { op: "start", defs: ["p2", "p3"] });
    cb(s, "p1", { op: "att", cids: ["p1-cmd", "p1-a"], to: "p2" });
    let th = Core.combatThreat(s, "p2");
    assert.equal(th.all, 7);
    assert.equal(th.now, 7);
    assert.deepEqual(th.cmd, { "p1-cmd": 5 });
    assert.equal(th.lethal, false);
    assert.equal(Core.combatThreat(s, "p3"), null, "p3 pas attaqué");
    readyAll(s);
    cb(s, "p2", { op: "blk", cids: ["p2-c"], on: "p1-cmd" });
    th = Core.combatThreat(s, "p2");
    assert.equal(th.all, 7, "sans blocage : toujours 7");
    assert.equal(th.now, 2, "avec le blocage du commandant");
    s.players.p2.life = 7;
    assert.equal(Core.combatThreat(s, "p2").lethal, true);
    s.players.p2.life = 40;
    s.players.p2.cmd = { "p1-cmd": 16 };
    assert.equal(Core.combatThreat(s, "p2").lethal, true, "21 de commandant");
    readyAll(s);
    assert.equal(s.combat.step, "damage");
    assert.equal(
      Core.combatThreat(s, "p2"),
      null,
      "plus affiché aux blessures",
    );
  });
});

describe("régressions du combat", () => {
  test("un attaquant de force négative n'inflige rien (pas de PV gagnés)", () => {
    const s = table(2);
    act(s, "p1", { type: "pt", cid: "p1-a", p: -5, t: 0 }); // Ours 2/2 → -3/2
    cb(s, "p1", { op: "start", defs: ["p2"] });
    cb(s, "p1", { op: "att", cids: ["p1-a", "p1-c"], to: "p2" });
    readyAll(s);
    readyAll(s);
    cb(s, "p1", { op: "finish" });
    assert.equal(s.players.p2.life, 40 - 4, "seul le Géant 4/4 compte");
  });

  test("régression : un attaquant bloqué reste bloqué si son bloqueur quitte le champ (CR 509.1h)", () => {
    const s = table(2);
    cb(s, "p1", { op: "start", defs: ["p2"] });
    cb(s, "p1", { op: "att", cids: ["p1-c"], to: "p2" });
    readyAll(s);
    cb(s, "p2", { op: "blk", cids: ["p2-a"], on: "p1-c" });
    readyAll(s);
    assert.equal(s.combat.step, "damage");
    // le bloqueur est détruit avant les blessures
    act(s, "p2", {
      type: "move",
      cid: "p2-a",
      to: { pid: "p2", zone: "graveyard" },
    });
    cb(s, "p1", { op: "finish" });
    assert.equal(
      s.players.p2.life,
      40,
      "le Géant bloqué n'atteint pas le joueur",
    );
  });
});
