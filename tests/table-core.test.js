// Table de jeu : moteur de règles (script #core), sans navigateur.
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./table-helpers");

const Core = loadCore();
let ts = 0;

/** Table avec n joueurs (p1, p2…) ayant chacun 1 commandant + 20 cartes. */
function table(n = 2) {
  const s = Core.newState();
  for (let i = 1; i <= n; i++) {
    const pid = "p" + i;
    const cards = [
      { id: pid + "-cmd", name: "Commandant " + i, cmd: true },
      ...Array.from({ length: 20 }, (_, k) => ({
        id: pid + "-c" + k,
        name: "Carte " + k,
        tl: k < 5 ? "Basic Land — Swamp" : "Creature — Rat",
      })),
    ];
    Core.apply(s, {
      type: "join",
      by: pid,
      ts: ++ts,
      player: { id: pid, name: "Joueur " + i, deck: "Deck " + i },
      cards,
      order: cards.filter((c) => !c.cmd).map((c) => c.id),
    });
  }
  return s;
}
const act = (s, by, a) => Core.apply(s, { by, ts: ++ts, ...a });
const lastLog = (s) => s.log[s.log.length - 1].m;
const core3 = (v) => v && { txt: v.txt, dp: v.dp, dt: v.dt };

describe("installation", () => {
  test("un joueur qui s'installe a 40 PV, 7 cartes en main et son commandant en zone de commandement", () => {
    const s = table(1),
      p = s.players.p1;
    assert.equal(p.life, 40);
    assert.equal(p.zones.hand.length, 7);
    assert.equal(p.zones.library.length, 13);
    assert.deepEqual(p.zones.command, ["p1-cmd"]);
    assert.equal(s.turn, "p1");
    assert.equal(s.turnNo, 1);
  });

  test("la pioche prend le dessus de la bibliothèque, dans l'ordre du mélange", () => {
    const s = table(1);
    assert.deepEqual(s.players.p1.zones.hand.slice(0, 2), ["p1-c0", "p1-c1"]);
    act(s, "p1", { type: "draw", pid: "p1", n: 1 });
    assert.equal(s.players.p1.zones.hand[7], "p1-c7");
  });
});

describe("déplacements", () => {
  test("une carte qui quitte le champ de bataille perd ses marqueurs et se dégage", () => {
    const s = table(1);
    act(s, "p1", {
      type: "move",
      cid: "p1-c0",
      to: { pid: "p1", zone: "battlefield" },
      x: 10,
      y: 10,
    });
    act(s, "p1", { type: "tap", cids: ["p1-c0"] });
    act(s, "p1", { type: "counter", cid: "p1-c0", k: "+1/+1", d: 2 });
    assert.equal(s.cards["p1-c0"].tapped, true);
    assert.equal(s.cards["p1-c0"].counters["+1/+1"], 2);
    act(s, "p1", {
      type: "move",
      cid: "p1-c0",
      to: { pid: "p1", zone: "graveyard" },
    });
    assert.equal(s.cards["p1-c0"].tapped, false);
    assert.deepEqual(s.cards["p1-c0"].counters, {});
    assert.deepEqual(s.players.p1.zones.graveyard, ["p1-c0"]);
  });

  test("un jeton qui quitte le champ de bataille disparaît", () => {
    const s = table(1);
    act(s, "p1", {
      type: "token",
      pid: "p1",
      card: { id: "tk", name: "Zombie", pt: "2/2", x: 5, y: 5 },
    });
    assert.ok(s.cards.tk.token);
    act(s, "p1", { type: "move", cid: "tk", to: { pid: "p1", zone: "hand" } });
    assert.equal(s.cards.tk, undefined);
    assert.ok(!s.players.p1.zones.hand.includes("tk"));
  });

  test("une carte dont un adversaire a pris le contrôle retourne chez son propriétaire en quittant le champ de bataille", () => {
    const s = table(2);
    act(s, "p1", {
      type: "move",
      cid: "p1-c0",
      to: { pid: "p1", zone: "battlefield" },
    });
    act(s, "p2", {
      type: "move",
      cid: "p1-c0",
      to: { pid: "p2", zone: "battlefield" },
    });
    assert.equal(s.cards["p1-c0"].ctrl, "p2");
    assert.match(lastLog(s), /Joueur 2 prend le contrôle/);
    act(s, "p2", {
      type: "move",
      cid: "p1-c0",
      to: { pid: "p2", zone: "graveyard" },
    });
    assert.ok(s.players.p1.zones.graveyard.includes("p1-c0"));
    assert.ok(!s.players.p2.zones.graveyard.includes("p1-c0"));
  });

  test("le journal ne nomme pas une carte qui passe d'une zone cachée à une autre", () => {
    const s = table(1);
    act(s, "p1", {
      type: "move",
      cid: "p1-c0",
      to: { pid: "p1", zone: "library", pos: "bottom" },
    });
    assert.match(lastLog(s), /une carte : main → bibliothèque \(dessous\)/);
    const lib = s.players.p1.zones.library;
    assert.equal(lib[lib.length - 1], "p1-c0");
  });

  test("tout le cimetière peut être remélangé dans la bibliothèque", () => {
    const s = table(1);
    act(s, "p1", { type: "mill", pid: "p1", n: 3 });
    assert.equal(s.players.p1.zones.graveyard.length, 3);
    act(s, "p1", {
      type: "zoneAll",
      pid: "p1",
      from: "graveyard",
      to: "library",
    });
    assert.equal(s.players.p1.zones.graveyard.length, 0);
    assert.equal(s.players.p1.zones.library.length, 13);
  });
});

describe("mulligan de Londres (CR 103.5)", () => {
  const mull = (s) =>
    act(s, "p1", {
      type: "mulligan",
      pid: "p1",
      order: [...s.players.p1.zones.library, ...s.players.p1.zones.hand],
    });
  test("chaque mulligan repioche 7 cartes ; le premier est gratuit", () => {
    const s = table(1),
      p = s.players.p1;
    mull(s);
    assert.equal(p.zones.hand.length, 7);
    assert.equal(p.zones.library.length, 13);
    assert.equal(Core.mullBottom(p), 0);
    mull(s);
    mull(s);
    assert.equal(p.zones.hand.length, 7);
    assert.equal(Core.mullBottom(p), 2);
  });

  test("garder exige exactement le bon nombre de cartes, qui vont sous la bibliothèque", () => {
    const s = table(1),
      p = s.players.p1;
    mull(s);
    mull(s);
    const [a, b] = p.zones.hand;
    act(s, "p1", { type: "keep", pid: "p1", cids: [a, b] });
    assert.equal(p.kept, false, "2 cartes au lieu d'1 : refusé");
    act(s, "p1", { type: "keep", pid: "p1", cids: ["p2-c0"] });
    assert.equal(p.kept, false, "carte hors de la main : refusé");
    act(s, "p1", { type: "keep", pid: "p1", cids: [b] });
    assert.equal(p.kept, true);
    assert.equal(p.zones.hand.length, 6);
    assert.equal(p.zones.library[p.zones.library.length - 1], b);
  });

  test("plus de mulligan une fois la main gardée ; une nouvelle partie le permet à nouveau", () => {
    const s = table(1),
      p = s.players.p1;
    act(s, "p1", { type: "keep", pid: "p1", cids: [] });
    const hand = [...p.zones.hand];
    mull(s);
    assert.deepEqual([...p.zones.hand], hand);
    act(s, "p1", { type: "newGame", orders: {}, first: "p1" });
    assert.equal(p.kept, false);
    assert.equal(p.mull, 0);
  });
});

