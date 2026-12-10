// Table de jeu : soundboard (sons des joueurs entendus par toute la table).
const { describe, test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { openTable, makeHub, editorDeck, waitFor } = require("./table-helpers");

const opened = [];
const open = async (o) => {
  const t = await openTable(o);
  opened.push(t);
  return t;
};
afterEach(() => opened.splice(0).forEach((t) => t.close()));

const DECK = editorDeck([
  { name: "Judith, the Scourge Diva", cmd: true },
  { name: "Mountain", qty: 10 },
]);
// jsdom ne joue pas l'audio : chaque lecture est notée dans window.heard
const listen = (t) =>
  t.run(
    "window.heard = []; window.audios = []; sbAudio = (d) => { window.heard.push(d); const o = { volume: 1, play() {}, pause() { window.paused = (window.paused || 0) + 1; } }; window.audios.push(o); return o; }",
  );
async function seat(t, code, name) {
  if (code) await t.join(code, name);
  else await t.host(name);
  await t.pickEditorDeck("Rakdos");
  await t.play();
  listen(t);
}
/** dépose des fichiers dans le champ caché de la soundboard */
async function addFiles(t, files) {
  const w = t.window,
    inp = t.$("#sbfile"),
    list = files.map(
      ([name, body, type]) =>
        new w.File([body], name, { type: type || "audio/mpeg" }),
    );
  Object.defineProperty(inp, "files", { value: list, configurable: true });
  inp.dispatchEvent(new w.Event("change"));
  await waitFor(() => t.run("!$('#sbfile').value && mySounds.length") >= 0);
  await new Promise((r) => setTimeout(r, 30));
}
const play = (t, i = 0) => t.$$("#sblist [data-sb]")[i].click();

describe("soundboard", () => {
  test("un son ajouté apparaît dans le panneau et reste après un rechargement", async () => {
    const idb = new Map();
    const t = await open({ editor: DECK, idb });
    await seat(t, null, "Alice");
    t.$("#bsb").click();
    assert.ok(!t.$("#sbp").hidden, "panneau ouvert");
    assert.ok(!t.$("#sbempty").hidden, "liste vide annoncée");
    await addFiles(t, [["Bruh.mp3", "aaaa"]]);
    await waitFor(() => t.$$("#sblist [data-sb]").length === 1);
    assert.equal(t.$("#sblist [data-sb]").textContent, "▶ Bruh");
    assert.ok(t.$("#sbempty").hidden);
    // rechargement : même IndexedDB
    const t2 = await open({ editor: DECK, idb });
    await waitFor(() => t2.run("mySounds.length") === 1, { msg: "sons relus" });
    assert.equal(t2.run("mySounds[0].name"), "Bruh");
    assert.match(t2.run("SND.get(mySounds[0].k)"), /^data:audio\/mpeg;base64,/);
  });

  test("un fichier trop lourd est refusé, avec un message", async () => {
    const t = await open({ editor: DECK, idb: new Map() });
    await seat(t, null, "Alice");
    await addFiles(t, [
      ["Long.mp3", "x".repeat(600 * 1024)],
      ["Court.mp3", "y"],
    ]);
    await waitFor(() => t.run("mySounds.length") === 1);
    assert.equal(t.run("mySounds[0].name"), "Court");
    assert.match(t.toast(), /trop lourd.*Long\.mp3/);
  });

  test("renommer et retirer un son", async () => {
    const t = await open({ editor: DECK, idb: new Map() });
    await seat(t, null, "Alice");
    t.$("#bsb").click();
    await addFiles(t, [
      ["a.mp3", "1"],
      ["b.mp3", "2"],
    ]);
    await waitFor(() => t.$$("#sblist [data-sb]").length === 2);
    t.$("#sblist [data-sbren]").click();
    t.$("#ask input").value = "Victoire";
    t.$("#askok").click();
    await waitFor(() => /Victoire/.test(t.$("#sblist").textContent));
    assert.ok(!t.$("#sbp").hidden, "le panneau reste ouvert");
    t.$$("#sblist [data-sbdel]")[1].click();
    assert.deepEqual(
      t.$$("#sblist [data-sb]").map((b) => b.textContent),
      ["▶ Victoire"],
    );
  });

  test("un son joué est entendu par toute la table, et ses données ne voyagent qu'une fois", async () => {
    const hub = makeHub();
    const host = await open({ hub, editor: DECK, idb: new Map() });
    await seat(host, null, "Alice");
    const code = host.run("code");
    const bob = await open({ hub, editor: DECK, idb: new Map() });
    await seat(bob, code, "Bob");
    const cid = await open({ hub, editor: DECK, idb: new Map() });
    await seat(cid, code, "Cid");
    await waitFor(() => host.run("S.order.length") === 3);
    // messages envoyés par l'hôte à chaque invité
    host.run(
      "window.sent = []; conns.forEach((c) => { const s = c.send.bind(c); c.send = (m) => { if (/^sb/.test(m.t)) window.sent.push(m.t); s(m); }; })",
    );
    bob.$("#bsb").click();
    await addFiles(bob, [["Tada.ogg", "tada", "audio/ogg"]]);
    await waitFor(() => bob.$$("#sblist [data-sb]").length === 1);
    play(bob);
    for (const t of [bob, host, cid])
      await waitFor(() => t.run("window.heard.length") === 1, {
        msg: "son entendu",
      });
    assert.match(cid.run("window.heard[0]"), /^data:audio\/ogg;base64,/);
    // bulle avec le joueur et le nom du son
    assert.match(cid.$("#sbfx").textContent, /Bob : Tada/);
    assert.match(host.$("#sbfx").textContent, /Bob : Tada/);
    // second passage (après l'intervalle minimal) : l'ordre seulement
    await new Promise((r) => setTimeout(r, 750));
    play(bob);
    await waitFor(() => cid.run("window.heard.length") === 2, {
      msg: "deuxième écoute",
    });
    assert.deepEqual(host.run("window.sent"), ["sbd", "sb", "sb"]);
    // l'hôte joue à son tour un son
    await addFiles(host, [["Gong.wav", "gong", "audio/wav"]]);
    host.$("#bsb").click();
    await waitFor(() => host.$$("#sblist [data-sb]").length === 1);
    play(host);
    await waitFor(() => bob.run("window.heard.length") === 3);
    assert.match(bob.run("window.heard[2]"), /^data:audio\/wav;base64,/);
  });

  test("on ne peut pas mitrailler : un seul son par joueur dans l'intervalle minimal", async () => {
    const hub = makeHub();
    const host = await open({ hub, editor: DECK, idb: new Map() });
    await seat(host, null, "Alice");
    const bob = await open({ hub, editor: DECK, idb: new Map() });
    await seat(bob, host.run("code"), "Bob");
    await waitFor(() => host.run("S.order.length") === 2);
    await addFiles(bob, [["Tada.mp3", "tada"]]);
    bob.$("#bsb").click();
    await waitFor(() => bob.$$("#sblist [data-sb]").length === 1);
    play(bob);
    play(bob);
    play(bob);
    await waitFor(() => host.run("window.heard.length") === 1);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(host.run("window.heard.length"), 1);
    assert.equal(bob.run("window.heard.length"), 1);
  });

  test("réglage « Soundboard des autres joueurs » décoché : on n'entend plus que ses propres sons", async () => {
    const hub = makeHub();
    const host = await open({ hub, editor: DECK, idb: new Map() });
    await seat(host, null, "Alice");
    const bob = await open({ hub, editor: DECK, idb: new Map() });
    await seat(bob, host.run("code"), "Bob");
    await waitFor(() => host.run("S.order.length") === 2);
    assert.equal(host.$("#bsbon").checked, true, "coché par défaut");
    host.$("#bsbon").click();
    assert.equal(host.run("store('cmdtable-sb')"), false);
    await addFiles(bob, [["Tada.mp3", "tada"]]);
    bob.$("#bsb").click();
    await waitFor(() => bob.$$("#sblist [data-sb]").length === 1);
    play(bob);
    await waitFor(() => /Bob : Tada/.test(host.$("#sbfx").textContent), {
      msg: "bulle",
    });
    assert.equal(host.run("window.heard.length"), 0);
    await addFiles(host, [["Gong.mp3", "gong"]]);
    host.$("#bsb").click();
    await waitFor(() => host.$$("#sblist [data-sb]").length === 1);
    play(host);
    assert.equal(host.run("window.heard.length"), 1, "son propre entendu");
  });

  test("sons coupés (réglage « Sons ») : rien n'est joué", async () => {
    const t = await open({ editor: DECK, idb: new Map() });
    await seat(t, null, "Alice");
    t.$("#bsound").click();
    await addFiles(t, [["a.mp3", "1"]]);
    t.$("#bsb").click();
    await waitFor(() => t.$$("#sblist [data-sb]").length === 1);
    play(t);
    assert.equal(t.run("window.heard.length"), 0);
    assert.match(t.$("#sbfx").textContent, /Alice : a/);
  });
  test("curseurs de volume : général (réglages) × soundboard (panneau), gardés au rechargement", async () => {
    const idb = new Map();
    const t = await open({ editor: DECK, idb });
    await seat(t, null, "Alice");
    const slide = (sel, v) => {
      const r = t.$(sel);
      r.value = String(v);
      r.dispatchEvent(new t.window.Event("input", { bubbles: true }));
    };
    assert.equal(
      t.$("#bvol").value,
      "100",
      "volume général à 100 % par défaut",
    );
    assert.equal(t.$("#sbvol").value, "100");
    await addFiles(t, [["a.mp3", "1"]]);
    t.$("#bsb").click();
    await waitFor(() => t.$$("#sblist [data-sb]").length === 1);
    play(t);
    assert.equal(t.run("window.audios[0].volume"), 0.8);
    // le son en cours suit les curseurs
    slide("#sbvol", 50);
    assert.equal(t.run("window.audios[0].volume"), 0.4);
    slide("#bvol", 50);
    assert.equal(t.run("window.audios[0].volume"), 0.2);
    assert.equal(t.run("store('cmdtable-vol')"), 0.5);
    assert.equal(t.run("store('cmdtable-sbvol')"), 0.5);
    // volume à zéro : plus rien n'est joué
    slide("#bvol", 0);
    await new Promise((r) => setTimeout(r, 750));
    play(t);
    assert.equal(t.run("window.heard.length"), 1);
    // rechargement : curseurs à leur place
    const t2 = await open({
      editor: DECK,
      idb,
      local: { "cmdtable-vol": 0.3, "cmdtable-sbvol": 0.6 },
    });
    assert.equal(t2.$("#bvol").value, "30");
    assert.equal(t2.$("#sbvol").value, "60");
  });
});