describe("défaite", () => {
  test("0 PV, 10 poison ou 21 blessures d'un même commandant", () => {
    const s = table(2),
      p = s.players.p2;
    assert.equal(Core.lethal(s, p), "");
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: 20 });
    assert.equal(Core.lethal(s, p), "", "20 blessures : pas encore");
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: 1 });
    assert.equal(Core.lethal(s, p), "21 blessures de Commandant 1");
    const s2 = table(2);
    act(s2, "p2", { type: "poison", pid: "p2", d: 10 });
    assert.equal(Core.lethal(s2, s2.players.p2), "10 marqueurs poison");
    act(s2, "p2", { type: "life", pid: "p2", set: 0 });
    assert.equal(Core.lethal(s2, s2.players.p2), "0 PV");
  });

  test("régression : piocher dans une bibliothèque vide fait perdre (CR 704.5b)", () => {
    const s = table(2),
      p = s.players.p1;
    act(s, "p1", { type: "draw", pid: "p1", n: 13 });
    assert.equal(p.zones.library.length, 0);
    assert.equal(Core.lethal(s, p), "", "vidée, mais aucune pioche ratée");
    act(s, "p1", { type: "draw", pid: "p1", n: 2 });
    assert.match(lastLog(s), /bibliothèque vide/);
    assert.equal(Core.lethal(s, p), "pioche dans une bibliothèque vide");
    // une carte remise dans la bibliothèque (correction à la main) efface la défaite
    act(s, "p1", {
      type: "move",
      cid: p.zones.hand[0],
      to: { pid: "p1", zone: "library" },
    });
    assert.equal(Core.lethal(s, p), "");
    // la repiocher normalement ne fait pas perdre
    act(s, "p1", { type: "draw", pid: "p1", n: 1 });
    assert.equal(Core.lethal(s, p), "");
  });
});

describe("compagnon", () => {
  function withComp() {
    const s = Core.newState();
    const cards = [
      { id: "cmd", name: "Chef", cmd: true },
      { id: "comp", name: "Obosh", comp: true },
      ...Array.from({ length: 10 }, (_, k) => ({ id: "c" + k, name: "C" })),
    ];
    act(s, "p1", {
      type: "join",
      player: { id: "p1", name: "Alice", deck: "D" },
      cards,
      // même si l'auteur l'a mis dans l'ordre, le compagnon n'est pas dans la bibliothèque
      order: cards.filter((c) => !c.cmd).map((c) => c.id),
    });
    act(s, "p2", {
      type: "join",
      player: { id: "p2", name: "Bob", deck: "D" },
      cards: [{ id: "b1", name: "B" }],
      order: ["b1"],
    });
    return s;
  }

  test("commence dans la zone de commandement, hors de la bibliothèque et de la main", () => {
    const s = withComp(),
      p = s.players.p1;
    assert.deepEqual(p.zones.command, ["cmd", "comp"]);
    assert.ok(!p.zones.library.includes("comp"));
    assert.ok(!p.zones.hand.includes("comp"));
    assert.equal(p.zones.hand.length + p.zones.library.length, 10);
    assert.equal(s.cards.comp.cmd, false, "pas un commandant");
  });

  test("payer {3} : en main, une seule fois, par son propriétaire ; nouvelle partie : de retour", () => {
    const s = withComp();
    act(s, "p2", { type: "companion", cid: "comp" });
    assert.equal(s.cards.comp.zone, "command", "pas l'adversaire");
    act(s, "p1", { type: "companion", cid: "cmd" });
    assert.equal(s.cards.cmd.zone, "command", "pas le commandant");
    act(s, "p1", { type: "companion", cid: "comp" });
    assert.equal(s.cards.comp.zone, "hand");
    assert.equal(
      lastLog(s),
      "Alice paie {3} : son compagnon Obosh rejoint sa main.",
    );
    const n = s.log.length;
    act(s, "p1", { type: "companion", cid: "comp" });
    assert.equal(s.log.length, n, "déjà en main");
    act(s, "p1", { type: "newGame", orders: {}, first: "p1" });
    assert.equal(s.cards.comp.zone, "command");
  });
});

describe("mode Étoile", () => {
  test("seulement à 5 ; ennemis = les deux non-voisins ; victoire quand ils sont éliminés", () => {
    const s4 = table(4);
    act(s4, "p1", { type: "star", on: true });
    assert.equal(s4.star, null, "4 joueurs : refusé");
    const s = table(5);
    act(s, "p1", { type: "star", on: true });
    assert.deepEqual(s.star.seats, ["p1", "p2", "p3", "p4", "p5"]);
    assert.deepEqual(Core.starFoes(s, "p1"), ["p3", "p4"]);
    assert.deepEqual(Core.starFoes(s, "p3"), ["p5", "p1"]);
    assert.equal(Core.starRole(s, "p1", "p2"), "ally");
    assert.equal(Core.starRole(s, "p1", "p5"), "ally");
    assert.equal(Core.starRole(s, "p1", "p4"), "enemy");
    // p3 éliminé : ennemi de p1 et de p5, aucun n'a encore gagné
    act(s, "p3", { type: "concede", pid: "p3", v: true });
    assert.equal(s.over, null);
    act(s, "p4", { type: "concede", pid: "p4", v: true });
    assert.equal(s.over.winner, "p1");
    assert.equal(s.over.star, true);
    assert.match(lastLog(s), /Joueur 1 a éliminé ses deux ennemis/);
    // nouvelle partie : le mode reste, plus de vainqueur
    act(s, "p1", { type: "newGame", orders: {}, first: "p1" });
    assert.ok(s.star);
    assert.equal(s.over, null);
    act(s, "p2", { type: "star", on: false });
    assert.equal(s.star, null);
  });

  test("mélanger l'ordre des joueurs : mêmes joueurs, nouvel ordre, pentagone suivi", () => {
    const s = table(5);
    act(s, "p1", { type: "star", on: true });
    const n = s.log.length;
    // refusé : joueur absent, doublon, joueur en moins
    for (const order of [
      ["p1", "p2", "p3", "p4", "p9"],
      ["p1", "p1", "p3", "p4", "p5"],
      ["p1", "p2", "p3", "p4"],
    ]) {
      act(s, "p1", { type: "seats", order });
      assert.deepEqual(s.order, ["p1", "p2", "p3", "p4", "p5"]);
    }
    assert.equal(s.log.length, n);
    act(s, "p2", { type: "seats", order: ["p3", "p1", "p5", "p2", "p4"] });
    assert.deepEqual(s.order, ["p3", "p1", "p5", "p2", "p4"]);
    assert.deepEqual(s.star.seats, s.order);
    assert.deepEqual(Core.starFoes(s, "p1"), ["p2", "p4"]);
    assert.match(
      lastLog(s),
      /mélange l'ordre des joueurs : Joueur 3 → Joueur 1 → Joueur 5 → Joueur 2 → Joueur 4\. Mode Étoile/,
    );
  });

  test("un joueur qui quitte la table désactive le mode Étoile", () => {
    const s = table(5);
    act(s, "p1", { type: "star", on: true });
    act(s, "p5", { type: "leave", pid: "p5" });
    assert.equal(s.star, null);
    assert.match(lastLog(s), /Mode Étoile désactivé/);
  });
});

describe("règles Commander", () => {
  test("les blessures de commandant sont comptées par commandant et retirent autant de PV", () => {
    const s = table(3);
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: 5 });
    act(s, "p3", { type: "cmd", pid: "p2", cid: "p3-cmd", d: 2 });
    assert.deepEqual({ ...s.players.p2.cmd }, { "p1-cmd": 5, "p3-cmd": 2 });
    assert.equal(s.players.p2.life, 33);
  });

  test("retirer une blessure de commandant rend le PV, sans descendre sous zéro blessure", () => {
    const s = table(2);
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: 1 });
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: -3 });
    assert.equal(s.players.p2.cmd["p1-cmd"], undefined);
    assert.equal(s.players.p2.life, 40);
  });

  test("21 blessures d'un même commandant sont signalées comme mortelles", () => {
    const s = table(2);
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: 21 });
    assert.match(
      lastLog(s),
      /21 blessures de commandant de Commandant 1.*Mortel/,
    );
  });

  test("la taxe de commandant augmente à chaque sortie de la zone de commandement", () => {
    const s = table(1);
    const cast = () =>
      act(s, "p1", {
        type: "move",
        cid: "p1-cmd",
        to: { pid: "p1", zone: "battlefield" },
      });
    cast();
    assert.equal(s.cards["p1-cmd"].casts, 1);
    act(s, "p1", {
      type: "move",
      cid: "p1-cmd",
      to: { pid: "p1", zone: "command" },
    });
    assert.equal(
      s.cards["p1-cmd"].casts,
      1,
      "le retour ne remet pas la taxe à zéro",
    );
    cast();
    assert.equal(s.cards["p1-cmd"].casts, 2);
  });
});

describe("tours et joueurs", () => {
  test("le tour passe au joueur suivant et saute les joueurs éliminés", () => {
    const s = table(3);
    act(s, "p2", { type: "concede", pid: "p2" });
    act(s, "p1", { type: "turn" });
    assert.equal(s.turn, "p3");
    act(s, "p3", { type: "turn" });
    assert.equal(s.turn, "p1");
    assert.equal(s.turnNo, 3);
  });

  test("un joueur qui quitte la table disparaît avec ses cartes, et le tour passe au suivant", () => {
    const s = table(3);
    act(s, "p1", {
      type: "move",
      cid: "p1-c0",
      to: { pid: "p1", zone: "battlefield" },
    });
    act(s, "p2", {
      type: "move",
      cid: "p1-c0",
      to: { pid: "p2", zone: "battlefield" },
    });
    act(s, "p2", {
      type: "move",
      cid: "p2-c0",
      to: { pid: "p2", zone: "battlefield" },
    });
    act(s, "p1", { type: "turn" }); // au tour de p2
    act(s, "p2", { type: "leave", pid: "p2" });
    assert.deepEqual([...s.order], ["p1", "p3"]);
    assert.equal(s.players.p2, undefined);
    assert.equal(s.cards["p2-c0"], undefined);
    assert.equal(s.turn, "p3");
    // la carte de p1 que p2 contrôlait revient sur le champ de bataille de p1
    assert.equal(s.cards["p1-c0"].ctrl, "p1");
    assert.ok(s.players.p1.zones.battlefield.includes("p1-c0"));
    assert.match(lastLog(s), /Joueur 2 quitte la table/);
  });

  test("le dernier joueur qui quitte laisse une table vide", () => {
    const s = table(1);
    act(s, "p1", { type: "leave", pid: "p1" });
    assert.deepEqual([...s.order], []);
    assert.equal(s.turn, null);
    assert.deepEqual(Object.keys(s.cards), []);
  });
});

describe("fin de partie", () => {
  test("finir la partie désigne le vainqueur, une nouvelle partie remet tout le monde à neuf", () => {
    const s = table(2);
    act(s, "p1", { type: "life", pid: "p2", d: -40 });
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: 3 });
    act(s, "p2", { type: "concede", pid: "p2" });
    act(s, "p1", {
      type: "token",
      pid: "p1",
      card: { id: "tk", name: "Zombie" },
    });
    act(s, "p1", { type: "endGame", winner: "p1" });
    assert.equal(s.over.winner, "p1");
    assert.match(lastLog(s), /Victoire de Joueur 1/);

    act(s, "p2", { type: "newGame", orders: {}, first: "p2" });
    assert.equal(s.over, null);
    assert.equal(s.turn, "p2");
    assert.equal(s.turnNo, 1);
    for (const p of Object.values(s.players)) {
      assert.equal(p.life, 40);
      assert.equal(p.out, false);
      assert.deepEqual({ ...p.cmd }, {});
      assert.equal(p.zones.hand.length, 7);
      assert.equal(p.zones.battlefield.length, 0);
      assert.equal(p.zones.command.length, 1);
    }
    assert.equal(s.cards.tk, undefined, "les jetons disparaissent");
  });
});

describe("force et endurance", () => {
  /** une créature 2/2 de p1 sur le champ de bataille */
  function onField() {
    const s = table(1);
    act(s, "p1", {
      type: "move",
      cid: "p1-c6",
      to: { pid: "p1", zone: "battlefield" },
      x: 10,
      y: 10,
    });
    s.cards["p1-c6"].pt = "2/2";
    return { s, c: s.cards["p1-c6"] };
  }

  test("les marqueurs +1/+1 et -1/-1 s'annulent (CR 704.5q)", () => {
    const { s, c } = onField();
    act(s, "p1", { type: "counter", cid: c.id, k: "+1/+1", d: 3 });
    act(s, "p1", { type: "counter", cid: c.id, k: "-1/-1", d: 2 });
    assert.deepEqual(c.counters, { "+1/+1": 1 });
    act(s, "p1", { type: "counter", cid: c.id, k: "-1/-1", d: 4 });
    assert.deepEqual(c.counters, { "-1/-1": 3 });
    assert.equal(Core.ptOf(c).txt, "-1/-1");
  });

  test("la force et l'endurance affichées cumulent marqueurs et bonus", () => {
    const { s, c } = onField();
    assert.deepEqual(core3(Core.ptOf(c)), { txt: "2/2", dp: 0, dt: 0 });
    act(s, "p1", { type: "counter", cid: c.id, k: "+1/+1", d: 2 });
    act(s, "p1", { type: "pt", cid: c.id, p: 3, t: -1, eot: true });
    act(s, "p1", { type: "pt", cid: c.id, p: -1, t: -1 });
    assert.deepEqual(core3(Core.ptOf(c)), { txt: "6/2", dp: 4, dt: 0 });
    assert.match(lastLog(s), /-1\/-1/);
  });

  test("un bonus jusqu'à la fin du tour disparaît au tour suivant, pas un bonus permanent", () => {
    const { s, c } = onField();
    act(s, "p1", { type: "pt", cid: c.id, p: 1, t: 1, eot: true });
    act(s, "p1", { type: "pt", cid: c.id, p: 2, t: 0 });
    assert.equal(Core.ptOf(c).txt, "5/3");
    act(s, "p1", { type: "turn" });
    assert.equal(Core.ptOf(c).txt, "4/2");
  });

  test("retirer les bonus, ou quitter le champ de bataille, remet la force et l'endurance de base", () => {
    const { s, c } = onField();
    act(s, "p1", { type: "pt", cid: c.id, p: 2, t: 2 });
    act(s, "p1", { type: "pt", cid: c.id, p: 1, t: 1, eot: true });
    act(s, "p1", { type: "pt", cid: c.id, reset: true });
    assert.equal(Core.ptOf(c).txt, "2/2");
    act(s, "p1", { type: "pt", cid: c.id, p: 2, t: 2 });
    act(s, "p1", { type: "move", cid: c.id, to: { pid: "p1", zone: "hand" } });
    assert.equal(Core.ptOf(c).txt, "2/2");
  });

  test("fixer la force / endurance remplace la valeur imprimée, marqueurs et bonus en plus (CR 613.4b)", () => {
    const { s, c } = onField();
    act(s, "p1", { type: "counter", cid: c.id, k: "+1/+1", d: 1 });
    act(s, "p1", { type: "fixpt", cids: [c.id], p: 0, t: 1 });
    assert.deepEqual(c.fix, { p: 0, t: 1, eot: false });
    assert.equal(Core.ptOf(c).txt, "1/2");
    assert.equal(Core.ptOf(c).fixed, true);
    assert.match(lastLog(s), /fixe la force \/ endurance de .* à 0\/1\./);
    // une carte sans force imprimée (ou à *) peut aussi recevoir une valeur fixe
    c.pt = "*/*";
    c.counters = {};
    assert.equal(Core.ptOf(c).txt, "0/1");
    assert.equal(Core.ptOf(c).star, false);
    act(s, "p1", { type: "fixpt", cids: [c.id], reset: true });
    assert.equal(c.fix, null);
    assert.match(lastLog(s), /rend sa force \/ endurance imprimée/);
  });

  test("une valeur fixée jusqu'à la fin du tour disparaît au tour suivant ; toute valeur fixée part hors du champ", () => {
    const { s, c } = onField();
    act(s, "p1", { type: "fixpt", cid: c.id, p: 7, t: 7, eot: true });
    assert.equal(Core.ptOf(c).txt, "7/7");
    assert.match(lastLog(s), /7\/7 jusqu'à la fin du tour/);
    act(s, "p1", { type: "turn" });
    assert.equal(Core.ptOf(c).txt, "2/2");
    act(s, "p1", { type: "fixpt", cid: c.id, p: 4, t: 4 });
    act(s, "p1", { type: "turn" });
    assert.equal(Core.ptOf(c).txt, "4/4", "une valeur permanente reste");
    act(s, "p1", { type: "move", cid: c.id, to: { pid: "p1", zone: "hand" } });
    assert.equal(c.fix, null);
  });

  test("valeurs non numériques, cartes sans force et autre face", () => {
    const { s, c } = onField();
    c.pt = "*/1+*";
    act(s, "p1", { type: "counter", cid: c.id, k: "+1/+1", d: 1 });
    assert.equal(Core.ptOf(c).txt, "*+1/1+*+1");
    c.pt = "";
    c.counters = {};
    assert.equal(Core.ptOf(c), null, "pas de force sur un non-créature");
    act(s, "p1", { type: "pt", cid: c.id, p: 2, t: 2, eot: true });
    assert.equal(Core.ptOf(c).txt, "+2/+2");
    c.mod = c.eot = null;
    c.pt = "2/2";
    c.pt2 = "5/5";
    c.side = 1;
    assert.equal(Core.ptOf(c).txt, "5/5");
  });
});

/** Table d'un joueur avec des cartes posées sur le champ de bataille (champs de mkCard en plus). */
function field(defs) {
  const s = table(1),
    out = {};
  Object.entries(defs).forEach(([key, extra], i) => {
    const id = "p1-c" + (6 + i);
    act(s, "p1", {
      type: "move",
      cid: id,
      to: { pid: "p1", zone: "battlefield" },
      x: 10 + i * 10,
      y: 30,
    });
    out[key] = Object.assign(s.cards[id], extra);
  });
  return { s, ...out };
}

describe("journal des points de vie", () => {
  test("les variations d'affilée d'un même joueur tiennent en une ligne", () => {
    const s = table(2),
      n = s.log.length,
      at = (t, a) => Core.apply(s, { by: "p1", ts: t, ...a });
    at(100000, { type: "life", pid: "p1", d: -1 });
    at(100500, { type: "life", pid: "p1", d: -1 });
    at(101000, { type: "life", pid: "p1", d: -3 });
    assert.equal(s.log.length, n + 1);
    assert.equal(lastLog(s), "Joueur 1 : -5 PV (35).");
    at(101200, { type: "life", pid: "p1", d: 2 });
    assert.equal(lastLog(s), "Joueur 1 : -3 PV (37).");
    // un autre joueur, ou bien plus tard : nouvelle ligne
    at(101300, { type: "life", pid: "p2", d: -2 });
    assert.equal(s.log.length, n + 2);
    at(120000, { type: "life", pid: "p2", d: -1 });
    assert.equal(s.log.length, n + 3);
    assert.equal(lastLog(s), "Joueur 2 : -1 PV (37).");
    // fixer les PV n'est pas cumulé
    at(120100, { type: "life", pid: "p2", set: 20 });
    assert.equal(s.log.length, n + 4);
  });
});

describe("devenir une créature", () => {
  test("un artefact ou un enchantement devient une créature, avec une force / endurance choisie", () => {
    const { s, art } = field({ art: { tl: "Artifact", pt: "" } });
    assert.equal(Core.isCreature(art), false);
    assert.equal(Core.ptOf(art), null);
    act(s, "p1", { type: "animate", cids: [art.id], cr: true, p: 3, t: 3 });
    assert.equal(Core.isCreature(art), true);
    assert.equal(Core.ptOf(art).txt, "3/3");
    assert.equal(Core.ptOf(art).off, false);
    assert.match(lastLog(s), /anime .* : c'est une créature 3\/3\./);
    // permanent : reste créature au tour suivant
    act(s, "p1", { type: "turn" });
    assert.equal(Core.isCreature(art), true);
    act(s, "p1", { type: "animate", cids: [art.id], reset: true });
    assert.equal(Core.isCreature(art), false);
    assert.equal(art.fix, null, "la force / endurance donnée part avec");
    assert.match(lastLog(s), /n'est plus une créature/);
  });

  test("jusqu'à la fin du tour : redevient normal au tour suivant ; sans force donnée, garde l'imprimée", () => {
    const { s, land } = field({ land: { tl: "Land", pt: "" } });
    const { s: s2, veh } = field({
      veh: { tl: "Artifact — Vehicle", pt: "4/3" },
    });
    act(s, "p1", {
      type: "animate",
      cid: land.id,
      cr: true,
      eot: true,
      p: 2,
      t: 2,
    });
    assert.equal(Core.ptOf(land).txt, "2/2");
    assert.match(lastLog(s), /jusqu'à la fin du tour/);
    act(s, "p1", { type: "turn" });
    assert.equal(Core.isCreature(land), false);
    assert.equal(land.fix, null);
    act(s2, "p1", { type: "animate", cid: veh.id, cr: true });
    assert.equal(Core.ptOf(veh).txt, "4/3");
    assert.equal(veh.fix, null);
  });

  test("une créature peut cesser d'en être une (ex. un dieu de Theros), et quitter le champ efface tout", () => {
    const { s, god } = field({
      god: { tl: "Legendary Enchantment Creature — God", pt: "6/5" },
    });
    act(s, "p1", { type: "animate", cid: god.id, cr: false });
    assert.equal(Core.isCreature(god), false);
    assert.equal(Core.ptOf(god).off, true);
    assert.match(lastLog(s), /n'est plus une créature/);
    act(s, "p1", { type: "animate", cid: god.id, reset: true });
    assert.equal(Core.isCreature(god), true);
    assert.match(lastLog(s), /redevient une créature/);
    act(s, "p1", { type: "animate", cid: god.id, cr: false });
    act(s, "p1", {
      type: "move",
      cid: god.id,
      to: { pid: "p1", zone: "hand" },
    });
    assert.equal(god.anim, null);
  });
});

describe("dévotion (CR 700.5)", () => {
  test("compte les symboles de mana colorés des permanents contrôlés, hybrides et phyrexians compris", () => {
    const { s, a, f } = field({
      a: { mc: "{1}{B}{B}{R}" },
      b: { mc: "{B/R}{B/R}" }, // hybride : compte pour les deux couleurs
      c: { mc: "{2/W}{G/P}" }, // hybride monocolore et phyrexian
      d: { mc: "{X}{C}{S}{3}" }, // aucun symbole coloré
      e: { mc: "{U}", faceDown: true }, // face cachée : pas de coût
      f: { mc: "{R}{R}", mc2: "", img2: "verso.png" },
    });
    assert.deepEqual(Core.devotion(s, "p1"), { W: 1, U: 0, B: 4, R: 5, G: 1 });
    // transformée sur un verso sans coût de mana : plus de dévotion
    f.side = 1;
    assert.equal(Core.devotion(s, "p1").R, 3);
    // hors du champ de bataille, ou contrôlée par un autre : ne compte pas
    act(s, "p1", {
      type: "move",
      cid: a.id,
      to: { pid: "p1", zone: "graveyard" },
    });
    assert.equal(Core.devotion(s, "p1").B, 2);
    assert.deepEqual(Core.devotion(s, "p2"), { W: 0, U: 0, B: 0, R: 0, G: 0 });
  });

  test("le coût de mana passe par la carte et survit à la copie dans l'état", () => {
    const s = Core.newState();
    act(s, "p1", {
      type: "join",
      player: { id: "p1", name: "J1" },
      cards: [{ id: "x", name: "X", mc: "{G}{G}", mc2: "{U}" }],
      order: ["x"],
    });
    assert.equal(s.cards.x.mc, "{G}{G}");
    assert.equal(s.cards.x.mc2, "{U}");
  });
});

describe("équipements", () => {
  test("équiper ajoute le bonus, la carte suit sa créature, puis tombe quand elle part", () => {
    const { s, bear, axe } = field({
      bear: { pt: "2/2" },
      axe: { tl: "Artifact — Equipment", eqb: "+2/+0" },
    });
    act(s, "p1", { type: "attach", cid: axe.id, to: bear.id });
    assert.equal(axe.att, bear.id);
    assert.match(lastLog(s), /équipe .* sur /);
    assert.equal(Core.ptOf(bear, s).txt, "4/2");
    assert.equal(Core.ptOf(bear).txt, "2/2", "sans l'état, pas d'équipement");
    // rangé juste derrière la créature, décalé au-dessus
    const bf = s.players.p1.zones.battlefield;
    assert.equal(bf.indexOf(axe.id), bf.indexOf(bear.id) - 1);
    assert.ok(axe.y < bear.y);
    // la créature bouge : l'équipement suit
    act(s, "p1", { type: "pos", cid: bear.id, x: 50, y: 50 });
    assert.ok(Math.abs(axe.x - 51.2) < 0.01 && axe.y === 45);
    // la créature meurt : l'équipement reste, détaché
    act(s, "p1", {
      type: "move",
      cid: bear.id,
      to: { pid: "p1", zone: "graveyard" },
    });
    assert.equal(axe.att, null);
    assert.equal(axe.zone, "battlefield");
  });

  test("éloigner l'équipement de sa créature le détache", () => {
    const { s, bear, axe } = field({
      bear: { pt: "2/2" },
      axe: { tl: "Artifact — Equipment", eqb: "+2/+0" },
    });
    act(s, "p1", { type: "attach", cid: axe.id, to: bear.id });
    act(s, "p1", { type: "pos", cid: axe.id, x: 80, y: 60 });
    assert.equal(axe.att, null);
    assert.match(lastLog(s), /détache/);
    assert.equal(Core.ptOf(bear, s).txt, "2/2");
  });
});

describe("vaisseaux, véhicules et force *", () => {
  test("un vaisseau devient une créature à son seuil de marqueurs charge", () => {
    const { s, ship, rat } = field({
      ship: { tl: "Artifact — Spacecraft", pt: "5/4", st: 8 },
      rat: { pt: "5/5" },
    });
    assert.equal(Core.isCreature(ship), false);
    assert.equal(Core.ptOf(ship, s).off, true);
    act(s, "p1", { type: "station", cid: ship.id, with: rat.id });
    assert.equal(rat.tapped, true, "la créature qui stationne s'engage");
    assert.equal(ship.counters.charge, 5);
    assert.equal(Core.isCreature(ship), false);
    act(s, "p1", { type: "station", cid: ship.id, n: 3 });
    assert.equal(ship.counters.charge, 8);
    assert.equal(Core.isCreature(ship), true);
    assert.match(lastLog(s), /C'est maintenant une créature/);
    assert.equal(Core.ptOf(ship, s).off, false);
    // une créature engagée ne peut pas stationner
    act(s, "p1", { type: "station", cid: ship.id, with: rat.id });
    assert.equal(ship.counters.charge, 8);
  });

  test("un véhicule piloté est une créature jusqu'à la fin du tour", () => {
    const { s, cop } = field({
      cop: { tl: "Artifact — Vehicle", pt: "3/3" },
    });
    assert.equal(Core.isCreature(cop), false);
    act(s, "p1", { type: "crew", cid: cop.id });
    assert.equal(Core.isCreature(cop), true);
    assert.match(lastLog(s), /pilote/);
    act(s, "p1", { type: "turn" });
    assert.equal(Core.isCreature(cop), false);
  });

  test("force et endurance * : valeur fixée à la main, marqueurs en plus", () => {
    const { s, lord } = field({ lord: { pt: "*/*" } });
    assert.equal(Core.ptOf(lord, s).txt, "*/*");
    assert.equal(Core.ptOf(lord, s).star, true);
    act(s, "p1", { type: "base", cid: lord.id, p: 7, t: 7 });
    act(s, "p1", { type: "counter", cid: lord.id, k: "+1/+1", d: 1 });
    assert.equal(Core.ptOf(lord, s).txt, "8/8");
    assert.equal(Core.ptOf(lord, s).star, false);
    act(s, "p1", { type: "base", cid: lord.id, reset: true });
    assert.equal(Core.ptOf(lord, s).txt, "*+1/*+1");
    act(s, "p1", { type: "base", cid: lord.id, p: 3, t: 3 });
    act(s, "p1", {
      type: "move",
      cid: lord.id,
      to: { pid: "p1", zone: "hand" },
    });
    assert.equal(lord.base, null, "valeur oubliée hors du champ de bataille");
  });
});

describe("plusieurs cartes à la fois", () => {
  test("marqueurs et bonus donnés à toutes les créatures d'un coup", () => {
    const { s, a, b, c } = field({
      a: { pt: "1/1" },
      b: { pt: "2/2" },
      c: { pt: "3/3" },
    });
    const ids = [a.id, b.id, c.id];
    act(s, "p1", { type: "counter", cids: ids, k: "+1/+1", d: 1 });
    assert.deepEqual(
      [a, b, c].map((x) => Core.ptOf(x).txt),
      ["2/2", "3/3", "4/4"],
    );
    assert.match(lastLog(s), /à chacune de/);
    act(s, "p1", { type: "pt", cids: ids, p: -2, t: -2, eot: true });
    assert.deepEqual(
      [a, b, c].map((x) => Core.ptOf(x).txt),
      ["0/0", "1/1", "2/2"],
    );
    act(s, "p1", { type: "pt", cids: ids, reset: true });
    assert.equal(Core.ptOf(c).txt, "4/4");
  });
});

describe("découvrir", () => {
  test("exile jusqu'à un non-terrain de valeur ≤ N, le reste va dessous", () => {
    const s = table(1),
      lib = s.players.p1.zones.library;
    const [l1, l2, big, ok] = lib.slice(0, 4);
    s.cards[l1].tl = s.cards[l2].tl = "Basic Land — Swamp";
    Object.assign(s.cards[big], { tl: "Creature — Rat", mv: 6 });
    Object.assign(s.cards[ok], { tl: "Creature — Rat", mv: 2 });
    const ids = [l1, l2, big, ok];
    act(s, "p1", {
      type: "discover",
      pid: "p1",
      n: 3,
      ids,
      hit: ok,
      to: "hand",
      rest: [big, l1, l2],
    });
    assert.ok(s.players.p1.zones.hand.includes(ok));
    assert.deepEqual(lib.slice(-3), [big, l1, l2]);
    assert.equal(lib.indexOf(ok), -1);
    assert.match(
      lastLog(s),
      /découvre 3 : exile .* Met .* dans sa main ; 3 cartes sous la bibliothèque/,
    );
  });

  test("refusé si les cartes ne sont pas le dessus de la bibliothèque", () => {
    const s = table(1),
      lib = s.players.p1.zones.library,
      before = lib.slice();
    act(s, "p1", {
      type: "discover",
      pid: "p1",
      n: 3,
      ids: [lib[2]],
      hit: lib[2],
    });
    assert.deepEqual(lib, before);
  });
});

describe("cartes double face", () => {
  function dfc(s, id) {
    Object.assign(s.cards[id], {
      name: "Delver of Secrets // Insectile Aberration",
      name2: "Insectile Aberration",
      img2: "https://img.test/back.jpg",
      pt: "1/1",
      pt2: "3/2",
    });
    return s.cards[id];
  }

  test("transformer : nom de la face visible dans le journal et la copie", () => {
    const s = table(1);
    act(s, "p1", {
      type: "move",
      cid: "p1-c6",
      to: { pid: "p1", zone: "battlefield" },
    });
    const c = dfc(s, "p1-c6");
    assert.equal(Core.faceName(c), "Delver of Secrets");
    act(s, "p1", { type: "transform", cid: c.id });
    assert.equal(c.side, 1);
    assert.equal(Core.faceName(c), "Insectile Aberration");
    assert.match(
      lastLog(s),
      /transforme Delver of Secrets en Insectile Aberration/,
    );
    act(s, "p1", { type: "tap", cids: [c.id], v: true });
    act(s, "p1", {
      type: "move",
      cid: c.id,
      to: { pid: "p1", zone: "graveyard" },
    });
    assert.equal(
      c.side,
      0,
      "hors du champ, la carte revient sur sa face avant",
    );
    assert.match(lastLog(s), /Insectile Aberration/);
  });

  test("une carte modale peut être jouée directement sur son autre face", () => {
    const s = table(1);
    const c = dfc(s, "p1-c1");
    act(s, "p1", {
      type: "move",
      cid: c.id,
      to: { pid: "p1", zone: "battlefield" },
      side: 1,
    });
    assert.equal(c.side, 1);
    assert.match(lastLog(s), /Insectile Aberration/);
    assert.equal(Core.ptOf(c).txt, "3/2");
    // une carte simple ignore la demande
    const k = s.cards["p1-c2"];
    act(s, "p1", {
      type: "move",
      cid: k.id,
      to: { pid: "p1", zone: "battlefield" },
      side: 1,
    });
    assert.equal(k.side, 0);
  });

  test("une carte scindée (« Fire // Ice ») garde son nom complet", () => {
    const s = table(1);
    s.cards["p1-c1"].name = "Fire // Ice";
    assert.equal(Core.faceName(s.cards["p1-c1"]), "Fire // Ice");
  });
});

describe("copie d'un permanent (CR 707)", () => {
  function setup() {
    const s = table(2);
    const put = (pid, id) =>
      act(s, pid, {
        type: "move",
        cid: id,
        to: { pid, zone: "battlefield" },
        x: 10,
        y: 10,
      });
    // p1-c10 joue le Clone, p2-c11 est la créature copiée
    Object.assign(s.cards["p1-c10"], {
      name: "Clone",
      tl: "Creature — Shapeshifter",
      pt: "0/0",
      mc: "{3}{U}",
      img: "clone.jpg",
      vn: "Doublure",
    });
    Object.assign(s.cards["p2-c11"], {
      name: "Seigneur des Rats",
      tl: "Creature — Rat Lord",
      pt: "3/3",
      mc: "{1}{B}{B}",
      img: "rats.jpg",
      vn: "",
      vig: true,
    });
    put("p1", "p1-c10");
    put("p2", "p2-c11");
    return s;
  }

  test("la carte prend les valeurs copiables, garde son état, et redevient elle-même en quittant le champ de bataille", () => {
    const s = setup(),
      c = s.cards["p1-c10"];
    act(s, "p1", { type: "counter", cid: c.id, k: "+1/+1", d: 2 });
    act(s, "p1", { type: "tap", cids: [c.id] });
    act(s, "p1", { type: "copy", cid: c.id, of: "p2-c11" });
    assert.equal(
      lastLog(s),
      "Joueur 1 : Doublure devient une copie de Seigneur des Rats.",
    );
    assert.equal(c.name, "Seigneur des Rats");
    assert.equal(c.img, "rats.jpg");
    assert.equal(c.tl, "Creature — Rat Lord");
    assert.equal(c.vig, true);
    assert.equal(c.vn, "", "le nom de proxy du Clone ne reste pas");
    assert.equal(Core.ptOf(c, s).txt, "5/5", "3/3 copié + ses 2 marqueurs");
    assert.equal(c.tapped, true, "reste engagée");
    assert.equal(c.owner, "p1");
    assert.equal(c.token, false);
    assert.equal(Core.origName(c), "Doublure");
    assert.deepEqual(
      Core.devotion(s, "p1").B >= 2,
      true,
      "dévotion de la copie",
    );
    // pas groupée avec l'original
    assert.notEqual(Core.grpSig(c), Core.grpSig(s.cards["p2-c11"]));
    // en main : redevient le Clone
    act(s, "p1", { type: "move", cid: c.id, to: { pid: "p1", zone: "hand" } });
    assert.equal(c.name, "Clone");
    assert.equal(c.vn, "Doublure");
    assert.equal(c.img, "clone.jpg");
    assert.equal(c.orig, null);
  });

  test("redevenir soi sur demande ; copier une copie ; refus pour soi-même et face cachée", () => {
    const s = setup(),
      c = s.cards["p1-c10"];
    act(s, "p1", { type: "copy", cid: c.id, of: c.id });
    assert.ok(!c.orig);
    assert.equal(c.name, "Clone", "pas de copie de soi-même");
    act(s, "p1", { type: "copy", cid: c.id, of: "p2-c11" });
    // une deuxième carte copie la copie : elle devient un Seigneur des Rats (CR 707.3)
    const d = s.cards["p1-c12"];
    Object.assign(d, { name: "Image", tl: "Creature — Illusion", pt: "0/0" });
    act(s, "p1", {
      type: "move",
      cid: d.id,
      to: { pid: "p1", zone: "battlefield" },
    });
    act(s, "p1", { type: "copy", cid: d.id, of: c.id });
    assert.equal(d.name, "Seigneur des Rats");
    assert.equal(d.orig.name, "Image");
    // le Clone copie autre chose : il garde son origine
    act(s, "p1", { type: "copy", cid: c.id, of: d.id });
    assert.equal(c.orig.name, "Clone");
    act(s, "p1", { type: "copy", cid: c.id, reset: true });
    assert.equal(c.name, "Clone");
    assert.match(lastLog(s), /n'est plus une copie : redevient Doublure\./);
    // face cachée : rien
    act(s, "p1", {
      type: "move",
      cid: "p1-c13",
      to: { pid: "p1", zone: "battlefield" },
      faceDown: true,
    });
    act(s, "p1", { type: "copy", cid: c.id, of: "p1-c13" });
    assert.equal(c.orig, null);
  });

  test("copier une carte double face montrée sur son verso : seulement cette face (CR 707.8)", () => {
    const s = setup(),
      c = s.cards["p1-c10"],
      v = s.cards["p2-c12"];
    Object.assign(v, {
      name: "Avant // Arrière",
      tl: "Creature — Human // Creature — Werewolf",
      img: "a.jpg",
      img2: "b.jpg",
      pt: "2/2",
      pt2: "4/4",
      name2: "Arrière",
    });
    act(s, "p2", {
      type: "move",
      cid: v.id,
      to: { pid: "p2", zone: "battlefield" },
    });
    act(s, "p2", { type: "transform", cid: v.id });
    act(s, "p1", { type: "copy", cid: c.id, of: v.id });
    assert.equal(c.name, "Arrière");
    assert.equal(c.img, "b.jpg");
    assert.equal(c.img2, "");
    assert.equal(c.pt, "4/4");
    assert.equal(c.tl, "Creature — Werewolf");
  });
});

describe("terrain joué ce tour (CR 305.2)", () => {
  test("compté depuis la main seulement, remis à zéro au tour suivant et à la nouvelle partie", () => {
    const s = table(2);
    const play = (id, extra) =>
      act(s, "p1", {
        type: "move",
        cid: id,
        to: { pid: "p1", zone: "battlefield" },
        ...extra,
      });
    const hand = s.players.p1.zones.hand;
    const lands = hand.filter((id) => /Land/.test(s.cards[id].tl));
    const spell = hand.find((id) => !/Land/.test(s.cards[id].tl));
    assert.ok(lands.length >= 2);
    assert.equal(Core.landsPlayed(s, "p1"), 0);
    play(spell);
    assert.equal(Core.landsPlayed(s, "p1"), 0, "pas un terrain");
    play(lands[0], { faceDown: true });
    assert.equal(Core.landsPlayed(s, "p1"), 0, "face cachée : pas compté");
    play(lands[1]);
    assert.equal(Core.landsPlayed(s, "p1"), 1);
    // un terrain venu de la bibliothèque (effet) ne compte pas
    const libLand = s.players.p1.zones.library.find((id) =>
      /Land/.test(s.cards[id].tl),
    );
    if (libLand) {
      play(libLand);
      assert.equal(Core.landsPlayed(s, "p1"), 1);
    }
    assert.equal(Core.landsPlayed(s, "p2"), 0);
    act(s, "p1", { type: "turn" });
    assert.equal(Core.landsPlayed(s, "p1"), 0, "nouveau tour");
    act(s, "p1", { type: "newGame", first: "p1" });
    assert.equal(s.turnNo, 1);
    assert.equal(Core.landsPlayed(s, "p1"), 0, "nouvelle partie");
  });
});

describe("presser un joueur", () => {
  test("le journal note qui presse qui, avec le petit mot choisi", () => {
    const s = table(2);
    act(s, "p1", { type: "hurry", to: "p2", i: 2 });
    assert.equal(
      lastLog(s),
      "⏳ Joueur 1 presse Joueur 2 : « " + Core.HURRY[2] + " »",
    );
    const n = s.log.length;
    act(s, "p1", { type: "hurry", to: "p1", i: 0 });
    act(s, "p1", { type: "hurry", to: "zz", i: 0 });
    act(s, "zz", { type: "hurry", to: "p1", i: 0 });
    assert.equal(s.log.length, n, "soi-même, inconnu : ignoré");
    act(s, "p2", { type: "hurry", to: "p1", i: Core.HURRY.length + 1 });
    assert.match(
      lastLog(s),
      new RegExp(Core.HURRY[1].replace(/[.?]/g, "\\$&")),
    );
  });
});

describe("premier joueur tiré au sort (CR 103.1)", () => {
  const keep = (s, pid, first) =>
    act(s, pid, { type: "keep", pid, cids: [], first });

  test("le tirage a lieu quand le dernier joueur garde sa main, avec le joueur choisi par l'action", () => {
    const s = table(3);
    assert.equal(s.first, null);
    keep(s, "p1", "p3");
    keep(s, "p2", "p1");
    assert.equal(s.first, null, "pas encore : p3 choisit sa main");
    assert.equal(s.turn, "p1");
    act(s, "p3", { type: "turn" });
    keep(s, "p3", "p2");
    assert.equal(s.turn, "p2");
    assert.equal(s.turnNo, 1, "le tirage ramène au tour 1");
    assert.equal(s.first.pid, "p2");
    assert.equal(s.first.n, 3);
    assert.equal(
      lastLog(s),
      "🎲 Tirage au sort entre les 3 joueurs : Joueur 2 commence la partie.",
    );
    // une seule fois
    act(s, "p1", { type: "turn" });
    act(s, "p1", { type: "mulligan", pid: "p1", order: [] });
    assert.equal(s.turn, "p3");
  });

  test("un joueur seul : pas de tirage ; il a lieu quand un deuxième joueur arrive et garde", () => {
    const s = table(1);
    keep(s, "p1", "p1");
    assert.equal(s.first, null);
    Core.apply(s, {
      type: "join",
      by: "p2",
      ts: ++ts,
      player: { id: "p2", name: "Joueur 2" },
      cards: [{ id: "x1", name: "X" }],
      order: ["x1"],
    });
    keep(s, "p2", "p2");
    assert.equal(s.first.pid, "p2");
    assert.equal(s.turn, "p2");
  });

  test("un joueur qui arrive pendant le premier tour relance le tirage, pas après", () => {
    const s = table(2);
    keep(s, "p1", "p1");
    keep(s, "p2", "p1");
    assert.equal(s.first.pid, "p1");
    const join = (id) =>
      Core.apply(s, {
        type: "join",
        by: id,
        ts: ++ts,
        player: { id, name: id },
        cards: [{ id: id + "x", name: "X" }],
        order: [id + "x"],
      });
    join("p3");
    assert.equal(s.first, null);
    keep(s, "p3", "p3");
    assert.equal(s.first.pid, "p3");
    act(s, "p3", { type: "turn" });
    join("p4");
    assert.equal(s.first.pid, "p3", "partie commencée : pas de nouveau tirage");
  });

  test("joueur éliminé exclu ; choix invalide → premier joueur en lice ; ancienne sauvegarde sans tirage", () => {
    const s = table(3);
    act(s, "p1", { type: "concede", pid: "p1" });
    keep(s, "p2", "p1");
    keep(s, "p3", "zzz");
    assert.equal(s.first.pid, "p2");
    assert.equal(s.first.n, 2);
    const old = table(2);
    delete old.first;
    keep(old, "p1", "p2");
    keep(old, "p2", "p2");
    assert.equal(old.first, undefined);
    assert.equal(old.turn, "p1");
  });

  test("nouvelle partie : le tirage est refait après les mains gardées", () => {
    const s = table(2);
    keep(s, "p1", "p1");
    keep(s, "p2", "p1");
    act(s, "p1", { type: "newGame", first: "p1" });
    assert.equal(s.first, null);
    assert.match(lastLog(s), /tiré au sort quand chacun aura gardé sa main/);
    keep(s, "p1", "p2");
    keep(s, "p2", "p2");
    assert.equal(s.turn, "p2");
  });
});

describe("noms dans le journal", () => {
  test("régression : meule et blessures de commandant écrivent le nom du proxy / français (cardName), pas c.name", () => {
    const s = table(2);
    const top = s.players.p1.zones.library[0];
    Object.assign(s.cards[top], { fn: "Rat des égouts" });
    s.cards["p1-cmd"].vn = "Le Patron";
    act(s, "p1", { type: "mill", pid: "p1", n: 1 });
    assert.match(lastLog(s), /du dessus : Rat des égouts\.$/);
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: 2 });
    assert.match(lastLog(s), /de commandant de Le Patron/);
    act(s, "p1", { type: "cmd", pid: "p2", cid: "p1-cmd", d: 19 });
    assert.equal(Core.lethal(s, s.players.p2), "21 blessures de Le Patron");
  });
});

describe("planeswalkers", () => {
  function withPw() {
    const s = Core.newState();
    const cards = [
      {
        id: "pw",
        name: "Ajani",
        tl: "Legendary Planeswalker — Ajani",
        loy: "4",
      },
      {
        id: "xpw",
        name: "Nissa",
        tl: "Legendary Planeswalker — Nissa",
        loy: "X",
      },
      {
        id: "jace",
        name: "Jace, Vryn's Prodigy // Jace, Telepath Unbound",
        img2: "verso.jpg",
        tl: "Legendary Creature — Human Wizard // Legendary Planeswalker — Jace",
        pt: "0/2",
        loy2: "5",
      },
      ...Array.from({ length: 10 }, (_, k) => ({
        id: "c" + k,
        name: "Carte " + k,
        tl: "Creature — Rat",
      })),
    ];
    Core.apply(s, {
      type: "join",
      by: "p1",
      ts: ++ts,
      player: { id: "p1", name: "Joueur 1", deck: "D" },
      cards,
      order: cards.map((c) => c.id),
    });
    return s;
  }
  const bf = (s, cid, o = {}) =>
    act(s, "p1", {
      type: "move",
      cid,
      to: { pid: "p1", zone: "battlefield" },
      x: 10,
      y: 10,
      ...o,
    });

  test("un planeswalker arrive avec sa loyauté imprimée en marqueurs", () => {
    const s = withPw();
    bf(s, "pw");
    assert.equal(s.cards.pw.counters[Core.LOY], 4);
    assert.ok(Core.isPw(s.cards.pw));
    // loyauté X, ou carte face cachée : rien à poser
    bf(s, "xpw");
    assert.equal(s.cards.xpw.counters[Core.LOY], undefined);
    act(s, "p1", { type: "move", cid: "pw", to: { pid: "p1", zone: "hand" } });
    bf(s, "pw", { faceDown: true });
    assert.equal(s.cards.pw.counters[Core.LOY], undefined);
    assert.ok(!Core.isPw(s.cards.pw));
  });

  test("activer une capacité change la loyauté ; le marqueur disparaît à 0", () => {
    const s = withPw();
    bf(s, "pw");
    act(s, "p1", { type: "counter", cid: "pw", k: Core.LOY, d: -3 });
    assert.equal(s.cards.pw.counters[Core.LOY], 1);
    assert.match(lastLog(s), /retire 3 marqueurs loyauté sur Ajani/);
    act(s, "p1", { type: "counter", cid: "pw", k: Core.LOY, d: -1 });
    assert.equal(s.cards.pw.counters[Core.LOY], undefined);
  });

  test("une créature qui se transforme en planeswalker prend la loyauté de son verso", () => {
    const s = withPw();
    bf(s, "jace");
    assert.equal(s.cards.jace.counters[Core.LOY], undefined);
    act(s, "p1", { type: "transform", cid: "jace" });
    assert.equal(s.cards.jace.counters[Core.LOY], 5);
    assert.equal(Core.faceLoy(s.cards.jace), "5");
  });
});

describe("carte originale d'un proxy et impressions françaises", () => {
  // une carte rejoint la table avec ces champs d'image
  function joined(fields) {
    const s = Core.newState();
    const card = {
      id: "x",
      name: "Delver of Secrets // Insectile Aberration",
      ...fields,
    };
    Core.apply(s, {
      type: "join",
      by: "p1",
      ts: ++ts,
      player: { id: "p1", name: "Joueur 1", deck: "D" },
      cards: [card],
      order: ["x"],
    });
    return s;
  }

  test("seules les URL https sont gardées pour la carte originale et l'impression française", () => {
    const c = joined({
      oimg: "https://img.test/o.jpg",
      oimg2: "javascript:alert(1)",
      fimg: "data:image/png;base64,AAAA",
      fimg2: "http://img.test/f2.jpg",
    }).cards.x;
    assert.equal(c.oimg, "https://img.test/o.jpg");
    assert.equal(c.oimg2, "");
    assert.equal(c.fimg, "");
    assert.equal(c.fimg2, "");
    // ancienne sauvegarde, sans ces champs
    const old = joined({}).cards.x;
    assert.equal(old.oimg, "");
    assert.equal(old.fimg, "");
  });

  test("une copie prend la carte originale et l'impression française de la face copiée, et les rend en partant", () => {
    const s = table(2);
    const put = (pid, id) =>
      act(s, pid, {
        type: "move",
        cid: id,
        to: { pid, zone: "battlefield" },
        x: 10,
        y: 10,
      });
    // p2 : proxy double face, retourné sur son verso
    Object.assign(s.cards["p2-c11"], {
      name: "Delver of Secrets // Insectile Aberration",
      img: "proxy-recto.png",
      img2: "proxy-verso.png",
      oimg: "https://img.test/delver.jpg",
      oimg2: "https://img.test/insectile.jpg",
      fimg: "https://fr.test/delver.jpg",
      fimg2: "https://fr.test/insectile.jpg",
      fn: "Guetteur des secrets // Aberration insectile",
      side: 1,
    });
    Object.assign(s.cards["p1-c10"], {
      name: "Clone",
      img: "clone.jpg",
      fimg: "https://fr.test/clone.jpg",
    });
    put("p1", "p1-c10");
    put("p2", "p2-c11");
    s.cards["p2-c11"].side = 1;
    const c = s.cards["p1-c10"];
    act(s, "p1", { type: "copy", cid: c.id, of: "p2-c11" });
    assert.equal(c.img, "proxy-verso.png");
    assert.equal(c.oimg, "https://img.test/insectile.jpg");
    assert.equal(c.fimg, "https://fr.test/insectile.jpg");
    assert.equal(c.oimg2, "");
    act(s, "p1", { type: "move", cid: c.id, to: { pid: "p1", zone: "hand" } });
    assert.equal(c.oimg, "");
    assert.equal(c.fimg, "https://fr.test/clone.jpg");
  });

  test("le nom français n'est montré qu'à ceux qui jouent en français (Core.opts.fr)", () => {
    const c = {
      name: "Delver of Secrets // Insectile Aberration",
      img2: "v.jpg",
      fn: "Guetteur des secrets // Aberration insectile",
      side: 1,
    };
    try {
      Core.opts.fr = true;
      assert.equal(Core.cardName(c), "Aberration insectile");
      Core.opts.fr = false;
      assert.equal(Core.cardName(c), "Insectile Aberration");
      // le nom de proxy reste prioritaire dans les deux langues
      assert.equal(
        Core.cardName({ ...c, side: 0, vn: "Mon proxy" }),
        "Mon proxy",
      );
    } finally {
      Core.opts.fr = true;
    }
  });
});
