// Table de jeu : interface (plateau, menus, decks de l'éditeur) et multijoueur.
const { describe, test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { fakeDir } = require("./helpers");
const { openTable, makeHub, editorDeck, waitFor } = require("./table-helpers");

const opened = [];
const open = async (o) => {
  const t = await openTable(o);
  opened.push(t);
  return t;
};
afterEach(() => opened.splice(0).forEach((t) => t.close()));

const JUDITH = "Judith, the Scourge Diva";
const LIB_REF = "lib:Proxys/Rakdos/judith.png";
// 21 cartes : 1 commandant (proxy local), Sol Ring (proxy web), 10 Mountain…
const DECK = editorDeck([
  { name: JUDITH, cmd: true, variant: "Dame Papillon", proxyImg: LIB_REF },
  { name: "Sol Ring", proxyImg: "https://ex.test/sol.png" },
  { name: "Lightning Bolt", variant: "Éclair" },
  { name: "Mountain", qty: 10 },
  { name: "Counterspell" },
  { name: "Fireball" },
  { name: "Relentless Rats", qty: 5 },
  { name: "Vincent Valentine // Galian Beast" },
]);
const TREE = {
  Rakdos: {
    "judith.png": "img",
    "dos.png": "img",
    "anneau.png": "img",
    "tente.png": "img",
  },
};
// dos perso : une image à part (aucune carte du deck ne l'utilise)
const DOS_REF = "lib:Proxys/Rakdos/dos.png";

/** IndexedDB de l'éditeur avec le dossier « Proxys » déjà enregistré. */
function proxyFolder(perm) {
  const idb = new Map();
  return {
    idb,
    setup: (w) => {
      idb.set("roots", ["Proxys"]);
      idb.set("root:Proxys", fakeDir(w, "Proxys", TREE, perm));
    },
  };
}
const cardsNamed = (t, name) =>
  Object.values(t.run("S.cards")).filter((c) => c.name === name);
const myZone = (t, zone) => t.run(`me().zones.${zone}`);
/** clic gauche tel que le voit la table (pointerdown + pointerup) */
function press(t, el) {
  const w = t.window,
    Ev = w.PointerEvent || w.MouseEvent,
    o = { bubbles: true, button: 0, clientX: 5, clientY: 5 };
  el.dispatchEvent(new Ev("pointerdown", o));
  el.dispatchEvent(new Ev("pointerup", o));
}
/** hôte installé avec le deck de test */
async function seated(o = {}) {
  const t = await open({ editor: DECK, ...proxyFolder(), ...o });
  const code = await t.host();
  await t.pickEditorDeck("Rakdos");
  await t.play();
  return { t, code };
}
/** invité qui rejoint la table et s'installe avec le même deck */
async function guestOf(hub, code, o = {}) {
  const g = await open({ hub, editor: DECK, ...proxyFolder(), ...o });
  await g.join(code);
  await g.pickEditorDeck("Rakdos");
  await g.play();
  return g;
}

describe("éditions françaises", () => {
  const FR_DECK = (lang) => ({
    ...editorDeck([
      { name: JUDITH, cmd: true },
      { name: "Lightning Bolt" },
      { name: "Sol Ring", proxyImg: "https://ex.test/sol.png" },
      { name: "Mountain", qty: 10 },
    ]),
    lang,
  });
  /** Scryfall : la recherche « lang:fr » renvoie la version française de Judith */
  const frSearch = (w) => {
    const base = w.fetch;
    w.frQueries = [];
    w.fetch = async (url, o) => {
      const u = new URL(url);
      const q = u.searchParams.get("q") || "";
      if (u.pathname === "/cards/search" && /lang:fr/.test(q)) {
        w.frQueries.push(q);
        const data = [
          /Judith/.test(q) && {
            name: JUDITH,
            lang: "fr",
            printed_name: "Judith, la diva du Fléau",
            image_uris: { normal: "https://fr.test/judith.png" },
          },
          /Sol Ring/.test(q) && {
            name: "Sol Ring",
            lang: "fr",
            printed_name: "Anneau solaire",
            image_uris: { normal: "https://fr.test/sol.png" },
          },
        ].filter(Boolean);
        return {
          ok: data.length > 0,
          status: data.length ? 200 : 404,
          json: async () => (data.length ? { data } : { object: "error" }),
        };
      }
      return base(url, o);
    };
  };
  // o.ui : réglage commun « mtg-lang » (texte brut, comme l'écrit l'éditeur)
  async function load(lang, local, o = {}) {
    const t = await open({
      editor: FR_DECK(lang),
      setup(w) {
        if (o.ui) w.localStorage.setItem("mtg-lang", o.ui);
        frSearch(w);
      },
      local,
      hub: o.hub,
    });
    if (o.join) await t.join(o.join);
    else t.code = await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    return t;
  }
  // image affichée d'une carte sur la table (zone de commandement ou champ de bataille)
  const shownBg = (t, id) =>
    t.$(`.card[data-cid="${id}"]`).style.backgroundImage;
  const toBf = (t, id) =>
    t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });

  test("réglages de l'éditeur en français : la table montre les impressions françaises et leurs noms", async () => {
    const t = await load("fr", {
      // déjà trouvée par l'éditeur : réutilisée sans nouvelle requête
      "mtg-cmdr-fr": {
        "lightning bolt": {
          img: "https://fr.test/foudre.png",
          name: "Foudre",
          v: 2,
        },
      },
    });
    const judith = cardsNamed(t, JUDITH)[0],
      bolt = cardsNamed(t, "Lightning Bolt")[0],
      sol = cardsNamed(t, "Sol Ring")[0];
    // l'image anglaise est gardée, la française à côté : chacun voit sa langue
    assert.match(judith.img, /^https:\/\/img\.test\//);
    assert.equal(judith.fimg, "https://fr.test/judith.png");
    assert.match(shownBg(t, judith.id), /fr\.test\/judith/);
    assert.equal(judith.fn, "Judith, la diva du Fléau");
    assert.equal(bolt.fimg, "https://fr.test/foudre.png");
    assert.equal(bolt.fn, "Foudre");
    assert.equal(
      sol.img,
      "https://ex.test/sol.png",
      "le proxy perso reste prioritaire",
    );
    assert.equal(sol.fimg, "https://fr.test/sol.png", "carte originale en FR");
    await toBf(t, sol.id);
    await t.painted();
    assert.match(shownBg(t, sol.id), /ex\.test\/sol/, "le proxy est montré");
    const qs = t.run("frQueries");
    assert.equal(qs.length, 1, "une seule recherche groupée");
    assert.doesNotMatch(qs[0], /Lightning Bolt/);
    assert.match(
      qs[0],
      /Sol Ring/,
      "un proxy cherche aussi sa carte originale",
    );
    // pas de version française : l'image anglaise reste
    const mountain = cardsNamed(t, "Mountain")[0];
    assert.equal(mountain.fimg, "");
    assert.match(t.run(`faceImg(S.cards["${mountain.id}"])`), /img\.test/);
    // le journal parle de la carte par son nom français
    await t.act({
      type: "move",
      cid: judith.id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /déplace Judith, la diva du Fléau/,
    );
    // mémorisé : un second chargement ne refait pas la recherche
    const saved = t.run('JSON.parse(localStorage["cmdtable-fr"])');
    const t2 = await load("fr", {
      "cmdtable-fr": saved,
      "mtg-cmdr-fr": t.run('JSON.parse(localStorage["mtg-cmdr-fr"])'),
    });
    assert.equal(cardsNamed(t2, JUDITH)[0].fimg, "https://fr.test/judith.png");
    assert.equal(t2.run("frQueries").length, 0);
  });

  test("en anglais : images et noms anglais, et le réglage « Langue des cartes » bascule en direct", async () => {
    const t = await load("en");
    const judith = cardsNamed(t, JUDITH)[0];
    assert.equal(t.$("#blang").value, "en");
    assert.match(shownBg(t, judith.id), /img\.test/);
    assert.doesNotMatch(shownBg(t, judith.id), /fr\.test/);
    // les données françaises sont quand même là, pour les joueurs en français
    assert.equal(judith.fimg, "https://fr.test/judith.png");
    await toBf(t, judith.id);
    assert.match(t.run("S.log[S.log.length - 1].m"), /déplace Judith, the/);
    // passage en français depuis les réglages de la table
    const sel = t.$("#blang");
    sel.value = "fr";
    sel.dispatchEvent(new t.window.Event("change"));
    await t.painted();
    assert.equal(t.run('localStorage["mtg-lang"]'), "fr", "réglage commun");
    assert.match(shownBg(t, judith.id), /fr\.test\/judith/);
    assert.equal(
      t.run(`Core.cardName(S.cards["${judith.id}"])`),
      "Judith, la diva du Fléau",
    );
    // changé dans l'éditeur (autre onglet) : la table suit
    t.run(
      `localStorage["mtg-lang"] = "en", window.dispatchEvent(new StorageEvent("storage", { key: "mtg-lang" }))`,
    );
    await t.painted();
    assert.equal(t.$("#blang").value, "en");
    assert.doesNotMatch(shownBg(t, judith.id), /fr\.test/);
  });

  test("le réglage commun « mtg-lang » l'emporte sur l'ancienne langue de l'éditeur", async () => {
    const t = await load("fr", {}, { ui: "en" });
    assert.equal(t.run("appLang()"), "en");
    assert.doesNotMatch(shownBg(t, cardsNamed(t, JUDITH)[0].id), /fr\.test/);
  });

  test("deux joueurs, deux langues : chacun voit les cartes de l'autre dans la sienne", async () => {
    const hub = makeHub();
    const fr = await load("fr", {}, { hub, ui: "fr" });
    const en = await load("en", {}, { hub, ui: "en", join: fr.code });
    await waitFor(() => Object.keys(fr.run("S.players")).length === 2);
    await en.painted();
    await fr.painted();
    // Judith de l'hôte (français) vue par l'invité (anglais), et inversement
    const hostJ = fr.run(
      `S.players[myId].zones.command.find((id) => S.cards[id].cmd)`,
    );
    const guestJ = en.run(
      `S.players[myId].zones.command.find((id) => S.cards[id].cmd)`,
    );
    assert.match(shownBg(fr, hostJ), /fr\.test/);
    assert.doesNotMatch(shownBg(en, hostJ), /fr\.test/);
    assert.match(shownBg(fr, guestJ), /fr\.test/);
    assert.doesNotMatch(shownBg(en, guestJ), /fr\.test/);
  });

  test("régression : une impression française sans vraie image (« Localized Image Not Available ») n'est pas montrée", async () => {
    const PH = "https://fr.test/placeholder.png";
    const t = await open({
      editor: {
        ...editorDeck([
          { name: JUDITH, cmd: true },
          { name: "Fireball" },
          { name: "Counterspell" },
          { name: "Lightning Bolt" },
          { name: "Mountain", qty: 10 },
        ]),
        lang: "fr",
      },
      local: {
        // anciens caches, d'avant la vérification : leur image peut être un cadre vide
        "cmdtable-fr": { judith: { img: PH, name: "Judith", t: Date.now() } },
        "mtg-cmdr-fr": {
          "lightning bolt": { img: PH, name: "Foudre" },
        },
      },
      setup(w) {
        const base = w.fetch;
        w.frQueries = [];
        const fr = (name, printed, img, status = "highres_scan") => ({
          name,
          lang: "fr",
          printed_name: printed,
          image_status: status,
          image_uris: { normal: img },
        });
        w.fetch = async (url, o) => {
          const u = new URL(url);
          const q = u.searchParams.get("q") || "";
          if (u.pathname === "/cards/search" && /lang:fr/.test(q)) {
            w.frQueries.push(q);
            // recherche groupée : une impression par carte ; unique=prints : toutes
            const prints = u.searchParams.get("unique") === "prints";
            const data = [
              // la plus récente est un cadre vide, une plus ancienne a une vraie image
              /Fireball/.test(q) &&
                fr("Fireball", "Boule de feu", PH, "placeholder"),
              prints &&
                /Fireball/.test(q) &&
                fr("Fireball", "Boule de feu", "https://fr.test/fireball.png"),
              /Counterspell/.test(q) &&
                fr("Counterspell", "Contresort", PH, "placeholder"),
              /Judith/.test(q) &&
                fr(JUDITH, "Judith, la diva du Fléau", "https://fr.test/j.png"),
              /Lightning Bolt/.test(q) &&
                fr("Lightning Bolt", "Foudre", PH, "missing"),
            ].filter(Boolean);
            return {
              ok: true,
              status: 200,
              json: async () => ({ data }),
            };
          }
          return base(url, o);
        };
      },
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    const card = (n) => cardsNamed(t, n)[0];
    assert.equal(card("Fireball").fimg, "https://fr.test/fireball.png");
    assert.equal(card("Fireball").fn, "Boule de feu");
    assert.equal(card("Counterspell").fimg, "", "seulement un cadre vide");
    assert.equal(card("Counterspell").fn, "Contresort", "le nom reste traduit");
    assert.equal(
      card(JUDITH).fimg,
      "https://fr.test/j.png",
      "ancien cache revu",
    );
    assert.equal(card("Lightning Bolt").fimg, "", "ancien cache de l'éditeur");
    assert.equal(card("Lightning Bolt").fn, "Foudre");
    // mémorisé : rien n'est recherché au chargement suivant
    const saved = t.run('JSON.parse(localStorage["cmdtable-fr"])');
    assert.equal(saved.counterspell.name, "Contresort");
  });

  test("Alt sur un proxy en français : la carte originale est l'impression française", async () => {
    const t = await load("fr", {}, { ui: "fr" });
    const sol = cardsNamed(t, "Sol Ring")[0];
    await toBf(t, sol.id);
    await t.painted();
    t.run(
      `hover = document.querySelector('[data-cid="${sol.id}"]'), showPreview(hover)`,
    );
    assert.match(t.$("#preview").style.backgroundImage, /ex\.test\/sol/);
    t.run(
      `document.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true, bubbles: true }))`,
    );
    assert.match(t.$("#preview").style.backgroundImage, /fr\.test\/sol/);
    assert.match(
      t.$("#preview .pinfo").textContent,
      /Carte originale : Anneau solaire/,
    );
    t.run(
      `document.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt", bubbles: true }))`,
    );
  });
});

describe("decks de l'éditeur", () => {
  test("régression : l'édition choisie dans l'éditeur (ou dans une liste collée) est celle affichée en jeu", async () => {
    const t = await open({
      editor: editorDeck([
        { name: JUDITH, cmd: true },
        { name: "Lightning Bolt", set: "2x2", cn: "117" },
        { name: "Counterspell" },
        { name: "Mountain", qty: 10 },
      ]),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    assert.match(cardsNamed(t, "Lightning Bolt")[0].img, /bolt-2x2/);
    assert.match(cardsNamed(t, "Counterspell")[0].img, /counterspell\.jpg/);
    // liste collée (Archidekt, Moxfield) : l'édition et le numéro sont lus
    const e = t.run(
      `parseDeck(${JSON.stringify("1x Lightning Bolt (2X2) 117 [Instant]\n1 Sol Ring (C21) 263 *F*\n1 Counterspell")})`,
    ).entries;
    assert.deepEqual(
      e.map((x) => [x.name, x.set || "", x.cn || ""]),
      [
        ["Lightning Bolt", "2x2", "117"],
        ["Sol Ring", "c21", "263"],
        ["Counterspell", "", ""],
      ],
    );
  });

  test("édition choisie, table en français : la version française de cette édition, sinon son image anglaise", async () => {
    const t = await open({
      editor: editorDeck([
        { name: JUDITH, cmd: true },
        { name: "Lightning Bolt", set: "2x2", cn: "117" },
        { name: "Sol Ring", set: "c21", cn: "263" },
        { name: "Mountain", qty: 10 },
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
          // Sol Ring existe en français dans l'édition C21, Lightning Bolt pas dans 2X2
          if (u.pathname === "/cards/c21/263/fr")
            return res({
              lang: "fr",
              printed_name: "Anneau solaire",
              image_uris: { normal: "https://img.test/sol-c21-fr.jpg" },
            });
          if (/\/fr$/.test(u.pathname)) return res({}, false);
          // la recherche groupée lang:fr trouve une Foudre d'une autre édition
          if (/lang:fr/.test(u.searchParams.get("q") || ""))
            return res({
              data: [
                {
                  name: "Lightning Bolt",
                  lang: "fr",
                  printed_name: "Foudre",
                  image_uris: { normal: "https://img.test/bolt-m10-fr.jpg" },
                },
              ],
            });
          return base(url, o);
        };
      },
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    const bolt = cardsNamed(t, "Lightning Bolt")[0],
      sol = cardsNamed(t, "Sol Ring")[0];
    assert.match(bolt.img, /bolt-2x2/, "pas la Foudre d'une autre édition");
    assert.equal(bolt.fimg, "", "pas la Foudre d'une autre édition");
    assert.equal(bolt.fn, "Foudre", "le nom reste traduit");
    assert.match(sol.fimg, /sol-c21-fr/);
    assert.match(sol.img, /c21/, "l'image anglaise de l'édition est gardée");
    assert.doesNotMatch(sol.img, /-fr/);
    assert.equal(sol.fn, "Anneau solaire");
    assert.match(t.run(`faceImg(S.cards["${sol.id}"])`), /sol-c21-fr/);
  });

  test("la fenêtre de deck s'ouvre à la création de la table et liste les decks de l'éditeur", async () => {
    const t = await open({ editor: DECK });
    await t.host();
    await waitFor(() => t.$('[data-ed="Rakdos"]'));
    assert.match(
      t.$('[data-ed="Rakdos"]').textContent,
      /Rakdos.*21 cartes.*2 proxys/,
    );
  });

  test("une seule liste de decks : la version de l'éditeur remplace l'ancienne copie, les decks importés se retirent", async () => {
    const old = { entries: [{ name: "Sol Ring", qty: 1 }], back: "" };
    const t = await open({
      editor: DECK,
      local: { "cmdtable-decks": { Rakdos: old, "Deck importé": old } },
    });
    await t.host();
    await waitFor(() => t.$('[data-ed="Rakdos"]'));
    // Rakdos n'apparaît qu'une fois, dans sa version de l'éditeur (à jour)
    assert.equal(t.$$('[data-saved="Rakdos"]').length, 0);
    assert.equal(t.$$("#dpick [data-ed], #dpick [data-saved]").length, 2);
    assert.match(t.$('[data-ed="Rakdos"]').textContent, /éditeur/);
    const imp = t.$('[data-saved="Deck importé"]');
    assert.match(imp.textContent, /Deck importé.*1 carte(?!s).*importé/);
    // choisir un deck le met en évidence
    t.$('[data-ed="Rakdos"]').click();
    assert.ok(t.$('[data-ed="Rakdos"]').classList.contains("on"));
    // oublier un deck importé : retiré de la liste et du stockage
    t.$('[data-forget="Deck importé"]').click();
    assert.equal(t.$('[data-saved="Deck importé"]'), null);
    assert.deepEqual(Object.keys(t.run("store('cmdtable-decks')")), ["Rakdos"]);
  });

  test("la liste suit l'éditeur ouvert dans un autre onglet (sans enregistrer)", async () => {
    const t = await open({ editor: DECK });
    await t.host();
    await waitFor(() => t.$('[data-ed="Rakdos"]'));
    // l'éditeur écrit dans localStorage à chaque modification : la table reçoit « storage »
    t.run(`(() => {
      const o = JSON.parse(localStorage.getItem("mtg-cmdr-decks"));
      o.decks.push({ id: "d2", name: "Gruul", groups: [], cards: [{ name: "Sol Ring", qty: 1 }] });
      localStorage.setItem("mtg-cmdr-decks", JSON.stringify(o));
      window.dispatchEvent(new StorageEvent("storage", { key: "mtg-cmdr-decks" }));
    })()`);
    assert.ok(t.$('[data-ed="Gruul"]'));
  });

  test("les images proxy de l'éditeur sont reprises : fichier d'un dossier autorisé et lien web", async () => {
    const { t } = await seated();
    const judith = cardsNamed(t, JUDITH)[0],
      sol = cardsNamed(t, "Sol Ring")[0],
      bolt = cardsNamed(t, "Lightning Bolt")[0];
    assert.match(
      judith.img,
      /^p:/,
      "image locale rangée sous une clé partagée",
    );
    assert.equal(
      t.run(`IMG.get(${JSON.stringify(judith.img)})`),
      "data:image/jpeg;base64,judith.png",
    );
    assert.equal(sol.img, "https://ex.test/sol.png");
    assert.match(
      bolt.img,
      /^https:\/\/img\.test\//,
      "sans proxy : image Scryfall",
    );
    assert.equal(bolt.label, "Éclair", "le nom de variante sert d'étiquette");
    assert.equal(judith.cmd, true);
  });

  test("un dossier de proxys à réautoriser est signalé, et un clic suffit à récupérer les images", async () => {
    const t = await open({
      editor: DECK,
      ...proxyFolder({ state: "prompt", onRequest: "granted" }),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    const btn = t.$('[data-auth="Proxys"]');
    assert.ok(btn, "bouton de réautorisation");
    assert.match(t.$("#dinfo").textContent, /1 indisponible/);
    btn.click();
    await waitFor(() => !t.$('[data-auth="Proxys"]'), { msg: "réautorisé" });
    assert.doesNotMatch(t.$("#dinfo").textContent, /indisponible/);
    await t.play();
    assert.match(cardsNamed(t, JUDITH)[0].img, /^p:/);
  });

  test("un dossier inconnu de ce navigateur peut être choisi, et il est enregistré pour l'éditeur", async () => {
    const idb = new Map();
    const t = await open({
      editor: DECK,
      idb,
      setup: (w) => {
        w.showDirectoryPicker = async () => fakeDir(w, "Proxys", TREE);
      },
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    t.$('[data-addroot="Proxys"]').click();
    await waitFor(() => !t.$('[data-addroot="Proxys"]'), {
      msg: "dossier ajouté",
    });
    assert.deepEqual([...idb.get("roots")], ["Proxys"]);
    assert.ok(idb.get("root:Proxys"));
    await t.play();
    assert.match(cardsNamed(t, JUDITH)[0].img, /^p:/);
  });

  test("sans le dossier, la carte garde l'image Scryfall et son nom de variante", async () => {
    const t = await open({ editor: DECK });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    const judith = cardsNamed(t, JUDITH)[0];
    assert.match(judith.img, /^https:\/\/img\.test\//);
    assert.equal(judith.label, "Dame Papillon");
  });

  test("régression : l'export JSON de l'éditeur garde ses images (champ proxyImg)", async () => {
    const t = await open();
    const json = JSON.stringify({
      name: "X",
      cards: [{ name: "Sol Ring", qty: 2, proxyImg: "https://ex.test/s.png" }],
    });
    const p = t.run(`parseDeck(${JSON.stringify(json)})`);
    assert.equal(p.name, "X");
    assert.deepEqual(p.entries[0], {
      name: "Sol Ring",
      qty: 2,
      variant: "",
      cmd: false,
      comp: false,
      foil: false,
      custom: "https://ex.test/s.png",
      custom2: "",
    });
  });

  test("le foil de l'éditeur et des listes Archidekt (*F*) est repris", async () => {
    const t = await open();
    const json = JSON.stringify({ cards: [{ name: "Sol Ring", foil: true }] });
    assert.equal(
      t.run(`parseDeck(${JSON.stringify(json)})`).entries[0].foil,
      true,
    );
    const txt = "1x Sol Ring (C21) 263 *F* [Ramp]\n1x Mountain (C21) 300";
    const e = t.run(`parseDeck(${JSON.stringify(txt)})`).entries;
    assert.deepEqual(
      e.map((x) => [x.name, x.foil]),
      [
        ["Sol Ring", true],
        ["Mountain", false],
      ],
    );
  });

  test("l'éditeur peut ouvrir la table sur un deck précis (?deck=)", async () => {
    const t = await open({ editor: DECK, query: "?deck=d1" });
    await t.host();
    await waitFor(() => t.$("#dgo") && !t.$("#dgo").disabled, {
      msg: "deck préchargé",
    });
    assert.equal(t.$("#dname").value, "Rakdos");
  });

  test("le bouton ▶ de l'éditeur ouvre la table sur le deck actif", async () => {
    const { openApp } = require("./helpers");
    let url = null;
    const app = await openApp({
      stored: DECK,
      setup: (w) => (w.open = (u) => (url = u)),
    });
    app.$("#playBtn").click();
    await waitFor(() => url, { msg: "ouverture de la table" });
    app.close();
    assert.equal(url, "table-de-jeu-commander.html?deck=d1");
  });

  test("le logo de l'éditeur ramène à l'accueil du site", async () => {
    const { openApp } = require("./helpers");
    const app = await openApp({ stored: DECK });
    const link = app.$("#homeLink");
    app.close();
    assert.equal(link.getAttribute("href"), "index.html");
    assert.ok(link.querySelector("svg.mark"));
  });

  test("cartes foil : reflet sur le plateau et dans l'aperçu", async () => {
    const t = await open({
      editor: editorDeck([
        { name: JUDITH, cmd: true, foil: true },
        { name: "Mountain", qty: 20 },
      ]),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    assert.equal(cardsNamed(t, JUDITH)[0].foil, true);
    assert.equal(cardsNamed(t, "Mountain")[0].foil, false);
    const el = t.$(".pile.command .card");
    assert.ok(el.classList.contains("foil"));
    assert.equal(t.$$("#handbar .card.foil").length, 0);
    t.run("showPreview(document.querySelector('.pile.command .card'))");
    assert.ok(t.$("#preview").classList.contains("foil"));
    t.run("showPreview(document.querySelector('#handbar .card'))");
    assert.ok(!t.$("#preview").classList.contains("foil"));
    // face cachée : pas de reflet qui trahirait la carte
    const j = cardsNamed(t, JUDITH)[0];
    await t.act({
      type: "move",
      cid: j.id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      faceDown: true,
    });
    assert.ok(!t.$(`.bf .card[data-cid="${j.id}"]`).classList.contains("foil"));
  });

  test("un proxy perso d'une carte double face garde le verso Scryfall", async () => {
    const t = await open({
      editor: editorDeck([
        { name: JUDITH, cmd: true },
        {
          name: "Vincent Valentine // Galian Beast",
          proxyImg: "https://ex.test/v.png",
        },
        { name: "Mountain", qty: 20 },
      ]),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    const v = cardsNamed(t, "Vincent Valentine // Galian Beast")[0];
    assert.equal(v.img, "https://ex.test/v.png");
    assert.match(v.img2, /galian/);
    assert.equal(v.pt2, "5/5");
    assert.equal(v.name2, "Galian Beast");
  });

  test("un proxy perso peut aussi remplacer le verso", async () => {
    const t = await open({
      editor: editorDeck([
        { name: JUDITH, cmd: true },
        {
          name: "Vincent Valentine // Galian Beast",
          proxyImg: "https://ex.test/v.png",
          proxyImg2: "https://ex.test/g.png",
        },
        { name: "Mountain", qty: 20 },
      ]),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    const v = cardsNamed(t, "Vincent Valentine // Galian Beast")[0];
    assert.equal(v.img, "https://ex.test/v.png");
    assert.equal(v.img2, "https://ex.test/g.png");
    assert.equal(v.pt2, "5/5");
    const saved = t.run("store('cmdtable-decks')").Rakdos.entries;
    assert.equal(
      saved.find((e) => /Vincent/.test(e.name)).custom2,
      "https://ex.test/g.png",
    );
  });

  test("réglage proxys découpés : les images avec fonds perdus sont repérées à leurs proportions", async () => {
    const t = await open({
      editor: editorDeck([
        { name: JUDITH, cmd: true },
        {
          name: "Vincent Valentine // Galian Beast",
          proxyImg: "https://ex.test/v.png",
        },
        { name: "Mountain", qty: 20 },
      ]),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    // proxy MPC 822 × 1122 (fonds perdus) ; scans Scryfall 488 × 680 ; proxy déjà découpé 744 × 1039
    assert.equal(t.run("isBleed(822, 1122)"), true);
    assert.equal(t.run("isBleed(488, 680)"), false);
    assert.equal(t.run("isBleed(744, 1039)"), false);
    // jsdom ne charge pas les images : on fournit leur verdict
    t.run("BLEED.set('https://ex.test/v.png', true)");
    const v = cardsNamed(t, "Vincent Valentine // Galian Beast")[0],
      m = cardsNamed(t, "Mountain")[0],
      me = t.run("myId");
    t.run(`BLEED.set(${JSON.stringify(m.img)}, false)`);
    t.run(`BLEED.set(${JSON.stringify(v.img2)}, false)`);
    for (const c of [v, m])
      await t.act({
        type: "move",
        cid: c.id,
        to: { pid: me, zone: "battlefield" },
      });
    const el = (c) => t.$(`.bf .card[data-cid="${c.id}"]`);
    assert.ok(el(v).classList.contains("px"));
    assert.ok(!el(m).classList.contains("px"));
    // verso Scryfall : pas de fonds perdus à rogner
    await t.act({ type: "transform", cid: v.id });
    assert.ok(!el(v).classList.contains("px"));
    assert.ok(!t.document.body.classList.contains("trim"));
    t.$("#btrim").click();
    assert.ok(t.document.body.classList.contains("trim"));
    assert.equal(t.$("#btrim").checked, true);
    assert.equal(t.run("store('cmdtable-trim')"), true);
    t.$("#btrim").click();
    assert.ok(!t.document.body.classList.contains("trim"));
    assert.equal(t.run("store('cmdtable-trim')"), null);
  });

  test("double face : jouer l'autre face depuis la main, R pour transformer", async () => {
    const { t } = await seated();
    const v = cardsNamed(t, "Vincent Valentine // Galian Beast")[0],
      me = t.run("myId");
    await t.act({ type: "move", cid: v.id, to: { pid: me, zone: "hand" } });
    t.rightClick(t.$(`#handbar .card[data-cid="${v.id}"]`));
    assert.ok(t.menu().includes("Jouer l'autre face (Galian Beast)"));
    t.clickMenu("Jouer l'autre face");
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    const c = () => t.run(`S.cards[${JSON.stringify(v.id)}]`);
    assert.equal(c().zone, "battlefield");
    assert.equal(c().side, 1);
    const el = () => t.$(`.bf .card[data-cid="${v.id}"]`);
    assert.equal(el().querySelector(".ptb").textContent, "5/5");
    // l'aperçu nomme l'autre face
    t.run(
      `showPreview(document.querySelector('.bf .card[data-cid="${v.id}"]'))`,
    );
    assert.match(
      t.$("#preview .pinfo").textContent,
      /Face avant : Vincent Valentine/,
    );
    // R sur la carte survolée
    t.run(`hover = document.querySelector('.bf .card[data-cid="${v.id}"]')`);
    t.run(
      `document.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true }))`,
    );
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.equal(c().side, 0);
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /transforme Galian Beast en Vincent Valentine/,
    );
  });

  test("une carte double face garde sa seconde face", async () => {
    const { t } = await seated();
    const v = cardsNamed(t, "Vincent Valentine // Galian Beast")[0];
    assert.match(v.img, /vincent/);
    assert.match(v.img2, /galian/);
  });
});

describe("équipements, vaisseaux, * et actions groupées", () => {
  const RULES = editorDeck([
    { name: JUDITH, cmd: true },
    { name: "Bonesplitter" },
    { name: "Atmospheric Greenhouse" },
    { name: "Smuggler's Copter" },
    { name: "Lord of Extinction" },
    { name: "Chandra, Torch of Defiance" },
    { name: "Mountain", qty: 20 },
  ]);
  async function rules() {
    const t = await open({ editor: RULES });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    const me = t.run("myId");
    const put = async (name, x) => {
      const c = cardsNamed(t, name)[0];
      await t.act({
        type: "move",
        cid: c.id,
        to: { pid: me, zone: "battlefield" },
        x: x,
        y: 40,
      });
      return c.id;
    };
    const el = (id) => t.$(`.bf .card[data-cid="${id}"]`);
    return { t, me, put, el };
  }

  test("« Finir la partie » est loin de « Tour suivant », à côté de « Quitter »", async () => {
    const t = await open();
    assert.notEqual(t.$("#bturn").nextElementSibling.id, "bend");
    assert.equal(t.$("#bend").nextElementSibling.id, "bleave");
  });

  test("les données Scryfall utiles sont reprises : bonus d'équipement, station, *, valeur de mana", async () => {
    const { t } = await rules();
    const f = (n) => cardsNamed(t, n)[0];
    assert.equal(f("Bonesplitter").eqb, "+2/+0");
    assert.equal(f("Atmospheric Greenhouse").st, 8);
    assert.equal(f("Atmospheric Greenhouse").mv, 5);
    assert.match(
      f("Lord of Extinction").stx,
      /equal to the number of cards in all graveyards/,
    );
    assert.equal(f("Smuggler's Copter").st, 0);
  });

  test("équiper depuis le menu : clic sur la créature, bonus affiché et détaillé", async () => {
    const { t, put, el } = await rules();
    const j = await put(JUDITH, 20),
      b = await put("Bonesplitter", 60);
    t.rightClick(el(b));
    t.clickMenu("Équiper une créature…");
    assert.ok(t.$("body").classList.contains("picking"));
    press(t, el(j));
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.ok(!t.$("body").classList.contains("picking"));
    assert.equal(t.run(`S.cards["${b}"].att`), j);
    assert.equal(el(j).querySelector(".ptb").textContent, "4/2");
    t.run(`showPreview(document.querySelector('.bf .card[data-cid="${j}"]'))`);
    assert.match(
      t.$("#preview .pmods").textContent,
      /Équipement Bonesplitter\s*\+2\/\+0/,
    );
    t.rightClick(el(b));
    t.clickMenu("Détacher de");
    await t.painted();
    assert.equal(el(j).querySelector(".ptb").textContent, "2/2");
  });

  test("glisser une carte sur sa bibliothèque la remet dessus ; avec Maj, on choisit", async () => {
    const { t, put, el } = await rules();
    const me = t.run("myId"),
      w = t.window,
      Ev = w.PointerEvent || w.MouseEvent;
    t.run(
      `document.elementFromPoint = () => document.querySelector('.board.me .pile.library')`,
    );
    const dragTo = (cid, shift) => {
      el(cid).dispatchEvent(
        new Ev("pointerdown", {
          bubbles: true,
          button: 0,
          clientX: 5,
          clientY: 5,
        }),
      );
      w.document.dispatchEvent(
        new Ev("pointermove", { bubbles: true, clientX: 60, clientY: 60 }),
      );
      w.document.dispatchEvent(
        new Ev("pointerup", {
          bubbles: true,
          clientX: 60,
          clientY: 60,
          shiftKey: !!shift,
        }),
      );
    };
    const a = await put(JUDITH, 20);
    dragTo(a);
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.equal(t.run("me().zones.library[0]"), a, "sur le dessus, sans menu");
    assert.notEqual(t.$("#menu").style.display, "block");
    const b = await put("Bonesplitter", 60);
    dragTo(b, true);
    await t.painted();
    assert.ok(t.menu().includes("Dessous"), "Maj : le menu s'ouvre");
    t.clickMenu("Dessous");
    await new Promise((r) => setTimeout(r, 15));
    const lib = t.run("me().zones.library");
    assert.equal(lib[lib.length - 1], b);
    assert.equal(t.run(`S.cards["${b}"].ctrl`), me);
  });

  test("glisser une carte de la main sur son champ de bataille la range : terrains en bas, le reste en haut ; Maj : à l'endroit exact", async () => {
    const { t } = await seated();
    const me = t.run("myId"),
      w = t.window,
      Ev = w.PointerEvent || w.MouseEvent;
    t.run(
      `document.elementFromPoint = () => document.querySelector('.board.me .bf')`,
    );
    const inHand = (name) =>
      t.run(
        `me().zones.library.concat(me().zones.hand).map((id) => S.cards[id]).find((c) => c.name === ${JSON.stringify(name)}).id`,
      );
    const drop = async (cid, x, y, shift) => {
      await t.act({ type: "move", cid, to: { pid: me, zone: "hand" } });
      t.$(".board.me .bf").getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        right: 1000,
        bottom: 500,
        width: 1000,
        height: 500,
      });
      t.$(`#handbar .card[data-cid="${cid}"]`).dispatchEvent(
        new Ev("pointerdown", {
          bubbles: true,
          button: 0,
          clientX: 5,
          clientY: 5,
        }),
      );
      w.document.dispatchEvent(
        new Ev("pointermove", { bubbles: true, clientX: x, clientY: y }),
      );
      w.document.dispatchEvent(
        new Ev("pointerup", {
          bubbles: true,
          clientX: x,
          clientY: y,
          shiftKey: !!shift,
        }),
      );
      await new Promise((r) => setTimeout(r, 15));
      return t.run(`S.cards["${cid}"]`);
    };
    // lâchés tout en haut ou tout en bas : rangés quand même
    const land = await drop(inHand("Mountain"), 500, 20);
    assert.equal(land.zone, "battlefield");
    assert.ok(land.y >= 42, "terrain en bas : y = " + land.y);
    const spell = await drop(inHand("Sol Ring"), 500, 480);
    assert.ok(spell.y < 42, "le reste en haut : y = " + spell.y);
    // Maj : à l'endroit exact
    const free = await drop(inHand("Lightning Bolt"), 300, 250, true);
    assert.ok(free.y > 20 && free.y < 60 && free.x > 20, JSON.stringify(free));
  });

  test("carte double face « sort // terrain » : rangée en haut par son recto, en bas par son verso", async () => {
    const { t } = await seated();
    t.run(
      `window.mdfc = { tl: "Instant // Land", name: "Valakut Awakening // Valakut Stoneforge" }`,
    );
    assert.equal(t.run("isLand(mdfc, 0)"), false);
    assert.equal(t.run("isLand(mdfc, 1)"), true);
    assert.ok(t.run("freeSpot(mdfc, null, 0).y") < 42);
    assert.ok(t.run("freeSpot(mdfc, null, 1).y") >= 42);
  });

  test("glisser un équipement sur une créature l'équipe", async () => {
    const { t, put, el } = await rules();
    const j = await put(JUDITH, 20),
      b = await put("Bonesplitter", 60);
    t.run(
      `document.elementsFromPoint = () => [document.querySelector('.bf .card[data-cid="${j}"]')]`,
    );
    const w = t.window,
      Ev = w.PointerEvent || w.MouseEvent;
    t.run(
      `document.elementFromPoint = () => document.querySelector('.bf[data-bf="${t.run("myId")}"]')`,
    );
    el(b).dispatchEvent(
      new Ev("pointerdown", {
        bubbles: true,
        button: 0,
        clientX: 5,
        clientY: 5,
      }),
    );
    w.document.dispatchEvent(
      new Ev("pointermove", { bubbles: true, clientX: 60, clientY: 60 }),
    );
    w.document.dispatchEvent(
      new Ev("pointerup", { bubbles: true, clientX: 60, clientY: 60 }),
    );
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.equal(t.run(`S.cards["${b}"].att`), j);
  });

  test("régression : équiper affiche le nom de proxy (variante) plutôt que le nom de la vraie carte", async () => {
    const t = await open({
      editor: editorDeck([
        {
          name: JUDITH,
          cmd: true,
          variant: "Dame Papillon",
          proxyImg: "https://ex.test/judith.png",
        },
        {
          name: "Bonesplitter",
          variant: "Fendoir",
          proxyImg: "https://ex.test/bone.png",
        },
        { name: "Mountain", qty: 20 },
      ]),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    const me = t.run("myId");
    const id = (n) => cardsNamed(t, n)[0].id;
    for (const [n, x] of [
      [JUDITH, 20],
      ["Bonesplitter", 50],
    ])
      await t.act({
        type: "move",
        cid: id(n),
        to: { pid: me, zone: "battlefield" },
        x,
        y: 40,
      });
    await t.act({ type: "attach", cid: id("Bonesplitter"), to: id(JUDITH) });
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /équipe Fendoir sur Dame Papillon\./,
    );
    t.run(
      `showPreview(document.querySelector('.bf .card[data-cid="${id(JUDITH)}"]'))`,
    );
    assert.match(t.$("#preview .pmods").textContent, /Équipement Fendoir/);
    t.run(
      `showPreview(document.querySelector('.bf .card[data-cid="${id("Bonesplitter")}"]'))`,
    );
    assert.match(
      t.$("#preview .pmods").textContent,
      /Attachée à\s*Dame Papillon/,
    );
    await t.act({ type: "attach", cid: id("Bonesplitter"), to: null });
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /détache Fendoir de Dame Papillon\./,
    );
    // tout le journal parle des cartes par leur nom de proxy
    await t.act({ type: "reveal", cids: [id("Bonesplitter")] });
    await t.act({
      type: "move",
      cid: id("Bonesplitter"),
      to: { pid: me, zone: "graveyard" },
    });
    const log = t.run("S.log.map((l) => l.m).join('\\n')");
    assert.match(log, /déplace Dame Papillon : zone de commandement/);
    assert.match(log, /révèle Fendoir/);
    assert.match(log, /Fendoir : champ de bataille → cimetière/);
    assert.doesNotMatch(log, /Bonesplitter|Judith/);
    // une carte sans nom de proxy garde son vrai nom
    const m = cardsNamed(t, "Mountain")[0].id;
    await t.act({
      type: "move",
      cid: m,
      to: { pid: me, zone: "battlefield" },
      x: 70,
      y: 40,
    });
    assert.match(t.run("S.log[S.log.length - 1].m"), /Mountain/);
  });

  test("régression : l'aperçu d'une carte du champ de bataille survit à l'action d'un autre joueur", async () => {
    const { t, put } = await rules();
    const j = await put(JUDITH, 20);
    t.run(`(() => {
      const el = document.querySelector('.bf .card[data-cid="${j}"]');
      hover = el;
      showPreview(el);
      // la souris est toujours sur la carte (jsdom ne calcule ni :hover ni les positions)
      document.elementFromPoint = () =>
        document.querySelector('.bf .card[data-cid="${j}"]');
    })()`);
    assert.equal(t.$("#preview").style.display, "block");
    // un autre joueur agit : la table est reconstruite sans que la souris bouge
    t.run(`act({ type: "life", pid: myId, d: -1 })`);
    await t.painted();
    assert.equal(t.$("#preview").style.display, "block", "aperçu fermé");
    assert.equal(t.run("hover.isConnected && hover.dataset.cid"), j);
  });

  test("régression : l'aperçu d'une carte de la main survit à un nouveau rendu de la table", async () => {
    const { t } = await rules();
    const id = t.run(`(() => {
      const el = document.querySelector("#handbar .card[data-cid]");
      handLift = el.dataset.cid;
      el.classList.add("lift");
      hover = el;
      showPreview(el);
      return el.dataset.cid;
    })()`);
    assert.equal(t.$("#preview").style.display, "block");
    // une action quelconque reconstruit la main (ici : un autre joueur change ses PV)
    t.run(`act({ type: "life", pid: myId, d: -1 })`);
    await t.painted();
    assert.equal(t.$("#preview").style.display, "block", "aperçu fermé");
    assert.equal(t.run("hover.isConnected && hover.dataset.cid"), id);
  });

  test("régression : le fantôme d'une carte engagée suit la souris (déplacement non tourné avec la carte)", async () => {
    const { t, put, el } = await rules();
    const j = await put(JUDITH, 20);
    t.run(`act({ type: "tap", cids: ["${j}"] })`);
    t.run(`document.elementFromPoint = () => null`);
    await t.painted();
    const w = t.window,
      Ev = w.PointerEvent || w.MouseEvent;
    el(j).dispatchEvent(
      new Ev("pointerdown", {
        bubbles: true,
        button: 0,
        clientX: 5,
        clientY: 5,
      }),
    );
    w.document.dispatchEvent(
      new Ev("pointermove", { bubbles: true, clientX: 300, clientY: 120 }),
    );
    const g = t.$(".ghost");
    assert.ok(g.classList.contains("tapped"));
    // `transform` s'applique après `rotate` : le décalage serait tourné de 90°
    assert.doesNotMatch(g.style.transform || "", /translate/);
    assert.match(g.style.translate, /px/);
    w.document.dispatchEvent(
      new Ev("pointerup", { bubbles: true, clientX: 300, clientY: 120 }),
    );
  });

  test("planeswalker : loyauté posée à l'arrivée, écusson sur la carte, menu et touches + / −", async () => {
    const { t, put, el } = await rules();
    const c = await put("Chandra, Torch of Defiance", 30);
    const ctr = (k) => t.run(`S.cards["${c}"].counters["${k}"]`),
      loy = () => ctr("loyauté");
    assert.equal(loy(), 4);
    await t.painted();
    assert.equal(el(c).querySelector(".ctrs span.loy").textContent, "4");
    // menu : loyauté d'abord, avec les touches + / − ; pas de +1/+1 sur ces touches
    t.rightClick(el(c));
    const m = t.menu();
    assert.ok(m.includes("Loyauté +1 (4)"), m.join(" | "));
    assert.ok(m.indexOf("Loyauté +1 (4)") < m.indexOf("+1/+1 : ajouter"));
    t.clickMenu("Loyauté : activer une capacité…");
    t.$("#ask input").value = "−3";
    t.$("#askok").click();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(loy(), 1);
    // touches + et − sur le planeswalker survolé
    const key = (k) => {
      t.run(`hover = document.querySelector('.bf .card[data-cid="${c}"]')`);
      t.run(
        `document.dispatchEvent(new KeyboardEvent("keydown", { key: "${k}", bubbles: true }))`,
      );
    };
    key("+");
    key("+");
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(loy(), 3);
    key("-");
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(loy(), 2);
    assert.equal(ctr("+1/+1"), undefined);
    assert.equal(ctr("-1/-1"), undefined);
  });

  test("un vaisseau n'est pas une créature avant son seuil : pastille grisée, puis normale", async () => {
    const { t, put, el } = await rules();
    const g = await put("Atmospheric Greenhouse", 30);
    const badge = () => el(g).querySelector(".ptb");
    assert.ok(badge().classList.contains("off"));
    t.rightClick(el(g));
    assert.ok(t.menu().includes("Stationner avec une créature…"));
    t.clickMenu("Ajouter des marqueurs charge…");
    t.$("#ask input").value = "8";
    t.$("#askok").click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.ok(!badge().classList.contains("off"));
    assert.match(el(g).querySelector(".ctrs").textContent, /charge ×8\/8/);
  });

  test("véhicule : piloter le rend créature jusqu'à la fin du tour", async () => {
    const { t, put, el } = await rules();
    const c = await put("Smuggler's Copter", 30);
    assert.ok(el(c).querySelector(".ptb").classList.contains("off"));
    t.rightClick(el(c));
    t.clickMenu("Piloter");
    await t.painted();
    assert.ok(!el(c).querySelector(".ptb").classList.contains("off"));
  });

  test("créature */* : on fixe la valeur, la phrase de la carte est rappelée", async () => {
    const { t, put, el } = await rules();
    const l = await put("Lord of Extinction", 30);
    assert.equal(el(l).querySelector(".ptb").textContent, "*/*");
    assert.ok(el(l).querySelector(".ptb").classList.contains("star"));
    t.rightClick(el(l));
    t.clickMenu("Valeur de *");
    assert.match(t.$("#ask").textContent, /all graveyards/);
    t.$("#askp").value = "6";
    t.$("#askt").value = "6";
    t.$("#askok").click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.equal(el(l).querySelector(".ptb").textContent, "6/6");
    assert.ok(!el(l).querySelector(".ptb").classList.contains("star"));
  });

  test("la dévotion de chaque couleur s'affiche dans l'en-tête du joueur, tirée du coût de mana Scryfall", async () => {
    const { t, put } = await rules();
    const dev = () => t.$(`[data-dev="${t.run("myId")}"]`);
    assert.equal(dev(), null, "rien sur le champ : pas de dévotion");
    assert.equal(cardsNamed(t, JUDITH)[0].mc, "{1}{B}{R}");
    await put(JUDITH, 20);
    assert.equal(
      [...dev().querySelectorAll(".dv")]
        .map((e) => e.dataset.c + e.textContent)
        .join(" "),
      "B1 R1",
    );
    assert.match(dev().title, /au noir 1, au rouge 1/);
    // une carte sans symbole coloré ne change rien
    await put("Bonesplitter", 40);
    assert.match(dev().textContent, /^11$/);
  });

  test("clic droit → un artefact devient une créature, puis redevient normal ; une créature peut cesser d'en être une", async () => {
    const { t, put, el } = await rules();
    const b = await put("Bonesplitter", 50),
      j = await put(JUDITH, 20);
    assert.equal(
      el(b).querySelector(".ptb"),
      null,
      "pas de force sur un artefact",
    );
    t.rightClick(el(b));
    assert.ok(
      !t.menu().includes("Ne plus être une créature (ex. dieu de Theros)"),
    );
    t.clickMenu("Devenir une créature…");
    t.$("#askp").value = "3";
    t.$("#askt").value = "3";
    t.$("#askok").click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.equal(el(b).querySelector(".ptb").textContent, "3/3");
    assert.equal(t.run(`Core.isCreature(S.cards["${b}"])`), true);
    t.run(`showPreview(document.querySelector('.bf .card[data-cid="${b}"]'))`);
    assert.match(t.$("#preview .pmods").textContent, /Devenue une créature/);
    t.rightClick(el(b));
    assert.ok(!t.menu().includes("Devenir une créature…"));
    t.clickMenu("Ne plus être une créature");
    await t.painted();
    assert.equal(el(b).querySelector(".ptb"), null);
    // une créature (ex. un dieu de Theros sous sa dévotion) cesse d'en être une
    t.rightClick(el(j));
    t.clickMenu("Ne plus être une créature (ex. dieu de Theros)");
    await t.painted();
    assert.ok(el(j).querySelector(".ptb").classList.contains("off"));
    t.rightClick(el(j));
    t.clickMenu("Redevenir une créature");
    await t.painted();
    assert.ok(!el(j).querySelector(".ptb").classList.contains("off"));
  });

  test("clic droit → fixer la force / endurance d'une créature à une valeur absolue", async () => {
    const { t, put, el } = await rules();
    const j = await put(JUDITH, 30);
    const badge = () => el(j).querySelector(".ptb");
    const imp = badge().textContent;
    t.rightClick(el(j));
    t.clickMenu("Fixer la force / endurance…");
    assert.match(t.$("#ask").textContent, /remplace la valeur imprimée/);
    // pré-rempli avec la valeur imprimée
    assert.equal(t.$("#askp").value + "/" + t.$("#askt").value, imp);
    t.$("#askp").value = "0";
    t.$("#askt").value = "1";
    t.$("#askok").click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.equal(badge().textContent, "0/1");
    assert.equal(badge().className, "ptb fix", "doré : valeur modifiée");
    t.run(`showPreview(document.querySelector('.bf .card[data-cid="${j}"]'))`);
    assert.match(t.$("#preview .pmods").textContent, /Fixée\s*0\/1/);
    assert.match(t.$("#preview .pmods").textContent, /Imprimée\s*\d+\/\d+/);
    // marqueur en plus, puis retour à l'imprimée
    t.rightClick(el(j));
    t.clickMenu("+1/+1 : ajouter");
    await t.painted();
    assert.equal(badge().textContent, "1/2");
    t.rightClick(el(j));
    t.clickMenu("Rendre la force / endurance imprimée");
    await t.painted();
    t.rightClick(el(j));
    assert.ok(!t.menu().includes("Rendre la force / endurance imprimée"));
    t.run("closeMenu()");
    const [p, tt] = imp.split("/").map(Number);
    assert.equal(badge().textContent, p + 1 + "/" + (tt + 1));
  });

  test("clic droit sur le champ de bataille : +1/+1 à toutes mes créatures d'un coup", async () => {
    const { t, me, put, el } = await rules();
    const j = await put(JUDITH, 10),
      l = await put("Lord of Extinction", 30);
    await put("Bonesplitter", 50);
    await put("Smuggler's Copter", 70);
    t.rightClick(t.$(`.bf[data-bf="${me}"]`));
    t.clickMenu("Toutes mes créatures…");
    assert.ok(t.$("#menu").textContent.includes("mes créatures (2)"));
    t.clickMenu("+1/+1 : ajouter");
    await t.painted();
    assert.equal(t.run(`S.cards["${j}"].counters["+1/+1"]`), 1);
    assert.equal(t.run(`S.cards["${l}"].counters["+1/+1"]`), 1);
    assert.match(t.run("S.log[S.log.length - 1].m"), /à chacune de/);
    // la sélection donne le même menu
    t.run(`sel.add("${j}"); sel.add("${l}")`);
    t.rightClick(el(j));
    t.clickMenu("-1/-1 jusqu'à la fin du tour");
    await t.painted();
    assert.equal(el(j).querySelector(".ptb").textContent, "2/2");
  });

  test("clic droit sur le champ de bataille : modifier seulement les jetons, ou seulement les créatures non-jetons", async () => {
    const { t, me, put } = await rules();
    const j = await put(JUDITH, 10);
    for (const k of [1, 2])
      await t.act({
        type: "token",
        pid: me,
        card: {
          id: "gob" + k,
          name: "Goblin",
          tl: "Token Creature — Goblin",
          pt: "1/1",
          x: 40 + k * 10,
          y: 10,
        },
      });
    // un jeton qui n'est pas une créature (Trésor) n'est jamais compté
    await t.act({
      type: "token",
      pid: me,
      card: {
        id: "tre",
        name: "Treasure",
        tl: "Token Artifact — Treasure",
        x: 80,
        y: 10,
      },
    });
    const ctr = (id) =>
      t.run(`(S.cards["${id}"].counters || {})["+1/+1"] || 0`);
    t.rightClick(t.$(`.bf[data-bf="${me}"]`));
    t.clickMenu("Mes jetons…");
    assert.ok(t.$("#menu").textContent.includes("mes jetons (2)"));
    t.clickMenu("+1/+1 : ajouter");
    await t.painted();
    assert.deepEqual([ctr("gob1"), ctr("gob2"), ctr(j)], [1, 1, 0]);
    t.rightClick(t.$(`.bf[data-bf="${me}"]`));
    t.clickMenu("Mes créatures non-jetons…");
    assert.ok(
      t.$("#menu").textContent.includes("mes créatures non-jetons (1)"),
    );
    t.clickMenu("+1/+1 : ajouter");
    await t.painted();
    assert.deepEqual([ctr("gob1"), ctr("gob2"), ctr(j)], [1, 1, 1]);
    // les mêmes choix pour toute la table
    t.rightClick(t.$(`.bf[data-bf="${me}"]`));
    const items = t.menu();
    for (const it of [
      "Toutes les créatures…",
      "Tous les jetons…",
      "Toutes les créatures non-jetons…",
    ])
      assert.ok(items.includes(it), it);
    t.clickMenu("Tous les jetons…");
    assert.ok(t.$("#menu").textContent.includes("tous les jetons (2)"));
  });

  test("découvrir : les cartes exilées sont montrées, la carte trouvée va en main", async () => {
    const { t } = await rules();
    const lib = () => t.run("me().zones.library");
    const before = lib();
    t.run("discover(6)");
    assert.match(t.$("#modal h2").textContent, /Découvrir 6/);
    const shown = t.$$("#modal .disc .cell").length;
    assert.ok(shown >= 1);
    const hitBtn = t.$("#dischand");
    if (hitBtn) hitBtn.click();
    else t.$("#discok").click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.match(t.run("S.log[S.log.length - 1].m"), /découvre 6/);
    assert.equal(lib().length, before.length - (hitBtn ? 1 : 0));
    if (hitBtn) assert.ok(t.run("me().zones.hand").includes(before[shown - 1]));
  });

  test("le cumul des PV remplace les petits nombres flottants, le journal n'a qu'une ligne", async () => {
    const { t, me } = await rules();
    const n = t.run("S.log.length");
    for (let i = 0; i < 4; i++) await t.act({ type: "life", pid: me, d: -1 });
    assert.equal(t.$$(".float").length, 0, "plus de « -1 » flottants");
    const b = t.$(`[data-lbuf="${me}"]`);
    assert.equal(b.textContent, "-4");
    // un éclat flottant au-dessus des PV, pas une case dans l'en-tête du joueur
    assert.ok(b.classList.contains("lfloat"));
    assert.equal(b.parentNode, t.$("body"));
    assert.equal(t.$(".bhead [data-lbuf]"), null);
    assert.equal(t.$$("[data-lbuf]").length, 1, "un seul éclat, mis à jour");
    assert.equal(t.run("S.log.length"), n + 1);
    assert.match(t.$("#log").lastChild.textContent, /: -4 PV \(36\)/);
    // il s'efface en fondu, puis disparaît
    t.run("lifeBuf[myId].t -= 3200; render()");
    await t.painted();
    assert.ok(t.$(`[data-lbuf="${me}"]`).classList.contains("fade"));
    t.run("lifeBuf[myId].t -= 1000; render()");
    await t.painted();
    assert.equal(t.$(`[data-lbuf="${me}"]`), null);
  });

  test("main : la carte soulevée suit la souris sans va-et-vient", async () => {
    const { t } = await rules();
    const hb = t.$("#handbar"),
      cards = t.$$("#handbar .card[data-cid]");
    assert.ok(cards.length >= 3);
    hb.getBoundingClientRect = () => ({
      left: 0,
      right: 1000,
      top: 500,
      bottom: 640,
      width: 1000,
      height: 140,
    });
    // cartes au repos de 100 px, qui se chevauchent de 40 px
    cards.forEach((el, i) => {
      Object.defineProperty(el, "offsetLeft", { value: 100 + i * 60 });
      Object.defineProperty(el, "offsetWidth", { value: 100 });
    });
    const lifted = () => t.$$("#handbar .card.lift").map((e) => e.dataset.cid);
    t.run("handHover(130, 600)");
    assert.deepEqual(lifted(), [cards[0].dataset.cid]);
    // zone de chevauchement : la carte de dessus (la suivante) l'emporte
    t.run("handHover(175, 600)");
    assert.deepEqual(lifted(), [cards[1].dataset.cid]);
    // au-dessus de la main, sur la carte soulevée : toujours la même carte
    t.run(
      `handHover(180, 460, document.querySelector('#handbar .card[data-cid="${cards[1].dataset.cid}"]'))`,
    );
    assert.deepEqual(lifted(), [cards[1].dataset.cid]);
    // hors de la main : plus rien
    t.run("handHover(1200, 600)");
    assert.deepEqual(lifted(), []);
  });

  test("régression : le bas du plateau, juste au-dessus de la main, ne soulève pas les cartes de la main", async () => {
    const { t } = await rules();
    const hb = t.$("#handbar"),
      cards = t.$$("#handbar .card[data-cid]");
    hb.getBoundingClientRect = () => ({
      left: 0,
      right: 1000,
      top: 500,
      bottom: 640,
      width: 1000,
      height: 140,
    });
    cards.forEach((el, i) => {
      Object.defineProperty(el, "offsetLeft", { value: 100 + i * 60 });
      Object.defineProperty(el, "offsetWidth", { value: 100 });
    });
    const lifted = () => t.$$("#handbar .card.lift").map((e) => e.dataset.cid);
    const bf = "document.querySelector('.board.me .bf')";
    // la souris arrive du plateau, 40 px au-dessus de la main : rien ne se soulève
    t.run(`handHover(130, 460, ${bf})`);
    assert.deepEqual(lifted(), []);
    // carte soulevée, puis la souris remonte sur le plateau : la carte redescend
    t.run("handHover(130, 600, document.querySelector('#handbar'))");
    assert.deepEqual(lifted(), [cards[0].dataset.cid]);
    t.run(`handHover(130, 470, ${bf})`);
    assert.deepEqual(lifted(), []);
  });

  test("régression : aucune règle :hover ne redresse une carte de la main (elle échappait à la souris et vibrait)", async () => {
    const css = require("fs").readFileSync(
      require("path").join(__dirname, "..", "table", "table.css"),
      "utf8",
    );
    // la carte au repos est inclinée (éventail) : la redresser au survol la retire de
    // sous la souris au bord de la main, puis elle revient, et ainsi de suite
    const bad = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(
      ([, sel, body]) =>
        /#handbar[^,]*\.card[^,]*:hover/.test(sel) && /transform/.test(body),
    );
    assert.deepEqual(
      bad.map(([, sel]) => sel.trim()),
      [],
    );
  });

  test("régression : au bord de la main, la partie inclinée d'une carte n'ouvre pas l'aperçu sans la soulever", async () => {
    const { t } = await rules();
    const hb = t.$("#handbar"),
      cards = t.$$("#handbar .card[data-cid]");
    hb.getBoundingClientRect = () => ({
      left: 0,
      right: 1000,
      top: 500,
      bottom: 640,
      width: 1000,
      height: 140,
    });
    cards.forEach((el, i) => {
      Object.defineProperty(el, "offsetLeft", { value: 100 + i * 60 });
      Object.defineProperty(el, "offsetWidth", { value: 100 });
    });
    const last = cards[cards.length - 1],
      x = 100 + (cards.length - 1) * 60 + 100 + 10;
    // la souris est sur le dépassement incliné de la dernière carte, hors de sa place
    // au repos : handHover ne la soulève pas, mouseover ne doit pas la survoler non plus
    t.run(
      `handHover(${x}, 520, document.querySelector('#handbar .card[data-cid="${last.dataset.cid}"]'))`,
    );
    t.run(
      `document.querySelector('#handbar .card[data-cid="${last.dataset.cid}"]').dispatchEvent(new MouseEvent("mouseover", { bubbles: true }))`,
    );
    assert.equal(t.$$("#handbar .card.lift").length, 0);
    assert.equal(t.run("hover && hover.dataset.cid"), null);
  });

  test("les PV perdus d'affilée sont cumulés à côté du total", async () => {
    const { t, me } = await rules();
    await t.act({ type: "life", pid: me, d: -3 });
    await t.act({ type: "life", pid: me, d: -4 });
    assert.equal(t.$(`[data-lbuf="${me}"]`).textContent, "-7");
    assert.ok(t.$(`[data-lbuf="${me}"]`).classList.contains("neg"));
    await t.act({ type: "life", pid: me, d: 2 });
    assert.equal(t.$(`[data-lbuf="${me}"]`).textContent, "-5");
    // plus tard, le cumul repart de zéro
    t.run("lifeBuf[myId].t -= 10000");
    await t.act({ type: "life", pid: me, d: 1 });
    assert.equal(t.$(`[data-lbuf="${me}"]`).textContent, "+1");
  });
});

describe("jetons", () => {
  test("les jetons et emblèmes du deck sont proposés, dont The Ring à deux faces", async () => {
    const t = await open({
      editor: editorDeck([
        { name: JUDITH, cmd: true },
        { name: "Call of the Ring" },
        { name: "Young Pyromancer" },
        { name: "Mountain", qty: 20 },
      ]),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    assert.deepEqual(
      t.run("myTokens").map((x) => x.name),
      ["The Ring // The Ring Tempts You", "Elemental"],
    );
    t.$("#btoken").click();
    await waitFor(() => t.$$("#tkdeck .cell").length === 2, {
      msg: "jetons du deck",
    });
    assert.match(t.$("#modal").textContent, /Jetons et emblèmes de ton deck/);
    t.$$("#tkdeck .cell")[0].click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    const ring = cardsNamed(t, "The Ring // The Ring Tempts You")[0];
    assert.ok(ring.token);
    assert.match(ring.img, /ring\.jpg/);
    assert.match(ring.img2, /ring-tempts/);
    assert.equal(ring.name2, "The Ring Tempts You");
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /crée un jeton The Ring\./,
    );
    // un jeton double face se transforme comme une carte
    await t.act({ type: "transform", cid: ring.id });
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /transforme The Ring en The Ring Tempts You/,
    );
  });

  test("les jetons perso du deck (éditeur) sont proposés en premier et se créent avec leur image", async () => {
    const ed = editorDeck([
      { name: JUDITH, cmd: true },
      { name: "Young Pyromancer" },
      { name: "Mountain", qty: 20 },
    ]);
    ed.decks[0].tokens = [
      {
        name: "Loup-esprit",
        tl: "Créature — Loup",
        pt: "2/2",
        img: "https://img.test/wolf.jpg",
      },
      { name: "Sans image", tl: "Créature — Golem", pt: "3/3", img: "" },
      { name: "  ", tl: "", pt: "", img: "" }, // sans nom : ignoré
    ];
    const t = await open({ editor: ed });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    assert.deepEqual(
      t.run("myCustomTokens").map((x) => x.name),
      ["Loup-esprit", "Sans image"],
    );
    t.$("#btoken").click();
    // jetons perso d'abord, puis l'Élémental de Young Pyromancer (Scryfall)
    await waitFor(() => t.$$("#tkdeck .cell").length === 3, {
      msg: "jetons du deck",
    });
    const cells = t.$$("#tkdeck .cell");
    assert.equal(cells[0].dataset.ctok, "Loup-esprit");
    assert.match(cells[0].querySelector(".card").style.backgroundImage, /wolf/);
    assert.match(cells[1].querySelector(".txt").textContent, /Sans image/);
    t.$("#modal .tkopts input[type=number]").value = "2";
    cells[0].click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    const wolves = cardsNamed(t, "Loup-esprit");
    assert.equal(wolves.length, 2);
    assert.ok(wolves.every((c) => c.token && c.zone === "battlefield"));
    assert.equal(wolves[0].pt, "2/2");
    assert.equal(wolves[0].img, "https://img.test/wolf.jpg");
    assert.ok(t.run(`Core.isCreature(S.cards["${wolves[0].id}"])`));
    assert.match(
      t.run("S.log.map((l) => l.m).join(' ')"),
      /crée un jeton Loup-esprit 2\/2/,
    );
  });

  test("jeton perso recto verso (proxy de L'Anneau vous tente) : se transforme comme une carte double face", async () => {
    const ed = editorDeck([
      { name: JUDITH, cmd: true },
      { name: "Mountain", qty: 20 },
    ]);
    ed.decks[0].tokens = [
      {
        name: "L'Anneau // L'Anneau vous tente",
        tl: "Emblème",
        pt: "",
        img: "https://img.test/ring-proxy.jpg",
        img2: "https://img.test/ring-tempts-proxy.jpg",
      },
    ];
    const t = await open({ editor: ed });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    t.$("#btoken").click();
    const cell = await waitFor(() => t.$("#tkdeck .cell[data-ctok]"));
    assert.match(cell.querySelector("small").textContent, /◧/);
    cell.click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    const ring = t.run("Object.values(S.cards).find((c) => c.token)");
    assert.equal(ring.img2, "https://img.test/ring-tempts-proxy.jpg");
    assert.equal(ring.name2, "L'Anneau vous tente");
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /crée un jeton L'Anneau\./,
    );
    await t.act({ type: "transform", cid: ring.id });
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /transforme L'Anneau en L'Anneau vous tente/,
    );
    await t.painted();
    assert.match(
      t.$(`.bf .card[data-cid="${ring.id}"]`).style.backgroundImage,
      /ring-tempts-proxy/,
    );
  });

  test("jeton perso avec une image du dossier des proxys : clé partagée, l'adversaire voit l'image", async () => {
    const hub = makeHub();
    const ed = {
      ...DECK,
      decks: [
        {
          ...DECK.decks[0],
          tokens: [
            {
              name: "Papillon",
              tl: "Créature — Insecte",
              pt: "1/1",
              img: LIB_REF,
            },
          ],
        },
      ],
    };
    const { t: host, code } = await seated({ hub, editor: ed });
    assert.match(host.run("myCustomTokens[0].img"), /^p:/);
    assert.equal(
      host.run("store('cmdtable-decks')").Rakdos.tokens[0].img,
      LIB_REF,
    );
    const guest = await guestOf(hub, code);
    host.$("#btoken").click();
    await waitFor(() => host.$('#tkdeck .cell[data-ctok="Papillon"]'));
    assert.match(
      host.$('#tkdeck .cell[data-ctok="Papillon"] .card').style.backgroundImage,
      /data:/,
    );
    host.$('#tkdeck .cell[data-ctok="Papillon"]').click();
    const tok = await waitFor(() => cardsNamed(guest, "Papillon")[0]);
    await waitFor(
      () => {
        const e = guest.$(`.bf .card[data-cid="${tok.id}"]`);
        return e && /data:/.test(e.style.backgroundImage);
      },
      { msg: "image du jeton chez l'invité" },
    );
  });

  test("régression : un jeton perso créé après la reprise de la table par l'hôte montre son image (recto et verso)", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const ed = {
      ...DECK,
      decks: [
        {
          ...DECK.decks[0],
          tokens: [
            {
              name: "L'Anneau // L'Anneau vous tente",
              tl: "Emblème",
              img: "lib:Proxys/Rakdos/anneau.png",
              img2: "lib:Proxys/Rakdos/tente.png",
            },
          ],
        },
      ],
    };
    const guest = await guestOf(hub, code, { editor: ed });
    await waitFor(() => host.run("S.order.length") === 2);
    host.run("nav = () => {}");
    host.$("#bhome").click();
    await waitFor(() => host.run("store('cmdtable-save')"), {
      msg: "sauvegarde",
    });
    const save = host.run("store('cmdtable-save')");
    await waitFor(() => /pause/i.test(guest.$("#status").textContent), {
      msg: "pause",
    });
    // l'hôte revient dans une page neuve, sans les images reçues
    const again = await open({
      hub,
      local: {
        "cmdtable-save": save,
        "cmdtable-ids": host.run("store('cmdtable-ids')"),
      },
    });
    again.$("#lresume").click();
    await waitFor(() => guest.$("#status").textContent === "Connecté", {
      msg: "reconnexion de l'invité",
      timeout: 15000,
    });
    guest.$("#btoken").click();
    const cell = await waitFor(() => guest.$("#tkdeck .cell[data-ctok]"));
    cell.click();
    const tok = await waitFor(
      () => cardsNamed(again, "L'Anneau // L'Anneau vous tente")[0],
      {
        msg: "jeton chez l'hôte",
      },
    );
    await waitFor(
      () => {
        const e = again.$(`.bf .card[data-cid="${tok.id}"]`);
        return e && /data:/.test(e.style.backgroundImage);
      },
      { msg: "image du jeton chez l'hôte" },
    );
    // verso : l'hôte a aussi l'image, prête pour la transformation
    await waitFor(() => again.run(`IMG.has(${JSON.stringify(tok.img2)})`), {
      msg: "image du verso chez l'hôte",
    });
  });

  test("la recherche couvre emblèmes, jetons double face et cartes d'aide (Monarque…)", async () => {
    const { t } = await seated();
    t.$("#btoken").click();
    assert.equal(t.$("#tkdeck"), null, "pas de section sans jeton connu");
    const pill = t.$('#modal .pill[data-tq="The Monarch"]');
    // libellé traduit si la table est en français, recherche toujours en anglais
    assert.equal(
      pill.textContent,
      t.run("frWanted()") ? "Le monarque" : "The Monarch",
    );
    pill.click();
    await waitFor(() => t.$$("#modal .grid .cell").length === 1, {
      msg: "résultat",
    });
    const url = t.fetchLog.filter((l) => l.path === "/cards/search").pop().url;
    assert.match(decodeURIComponent(url), /layout:double_faced_token/);
    assert.match(decodeURIComponent(url), /layout:emblem/);
    assert.match(
      t.$("#modal .grid .cell").textContent,
      t.run("frWanted()") ? /Le monarque/ : /The Monarch/,
    );
  });
});

describe("plateau", () => {
  test("chaque zone est sur le plateau : bibliothèque face cachée, cimetière, exil, zone de commandement, main", async () => {
    const { t } = await seated();
    const lib = t.$(".board.me .pile.library");
    assert.ok(lib.querySelector(".card.back"), "pile face cachée");
    assert.equal(lib.querySelector(".n").textContent, "13");
    assert.equal(lib.querySelector(".card").style.backgroundImage, "");
    assert.equal(t.$$(".board.me .pile.command .card").length, 1);
    assert.ok(t.$(".board.me .pile.graveyard"));
    assert.ok(t.$(".board.me .pile.exile"));
    assert.equal(t.$$("#handbar .card").length, 7);
    assert.ok(t.$(".board.me .bf"));
  });

  test("un clic sur la bibliothèque pioche une carte", async () => {
    const { t } = await seated();
    press(t, t.$(".board.me .pile.library .card"));
    await t.painted();
    assert.equal(myZone(t, "hand").length, 8);
    assert.equal(t.$(".board.me .pile.library .n").textContent, "12");
  });

  test("un clic sur un permanent l'engage, un second le dégage", async () => {
    const { t } = await seated();
    const id = myZone(t, "hand")[0];
    await t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    const el = () => t.$(`.bf .card[data-cid="${id}"]`);
    press(t, el());
    await t.painted();
    assert.ok(el().classList.contains("tapped"));
    press(t, el());
    await t.painted();
    assert.ok(!el().classList.contains("tapped"));
  });

  test("le dessus du cimetière est visible, et un clic ouvre la pile", async () => {
    const { t } = await seated();
    const id = myZone(t, "hand")[0];
    await t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "graveyard" },
    });
    const top = t.$(".board.me .pile.graveyard .card");
    assert.equal(top.dataset.cid, id);
    assert.ok(!top.classList.contains("back"));
    press(t, top);
    assert.match(t.$("#modal h2").textContent, /Cimetière de Alice/);
    assert.equal(t.$$("#vgrid .cell").length, 1);
  });

  test("un simple clic sur une carte de la main la met en jeu", async () => {
    const { t } = await seated();
    const id = myZone(t, "hand")[0];
    press(t, t.$(`#handbar .card[data-cid="${id}"]`));
    await t.painted();
    assert.equal(t.run(`S.cards["${id}"].zone`), "battlefield");
    assert.ok(t.$(`.board.me .bf .card[data-cid="${id}"]`));
    assert.equal(t.$(`#handbar .card[data-cid="${id}"]`), null);
    // un double-clic par habitude : le second clic ne doit pas engager la carte qui vient d'arriver
    press(t, t.$(`.board.me .bf .card[data-cid="${id}"]`));
    await t.painted();
    assert.equal(t.run(`S.cards["${id}"].tapped`), false);
  });

  test("l'aperçu agrandi se place contre la carte survolée", async () => {
    const { t } = await seated();
    const rect = () => ({
      left: 300,
      right: 380,
      top: 200,
      bottom: 311,
      width: 80,
      height: 111,
    });
    const pv = t.$("#preview");
    // sur le plateau : juste à droite de la carte
    t.$(".pile.command .card").getBoundingClientRect = rect;
    t.run("0, showPreview(document.querySelector('.pile.command .card'))");
    assert.equal(pv.style.display, "block");
    assert.equal(pv.style.left, "390px");
    assert.notEqual(pv.style.backgroundImage, "");
    // en main : au-dessus de la carte
    // une carte simple : une double face ajouterait la ligne « Autre face » sous l'aperçu
    const plain = t.run(
      "[...document.querySelectorAll('#handbar .card')].findIndex((e) => !S.cards[e.dataset.cid].img2 && !S.cards[e.dataset.cid].label && !S.cards[e.dataset.cid].oimg)",
    );
    t.$$("#handbar .card")[plain].getBoundingClientRect = rect;
    t.run(
      `0, showPreview(document.querySelectorAll('#handbar .card')[${plain}])`,
    );
    assert.equal(pv.style.left, "340px");
    assert.equal(pv.style.top, "190px");
  });

  test("Alt maintenu sur un proxy : l'aperçu montre la carte originale, chez tous les joueurs", async () => {
    const hub = makeHub();
    const { t, code } = await seated({ hub });
    const g = await guestOf(hub, code);
    for (const x of [t, g]) {
      const pv = x.$("#preview"),
        hostCmd = x.run(
          `S.players[S.order[0]].zones.command.find((id) => S.cards[id].cmd)`,
        ),
        orig = x.run(`S.cards["${hostCmd}"].oimg`);
      assert.match(orig || "", /^https:/, "image Scryfall gardée");
      x.run(
        `hover = document.querySelector('[data-cid="${hostCmd}"]'), showPreview(hover)`,
      );
      const proxyBg = pv.style.backgroundImage;
      assert.doesNotMatch(proxyBg, new RegExp(orig.replace(/\W/g, ".")));
      assert.match(x.$("#preview .pinfo").textContent, /Alt : carte originale/);
      const key = (type) =>
        x.run(
          `document.dispatchEvent(new KeyboardEvent("${type}", { key: "Alt", altKey: ${type === "keydown"}, bubbles: true }))`,
        );
      key("keydown");
      assert.ok(pv.style.backgroundImage.includes(orig), "carte originale");
      assert.match(
        x.$("#preview .pinfo").textContent,
        /Carte originale : Judith, the Scourge Diva/,
      );
      key("keyup");
      assert.equal(pv.style.backgroundImage, proxyBg, "retour au proxy");
    }
    // une carte sans proxy perso : rien à montrer de plus
    t.run(
      `hover = [...document.querySelectorAll('#handbar .card')].find((e) => !S.cards[e.dataset.cid].oimg), showPreview(hover)`,
    );
    assert.doesNotMatch(
      t.$("#preview .pinfo")?.textContent || "",
      /carte originale/,
    );
  });

  test("image montrée et carte originale : selon la face, le proxy et la langue", async () => {
    const { t } = await seated();
    const pick = (lang, c, back) =>
      t.run(
        `Core.opts.fr = ${lang === "fr"}, [faceImg(${JSON.stringify(c)}, ${back}), origImg(${JSON.stringify(c)}, ${back})]`,
      );
    const scry = { img: "https://en/r", img2: "https://en/v" },
      fr = { fimg: "https://fr/r", fimg2: "https://fr/v" };
    // carte sans proxy : la langue décide
    assert.deepEqual(pick("en", { ...scry, ...fr }, false), [
      "https://en/r",
      "",
    ]);
    assert.deepEqual(pick("fr", { ...scry, ...fr }, false), [
      "https://fr/r",
      "",
    ]);
    assert.deepEqual(pick("fr", { ...scry, ...fr }, true), [
      "https://fr/v",
      "",
    ]);
    // pas d'impression française (ou ancienne partie) : l'image Scryfall
    assert.deepEqual(pick("fr", scry, false), ["https://en/r", ""]);
    // proxy au recto seulement : le proxy, puis l'original dans la langue ; le verso
    // (Scryfall) suit la langue
    const rectoPx = {
      img: "p:recto",
      img2: "https://en/v",
      oimg: "https://en/r",
      ...fr,
    };
    assert.deepEqual(pick("fr", rectoPx, false), ["p:recto", "https://fr/r"]);
    assert.deepEqual(pick("en", rectoPx, false), ["p:recto", "https://en/r"]);
    assert.deepEqual(pick("fr", rectoPx, true), ["https://fr/v", ""]);
    // proxy au verso seulement
    const versoPx = {
      img: "https://en/r",
      img2: "p:verso",
      oimg2: "https://en/v",
      ...fr,
    };
    assert.deepEqual(pick("fr", versoPx, true), ["p:verso", "https://fr/v"]);
    assert.deepEqual(pick("en", versoPx, true), ["p:verso", "https://en/v"]);
    assert.deepEqual(pick("fr", versoPx, false), ["https://fr/r", ""]);
    // proxy dont l'original n'existe pas en français
    assert.deepEqual(pick("fr", { img: "p:x", oimg: "https://en/r" }, false), [
      "p:x",
      "https://en/r",
    ]);
  });

  test("Alt : rien pour une carte face cachée, et relâché d'office quand la fenêtre perd le focus", async () => {
    const { t } = await seated();
    const id = t.run(
      `S.players[myId].zones.command.find((id) => S.cards[id].cmd)`,
    );
    await t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    await t.act({ type: "face", cid: id });
    await t.painted();
    const el = t.$(`.bf .card[data-cid="${id}"]`),
      pv = t.$("#preview");
    t.run(`hover = document.querySelector('.bf .card[data-cid="${id}"]')`);
    t.run(`showPreview(hover)`);
    const key = (type) =>
      t.run(
        `document.dispatchEvent(new KeyboardEvent("${type}", { key: "Alt", bubbles: true }))`,
      );
    key("keydown");
    if (pv.style.display === "block")
      assert.doesNotMatch(
        t.$("#preview .pinfo")?.textContent || "",
        /originale/,
        "face cachée : pas de carte originale",
      );
    key("keyup");
    // face visible : Alt, puis la fenêtre perd le focus (Alt + Tab) sans keyup
    await t.act({ type: "face", cid: id });
    await t.painted();
    t.run(
      `hover = document.querySelector('.bf .card[data-cid="${id}"]'), showPreview(hover)`,
    );
    const proxyBg = pv.style.backgroundImage;
    key("keydown");
    assert.notEqual(pv.style.backgroundImage, proxyBg);
    t.run(`window.dispatchEvent(new Event("blur"))`);
    assert.equal(pv.style.backgroundImage, proxyBg, "Alt relâché au blur");
    assert.equal(t.run("origKey"), false);
    assert.ok(el);
  });

  test("créer une copie (jeton) d'un proxy garde sa carte originale et son impression française", async () => {
    const { t } = await seated();
    const id = t.run(
      `S.players[myId].zones.command.find((id) => S.cards[id].cmd)`,
    );
    t.run(`S.cards["${id}"].fimg = "https://fr.test/judith.png"`);
    const tok = t.run(`cloneOf(S.cards["${id}"], { x: 5, y: 5 })`);
    assert.equal(tok.oimg, t.run(`S.cards["${id}"].oimg`));
    assert.match(tok.oimg, /^https:/);
    assert.equal(tok.fimg, "https://fr.test/judith.png");
  });

  test("loupe : maintenir Z grossit la partie de la carte sous la souris", async () => {
    const { t } = await seated();
    const pv = t.$("#preview"),
      el = t.$(".pile.command .card");
    el.getBoundingClientRect = () => ({
      left: 300,
      right: 380,
      top: 200,
      bottom: 300,
      width: 80,
      height: 100,
    });
    t.run(
      "hover = document.querySelector('.pile.command .card'), showPreview(hover)",
    );
    const ev = (type, init) =>
      t.run(
        `document.dispatchEvent(new ${type === "mousemove" ? "MouseEvent" : "KeyboardEvent"}("${type}", ${JSON.stringify(init)}))`,
      );
    ev("mousemove", { clientX: 320, clientY: 220 });
    ev("keydown", { key: "z", bubbles: true });
    assert.ok(pv.classList.contains("loupe"), "loupe active");
    assert.equal(pv.style.getPropertyValue("--lx"), "25.0%");
    assert.equal(pv.style.getPropertyValue("--ly"), "20.0%");
    ev("mousemove", { clientX: 370, clientY: 290 });
    assert.equal(pv.style.getPropertyValue("--lx"), "87.5%");
    assert.equal(pv.style.getPropertyValue("--ly"), "90.0%");
    ev("keyup", { key: "z" });
    assert.ok(!pv.classList.contains("loupe"), "loupe relâchée");
  });

  test("zoom du plateau : boutons − / +, mémorisé, et cartes posées plus serrées", async () => {
    const { t } = await seated();
    const spots = () =>
      t.run(
        "(() => { const u = []; for (let i = 0; i < 15; i++) freeSpot(null, u); return u; })()",
      );
    assert.equal(t.$("#bzval").textContent, "100 %");
    assert.equal(
      spots().filter((p) => p.y === 5).length,
      11,
      "11 cartes par rangée à 100 %",
    );
    for (let i = 0; i < 5; i++) t.$("#bzout").click();
    assert.equal(t.$("#bzval").textContent, "50 %");
    assert.equal(
      t.run("document.documentElement.style.getPropertyValue('--bz')"),
      "0.5",
    );
    assert.equal(
      spots().filter((p) => p.y === 5).length,
      15,
      "une seule rangée à 50 %",
    );
    for (let i = 0; i < 3; i++) t.$("#bzout").click();
    assert.equal(t.$("#bzval").textContent, "40 %", "minimum");
    assert.ok(t.$("#bzout").disabled);
    assert.equal(t.run("localStorage.getItem('cmdtable-zoom')"), "0.4");
    t.$("#bzval").click();
    assert.equal(t.$("#bzval").textContent, "100 %");
    assert.equal(t.run("localStorage.getItem('cmdtable-zoom')"), null);
    // zoom avant : par 10 % jusqu'à 150 %, puis par 25 % jusqu'à 300 %
    const seen = [];
    for (let i = 0; i < 12; i++) {
      t.$("#bzin").click();
      seen.push(t.$("#bzval").textContent);
    }
    assert.deepEqual(seen, [
      "110 %",
      "120 %",
      "130 %",
      "140 %",
      "150 %",
      "175 %",
      "200 %",
      "225 %",
      "250 %",
      "275 %",
      "300 %",
      "300 %",
    ]);
    assert.ok(t.$("#bzin").disabled, "maximum");
    assert.ok(spots().length === 15, "on trouve toujours de la place");
    t.$("#bzout").click();
    assert.equal(t.$("#bzval").textContent, "275 %");
    for (let i = 0; i < 6; i++) t.$("#bzout").click();
    assert.equal(t.$("#bzval").textContent, "140 %");
    t.$("#bzval").click();

    const t2 = await open({ local: { "cmdtable-zoom": 0.7 } });
    assert.equal(
      t2.$("#bzval").textContent,
      "70 %",
      "zoom retrouvé au rechargement",
    );
  });

  test("zoom par plateau : Ctrl + molette sur un plateau, menu du joueur, pastille, tout remettre à 100 %", async () => {
    const { t } = await seated();
    await t.act({
      type: "join",
      player: { id: "p2", name: "Bob" },
      cards: [],
      order: [],
    });
    await t.painted();
    const board = (id) => t.$(`.board[data-board="${id}"]`),
      pz = (id) => board(id).style.getPropertyValue("--pz"),
      badge = (id) => board(id).querySelector("[data-pzoom]"),
      wheel = (el, dy) =>
        el.dispatchEvent(
          new t.window.WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            ctrlKey: true,
            deltaY: dy,
          }),
        );
    t.run("pzoom.ancien = 2"); // joueur d'une table précédente : élagué
    wheel(board("p2").querySelector(".bf"), -100);
    wheel(board("p2").querySelector(".bf"), -100);
    await t.painted();
    assert.equal(pz("p2"), "1.2");
    assert.equal(badge("p2").textContent, "🔍 120 %");
    assert.equal(t.$("#bzval").textContent, "100 %", "zoom commun inchangé");
    assert.equal(pz(t.run("myId")), "", "mon plateau inchangé");
    assert.deepEqual(
      JSON.parse(t.run("localStorage.getItem('cmdtable-pzoom')")),
      {
        p2: 1.2,
      },
    );
    // menu du joueur : réduire mon plateau, qui resserre aussi le placement automatique
    const me = t.run("myId");
    t.$(`[data-more="${me}"]`).click();
    t.clickMenu("Réduire les cartes de ce plateau");
    await t.painted();
    assert.equal(pz(me), "0.9");
    assert.equal(t.run("bz * pzOf(myId)"), 0.9);
    // la pastille remet ce plateau au zoom commun
    badge("p2").click();
    await t.painted();
    assert.equal(pz("p2"), "");
    assert.equal(badge("p2"), null);
    // le bouton 100 % remet tout le monde au même niveau
    t.$("#bzin").click();
    t.$("#bzval").click();
    await t.painted();
    assert.equal(t.$("#bzval").textContent, "100 %");
    assert.equal(pz(me), "");
    assert.equal(t.run("localStorage.getItem('cmdtable-pzoom')"), null);
    // régression : pincement au pavé tactile (beaucoup de petits deltaY) → pas 20 crans
    for (let i = 0; i < 20; i++) wheel(board("p2").querySelector(".bf"), -4);
    await t.painted();
    assert.equal(pz("p2"), "1.1", "80 px cumulés : un seul cran");
    // retrouvé au rechargement
    const t2 = await open({ local: { "cmdtable-pzoom": { p9: 1.5 } } });
    assert.equal(t2.run("pzOf('p9')"), 1.5);
  });

  test("la carte du dessus de la bibliothèque n'est jamais montrée dans l'aperçu", async () => {
    const { t } = await seated();
    t.run("0, showPreview(document.querySelector('.pile.library .card'))");
    assert.equal(t.$("#preview").style.display, "none");
  });
});

describe("mulligan de Londres", () => {
  const hand = (t) => t.run("me().zones.hand");
  test("la main de départ propose Garder ou Mulligan ; garder sans mulligan ne remet rien dessous", async () => {
    const { t } = await seated();
    assert.ok(t.$("#mullbar"), "barre de main de départ");
    const before = hand(t);
    t.$("#bkeep").click();
    await t.painted();
    assert.deepEqual(hand(t), before);
    assert.equal(t.run("me().kept"), true);
    assert.equal(t.$("#mullbar"), null);
    t.rightClick(t.$(".board.me .pile.library .card"));
    assert.ok(
      !t.menu().includes("Mulligan"),
      "plus de mulligan après avoir gardé",
    );
  });

  test("on repioche toujours 7 cartes ; le premier mulligan est gratuit, ensuite on remet une carte dessous par mulligan", async () => {
    const { t } = await seated();
    t.$("#bmull").click();
    await t.painted();
    assert.equal(hand(t).length, 7);
    assert.match(t.$("#mullbar").textContent, /1 mulligan \(gratuit\)/);
    t.$("#bmull").click();
    await t.painted();
    assert.equal(hand(t).length, 7, "toujours 7 cartes piochées");
    assert.match(
      t.$("#mullbar").textContent,
      /2 mulligans · 1 carte à remettre dessous/,
    );
    t.$("#bkeep").click();
    assert.match(t.$("#modal h2").textContent, /Garder ma main/);
    assert.ok(t.$("#keepok").disabled, "il faut choisir la carte");
    const chosen = t.$("#keepgrid [data-keep]").dataset.keep;
    t.$("#keepgrid [data-keep]").click();
    assert.ok(!t.$("#keepok").disabled);
    t.$("#keepok").click();
    await t.painted();
    assert.equal(hand(t).length, 6);
    assert.ok(!hand(t).includes(chosen));
    const lib = t.run("me().zones.library");
    assert.equal(lib[lib.length - 1], chosen, "sous la bibliothèque");
    const log = t.run("S.log").map((l) => l.m);
    assert.match(
      log[log.length - 1],
      /garde sa main de 6 cartes et met 1 carte sous sa bibliothèque/,
    );
    assert.doesNotMatch(
      log.join(" "),
      new RegExp(t.run(`S.cards["${chosen}"].name`) + ".*sous"),
    );
  });
});

describe("sons", () => {
  test("chaque son de la table se construit sans erreur", async () => {
    const t = await open();
    const names = t.run("Object.keys(SOUNDS)");
    for (const n of [
      "draw",
      "place",
      "tap",
      "flip",
      "shuffle",
      "dice",
      "tick",
      "up",
      "down",
      "turn",
      "myturn",
      "ping",
      "end",
      "pipe",
    ])
      assert.ok(names.includes(n), "son " + n);
    // faux contexte audio : vérifie que chaque son crée et démarre des sources
    const started = t.run(`(() => {
      const node = () => ({ connect: (x) => x, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: {}, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} } });
      let n = 0;
      const a = { sampleRate: 8000, currentTime: 0, destination: {},
        createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }),
        createBufferSource: () => Object.assign(node(), { start: () => n++ }),
        createOscillator: () => Object.assign(node(), { start: () => n++, stop() {} }),
        createBiquadFilter: node, createGain: node, createDynamicsCompressor: node, createWaveShaper: node };
      const out = {}, res = {};
      for (const k in SOUNDS) { n = 0; SOUNDS[k](a, node(), 0); res[k] = n; }
      return res;
    })()`);
    for (const [k, n] of Object.entries(started))
      assert.ok(n > 0, "son muet : " + k);
    assert.ok(
      started.shuffle > 30,
      "le mélange crépite (une source par carte)",
    );
  });

  test("le début de son propre tour a un son à lui, différent du tour des autres", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const gid = guest.run("myId");
    for (const t of [host, guest])
      t.run("window.played = []; sfx = (n) => played.push(n)");
    host.run("act({ type: 'turn' })");
    await waitFor(() => guest.run("S.turn") === gid, { msg: "tour de Bob" });
    assert.deepEqual(guest.run("played"), ["myturn"], "Bob : c'est son tour");
    assert.deepEqual(host.run("played"), ["turn"], "Alice : tour d'un autre");
    assert.ok(host.run("typeof SOUNDS.myturn") === "function");
  });

  test("easter egg : le tuyau métallique résonne à chaque action une fois activé dans les réglages", async () => {
    const { t } = await seated();
    t.run("window.played = []; sfx = (n) => played.push(n)");
    await t.act({ type: "draw", pid: t.run("myId"), n: 1 });
    assert.ok(!t.run("played").includes("pipe"), "désactivé par défaut");

    t.$("#bset").click();
    const box = t.$("#pipe");
    assert.ok(box, "case à cocher dans les réglages");
    assert.equal(box.checked, false);
    box.click();
    assert.equal(t.run("localStorage.getItem('cmdtable-pipe')"), "true");
    assert.deepEqual(
      t.run("played"),
      ["draw", "pipe"],
      "un clang pour l'essayer",
    );

    t.run("played.length = 0; pipeAt = 0");
    await t.act({ type: "draw", pid: t.run("myId"), n: 1 });
    assert.deepEqual(t.run("played"), ["pipe", "draw"]);
    // une rafale d'actions ne fait qu'un seul clang
    t.run("played.length = 0");
    await t.act({ type: "draw", pid: t.run("myId"), n: 1 });
    assert.deepEqual(t.run("played"), ["draw"]);

    // case cochée : les boutons « Écouter les sons » jouent aussi le tuyau
    t.run("played.length = 0");
    const pill = t.$$("#setp .pill").find((b) => b.textContent === "Pioche");
    pill.click();
    assert.deepEqual(t.run("played"), ["pipe"]);

    t.$("#pipe").click();
    assert.equal(t.run("localStorage.getItem('cmdtable-pipe')"), null);
    t.run("played.length = 0");
    pill.click();
    assert.deepEqual(t.run("played"), ["draw"]);
  });

  test("le tuyau est saturé : il passe par un waveshaper, hors du compresseur commun", async () => {
    const t = await open();
    const r = t.run(`(() => {
      let shapers = 0, toDest = 0;
      const dest = {};
      const node = () => ({ connect: (x) => { if (x === dest) toDest++; return x; }, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: {}, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} } });
      const a = { sampleRate: 8000, currentTime: 0, destination: dest,
        createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }),
        createBufferSource: () => Object.assign(node(), { start() {} }),
        createOscillator: () => Object.assign(node(), { start() {}, stop() {} }),
        createBiquadFilter: node, createGain: node, createDynamicsCompressor: node,
        createWaveShaper: () => { shapers++; return node(); } };
      SOUNDS.pipe(a, node(), 0);
      return { shapers, toDest };
    })()`);
    assert.ok(r.shapers >= 1, "saturation");
    assert.ok(
      r.toDest >= 1,
      "sortie directe, sans le compresseur qui l'étoufferait",
    );
  });

  test("le tuyau métallique varie d'un clang à l'autre", async () => {
    const t = await open();
    const freqs = t.run(`(() => {
      const out = [];
      for (let i = 0; i < 4; i++) {
        let first = null;
        const node = () => ({ connect: (x) => x, frequency: { value: 0, setValueAtTime(v) { if (first == null) first = v; }, exponentialRampToValueAtTime() {} }, Q: {}, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} } });
        const a = { sampleRate: 8000, currentTime: 0, destination: {},
          createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }),
          createBufferSource: () => Object.assign(node(), { start() {} }),
          createOscillator: () => { const o = Object.assign(node(), { start() {}, stop() {} }); const f = o.frequency; Object.defineProperty(f, "value", { set(v) { if (first == null) first = v; }, get() { return 0; } }); return o; },
          createBiquadFilter: () => Object.assign(node(), { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } }), createGain: node, createDynamicsCompressor: node, createWaveShaper: node };
        SOUNDS.pipe(a, node(), 0);
        out.push(first);
      }
      return out;
    })()`);
    assert.ok(new Set(freqs).size > 1, "hauteur différente : " + freqs);
  });
});

describe("menus du clic droit", () => {
  test("bibliothèque : piocher, mélanger, tuteurs, meule…", async () => {
    const { t } = await seated();
    t.rightClick(t.$(".board.me .pile.library .card"));
    const m = t.menu();
    for (const label of [
      "Piocher une carte",
      "Chercher une carte…",
      "Chercher un terrain…",
      "Chercher un terrain de base…",
      "Meuler X cartes…",
      "Mélanger",
      "Mulligan",
    ])
      assert.ok(m.includes(label), "menu : " + label);
  });

  test("régression : main pleine, défausser toute sa main depuis le menu d'une carte de la main", async () => {
    const { t } = await seated();
    await t.act({ type: "draw", pid: t.run("myId"), n: 15 });
    const hand = myZone(t, "hand"),
      gy = myZone(t, "graveyard").length;
    assert.ok(hand.length >= 15);
    t.rightClick(t.$(`#handbar .card[data-cid="${hand[5]}"]`));
    const m = t.menu();
    assert.ok(m.includes("Défausser toute ma main"), "menu : " + m);
    assert.ok(m.includes("Défausser une carte au hasard"));
    assert.ok(m.includes("Révéler ma main à la table"));
    t.clickMenu("Défausser toute ma main");
    await t.painted();
    assert.equal(myZone(t, "hand").length, 0);
    assert.equal(myZone(t, "graveyard").length, gy + hand.length);
  });

  test("dessus de la bibliothèque : regarder la carte du dessus, révéler les X cartes du dessus", async () => {
    const { t } = await seated();
    const lib = myZone(t, "library");
    t.rightClick(t.$(".board.me .pile.library .card"));
    const subs = t.$$("#menu .subt span").map((e) => e.textContent);
    assert.ok(subs.includes("Regarder le dessus"), subs.join(" | "));
    assert.ok(subs.includes("Révéler le dessus"));
    for (const sub of ["Regarder le dessus", "Révéler le dessus"]) {
      const items = t
        .$$("#menu .smenu")
        .find((s) => s.querySelector(".subt span").textContent === sub)
        .querySelectorAll(".subm button");
      assert.deepEqual(
        Array.from(items).map((b) => b.firstChild.textContent),
        [
          "1 carte",
          "2 cartes",
          "3 cartes",
          "4 cartes",
          "5 cartes",
          "X cartes…",
        ],
      );
    }
    t.clickMenu("1 carte", "Regarder le dessus");
    await t.painted();
    assert.deepEqual(
      t.$$("#vgrid .cell .card").map((e) => e.dataset.cid),
      [lib[0]],
    );
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /regarde la carte du dessus de sa bibliothèque\./,
    );
    t.run("closeModal()");
    t.rightClick(t.$(".board.me .pile.library .card"));
    t.clickMenu("3 cartes", "Révéler le dessus");
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    // régression : celui qui révèle peut agir dessus, comme quand il regarde
    assert.notEqual(t.$("#reveal").style.display, "grid");
    assert.ok(t.$("#modal #vbar"), "fenêtre de cartes avec ses actions");
    assert.match(t.$("#modal").textContent, /3 du dessus, révélées/);
    assert.deepEqual(
      t.$$("#vgrid .cell .card").map((e) => e.dataset.cid),
      lib.slice(0, 3),
    );
    assert.deepEqual(myZone(t, "library").slice(0, 3), lib.slice(0, 3));
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /révèle les 3 cartes du dessus de sa bibliothèque : /,
    );
    // il les range depuis la fenêtre
    t.$(`#vgrid [data-vcid="${lib[0]}"] .card`).click();
    t.$(`#vbar [data-vsel="hand"]`).click();
    await t.painted();
    assert.ok(myZone(t, "hand").includes(lib[0]));
    // la carte du dessus révélée seule : pareil
    t.run("closeModal()");
    t.rightClick(t.$(".board.me .pile.library .card"));
    t.clickMenu("1 carte", "Révéler le dessus");
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.ok(t.$("#modal #vbar"));
    assert.match(t.$("#modal").textContent, /1 du dessus, révélée/);
    // X cartes : on demande le nombre
    t.run("closeModal()");
    t.rightClick(t.$(".board.me .pile.library .card"));
    t.clickMenu("X cartes…", "Regarder le dessus");
    t.$("#ask input").value = "7";
    t.$("#askok").click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.equal(t.$$("#vgrid .cell .card").length, 7);
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /regarde les 7 cartes du dessus de sa bibliothèque\./,
    );
  });

  test("régression : X cartes du dessus, une carte mise dessous quitte la fenêtre ; la fenêtre se ferme quand tout est traité", async () => {
    const { t } = await seated();
    const lib = myZone(t, "library");
    t.run("openViewer({ pid: myId, zone: 'library', n: 3 })");
    await t.painted();
    const shown = () => t.$$("#vgrid .cell .card").map((e) => e.dataset.cid);
    assert.deepEqual(shown(), lib.slice(0, 3));
    t.$(`#vgrid [data-vcid="${lib[1]}"] .card`).click();
    t.$(`#vbar [data-vsel="library:bottom"]`).click();
    await t.painted();
    assert.equal(myZone(t, "library").slice(-1)[0], lib[1]);
    assert.deepEqual(shown(), [lib[0], lib[2]], "la carte mise dessous part");
    t.$(`#vgrid [data-vcid="${lib[0]}"] .card`).click();
    t.$(`#vbar [data-vsel="library:top"]`).click();
    await t.painted();
    assert.deepEqual(shown(), [lib[2]]);
    t.$(`#vgrid [data-vcid="${lib[2]}"] .card`).click();
    t.$(`#vbar [data-vsel="library:bottom"]`).click();
    await t.painted();
    assert.equal(t.$("#modal").style.display, "none", "plus rien : fermée");
    assert.equal(myZone(t, "library")[0], lib[0]);
  });

  test("régression : X cartes du dessus, le clic droit sur une carte agit comme la barre de la fenêtre", async () => {
    const { t } = await seated();
    const lib = myZone(t, "library");
    t.run("openViewer({ pid: myId, zone: 'library', n: 3 })");
    await t.painted();
    const shown = () => t.$$("#vgrid .cell .card").map((e) => e.dataset.cid);
    const menuOn = (id, label) => {
      t.rightClick(t.$(`#vgrid [data-vcid="${id}"] .card`));
      t.clickMenu(label);
    };
    // dessus : la carte (déjà la première) est traitée et quitte la fenêtre
    menuOn(lib[0], "Dessus de la bibliothèque");
    await t.painted();
    assert.deepEqual(shown(), [lib[1], lib[2]]);
    assert.equal(myZone(t, "library")[0], lib[0]);
    // dessous
    menuOn(lib[2], "Dessous de la bibliothèque");
    await t.painted();
    assert.deepEqual(shown(), [lib[1]]);
    assert.equal(myZone(t, "library").slice(-1)[0], lib[2]);
    // champ de bataille : comme le bouton « Champ » ; la fenêtre se ferme, tout est traité
    menuOn(lib[1], "Mettre sur le champ de bataille");
    await t.painted();
    assert.equal(
      t.run(`S.cards[${JSON.stringify(lib[1])}].zone`),
      "battlefield",
    );
    assert.equal(t.$("#modal").style.display, "none");
  });

  test("fenêtre de cartes : sélectionner plusieurs cartes puis agir sur la sélection", async () => {
    const { t } = await seated();
    const lib = myZone(t, "library");
    t.run("openViewer({ pid: myId, zone: 'library', n: 4 })");
    await t.painted();
    const cell = (id) => t.$(`#vgrid [data-vcid="${id}"]`);
    const bar = (k) => t.$(`#vbar [data-vsel="${k}"]`);
    assert.ok(bar("library:bottom").disabled, "rien de sélectionné");
    assert.equal(t.$$("#vgrid .cell button").length, 0, "seulement la barre");
    cell(lib[2]).querySelector(".card").click();
    cell(lib[0]).querySelector(".card").click();
    assert.ok(cell(lib[0]).classList.contains("pick"));
    assert.ok(!cell(lib[1]).classList.contains("pick"));
    assert.equal(t.$("#vcount").textContent, "2 cartes sélectionnées");
    // re-cliquer désélectionne
    cell(lib[2]).querySelector(".card").click();
    cell(lib[2]).querySelector(".card").click();
    assert.equal(t.$("#vcount").textContent, "2 cartes sélectionnées");
    bar("library:bottom").click();
    await t.painted();
    assert.deepEqual(
      myZone(t, "library").slice(-2),
      [lib[0], lib[2]],
      "dessous, dans l'ordre affiché",
    );
    assert.deepEqual(
      t.$$("#vgrid .cell .card").map((e) => e.dataset.cid),
      [lib[1], lib[3]],
    );
    assert.equal(
      t.$("#vcount").textContent,
      "Clique sur des cartes pour les sélectionner",
    );
    // tout sélectionner, puis dessus : l'ordre affiché est gardé
    t.$("#vbar [data-vall]").click();
    assert.equal(t.$("#vbar [data-vall]").textContent, "Tout désélectionner");
    bar("library:top").click();
    await t.painted();
    assert.deepEqual(myZone(t, "library").slice(0, 2), [lib[1], lib[3]]);
    assert.equal(t.$("#modal").style.display, "none");
  });

  test("régression : la sélection survit aux filtres ; les cartes masquées sélectionnées sont signalées et suivent l'action", async () => {
    const { t } = await seated();
    t.run("openViewer({ pid: myId, zone: 'library' })");
    await t.painted();
    const name = (id) => t.run(`S.cards["${id}"].name`);
    const lib = myZone(t, "library");
    // deux cartes de la bibliothèque aux noms différents (la main de départ est tirée au sort)
    const bolt = lib[0],
      sol = lib.find((id) => name(id) !== name(bolt));
    const filter = (v) => {
      const f = t.$("#vfilter");
      f.value = v;
      f.dispatchEvent(new t.window.Event("input"));
    };
    filter(name(bolt));
    t.$(`#vgrid [data-vcid="${bolt}"] .card`).click();
    filter(name(sol));
    assert.equal(t.$(`#vgrid [data-vcid="${bolt}"]`), null, "masqué");
    assert.equal(
      t.$("#vcount").textContent,
      "1 carte sélectionnée (1 masquée par le filtre)",
    );
    t.$(`#vgrid [data-vcid="${sol}"] .card`).click();
    assert.equal(
      t.$("#vcount").textContent,
      "2 cartes sélectionnées (1 masquée par le filtre)",
    );
    filter("");
    assert.ok(t.$(`#vgrid [data-vcid="${bolt}"]`).classList.contains("pick"));
    filter(name(sol));
    t.$('#vbar [data-vsel="hand"]').click();
    await t.painted();
    assert.ok(myZone(t, "hand").includes(bolt), "la carte masquée suit");
    assert.ok(myZone(t, "hand").includes(sol));
  });

  test("régression : chez un invité, plusieurs cartes posées sur le champ depuis la fenêtre ne s'empilent pas au même endroit", async () => {
    const hub = makeHub();
    const { code } = await seated({ hub });
    const g = await guestOf(hub, code);
    const lib = myZone(g, "library").slice(0, 3);
    g.run("openViewer({ pid: myId, zone: 'library', n: 3 })");
    await g.painted();
    g.$("#vbar [data-vall]").click();
    g.$('#vbar [data-vsel="battlefield"]').click();
    await waitFor(
      () => lib.every((id) => g.run(`S.cards["${id}"].zone`) === "battlefield"),
      { msg: "cartes posées" },
    );
    const spots = lib.map((id) =>
      g.run(`S.cards["${id}"].x + "," + S.cards["${id}"].y`),
    );
    assert.equal(new Set(spots).size, 3, spots.join(" | "));
  });

  test("fenêtre du cimetière : la sélection va en main en une fois", async () => {
    const { t } = await seated();
    const hand = myZone(t, "hand").slice(0, 3);
    for (const id of hand)
      await t.act({
        type: "move",
        cid: id,
        to: { pid: t.run("myId"), zone: "graveyard" },
      });
    t.run("openViewer({ pid: myId, zone: 'graveyard' })");
    await t.painted();
    t.$(`#vgrid [data-vcid="${hand[0]}"] .card`).click();
    t.$(`#vgrid [data-vcid="${hand[1]}"] .card`).click();
    t.$('#vbar [data-vsel="hand"]').click();
    await t.painted();
    assert.deepEqual(myZone(t, "graveyard"), [hand[2]]);
    assert.ok(myZone(t, "hand").includes(hand[0]));
    assert.ok(myZone(t, "hand").includes(hand[1]));
    assert.equal(t.$$("#vgrid .cell").length, 1);
  });

  test("tuteur de terrain : seuls les terrains sont proposés, puis la bibliothèque est mélangée", async () => {
    const { t } = await seated();
    const landsInLib = myZone(t, "library").filter(
      (id) => t.run(`S.cards["${id}"].name`) === "Mountain",
    );
    t.rightClick(t.$(".board.me .pile.library .card"));
    t.clickMenu("Chercher un terrain…");
    await t.painted();
    const cells = t.$$("#vgrid .cell");
    assert.equal(cells.length, landsInLib.length);
    assert.ok(
      cells.every((c) => c.querySelector("small").textContent === "Mountain"),
    );
    assert.ok(t.$('#vtypes [data-type="land"]').classList.contains("on"));
    const picked = cells[0].querySelector(".card").dataset.cid;
    cells[0].querySelector(".card").click();
    t.$('#vbar [data-vsel="hand"]').click();
    await t.painted();
    assert.ok(myZone(t, "hand").includes(picked));
    t.$("#mclose").click();
    await t.painted();
    const log = t.run("S.log").map((l) => l.m);
    assert.ok(
      log.some((m) => /cherche un terrain dans sa bibliothèque/.test(m)),
    );
    assert.match(log[log.length - 1], /mélange sa bibliothèque/);
  });

  test("filtres de la bibliothèque : plusieurs types à la fois, décocher d'un clic, nom du proxy", async () => {
    const { t } = await seated();
    // toute la main retourne dans la bibliothèque : le tirage ne joue plus sur le test
    for (const id of myZone(t, "hand"))
      await t.act({
        type: "move",
        cid: id,
        to: { pid: t.run("myId"), zone: "library" },
      });
    const lib = myZone(t, "library"),
      tl = (id) => t.run(`S.cards["${id}"].tl`).toLowerCase();
    t.run("openViewer({ pid: myId, zone: 'library', search: true })");
    await t.painted();
    const shown = () => t.$$("#vgrid .cell .card").map((e) => e.dataset.cid);
    const pill = (ty) => t.$(`#vtypes [data-type="${ty}"]`);
    assert.equal(shown().length, lib.length);
    assert.ok(pill("").classList.contains("on"));
    pill("land").click();
    const lands = lib.filter((id) => /land/.test(tl(id)));
    assert.deepEqual(shown().sort(), lands.slice().sort());
    assert.ok(!pill("").classList.contains("on"));
    pill("artifact").click();
    const both = lib.filter((id) => /land|artifact/.test(tl(id)));
    assert.ok(both.length > lands.length);
    assert.deepEqual(shown().sort(), both.slice().sort());
    assert.ok(pill("land").classList.contains("on"));
    assert.ok(pill("artifact").classList.contains("on"));
    // un second clic décoche
    pill("land").click();
    assert.deepEqual(
      shown().sort(),
      lib.filter((id) => /artifact/.test(tl(id))).sort(),
    );
    pill("artifact").click();
    assert.equal(shown().length, lib.length);
    assert.ok(pill("").classList.contains("on"));
    // nom du fichier proxy, sans tenir compte des accents
    const sol = lib.find((id) => t.run(`S.cards["${id}"].name`) === "Sol Ring");
    assert.equal(t.run(`S.cards["${sol}"].pn`), "sol");
    t.run(`S.cards["${sol}"].pn = "Épée du soleil"`);
    const f = t.$("#vfilter");
    f.value = "epee";
    f.dispatchEvent(new t.window.Event("input"));
    assert.deepEqual(shown(), [sol]);
  });

  test("disposition : côte à côte par défaut, empilée au choix, réglage mémorisé", async () => {
    const { t } = await seated();
    assert.ok(t.document.body.classList.contains("side"));
    t.$("#blayout").click();
    assert.ok(!t.document.body.classList.contains("side"));
    assert.equal(t.run("store('cmdtable-layout')"), "rows");
    t.$("#blayout").click();
    assert.ok(t.document.body.classList.contains("side"));
    assert.equal(t.run("store('cmdtable-layout')"), null);
  });

  test("carte sur le champ de bataille : engager, marqueurs, jeton, déplacements", async () => {
    const { t } = await seated();
    const id = myZone(t, "hand")[0];
    await t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    t.rightClick(t.$(`.bf .card[data-cid="${id}"]`));
    const m = t.menu();
    for (const label of [
      "Engager",
      "+1/+1 : ajouter",
      "Autre marqueur…",
      "Retourner face cachée",
      "Créer une copie (jeton)",
      "Vers le cimetière",
      "Vers l'exil",
      "Dessous de la bibliothèque",
    ])
      assert.ok(m.includes(label), "menu : " + label);
    t.clickMenu("+1/+1 : ajouter");
    await t.painted();
    assert.equal(
      t.$(`.bf .card[data-cid="${id}"] .ctrs span`).textContent,
      "+1/+1 ×1",
    );
  });

  test("marqueurs courants en un clic dans le sous-menu Marqueurs", async () => {
    const { t } = await seated();
    const id = myZone(t, "hand")[0];
    await t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    t.rightClick(t.$(`.bf .card[data-cid="${id}"]`));
    const sub = t
      .$$("#menu .smenu")
      .find((s) => s.querySelector(".subt span").textContent === "Marqueurs");
    const labels = Array.from(sub.querySelectorAll(".subm button")).map(
      (b) => b.firstChild.textContent,
    );
    for (const l of [
      "Charge",
      "Histoire",
      "Bouclier",
      "Étourdissement",
      "Temps",
    ])
      assert.ok(labels.includes(l), "marqueur : " + l + " / " + labels);
    t.clickMenu("Charge", "Marqueurs");
    await t.painted();
    assert.equal(t.run(`S.cards["${id}"].counters.charge`), 1);
    assert.equal(
      t.$(`.bf .card[data-cid="${id}"] .ctrs span`).textContent,
      "charge ×1",
    );
  });

  test("force et endurance : pastille sur la carte, bonus et marqueurs répercutés", async () => {
    const { t } = await seated();
    const id = cardsNamed(t, "Judith, the Scourge Diva")[0].id;
    assert.equal(t.run(`S.cards["${id}"].pt`), "2/2");
    await t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    await t.painted();
    const card = () => t.$(`.bf .card[data-cid="${id}"]`);
    const badge = () => card().querySelector(".ptb");
    assert.equal(badge().textContent, "2/2");
    assert.equal(badge().className, "ptb");

    t.rightClick(card());
    for (const label of [
      "+1/+1 jusqu'à la fin du tour",
      "-1/-1 jusqu'à la fin du tour",
      "Autre bonus jusqu'à la fin du tour…",
      "+1/+1 permanent",
      "-1/-1 permanent",
      "Autre bonus permanent…",
    ])
      assert.ok(t.menu().includes(label), "menu : " + label);
    t.clickMenu("+1/+1 jusqu'à la fin du tour");
    await t.painted();
    assert.equal(badge().textContent, "3/3");
    assert.equal(badge().className, "ptb up");

    t.rightClick(card());
    t.clickMenu("+1/+1 permanent");
    await t.painted();
    assert.equal(badge().textContent, "4/4");

    // bonus personnalisé : une case force, une case endurance
    t.rightClick(card());
    t.clickMenu("Autre bonus permanent…");
    assert.match(t.$("#ask").textContent, /\//);
    assert.equal(t.$("#askp").value, "+1");
    assert.equal(t.$("#askt").value, "+1");
    t.$("#askp").value = "-4";
    t.$("#askt").value = "0";
    t.$("#askok").click();
    await t.painted();
    assert.equal(badge().textContent, "0/4");
    assert.equal(badge().className, "ptb mix");

    t.rightClick(card());
    t.clickMenu("-1/-1 : ajouter");
    await t.painted();
    t.rightClick(card());
    assert.ok(
      !t.menu().some((l) => /: retirer/.test(l)),
      "pas d'entrée « retirer » : +1/+1 et -1/-1 s'annulent",
    );
    t.clickMenu("+1/+1 : ajouter");
    await t.painted();
    assert.equal(card().querySelectorAll(".ctrs span").length, 0);
    assert.equal(badge().textContent, "0/4");

    t.rightClick(card());
    const reset = t.menu().find((l) => /^Retirer les bonus/.test(l));
    assert.equal(reset, "Retirer les bonus (-2/+2)");
    t.clickMenu(reset);
    await t.painted();
    assert.equal(badge().textContent, "2/2");
    assert.equal(badge().className, "ptb");
  });

  test("régression : une carte sans force ni endurance n'affiche ni pastille ni texte « null »", async () => {
    const { t } = await seated();
    const id = cardsNamed(t, "Sol Ring")[0].id;
    await t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    await t.painted();
    const el = t.$(`.bf .card[data-cid="${id}"]`);
    assert.equal(el.querySelector(".ptb"), null);
    assert.doesNotMatch(el.textContent, /null/);
    t.run(
      `0, showPreview(document.querySelector('.bf .card[data-cid="${id}"]'))`,
    );
    assert.doesNotMatch(t.$("#preview").textContent, /null/);
  });

  test("l'aperçu agrandi liste tous les modificateurs de la créature", async () => {
    const { t } = await seated();
    const id = cardsNamed(t, "Judith, the Scourge Diva")[0].id;
    await t.act({
      type: "move",
      cid: id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    await t.painted();
    const show = () =>
      t.run(
        `0, showPreview(document.querySelector('.bf .card[data-cid="${id}"]'))`,
      );
    show();
    assert.equal(
      t.$("#preview .pmods"),
      null,
      "rien à lister sans modificateur",
    );

    await t.act({ type: "counter", cid: id, k: "+1/+1", d: 2 });
    await t.act({ type: "counter", cid: id, k: "charge", d: 3 });
    await t.act({ type: "pt", cid: id, p: 3, t: -1 });
    await t.act({ type: "pt", cid: id, p: -1, t: -1, eot: true });
    await t.painted();
    show();
    const rows = t
      .$$("#preview .pmods li")
      .map((li) => li.textContent.replace(/\s+/g, " ").trim());
    assert.deepEqual(rows, [
      "Imprimée 2/2",
      "Marqueurs +1/+1 ×2 +2/+2",
      "Marqueurs charge ×3",
      "Bonus permanent +3/-1",
      "Jusqu'à la fin du tour -1/-1",
      "Total 6/2",
    ]);
    // les marqueurs ne sont plus répétés sous l'aperçu (Judith est un proxy : seul le rappel Alt)
    assert.equal(t.$("#preview .pinfo").textContent, "Alt : carte originale");
  });

  test("la pastille suit la face visible d'une carte double face", async () => {
    const { t } = await seated();
    const v = cardsNamed(t, "Vincent Valentine // Galian Beast")[0];
    await t.act({
      type: "move",
      cid: v.id,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    await t.painted();
    const badge = () => t.$(`.bf .card[data-cid="${v.id}"] .ptb`).textContent;
    assert.equal(badge(), "2/2");
    await t.act({ type: "transform", cid: v.id });
    await t.painted();
    assert.equal(badge(), "5/5");
  });

  test("réglages : un panneau à part, à l'écart des boutons de jeu", async () => {
    const { t } = await seated();
    const top = [...t.$("#top").children].map((e) => e.id || e.className);
    // les boutons de jeu d'abord, puis une séparation, puis les réglages
    assert.ok(top.indexOf("bset") > top.indexOf("bturn"));
    assert.ok(
      top.slice(top.indexOf("bturn"), top.indexOf("bset")).includes("tsep"),
    );
    for (const id of [
      "blayout",
      "btrim",
      "bsound",
      "showcur",
      "showlog",
      "pipe",
    ])
      assert.ok(t.$("#setp #" + id), id + " dans les réglages");
    const p = t.$("#setp");
    assert.ok(p.hidden);
    t.$("#bset").click();
    assert.ok(!p.hidden);
    assert.equal(t.$("#bset").getAttribute("aria-expanded"), "true");
    // un réglage ne ferme pas le panneau
    t.$("#btrim").click();
    assert.ok(!p.hidden);
    // le journal se règle aussi d'ici
    t.$("#showlog").click();
    assert.equal(
      t.document.body.classList.contains("nolog"),
      !t.$("#showlog").checked,
    );
    // Échap ou un clic ailleurs le ferment
    t.run(
      'document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))',
    );
    assert.ok(p.hidden);
    t.$("#bset").click();
    t.run(
      'document.querySelector("#table").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }))',
    );
    assert.ok(p.hidden);
  });

  test("régression : aucune fenêtre n'affiche d'élément brut « [object … ] »", async () => {
    const { t } = await seated();
    t.$("#bhelp").click();
    assert.doesNotMatch(t.$("#modal").textContent, /\[object/);
    assert.match(t.$("#modal").textContent, /Piocher/);
    t.$("#btoken").click();
    assert.doesNotMatch(t.$("#modal").textContent, /\[object/);
    t.$("#bdeck").click();
    assert.doesNotMatch(t.$("#modal").textContent, /\[object/);
  });

  test("en français : noms de jetons traduits (journal, carte, fenêtre), recherche par nom français", async () => {
    const t = await open({
      editor: {
        ...editorDeck([
          { name: JUDITH, cmd: true },
          { name: "Young Pyromancer" },
          { name: "Mountain", qty: 20 },
        ]),
        lang: "fr",
      },
    });
    const fr = (n) => t.run(`frTokName(${JSON.stringify(n)})`);
    assert.equal(fr("Elf Warrior"), "Guerrier elfe");
    assert.equal(fr("Eldrazi Spawn"), "Rejeton eldrazi");
    assert.equal(fr("Treasure"), "Trésor");
    assert.equal(fr("Dinosaur // Treasure"), "Dinosaure // Trésor");
    assert.equal(fr("The Monarch"), "Le monarque");
    assert.equal(
      fr("Elspeth, Sun's Champion Emblem"),
      "Emblème : Elspeth, Sun's Champion",
    );
    assert.equal(
      fr("Zombie Frobnicator"),
      "",
      "mot inconnu : nom anglais gardé",
    );
    assert.equal(t.run(`enTokQuery("Guerrier elfe")`), "elf warrior");
    assert.equal(t.run(`enTokQuery("trésor")`), "treasure");
    assert.equal(t.run(`enTokQuery("Krrk")`), "Krrk");
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    t.$("#btoken").click();
    await waitFor(() => t.$$("#tkdeck .cell").length === 1, {
      msg: "jeton du deck",
    });
    assert.match(t.$("#tkdeck .cell small").textContent, /^Élémental 1\/1/);
    t.$("#tkdeck .cell").click();
    await new Promise((r) => setTimeout(r, 15));
    await t.painted();
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /crée un jeton Élémental 1\/1\./,
    );
    const tk = cardsNamed(t, "Elemental")[0];
    assert.equal(tk.fn, "Élémental");
  });

  test("champ de bataille vide : création de jeton", async () => {
    const { t } = await seated();
    t.rightClick(t.$(".board.me .bf"));
    t.clickMenu("Créer un jeton…");
    t.$("#tkname").value = "Zombie";
    t.$("#tkfree").click();
    await t.painted();
    const tk = t.$(".board.me .bf .card.token");
    assert.ok(tk);
    assert.match(tk.textContent, /Zombie/);
  });
});

describe("identité du joueur", () => {
  test("régression : un second onglet du même navigateur ne prend pas l'identité de l'onglet en jeu", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const hostId = host.run("myId");
    // le second onglet partage le localStorage du premier (même navigateur)
    const shared = {
      "cmdtable-ids": host.run('JSON.parse(localStorage["cmdtable-ids"])'),
      "cmdtable-live": host.run(
        'JSON.parse(localStorage["cmdtable-live"] || "{}")',
      ),
    };
    const tab2 = await open({
      hub,
      editor: DECK,
      ...proxyFolder(),
      local: shared,
    });
    await tab2.join(code, "Carol");
    assert.notEqual(tab2.run("myId"), hostId, "nouvelle identité");
    await tab2.pickEditorDeck("Rakdos");
    await tab2.play();
    await waitFor(() => host.run("S.order.length") === 2, {
      msg: "Carol installée",
    });
  });

  test("un onglet rouvert retrouve sa place si plus aucun onglet ne l'utilise, et F5 garde l'identité", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    // identité enregistrée mais plus utilisée (onglet fermé depuis longtemps)
    const g = await open({
      hub,
      editor: DECK,
      ...proxyFolder(),
      local: {
        "cmdtable-ids": { [code]: "ancien" },
        "cmdtable-live": { ancien: Date.now() - 60000 },
      },
    });
    await g.join(code);
    assert.equal(g.run("myId"), "ancien");
    // même onglet rechargé : l'identité vient de sessionStorage, même si elle vient de battre
    assert.equal(
      g.run(`sessionStorage.getItem("cmdtable-id-${code}")`),
      '"ancien"',
    );
    assert.ok(
      g.run(`JSON.parse(localStorage["cmdtable-live"]).ancien`) >
        Date.now() - 5000,
    );
    void host;
  });
});

describe("multijoueur", () => {
  test("chacun voit le plateau de l'autre, et le compte des joueurs suit les arrivées", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    assert.equal(host.$("#pcount").textContent, "1 joueur à table");
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    await host.painted();
    assert.equal(host.$("#pcount").textContent, "2 joueurs à table");
    assert.equal(guest.$("#pcount").textContent, "2 joueurs à table");
    const opp = host.$("#opps .board");
    assert.match(opp.querySelector(".pname").textContent, /Bob/);
    assert.ok(opp.querySelector(".pile.library .card.back"));
    assert.equal(opp.querySelector(".handchip b").textContent, "7");
    assert.match(guest.$("#opps .pname").textContent, /Alice/);
  });

  test("régression : l'hôte attribue une action à l'auteur de la connexion, pas au « by » annoncé", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const hostId = host.run("myId");
    guest.run(
      `hostConn.send({ t: "act", a: { type: "chat", text: "coucou", by: ${JSON.stringify(hostId)}, ts: Date.now() } })`,
    );
    await waitFor(() => /coucou/.test(host.run("S.log[S.log.length - 1].m")));
    assert.equal(host.run("S.log[S.log.length - 1].m"), "Bob : coucou");
  });

  test("régression : un clic sur ± compte même si le plateau est redessiné entre l'appui et le relâchement", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    await host.painted();
    const hostId = host.run("myId");
    const life0 = host.run("me().life");
    const w = host.window,
      Ev = w.PointerEvent || w.MouseEvent,
      o = { bubbles: true, button: 0, clientX: 5, clientY: 5 };
    const minus = host.$(".board.me [data-life] button");
    minus.dispatchEvent(new Ev("pointerdown", o));
    // l'autre joueur perd des PV au même moment : le plateau est redessiné
    await guest.act({ type: "life", pid: guest.run("myId"), d: -1 });
    await waitFor(
      () =>
        host.run(
          "S.players[" + JSON.stringify(guest.run("myId")) + "].life",
        ) ===
        life0 - 1,
    );
    await host.painted();
    assert.ok(!minus.isConnected, "le bouton a été remplacé");
    minus.dispatchEvent(new Ev("pointerup", o));
    await waitFor(() => host.run("me().life") === life0 - 1, {
      msg: "PV de l'hôte",
    });
    // une seule fois, même si un clic suit
    minus.dispatchEvent(
      new w.MouseEvent("click", { bubbles: true, detail: 1 }),
    );
    await host.painted();
    assert.equal(host.run("me().life"), life0 - 1);
    assert.ok(hostId);
  });

  test("quand un joueur quitte la table, son plateau disparaît et le compte est mis à jour", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    guest.$("#bleave").click();
    guest.$("#askok").click();
    await waitFor(() => host.run("S.order.length") === 1, { msg: "départ" });
    await host.painted();
    assert.equal(host.$("#pcount").textContent, "1 joueur à table");
    assert.equal(host.$$("#opps [data-board]").length, 0);
    assert.ok(!guest.$("#lobby").hidden, "l'invité revient à l'accueil");
  });

  test("⌂ chez l'hôte : la table est mise en pause, sans confirmation, et reprend à son retour", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    assert.equal(host.$("#bhome").getAttribute("href"), "index.html");
    assert.equal(host.$("#lobby a.home").getAttribute("href"), "index.html");
    await host.act({ type: "life", pid: host.run("myId"), d: -5 });
    host.run("nav = (u) => (window.went = u)");
    host.$("#bhome").click();
    assert.ok(!host.run("!!$('#ask')._done"), "pas de confirmation");
    await waitFor(() => host.run("window.went") === "index.html", {
      msg: "navigation",
    });
    // la table est gardée, et l'invité sait que l'hôte reviendra
    const save = host.run("store('cmdtable-save')");
    assert.equal(save.code, code);
    await waitFor(() => /pause/i.test(guest.$("#status").textContent), {
      msg: "table en pause chez l'invité",
    });
    assert.ok(guest.$("#lobby").hidden, "l'invité reste à la table");
    // l'hôte revient : même code, même partie, l'invité se reconnecte seul
    const again = await open({
      hub,
      local: {
        "cmdtable-save": save,
        "cmdtable-ids": host.run("store('cmdtable-ids')"),
      },
    });
    again.$("#lresume").click();
    await waitFor(() => guest.$("#status").textContent === "Connecté", {
      msg: "reconnexion de l'invité",
      timeout: 15000,
    });
    assert.equal(again.run("me().life"), 35);
    await waitFor(
      () => again.run(`S.players[${JSON.stringify(guest.run("myId"))}].online`),
      { msg: "invité en ligne" },
    );
  });

  test("régression : ⌂ ne montre pas l'accueil de la table avant de partir vers l'accueil du site", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    for (const t of [guest, host]) {
      t.run("nav = (u) => (window.went = u)");
      t.$("#bhome").click();
      assert.ok(t.$("#lobby").hidden, "accueil de la table caché");
      assert.ok(!t.$("#app").hidden, "la table reste affichée");
      await waitFor(() => t.run("window.went") === "index.html", {
        msg: "navigation",
      });
      assert.ok(t.$("#lobby").hidden, "toujours caché au départ");
      // page reprise du cache par « Précédent » : l'accueil de la table revient
      const ev = new t.window.Event("pageshow");
      ev.persisted = true;
      t.window.dispatchEvent(ev);
      assert.ok(!t.$("#lobby").hidden, "accueil de la table au retour");
      assert.ok(t.$("#app").hidden);
    }
  });

  test("⌂ chez un invité : il garde son plateau et peut revenir d'un clic", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const gid = guest.run("myId");
    guest.run("nav = (u) => (window.went = u)");
    guest.$("#bhome").click();
    assert.ok(!guest.run("!!$('#ask')._done"), "pas de confirmation");
    await waitFor(() => guest.run("window.went") === "index.html", {
      msg: "navigation",
    });
    await waitFor(
      () => host.run(`S.players[${JSON.stringify(gid)}].online`) === false,
      { msg: "hors ligne chez l'hôte" },
    );
    assert.equal(host.run("S.order.length"), 2, "plateau gardé");
    // de retour sur la page de la table : un bouton pour revenir à sa place
    const back = guest.$("#lrejoin");
    assert.ok(!back.hidden);
    assert.match(back.textContent, new RegExp(code));
    back.click();
    await waitFor(() => guest.$("#status").textContent === "Connecté");
    assert.equal(guest.run("myId"), gid);
    await waitFor(() => host.run(`S.players[${JSON.stringify(gid)}].online`), {
      msg: "de retour en ligne",
    });
    // « Quitter » reste le départ définitif, et oublie la table
    guest.$("#bleave").click();
    guest.$("#askok").click();
    await waitFor(() => host.run("S.order.length") === 1, { msg: "départ" });
    assert.ok(guest.$("#lrejoin").hidden);
  });

  test("régression : une connexion à l'hôte qui ne répond jamais est relancée, avec un message clair", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const g = await open({ hub, editor: DECK, ...proxyFolder() });
    g.run("CONN_MS = 300");
    hub.stall = 2;
    g.$("#lname").value = "Bob";
    g.$("#lcode").value = code;
    g.$("#ljoin").click();
    assert.equal(g.$("#status").textContent, "Connexion à la table…");
    // après deux essais sans réponse : l'explication probable, et on réessaie toujours
    await waitFor(() => /impossible/.test(g.$("#status").textContent), {
      msg: "statut après deux essais",
      timeout: 10000,
    });
    assert.match(g.$("#status").title, /VPN/);
    assert.match(g.$("#toast").textContent, /VPN/);
    assert.equal(g.$("#toast").style.display, "block");
    await waitFor(() => g.$("#status").textContent === "Connecté", {
      msg: "troisième essai",
      timeout: 15000,
    });
    await waitFor(() => host.run("conns.length") === 1, { msg: "chez l'hôte" });
    assert.equal(g.run("stuckN"), 0);
  });

  test("un joueur dont la connexion tombe est compté hors ligne", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    guest.run("left = true, hostConn.close()");
    await waitFor(
      () => host.$("#pcount").textContent === "1 joueur à table · 1 hors ligne",
      { msg: "hors ligne" },
    );
    assert.match(host.$("#opps .pname").textContent, /hors ligne/);
  });

  test("l'hôte peut retirer un joueur de la table", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    await host.painted();
    host.rightClick(host.$("#opps .bhead .pname"));
    host.clickMenu("Retirer Bob de la table");
    host.$("#askok").click();
    await waitFor(() => guest.run("S.order.length") === 1, { msg: "retiré" });
    assert.equal(guest.run("!!me()"), false);
  });

  test("une image proxy locale arrive chez les autres joueurs, même arrivés après", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const key = cardsNamed(host, JUDITH)[0].img;
    const guest = await open({ hub });
    await guest.join(code);
    await waitFor(() => guest.run(`IMG.has(${JSON.stringify(key)})`), {
      msg: "image reçue",
    });
    assert.equal(
      guest.run(`IMG.get(${JSON.stringify(key)})`),
      "data:image/jpeg;base64,judith.png",
    );
    const el = guest.$("#opps .pile.command .card");
    assert.match(el.style.backgroundImage, /judith\.png/);
  });

  test("blessures de commandant : le compteur par commandant retire des PV chez tout le monde", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const hostCmd = cardsNamed(host, JUDITH).find(
      (c) => c.owner === host.run("myId"),
    );
    guest.$(".board.me [data-cmdd]").click();
    assert.match(guest.$("#modal h2").textContent, /Blessures de commandant/);
    const plus = guest.$(`[data-cd="${hostCmd.id}:1"]`);
    plus.click();
    await waitFor(
      () => host.run(`S.players["${guest.run("myId")}"].life`) === 39,
    );
    guest.$(`[data-cd="${hostCmd.id}:1"]`).click();
    await waitFor(() => guest.run("me().life") === 38);
    await host.painted();
    await guest.painted();
    const tile = host.$(`#opps [data-ctile$="|${hostCmd.id}"]`);
    assert.equal(tile.querySelector("b").textContent, "2");
    assert.match(guest.$("#cdbox b:not(.lethal)").textContent, /Bob/);
    assert.match(guest.$("#cdbox .cdrow b").textContent, /2 \/ 21/);
  });

  test("chaque joueur affiche une pastille par commandant adverse : clic +1, clic droit −1", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    await host.painted();
    await guest.painted();
    const hostCmd = host.run("me().zones.command[0]"),
      guestId = guest.run("myId");
    // chez l'hôte, sur le plateau de Bob : la pastille du commandant d'Alice
    const tile = () => host.$(`[data-ctile="${guestId}|${hostCmd}"]`);
    assert.ok(tile(), "pastille affichée sans blessure");
    assert.ok(tile().classList.contains("zero"));
    assert.ok(tile().classList.contains("edit"), "Alice possède ce commandant");
    tile().click();
    tile().click();
    await waitFor(() => guest.run("me().life") === 38, { msg: "2 blessures" });
    await host.painted();
    assert.equal(tile().querySelector("b").textContent, "2");
    host.rightClick(tile());
    await waitFor(() => guest.run("me().life") === 39, { msg: "−1" });
    // chez Bob, sur son propre plateau, la même pastille est visible et modifiable
    await guest.painted();
    const mine = guest.$(`.board.me [data-ctile="${guestId}|${hostCmd}"]`);
    assert.equal(mine.querySelector("b").textContent, "1");
    assert.ok(mine.classList.contains("edit"));
    // pas de pastille pour son propre commandant
    const own = guest.run("me().zones.command[0]");
    assert.equal(guest.$(`.board.me [data-ctile="${guestId}|${own}"]`), null);
  });

  test("21 blessures d'un même commandant : le joueur est signalé mort et peut se déclarer éliminé", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const hostCmd = host.run("me().zones.command[0]"),
      guestId = guest.run("myId");
    await host.act({ type: "cmd", pid: guestId, cid: hostCmd, d: 21 });
    await waitFor(() => guest.run("me().cmd")[hostCmd] === 21);
    await guest.painted();
    assert.ok(
      guest
        .$(`.board.me [data-ctile="${guestId}|${hostCmd}"]`)
        .classList.contains("lethal"),
    );
    const dead = guest.$(".board.me .tag.dead");
    // nom du proxy (variante de l'éditeur), comme dans le journal
    assert.match(dead.textContent, /21 blessures de Dame Papillon/);
    assert.match(
      guest.$("#banner").textContent,
      /Bob : 21 blessures de Dame Papillon/,
    );
    dead.querySelector(".concede").click();
    await waitFor(() => host.run(`S.players["${guestId}"].out`) === true, {
      msg: "éliminé",
    });
  });

  test("clic droit sur son commandant : infliger des blessures à un adversaire", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const cmd = host.run("me().zones.command[0]");
    await host.act({
      type: "move",
      cid: cmd,
      to: { pid: host.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    host.rightClick(host.$(`.bf .card[data-cid="${cmd}"]`));
    host.clickMenu("Infliger 1 blessure de commandant à Bob");
    await waitFor(() => guest.run("me().life") === 39);
    assert.equal(guest.run(`me().cmd["${cmd}"]`), 1);
    // la sortie de la zone de commandement a aussi fait monter la taxe
    assert.equal(host.$(".board.me .pile.command .tax").textContent, "+2");
  });

  test("finir la partie affiche le résultat chez tous, puis une nouvelle partie repart à zéro", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    await host.act({ type: "life", pid: host.run("myId"), d: -12 });
    host.$("#bend").click();
    host.$("#endwin").value = guest.run("myId");
    host.$("#endok").click();
    await waitFor(() => guest.$("#over").style.display === "grid", {
      msg: "fin",
    });
    await host.painted();
    assert.equal(host.$("#over").style.display, "grid");
    assert.match(guest.$("#over").textContent, /Victoire de Bob/);
    // régression : le tableau des scores affichait « [object HTMLSpanElement] »
    assert.doesNotMatch(guest.$("#over").textContent, /object/);
    assert.match(guest.$("#over .score").textContent, /Alice♥ 28Rakdos/);
    guest.$("#onew").click();
    await waitFor(() => host.run("S.over") === null, {
      msg: "nouvelle partie",
    });
    await host.painted();
    assert.equal(host.$("#over").style.display, "none");
    assert.equal(host.run("me().life"), 40);
    assert.equal(host.run("me().zones.hand.length"), 7);
  });

  test("l'hôte qui recharge la page peut reprendre sa table avec le même code", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    await host.act({ type: "life", pid: host.run("myId"), d: -5 });
    host.run("saveHost()");
    const local = {
      "cmdtable-save": host.run("store('cmdtable-save')"),
      "cmdtable-ids": host.run("store('cmdtable-ids')"),
    };
    host.run("left = true, peer.destroy()");
    const again = await open({ hub, local });
    const btn = again.$("#lresume");
    assert.ok(!btn.hidden);
    assert.match(btn.textContent, new RegExp(code));
    btn.click();
    await waitFor(() => !again.$("#app").hidden);
    assert.equal(again.run("code"), code);
    assert.equal(again.run("me().life"), 35);
  });
});

describe("combat", () => {
  /** met en jeu un Relentless Rats du joueur et renvoie son id */
  async function ratOnField(t) {
    const id = t.run(`(() => {
      const c = me().zones.library.concat(me().zones.hand).map((id) => S.cards[id]).find((c) => c.name === "Relentless Rats");
      act({ type: "move", cid: c.id, to: { pid: myId, zone: "battlefield" }, x: 30, y: 30 });
      return c.id;
    })()`);
    await waitFor(() => t.$(`.bf .card[data-cid="${id}"]`));
    return id;
  }
  test("déclarer une attaque en quelques clics : attaquant, bloqueur, chacun valide chaque étape, puis fin du combat", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    // le tirage au sort (au dernier « garder ») désigne Alice
    guest.run("pickFirst = () => S.order[0]");
    host.$("#bkeep").click();
    guest.$("#bkeep").click();
    await waitFor(() => host.run("!!S.first"), { msg: "tirage au sort" });
    const rat = await ratOnField(host),
      grat = await ratOnField(guest);
    // (la fiche de test des rats n'a pas de force : on la fixe à 2/2)
    await host.act({ type: "fixpt", cids: [rat], p: 2, t: 2 });
    // un seul adversaire : l'attaque démarre sans fenêtre de choix
    host.$("#battack").click();
    await waitFor(() => guest.$("#combatbar"), {
      msg: "barre de combat chez l'invité",
    });
    assert.match(guest.$("#combatbar").textContent, /Alice → Bob/);
    assert.match(
      guest.$("#combatbar").textContent,
      /Alice choisit ses attaquants/,
    );
    // un clic sur la créature la fait attaquer (au lieu de l'engager)
    press(host, host.$(`.bf .card[data-cid="${rat}"]`));
    await waitFor(() => guest.$(`.bf .card[data-cid="${rat}"] .cbtag`), {
      msg: "pastille d'attaque",
    });
    assert.match(
      guest.$(`.bf .card[data-cid="${rat}"] .cbtag`).textContent,
      /Bob/,
    );
    assert.equal(host.run(`S.cards["${rat}"].tapped`), false);
    host.$("#cbok").click();
    await waitFor(() => guest.$("#combatbar .cbready.on"));
    assert.equal(
      host.run("S.combat.step"),
      "attack",
      "l'invité n'a pas encore validé",
    );
    guest.$("#cbok").click();
    await waitFor(() => host.run("S.combat && S.combat.step") === "block");
    assert.equal(
      host.run(`S.cards["${rat}"].tapped`),
      true,
      "attaquant engagé",
    );
    // ce que Bob perd s'il ne bloque pas : dans sa barre, et à côté de ses PV chez tous
    await guest.painted();
    assert.match(
      guest.$("#combatbar .cbthreat").textContent,
      /^Sans blocage : −2 PV \(40 → 38\)$/,
    );
    await host.painted();
    assert.equal(host.$("#opps .lthreat").textContent, "−2");
    assert.equal(
      host.$(".board.me .lthreat"),
      null,
      "Alice n'est pas attaquée",
    );
    assert.equal(host.$("#combatbar .cbthreat"), null);
    // un seul attaquant : un clic sur sa créature la fait bloquer
    press(guest, guest.$(`.bf .card[data-cid="${grat}"]`));
    await waitFor(() =>
      /avec tes blocages : −0/.test(
        (guest.$("#combatbar .cbthreat") || {}).textContent,
      ),
    );
    await waitFor(() => host.$(`.bf .card[data-cid="${grat}"] .cbtag.blk`), {
      msg: "pastille de blocage",
    });
    // l'attaquant n° 1 porte un bouclier, son bloqueur le numéro 1
    assert.equal(
      host.$(`.bf .card[data-cid="${rat}"] .cbtag`).textContent,
      "1Bob",
    );
    assert.ok(
      host.$(`.bf .card[data-cid="${rat}"] .cbtag use[href="#i-shield"]`),
    );
    assert.equal(
      host.$(`.bf .card[data-cid="${grat}"] .cbtag`).textContent,
      "1",
    );
    guest.$("#cbok").click();
    host.$("#cbok").click();
    await waitFor(() => host.run("S.combat && S.combat.step") === "damage");
    await host.painted();
    assert.match(
      host.$("#combatbar").textContent,
      /Aucune blessure aux joueurs/,
    );
    // un seul bouton, chez l'attaquant ; le défenseur attend
    assert.equal(host.$("#cbok").textContent, "Terminer le combat");
    assert.equal(host.$("#cbnodmg"), null, "rien à infliger");
    assert.equal(host.$("#cbcancel"), null);
    await guest.painted();
    assert.equal(guest.$("#cbok"), null);
    assert.match(guest.$("#combatbar").textContent, /Alice termine le combat/);
    host.$("#cbok").click();
    await waitFor(() => host.run("S.combat") === null, {
      msg: "fin du combat",
    });
    await host.painted();
    assert.equal(host.$("#combatbar"), null);
  });

  test("plusieurs adversaires : on choisit qui attaquer ; l'attaquant peut annuler", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    await guestOf(hub, code);
    await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 3);
    await host.painted();
    host.$("#battack").click();
    const pills = host.$$(".cbpls [data-def]");
    assert.equal(pills.length, 2);
    assert.equal(host.$("#cbgo").disabled, true);
    pills[1].click();
    host.$("#cbgo").click();
    await waitFor(() => host.run("S.combat"));
    assert.deepEqual(host.run("S.combat.defs"), [pills[1].dataset.def]);
    await host.painted();
    host.$("#cbcancel").click();
    await waitFor(() => host.run("S.combat") === null);
  });
});

describe("groupes de cartes identiques", () => {
  test("des jetons identiques se groupent en une pile ×N, et on peut en sortir", async () => {
    const { t } = await seated();
    const me = t.run("myId");
    for (let k = 0; k < 3; k++)
      await t.act({
        type: "token",
        pid: me,
        card: {
          id: "g" + k,
          name: "Goblin",
          tl: "Token Creature — Goblin",
          pt: "1/1",
          x: 5 + k * 9,
          y: 5,
        },
      });
    await t.painted();
    assert.equal(t.$$(".bf .card[data-cid^='g']").length, 3);
    // clic droit : grouper les cartes identiques
    t.rightClick(t.$('.bf .card[data-cid="g0"]'));
    assert.ok(t.menu().includes("Grouper les cartes identiques (3)"));
    t.clickMenu("Grouper les cartes identiques");
    await waitFor(() => t.$(".bf .card.grouped"), { msg: "pile groupée" });
    await t.painted();
    assert.equal(t.$$(".bf .card[data-cid^='g']").length, 1);
    assert.equal(t.$(".bf .card.grouped .gcount").textContent, "×3");
    // un clic engage tout le groupe
    press(t, t.$(".bf .card.grouped"));
    await waitFor(
      () => t.run(`["g0","g1","g2"].every((id) => S.cards[id].tapped)`),
      {
        msg: "groupe engagé",
      },
    );
    await t.painted();
    // X sur la pile survolée : une carte sort du groupe
    t.run(`hover = document.querySelector(".bf .card.grouped")`);
    t.run(
      `document.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true }))`,
    );
    await waitFor(() => t.$$(".bf .card[data-cid^='g']").length === 2, {
      msg: "une carte sortie",
    });
    assert.equal(t.$(".bf .card.grouped .gcount").textContent, "×2");
    // menu : dégrouper tout
    t.rightClick(t.$(".bf .card.grouped"));
    assert.equal(t.$("#menu .mh").textContent, "Groupe de 2 cartes identiques");
    t.clickMenu("Dégrouper tout");
    await waitFor(() => !t.$(".bf .card.grouped"), { msg: "plus de groupe" });
    await t.painted();
    assert.equal(t.$$(".bf .card[data-cid^='g']").length, 3);
  });

  test("des cartes différentes sélectionnées se groupent en une pile où chacune reste visible", async () => {
    const { t } = await seated();
    const me = t.run("myId");
    const toks = [
      ["t0", "Treasure", "Token Artifact — Treasure"],
      ["t1", "Clue", "Token Artifact — Clue"],
      ["t2", "Food", "Token Artifact — Food"],
    ];
    for (const [id, name, tl] of toks)
      await t.act({
        type: "token",
        pid: me,
        card: { id, name, tl, x: 5 + 10 * +id[1], y: 40 },
      });
    await t.painted();
    t.run(`["t0", "t1", "t2"].forEach((id) => sel.add(id)); render()`);
    await t.painted();
    t.rightClick(t.$('.bf .card[data-cid="t1"]'));
    t.clickMenu("Grouper toute la sélection (cartes différentes)");
    await waitFor(() => t.run("Core.grpMixed(S.cards.t0)"), { msg: "pile" });
    await t.painted();
    // toutes visibles, celle du clic droit au-dessus avec le compte, les autres décalées
    const el = (id) => t.$(`.bf .card[data-cid="${id}"]`);
    assert.ok(
      ["t0", "t1", "t2"].every((id) => el(id)),
      "trois cartes affichées",
    );
    assert.equal(el("t1").querySelector(".gcount").textContent, "×3");
    assert.ok(!el("t0").querySelector(".gcount"));
    assert.ok(el("t0").classList.contains("gpile"));
    assert.notEqual(el("t0").style.getPropertyValue("--gi"), "0");
    assert.equal(el("t1").style.getPropertyValue("--gi"), "0");
    assert.ok(
      !el("t1").classList.contains("grouped"),
      "pas l'ombre d'une pile identique",
    );
    // un clic engage toute la pile
    press(t, el("t2"));
    await waitFor(
      () => t.run(`["t0","t1","t2"].every((id) => S.cards[id].tapped)`),
      { msg: "pile engagée" },
    );
    // clic droit sur une carte du dessous : c'est elle qui sort
    t.rightClick(el("t0"));
    assert.equal(t.$("#menu .mh").textContent, "Groupe de 3 cartes");
    t.clickMenu("Sortir cette carte du groupe");
    await waitFor(() => !t.run("S.cards.t0.grp"), { msg: "t0 sortie" });
    assert.ok(t.run("Core.grpMixed(S.cards.t2)"));
    await t.painted();
    assert.equal(el("t1").querySelector(".gcount").textContent, "×2");
  });
});

describe("tour suivant", () => {
  test("régression : N pendant le tour d'un autre joueur demande confirmation", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const hostId = host.run("myId");
    assert.equal(host.run("S.turn"), hostId);
    const key = (t) =>
      t.run(
        `document.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true }))`,
      );
    // l'invité appuie sur N pendant le tour de l'hôte : rien ne passe sans confirmation
    key(guest);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(host.run("S.turn"), hostId);
    assert.match(guest.$("#ask").textContent, /Ce n'est pas ton tour/);
    guest.$("#askno").click();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(host.run("S.turn"), hostId);
    // confirmé : le tour passe
    key(guest);
    await waitFor(() => guest.$("#askok"));
    guest.$("#askok").click();
    await waitFor(() => host.run("S.turn") !== hostId, { msg: "tour passé" });
    // le joueur actif passe son tour sans confirmation
    const gid = guest.run("myId");
    assert.equal(host.run("S.turn"), gid);
    await waitFor(() => guest.run("S.turn") === gid);
    key(guest);
    await waitFor(() => host.run("S.turn") === hostId, { msg: "tour rendu" });
  });
});

describe("main des adversaires et curseurs", () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  /** hôte (Alice) et deux invités (Bob, Carol) installés */
  async function threeSeats() {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const bob = await guestOf(hub, code);
    const carol = await open({ hub, editor: DECK, ...proxyFolder() });
    await carol.join(code, "Carol");
    await carol.pickEditorDeck("Rakdos");
    await carol.play();
    await waitFor(() => host.run("S.order.length") === 3);
    await waitFor(() => bob.run("S.order.length") === 3);
    await waitFor(() => carol.run("S.order.length") === 3);
    return { host, bob, carol };
  }
  const move = (t, sel) =>
    t.run(
      `document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 5, clientY: 5 }))`,
    );
  const curOf = (t, name) =>
    t
      .$$(".rcur")
      .find((e) => !e.hidden && e.querySelector("span").textContent === name);
  const fanOf = (t, name) =>
    t
      .$$("#opps .board")
      .find((b) => b.querySelector(".pname").textContent.startsWith(name))
      .querySelector(".handchip");

  test("la main d'un adversaire est un éventail de dos de cartes, avec leur nombre", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    await host.painted();
    const chip = host.$("#opps .handchip");
    assert.equal(chip.querySelectorAll(".ofan .ob").length, 7);
    assert.equal(chip.querySelector("b").textContent, "7");
    assert.equal(chip.title, "7 cartes en main");
    // l'invité pioche : l'éventail suit
    await guest.act({ type: "draw", pid: guest.run("myId"), n: 2 });
    await waitFor(() => host.$$("#opps .handchip .ofan .ob").length === 9, {
      msg: "9 dos de cartes",
    });
  });

  test("chacun voit le curseur des autres, posé sur la même carte, relayé par l'hôte", async () => {
    const { host, bob, carol } = await threeSeats();
    const cid = host.run("me().zones.library[0]");
    await host.act({
      type: "move",
      cid,
      to: { pid: host.run("myId"), zone: "battlefield" },
      x: 20,
      y: 20,
    });
    await waitFor(() => bob.$(`#opps .bf .card[data-cid="${cid}"]`));
    move(bob, `#opps .bf .card[data-cid="${cid}"]`);
    await waitFor(() => curOf(host, "Bob") && curOf(carol, "Bob"), {
      msg: "curseur de Bob chez Alice et Carol",
    });
    assert.deepEqual(carol.run(`curs[${JSON.stringify(bob.run("myId"))}]`), {
      a: "data-cid",
      v: cid,
      fx: 1,
      fy: 1,
    });
    assert.ok(!curOf(bob, "Bob"), "pas de curseur pour soi-même");
    // la souris quitte la fenêtre : le curseur disparaît chez les autres
    bob.run(
      `document.documentElement.dispatchEvent(new MouseEvent("mouseleave"))`,
    );
    await waitFor(() => !curOf(carol, "Bob"), { msg: "curseur caché" });
  });

  test("la carte survolée dans sa main se soulève dans l'éventail vu par les autres", async () => {
    const { host, bob, carol } = await threeSeats();
    await sleep(60);
    bob.run(
      `handLift = me().zones.hand[2]; curMove(0, 0, document.querySelector("#handbar"))`,
    );
    await waitFor(() => fanOf(carol, "Bob").querySelector(".ob.lift"), {
      msg: "carte soulevée chez Carol",
    });
    const obs = [...fanOf(carol, "Bob").querySelectorAll(".ofan .ob")];
    assert.equal(
      obs.findIndex((e) => e.classList.contains("lift")),
      2,
    );
    assert.ok(curOf(carol, "Bob"));
    assert.ok(fanOf(host, "Bob").querySelector(".ob.lift"));
    // un nouveau rendu garde la carte soulevée
    await host.act({ type: "life", pid: host.run("myId"), d: -1 });
    await waitFor(
      () =>
        carol.run(
          "S.players[" + JSON.stringify(host.run("myId")) + "].life",
        ) === 39,
    );
    await carol.painted();
    assert.ok(fanOf(carol, "Bob").querySelector(".ob.lift"));
  });

  test("l'hôte attribue le curseur à la connexion, pas au joueur annoncé, et refuse un message invalide", async () => {
    const { host, bob, carol } = await threeSeats();
    const aliceId = host.run("myId"),
      bobId = bob.run("myId");
    bob.run(
      `hostConn.send({ t: "cur", p: ${JSON.stringify(aliceId)}, z: { a: "data-head", v: ${JSON.stringify(aliceId)}, fx: 0.5, fy: 0.5 } })`,
    );
    await waitFor(() => curOf(carol, "Bob"), { msg: "curseur de Bob" });
    assert.ok(!curOf(carol, "Alice"));
    assert.equal(host.run(`curs[${JSON.stringify(bobId)}].a`), "data-head");
    // attribut hors liste : refusé, rien ne s'affiche
    bob.run(
      `hostConn.send({ t: "cur", z: { a: "onclick", v: "x", fx: 0, fy: 0 } })`,
    );
    await waitFor(() => !curOf(carol, "Bob"), { msg: "message refusé" });
    assert.equal(host.run(`curs[${JSON.stringify(bobId)}]`), null);
  });

  test("régression : au-dessus de l'en-tête de son plateau, le curseur vu par les autres est sur le même élément", async () => {
    const { bob, carol } = await threeSeats();
    const bobId = JSON.stringify(bob.run("myId"));
    // fausse mise en page : chaque élément de l'en-tête a sa boîte, différente
    // chez Bob (boutons −/+, poison, rangement) et chez Carol
    const fake = (t, boxes) =>
      t.run(`(() => {
        const boxes = ${JSON.stringify(boxes)};
        Element.prototype.getBoundingClientRect = function () {
          const k = Object.keys(boxes).find((s) => this.matches(s));
          const [l, tp, w, hh] = k ? boxes[k] : [0, 0, 0, 0];
          return { left: l, top: tp, width: w, height: hh, right: l + w, bottom: tp + hh };
        };
      })()`);
    fake(bob, {
      "[data-head]": [0, 500, 900, 30],
      ".pname": [0, 500, 100, 30],
      ".grp.life > b": [140, 500, 60, 30],
    });
    fake(carol, {
      "[data-head]": [0, 100, 600, 30],
      ".pname": [0, 100, 100, 30],
      ".grp.life > b": [110, 100, 60, 30],
    });
    // Bob survole le milieu de ses PV
    bob.run(
      `document.querySelector('#mine [data-head=' + JSON.stringify(myId) + '] .grp.life > b').dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 170, clientY: 515 }))`,
    );
    await waitFor(() => curOf(carol, "Bob"), { msg: "curseur de Bob" });
    assert.equal(carol.run(`curs[${bobId}].k`), "1:");
    // chez Carol : au milieu des PV de Bob (110 + 30, 100 + 15)
    assert.match(
      curOf(carol, "Bob").style.transform,
      /translate\(140px, ?115px\)/,
    );
  });

  test("on peut masquer les curseurs des autres dans les réglages", async () => {
    const { host, bob, carol } = await threeSeats();
    move(bob, `#opps [data-head="${host.run("myId")}"]`);
    await waitFor(() => curOf(carol, "Bob"));
    carol.$("#bset").click();
    const box = carol.$("#showcur");
    assert.equal(box.checked, true);
    box.checked = false;
    box.dispatchEvent(new carol.window.Event("change"));
    assert.ok(!curOf(carol, "Bob"));
    assert.equal(
      carol.run('JSON.parse(localStorage["cmdtable-cursors"])'),
      false,
    );
  });
});

describe("dos des cartes personnalisé", () => {
  const withBack = (back) => ({
    ...DECK,
    decks: [{ ...DECK.decks[0], back }],
  });
  const bg = (e) => (e ? e.style.backgroundImage : "");

  test("dos local de l'éditeur : pioche, face cachée, main vue par l'adversaire, partagé à la table", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub, editor: withBack(LIB_REF) });
    const back = host.run("me().back");
    assert.match(back, /^p:/, "image locale réduite et partagée par clé");
    assert.equal(host.run("store('cmdtable-decks')").Rakdos.back, LIB_REF);
    const lib = host.$(".pile.library .card.back");
    assert.ok(lib.classList.contains("cb"));
    assert.match(bg(lib), /data:/);
    // une carte jouée face cachée montre le dos
    const cid = host.run("me().zones.hand[0]");
    await host.act({
      type: "move",
      cid,
      to: { pid: host.run("myId"), zone: "battlefield" },
      faceDown: true,
    });
    // (son propriétaire la voit en transparence : le dos est pour les autres)
    assert.ok(
      host.$(`.bf .card[data-cid="${cid}"]`).classList.contains("peek"),
    );
    // l'invité, sans dos perso, voit celui de l'hôte (image reçue) et garde le sien
    const guest = await guestOf(hub, code);
    await waitFor(
      () => /data:/.test(bg(guest.$("#opps .pile.library .card.back"))),
      { msg: "dos de l'hôte reçu" },
    );
    assert.ok(guest.$("#opps .handchip .ob.cb"));
    assert.match(bg(guest.$("#opps .handchip .ob")), /data:/);
    const fd = guest.$(`#opps .bf .card[data-cid="${cid}"]`);
    assert.ok(fd.classList.contains("back") && fd.classList.contains("cb"));
    assert.equal(bg(fd), bg(guest.$("#opps .pile.library .card.back")));
    const own = guest
      .$$(".pile.library .card.back")
      .find((e) => !e.closest("#opps"));
    assert.ok(
      own && !own.classList.contains("cb"),
      "pas de dos perso pour l'invité",
    );
    assert.equal(guest.run("me().back"), "");
  });

  test("dos web avec fonds perdus : rogné comme les proxys quand le réglage est actif", async () => {
    const { t } = await seated({ editor: withBack("https://ex.test/dos.png") });
    assert.equal(t.run("me().back"), "https://ex.test/dos.png");
    t.run("BLEED.set('https://ex.test/dos.png', true)");
    t.run("paint()");
    const lib = t.$(".pile.library .card.back");
    assert.match(bg(lib), /ex\.test\/dos\.png/);
    assert.ok(lib.classList.contains("px"), "fonds perdus repérés");
    t.$("#btrim").click();
    assert.ok(t.document.body.classList.contains("trim"));
    // relancé depuis la copie gardée (cmdtable-decks) : le dos est gardé
    assert.equal(
      t.run("store('cmdtable-decks')").Rakdos.back,
      "https://ex.test/dos.png",
    );
  });

  test("l'hôte et un troisième joueur voient le dos perso d'un invité", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code, { editor: withBack(DOS_REF) });
    assert.match(guest.run("me().back"), /^p:/);
    await waitFor(
      () => /data:/.test(bg(host.$("#opps .pile.library .card.back"))),
      { msg: "dos de l'invité chez l'hôte" },
    );
    const third = await guestOf(hub, code);
    await waitFor(
      () =>
        third
          .$$("#opps .pile.library .card.back")
          .some((e) => /data:/.test(bg(e))),
      { msg: "dos de l'invité chez un joueur arrivé après" },
    );
  });

  test("régression : après la reprise de la table par l'hôte, le dos perso d'un invité reste visible", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code, { editor: withBack(DOS_REF) });
    await waitFor(() => host.run("S.order.length") === 2);
    host.run("nav = () => {}");
    host.$("#bhome").click();
    await waitFor(() => host.run("store('cmdtable-save')"), {
      msg: "sauvegarde",
    });
    const save = host.run("store('cmdtable-save')");
    await waitFor(() => /pause/i.test(guest.$("#status").textContent), {
      msg: "pause",
    });
    // l'hôte revient dans une page neuve : il n'a plus les images reçues
    const again = await open({
      hub,
      local: {
        "cmdtable-save": save,
        "cmdtable-ids": host.run("store('cmdtable-ids')"),
      },
    });
    again.$("#lresume").click();
    await waitFor(() => guest.$("#status").textContent === "Connecté", {
      msg: "reconnexion de l'invité",
      timeout: 15000,
    });
    await waitFor(
      () => /data:/.test(bg(again.$("#opps .pile.library .card.back"))),
      { msg: "dos de l'invité chez l'hôte revenu" },
    );
  });
});

describe("plateaux en grille", () => {
  const seat = (t, id) =>
    t.act({
      type: "join",
      player: { id, name: id.toUpperCase() },
      cards: [
        { id: id + "-l", name: "Forest", tl: "Basic Land — Forest" },
        { id: id + "-c", name: "Ours", tl: "Creature — Bear", pt: "2/2" },
      ],
      order: [id + "-l", id + "-c"],
    });
  test("régression : en grille, la page garde toute la largeur (pas de règle .grid des grilles de cartes sur body)", async () => {
    const { t } = await seated();
    await seat(t, "p2");
    await seat(t, "p3");
    await t.painted();
    assert.ok(t.document.body.classList.contains("eqgrid"));
    const body = t.window.getComputedStyle(t.document.body);
    assert.notEqual(body.display, "flex");
    assert.notEqual(body.flexWrap, "wrap");
  });

  test("les plateaux suivent l'ordre des tours dans le sens horaire, à partir de moi en bas à gauche", async () => {
    const { t } = await seated();
    const me = t.run("myId");
    for (const id of ["p2", "p3", "p4"]) await seat(t, id);
    await t.painted();
    const cell = (id) => {
      const e = t.$(`.board[data-board="${id}"]`);
      return e.style.gridRow + "/" + e.style.gridColumn;
    };
    // ordre des tours : moi, p2, p3, p4 → bas gauche, haut gauche, haut droite, bas droite
    assert.equal(cell(me), "2/1");
    assert.equal(cell("p2"), "1/1");
    assert.equal(cell("p3"), "1/2");
    assert.equal(cell("p4"), "2/2");
    // je ne joue pas en premier : la rotation part toujours de moi
    t.run(`S.order = ["p3", "p4", myId, "p2"]; paint()`);
    assert.equal(cell(me), "2/1");
    assert.equal(cell("p2"), "1/1");
    assert.equal(cell("p3"), "1/2");
    assert.equal(cell("p4"), "2/2");
    // hors grille (disposition empilée) : adversaires dans l'ordre des tours après moi
    t.$("#blayout").click();
    await t.painted();
    assert.deepEqual(
      t.$$("#opps > .board").map((e) => e.dataset.board),
      ["p2", "p3", "p4"],
    );
    assert.equal(t.$(`.board[data-board="p2"]`).style.gridRow, "");
  });

  test("mode Étoile à 5 : pentagone vu de ma place, étiquettes ennemi / voisin, victoire", async () => {
    const { t } = await seated();
    const me = t.run("myId");
    for (const id of ["p2", "p3", "p4"]) await seat(t, id);
    // dans les réglages, partie : grisé tant qu'on n'est pas 5
    t.$("#bset").click();
    assert.ok(t.$("#bstar").disabled);
    assert.match(
      t.$("#starhint").textContent,
      /exactement 5 joueurs \(4 à table\)/,
    );
    await seat(t, "p5");
    assert.ok(!t.$("#bstar").disabled);
    t.$("#bstar").click();
    await t.painted();
    assert.ok(t.$("#bstar").checked);
    assert.ok(!t.$("#setp").hidden, "le panneau reste ouvert");
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /active le mode Étoile.*Alice → P3 et P4/,
    );
    const cell = (id) => {
      const e = t.$(`.board[data-board="${id}"]`);
      return e.style.gridRow + "/" + e.style.gridColumn;
    };
    assert.equal(t.$("#table").style.getPropertyValue("--gcols"), "6");
    // moi en bas au centre, puis dans le sens horaire : bas gauche, haut, haut, bas droite
    assert.equal(cell(me), "2/3 / 5");
    assert.equal(cell("p2"), "2/1 / 3");
    assert.equal(cell("p3"), "1/1 / 4");
    assert.equal(cell("p4"), "1/4 / 7");
    assert.equal(cell("p5"), "2/5 / 7");
    const tag = (id) => {
      const e = t.$(`.board[data-board="${id}"] .tag.star`);
      return e ? e.textContent : "";
    };
    assert.equal(tag("p3"), "⚔ ennemi");
    assert.equal(tag("p4"), "⚔ ennemi");
    assert.equal(tag("p2"), "voisin");
    assert.equal(tag(me), "★ ennemis : P3 et P4");
    // mes deux ennemis éliminés : je gagne
    await t.act({ type: "concede", pid: "p3", v: true });
    assert.equal(t.run("S.over"), null);
    await t.act({ type: "concede", pid: "p4", v: true });
    assert.equal(t.run("S.over.winner"), me);
    assert.match(t.$("#over").textContent, /Ses deux ennemis sont éliminés/);
  });

  test("mélanger l'ordre des joueurs : depuis les réglages, et en relançant la partie", async () => {
    const { t } = await seated();
    t.$("#bset").click();
    assert.ok(t.$("#bseats").disabled, "seul à table");
    for (const id of ["p2", "p3", "p4"]) await seat(t, id);
    assert.ok(!t.$("#bseats").disabled);
    const before = t.run("S.order");
    t.$("#bseats").click();
    await t.painted();
    const after = t.run("S.order");
    assert.notDeepEqual(after, before, "un autre ordre");
    assert.deepEqual(
      [...after].sort(),
      [...before].sort(),
      "les mêmes joueurs",
    );
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /mélange l'ordre des joueurs/,
    );
    // en cours de partie : confirmation d'abord
    t.run("S.turnNo = 3");
    t.$("#bseats").click();
    await t.painted();
    assert.ok(t.run("!!$('#ask')._done"), "confirmation demandée");
    assert.deepEqual(t.run("S.order"), after);
    t.$("#askok").click();
    await t.painted();
    assert.notDeepEqual(t.run("S.order"), after);
    // fin de partie : « Nouvelle partie, ordre mélangé »
    await t.act({ type: "endGame", winner: t.run("myId") });
    const o = t.run("S.order");
    t.$("#onewshuf").click();
    await t.painted();
    assert.notDeepEqual(t.run("S.order"), o);
    assert.equal(t.run("S.over"), null);
    assert.equal(t.run("S.turnNo"), 1);
  });

  test("régression : en grille, les cartes ont la même taille sur tous les plateaux (celle du plus petit)", async () => {
    const { t } = await seated();
    for (const id of ["p2", "p3"]) await seat(t, id);
    // jsdom ne calcule pas la mise en page : p3 a un champ de bataille plus large
    t.run(`(() => {
      const P = HTMLElement.prototype;
      const dim = (big, small) => ({
        configurable: true,
        get() {
          if (!this.classList.contains("bf")) return 0;
          return this.closest('[data-board="p3"]') ? big : small;
        },
      });
      Object.defineProperty(P, "clientWidth", dim(900, 600));
      Object.defineProperty(P, "clientHeight", dim(500, 500));
      paint();
    })()`);
    assert.equal(t.$("#table").style.getPropertyValue("--cwb"), "48.0px");
    // hors grille : chaque plateau garde sa propre taille
    t.$("#blayout").click();
    await t.painted();
    assert.equal(t.$("#table").style.getPropertyValue("--cwb"), "");
  });

  test("3 joueurs et plus : un plateau de même taille par joueur ; terrains réduits", async () => {
    const { t } = await seated();
    const grid = () => t.document.body.classList.contains("eqgrid"),
      cols = () => t.$("#table").style.getPropertyValue("--gcols"),
      rows = () => t.$("#table").style.getPropertyValue("--grows");
    await seat(t, "p2");
    assert.ok(!grid(), "2 joueurs : disposition habituelle");
    await seat(t, "p3");
    assert.ok(grid());
    assert.equal(cols(), "2", "3 joueurs : moi à gauche, les autres empilés");
    assert.equal(rows(), "2");
    const cell = (id) => {
      const e = t.$(`.board[data-board="${id}"]`);
      return e.style.gridRow + "/" + e.style.gridColumn;
    };
    assert.equal(cell(t.run("myId")), "1 / 3/1");
    assert.equal(cell("p2"), "1/2");
    assert.equal(cell("p3"), "2/2");
    await seat(t, "p4");
    assert.equal(cols(), "2", "4 joueurs : 2 × 2");
    assert.equal(rows(), "2");
    await seat(t, "p5");
    await seat(t, "p6");
    assert.equal(cols(), "3", "6 joueurs : 3 × 2");
    assert.equal(rows(), "2");
    // terrains de l'adversaire réduits, à leur place sur le champ de bataille ; le reste normal
    for (const id of ["p2-l", "p2-c"])
      await t.act({
        type: "move",
        cid: id,
        to: { pid: "p2", zone: "battlefield" },
      });
    const card = (id) => t.$(`.bf[data-bf="p2"] > .card[data-cid="${id}"]`);
    assert.ok(card("p2-l").classList.contains("sland"));
    assert.ok(!card("p2-c").classList.contains("sland"));
    // engagé : toujours réduit, au même endroit (pas d'encart qui se réorganise)
    await t.act({ type: "tap", cids: ["p2-l"] });
    assert.ok(card("p2-l").classList.contains("sland"));
    // un terrain devenu créature reprend sa taille normale
    await t.act({ type: "animate", cids: ["p2-l"], cr: true, p: 3, t: 3 });
    assert.ok(!card("p2-l").classList.contains("sland"));
    // disposition empilée : pas de grille, terrains en taille normale
    await t.act({ type: "animate", cids: ["p2-l"], reset: true });
    t.$("#blayout").click();
    await t.painted();
    assert.ok(!grid());
    assert.ok(!card("p2-l").classList.contains("sland"));
  });
});

describe("journal", () => {
  test("le titre masque le journal, l'onglet de droite le rouvre ; plus de bouton Journal ; mémorisé", async () => {
    const { t } = await seated();
    const hidden = () => t.document.body.classList.contains("nolog"),
      shown = (sel) => t.window.getComputedStyle(t.$(sel)).display !== "none";
    assert.equal(t.$("#blog"), null);
    assert.ok(!hidden());
    assert.ok(shown("#logp"));
    assert.ok(!shown("#logtab"));
    t.$("#loghide").click();
    assert.ok(hidden());
    assert.ok(!shown("#logp"));
    assert.ok(shown("#logtab"));
    assert.equal(t.run('store("cmdtable-log")'), false);
    t.$("#logtab").click();
    assert.ok(!hidden());
    assert.ok(shown("#logp"));
    assert.equal(t.run('store("cmdtable-log")'), true);
  });
});

describe("compagnon", () => {
  test("deck de l'éditeur avec compagnon : zone de commandement, puis « payer {3} » le met en main", async () => {
    const t = await open({
      editor: editorDeck([
        { name: JUDITH, cmd: true },
        { name: "Obosh, the Preypiercer", comp: true },
        { name: "Mountain", qty: 10 },
      ]),
    });
    await t.host();
    await t.pickEditorDeck("Rakdos");
    assert.match(t.$("#modal").textContent, /1 compagnon/);
    await t.play();
    const ob = cardsNamed(t, "Obosh, the Preypiercer")[0];
    assert.equal(ob.zone, "command");
    assert.equal(ob.comp, true);
    assert.equal(myZone(t, "library").length + myZone(t, "hand").length, 10);
    const el = t.$(`.board.me .pile.command .card[data-cid="${ob.id}"]`);
    assert.ok(el.classList.contains("comp"));
    t.rightClick(el);
    t.clickMenu("Payer {3} : mettre le compagnon en main");
    await t.painted();
    assert.ok(myZone(t, "hand").includes(ob.id));
    assert.match(
      t.run("S.log[S.log.length - 1].m"),
      /paie \{3\} : son compagnon Obosh, the Preypiercer rejoint sa main\./,
    );
  });
});

describe("devenir une copie", () => {
  test("menu « Devenir une copie de… », clic sur la cible, pastille, aperçu, puis redevenir soi", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const me = host.run("myId"),
      gid = guest.run("myId");
    const pick = (t, name) =>
      t.run(
        `Object.values(S.cards).find((c) => c.owner === myId && c.name === ${JSON.stringify(name)}).id`,
      );
    const clone = pick(host, "Lightning Bolt"),
      target = pick(guest, JUDITH);
    await host.act({
      type: "move",
      cid: clone,
      to: { pid: me, zone: "battlefield" },
      x: 10,
      y: 10,
    });
    await guest.act({
      type: "move",
      cid: target,
      to: { pid: gid, zone: "battlefield" },
      x: 40,
      y: 10,
    });
    await waitFor(() => host.$(`.bf .card[data-cid="${target}"]`));
    const el = (id) => host.$(`.bf .card[data-cid="${id}"]`);
    host.rightClick(el(clone));
    assert.ok(host.menu().includes("Devenir une copie de…"));
    host.clickMenu("Devenir une copie de…");
    assert.ok(host.document.body.classList.contains("picking"));
    press(host, el(target));
    await waitFor(() => host.run(`S.cards["${clone}"].name`) === JUDITH, {
      msg: "copie faite",
    });
    await host.painted();
    assert.equal(el(clone).querySelector(".cpy").textContent, "copie");
    assert.match(
      el(clone).querySelector(".cpy").title,
      /carte d'origine : Éclair/,
    );
    assert.match(
      host.run("S.log[S.log.length - 1].m"),
      /Alice : Éclair devient une copie de Dame Papillon\./,
    );
    // l'invité voit aussi la copie
    await waitFor(() => guest.run(`S.cards["${clone}"].name`) === JUDITH);
    host.run(
      `showPreview(document.querySelector('.bf .card[data-cid="${clone}"]'))`,
    );
    assert.match(
      host.$("#preview .pmods").textContent,
      /Copie de Dame Papillon\s*carte : Éclair/,
    );
    host.rightClick(el(clone));
    host.clickMenu("Redevenir Éclair");
    await waitFor(
      () => host.run(`S.cards["${clone}"].name`) === "Lightning Bolt",
    );
    await host.painted();
    assert.equal(el(clone).querySelector(".cpy"), null);
    // la carte d'un adversaire ne propose pas de devenir une copie
    host.rightClick(el(target));
    assert.ok(!host.menu().includes("Devenir une copie de…"));
  });
});

describe("forfait", () => {
  test("l'hôte peut déclarer forfait depuis « Finir la partie » : la partie continue sans lui", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const hid = host.run("myId"),
      gid = guest.run("myId");
    await host.act({ type: "turn", pid: hid });
    host.$("#bend").click();
    assert.ok(host.$("#endforfeit"), "bouton de forfait");
    host.$("#endforfeit").click();
    await waitFor(() => guest.run(`S.players["${hid}"].out`) === true, {
      msg: "hôte éliminé chez l'invité",
    });
    assert.equal(host.run("S.over"), null, "la partie n'est pas finie");
    assert.equal(guest.run("S.turn"), gid, "le tour passe à l'invité");
    // déjà éliminé : plus de bouton de forfait
    host.$("#bend").click();
    assert.equal(host.$("#endforfeit"), null);
  });
});

describe("terrain du tour", () => {
  test("l'en-tête du joueur actif indique s'il a déjà joué un terrain depuis sa main", async () => {
    const { t } = await seated();
    const me = t.run("myId"),
      tag = () => t.$(".board.me .tag.land");
    assert.match(tag().textContent, /terrain à jouer/);
    assert.ok(!tag().classList.contains("done"));
    const m = t.run(
      `me().zones.library.concat(me().zones.hand).map((id) => S.cards[id]).find((c) => c.name === "Mountain").id`,
    );
    await t.act({ type: "move", cid: m, to: { pid: me, zone: "hand" } });
    t.run(`playCard(S.cards["${m}"])`);
    await t.painted();
    assert.match(tag().textContent, /terrain joué/);
    assert.ok(tag().classList.contains("done"));
    // tour suivant (seul à table : le tour revient au même joueur) : remis à zéro
    await t.act({ type: "turn" });
    assert.match(tag().textContent, /terrain à jouer/);
  });
});

describe("révéler", () => {
  test("régression : celui qui révèle voit aussi la carte, sous son nom de proxy", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const cid = host.run(
      `Object.values(S.cards).find((c) => c.owner === myId && c.name === ${JSON.stringify(JUDITH)}).id`,
    );
    await host.act({ type: "reveal", cids: [cid] });
    const r = host.$("#reveal");
    assert.equal(r.style.display, "grid", "affichée chez celui qui révèle");
    assert.match(r.querySelector("h2").textContent, /^Tu révèles/);
    assert.equal(r.querySelector(".cell small").textContent, "Dame Papillon");
    await waitFor(() => guest.$("#reveal").style.display === "grid", {
      msg: "affichée chez l'adversaire",
    });
    assert.match(guest.$("#reveal h2").textContent, /^Alice révèle/);
    assert.equal(guest.$("#reveal .cell small").textContent, "Dame Papillon");
  });

  test("révéler les cartes du dessus : les autres les voient, celui qui révèle a la fenêtre pour agir dessus", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    host.run("revealTop(2)");
    await waitFor(() => guest.$("#reveal").style.display === "grid", {
      msg: "affichée chez l'adversaire",
    });
    assert.equal(guest.$$("#reveal .cell").length, 2);
    assert.match(
      guest.$("#reveal h2").textContent,
      /^Alice révèle les 2 cartes du dessus de sa bibliothèque$/,
    );
    assert.ok(host.$("#modal #vbar"));
    assert.notEqual(host.$("#reveal").style.display, "grid");
  });
});

describe("lancers de dé", () => {
  test("tout le monde voit le résultat d'un dé et d'un pile ou face, lanceur compris", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    host.$("#bdice").click();
    host.clickMenu("Dé 20");
    const v = +host.run("S.log[S.log.length - 1].m").match(/: (\d+)\.$/)[1];
    for (const [t, who] of [
      [host, "Tu lances un dé 20"],
      [guest, "Alice lance un dé 20"],
    ]) {
      await waitFor(() => t.$("#rollfx").classList.contains("done"), {
        msg: "résultat affiché",
      });
      assert.match(t.$("#rollfx .dtitle").textContent, new RegExp(who));
      assert.equal(t.$("#rollfx .rval").textContent, String(v));
    }
    guest.$("#bdice").click();
    guest.clickMenu("Pile ou face");
    await waitFor(() =>
      /pile ou face/.test(guest.run("S.log[S.log.length - 1].m")),
    );
    const coin = guest
      .run("S.log[S.log.length - 1].m")
      .match(/: (pile|face)\.$/)[1];
    await waitFor(
      () =>
        host.$("#rollfx").classList.contains("done") &&
        /Bob joue|Bob lance/.test(host.$("#rollfx .dtitle").textContent),
      { msg: "pièce de Bob chez Alice" },
    );
    assert.equal(host.$("#rollfx .rval").textContent.toLowerCase(), coin);
  });
});

describe("presser un adversaire", () => {
  test("le sablier de l'adversaire : bruit, tremblement et petit mot chez lui seulement, puis délai", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    await host.painted();
    const gid = guest.run("myId");
    assert.equal(
      host.$$("[data-hurry]").length,
      1,
      "pas sur son propre plateau",
    );
    for (const t of [host, guest])
      t.run("window.played = []; sfx = (n) => played.push(n)");
    host.$(`[data-hurry="${gid}"]`).click();
    await waitFor(() => guest.$("#hurryfx").classList.contains("on"), {
      msg: "annonce chez Bob",
    });
    assert.match(guest.$("#hurryfx").textContent, /Alice s'impatiente/);
    const i = guest.run("S.log[S.log.length - 1].m");
    assert.match(i, /^⏳ Alice presse Bob : « .+ »$/);
    assert.ok(i.includes(guest.$("#hurryfx .hmsg").textContent.slice(2, -2)));
    assert.ok(guest.run("document.body.classList.contains('shake')"));
    assert.deepEqual(guest.run("played"), ["hurry"]);
    assert.ok(!host.$("#hurryfx").classList.contains("on"), "rien chez Alice");
    assert.ok(!host.run("played").includes("hurry"));
    assert.match(host.$("#toast").textContent, /Message envoyé à Bob/);
    // anti-spam : pas deux fois de suite
    const n = host.run("S.log.length");
    host.$(`[data-hurry="${gid}"]`).click();
    await host.painted();
    assert.equal(host.run("S.log.length"), n);
    assert.match(host.$("#toast").textContent, /Patience/);
  });
});

describe("premier joueur tiré au sort", () => {
  test("quand chacun a gardé sa main : annonce chez tous, journal, étiquette, sons", async () => {
    const hub = makeHub();
    const { t: host, code } = await seated({ hub });
    const guest = await guestOf(hub, code);
    await waitFor(() => host.run("S.order.length") === 2);
    const hid = host.run("myId"),
      gid = guest.run("myId");
    for (const t of [host, guest])
      t.run("window.played = []; sfx = (n) => played.push(n)");
    host.$("#bkeep").click();
    await waitFor(() => guest.run(`S.players[${JSON.stringify(hid)}].kept`));
    assert.equal(host.run("S.first"), null, "Bob n'a pas encore gardé");
    assert.ok(!host.$("#drawfx").classList.contains("on"));
    guest.run(`pickFirst = () => ${JSON.stringify(gid)}`);
    guest.$("#bkeep").click();
    await waitFor(() => host.run("!!S.first"), { msg: "tirage chez l'hôte" });
    await waitFor(() => guest.run("!!S.first"), { msg: "tirage chez Bob" });
    for (const t of [host, guest]) {
      await t.painted();
      assert.equal(t.run("S.turn"), gid);
      assert.ok(t.$("#drawfx").classList.contains("on"), "annonce affichée");
      assert.match(t.$("#drawfx .dtitle").textContent, /Tirage au sort/);
      assert.match(
        t.$("#log").textContent,
        /🎲 Tirage au sort entre les 2 joueurs : Bob commence la partie\./,
      );
    }
    await waitFor(() => guest.$("#drawfx").classList.contains("done"), {
      msg: "fin du défilement",
    });
    assert.equal(guest.$("#drawfx .dname").textContent, "Bob");
    assert.equal(guest.$("#drawfx .dres").textContent, "Tu commences !");
    await waitFor(() => host.$("#drawfx").classList.contains("done"));
    assert.equal(host.$("#drawfx .dres").textContent, "Bob commence !");
    assert.ok(guest.run("played").includes("myturn"));
    assert.ok(host.run("played").includes("turn"));
    assert.ok(host.run("played").includes("tick"), "les noms défilent");
    // étiquette sur le plateau du premier joueur pendant le premier tour
    await host.painted();
    const tag = host.$("#opps .tag.first");
    assert.ok(tag && /tiré au sort/.test(tag.textContent));
    host.run("act({ type: 'turn' })");
    await host.painted();
    assert.equal(host.$(".tag.first"), null, "disparaît au tour 2");
  });
});

describe("cas limites", () => {
  test("régression : l'hôte renvoie une image qu'il n'a plus qu'en IndexedDB (table reprise, propriétaire absent)", async () => {
    const { t } = await seated();
    const k = "p:zzimg",
      d = "data:image/jpeg;base64,QUJD";
    t.run(`imgdb.set(${JSON.stringify(k)}, ${JSON.stringify(d)})`);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(t.run(`IMG.has(${JSON.stringify(k)})`), false);
    t.run(
      `window.sent = []; hostData({ send: (m) => sent.push(m) }, { t: "need", ks: [${JSON.stringify(k)}] })`,
    );
    await waitFor(() => t.run("sent.length") === 1, {
      msg: "image envoyée",
    });
    assert.deepEqual(t.run("sent[0]"), { t: "img", k: k, d: d });
  });

  test("régression : le menu du cimetière nomme la carte du dessus comme sur la table (nom du proxy)", async () => {
    const { t } = await seated();
    const j = cardsNamed(t, JUDITH)[0].id;
    await t.act({
      type: "move",
      cid: j,
      to: { pid: t.run("myId"), zone: "graveyard" },
    });
    t.rightClick(t.$(".board.me .pile.graveyard"));
    assert.match(t.$("#menu").textContent, /Carte du dessus : Dame Papillon/);
  });

  test("régression : « Mélanger dedans » mélange tout le groupe déposé sur la bibliothèque", async () => {
    const { t } = await seated();
    const me = t.run("myId"),
      ms = cardsNamed(t, "Mountain")
        .slice(0, 2)
        .map((c) => c.id);
    for (const id of ms)
      await t.act({
        type: "move",
        cid: id,
        to: { pid: me, zone: "battlefield" },
        x: 10,
        y: 60,
      });
    await t.act({ type: "group", cids: ms });
    t.run(
      "window.acts = []; const act0 = act; act = (a) => { acts.push(a); act0(a); }",
    );
    t.run(`libDrop([${JSON.stringify(ms[1])}], 10, 10)`);
    t.clickMenu("Mélanger dedans");
    await t.painted();
    const sh = t.run("acts.find((a) => a.type === 'shuffle')");
    for (const id of ms) assert.ok(sh.order.includes(id), "mélangée : " + id);
    assert.equal(new Set(sh.order).size, sh.order.length, "sans doublon");
  });

  test("révéler plus de 12 cartes : le nombre de cartes non montrées est indiqué", async () => {
    const { t } = await seated();
    const ids = myZone(t, "library").concat(myZone(t, "hand")).slice(0, 15);
    assert.equal(ids.length, 15);
    await t.act({ type: "reveal", cids: ids, what: "15 cartes" });
    assert.equal(t.$$("#reveal .cell").length, 12);
    assert.match(t.$("#reveal").textContent, /\+ 3 autres cartes/);
  });
});

describe("menus allégés", () => {
  /** entrées visibles sans ouvrir de sous-menu */
  const top = (t) =>
    t
      .$$("#menu > button, #menu > .smenu > button")
      .map((b) => b.firstChild.textContent);
  test("carte du champ de bataille : marqueurs, force / endurance et commandant dans des sous-menus", async () => {
    const { t } = await seated();
    const j = cardsNamed(t, JUDITH)[0].id;
    await t.act({
      type: "move",
      cid: j,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    t.rightClick(t.$(`.bf .card[data-cid="${j}"]`));
    const m = top(t);
    for (const l of ["Engager", "Marqueurs", "Force / endurance", "Commandant"])
      assert.ok(m.includes(l), "visible : " + l + " — " + m.join(" | "));
    for (const l of [
      "-1/-1 : ajouter",
      "+1/+1 jusqu'à la fin du tour",
      "Taxe de commandant : +2 (actuelle : +0)",
    ])
      assert.ok(!m.includes(l), "rangé : " + l);
    assert.ok(m.length <= 20, "au plus 20 entrées visibles : " + m.length);
    // le sous-menu s'ouvre d'un clic (écran tactile) et ses entrées agissent
    const sub = t
      .$$("#menu .smenu")
      .find((s) => /^Marqueurs/.test(s.textContent));
    sub.querySelector(":scope > button").click();
    assert.ok(sub.classList.contains("open"));
    assert.equal(t.$("#menu").style.display, "block", "le menu reste ouvert");
    t.clickMenu("-1/-1 : ajouter");
    await t.painted();
    assert.equal(t.run(`S.cards["${j}"].counters["-1/-1"]`), 1);
    assert.equal(t.$("#menu").style.display, "none");
  });

  test("régression : passer en diagonale sur un titre voisin ne ferme pas le sous-menu ouvert", async () => {
    const { t } = await seated();
    const j = cardsNamed(t, JUDITH)[0].id;
    await t.act({
      type: "move",
      cid: j,
      to: { pid: t.run("myId"), zone: "battlefield" },
      x: 10,
      y: 10,
    });
    t.rightClick(t.$(`.bf .card[data-cid="${j}"]`));
    const sm = (l) =>
      t
        .$$("#menu .smenu")
        .find((s) => s.querySelector(".subt span").textContent === l);
    const ev = (el, type) => el.dispatchEvent(new t.window.MouseEvent(type));
    const ctr = sm("Marqueurs"),
      pt = sm("Force / endurance");
    ev(ctr, "mouseenter");
    assert.ok(ctr.classList.contains("open"));
    // la souris file vers le sous-menu en passant sur « Force / endurance »
    ev(ctr, "mouseleave");
    ev(pt, "mouseenter");
    assert.ok(ctr.classList.contains("open"), "toujours ouvert au passage");
    ev(pt, "mouseleave");
    ev(ctr, "mouseenter"); // arrivée dans le sous-menu
    await new Promise((r) => setTimeout(r, 450));
    assert.ok(ctr.classList.contains("open"), "resté ouvert");
    assert.ok(!pt.classList.contains("open"), "le voisin ne s'est pas ouvert");
    // en restant sur le voisin, il finit par s'ouvrir à la place
    ev(ctr, "mouseleave");
    ev(pt, "mouseenter");
    await new Promise((r) => setTimeout(r, 450));
    assert.ok(pt.classList.contains("open"));
    assert.ok(!ctr.classList.contains("open"));
  });

  test("champ de bataille vide : les actions sur les créatures sont rangées dans deux sous-menus", async () => {
    const { t } = await seated();
    t.rightClick(t.$(`.bf[data-bf="${t.run("myId")}"]`));
    const m = top(t);
    assert.ok(m.includes("Mes créatures"), m.join(" | "));
    assert.ok(m.includes("Créatures de la table"));
    assert.ok(!m.includes("Mes jetons…"));
    assert.ok(t.menu().includes("Mes jetons…"), "toujours accessible");
  });
});

describe("début de tour automatique", () => {
  async function ready() {
    const { t } = await seated();
    t.$("#bkeep").click();
    await waitFor(() => t.run("me().kept"));
    const me = t.run("myId"),
      m = cardsNamed(t, "Mountain")[0].id;
    await t.act({
      type: "move",
      cid: m,
      to: { pid: me, zone: "battlefield" },
      x: 10,
      y: 60,
    });
    await t.act({ type: "tap", cids: [m] });
    assert.equal(t.run(`S.cards["${m}"].tapped`), true);
    return { t, m };
  }
  test("par défaut, au début de mon tour, mes permanents se dégagent sans pioche", async () => {
    const { t, m } = await ready();
    assert.equal(
      t.$("#bautodraw").checked,
      false,
      "pioche désactivée par défaut",
    );
    const hand = myZone(t, "hand").length;
    await t.act({ type: "turn" });
    await waitFor(() => !t.run(`S.cards["${m}"].tapped`), { msg: "dégagé" });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(myZone(t, "hand").length, hand, "pas de pioche");
  });

  test("avec « Piocher », je pioche aussi", async () => {
    const { t, m } = await ready();
    t.$("#bautodraw").click();
    assert.equal(t.run("store('cmdtable-autodraw')"), true);
    const hand = myZone(t, "hand").length;
    await t.act({ type: "turn" });
    await waitFor(() => myZone(t, "hand").length === hand + 1, {
      msg: "pioche",
    });
    assert.equal(t.run(`S.cards["${m}"].tapped`), false);
  });

  test("réglages décochés, ou tour donné à la main : rien d'automatique", async () => {
    const { t, m } = await ready();
    assert.equal(t.$("#bauto").checked, true, "activé par défaut");
    t.$("#bauto").click();
    assert.equal(t.run("store('cmdtable-auto')"), false);
    const hand = myZone(t, "hand").length;
    await t.act({ type: "turn" });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(myZone(t, "hand").length, hand);
    assert.equal(t.run(`S.cards["${m}"].tapped`), true);
    // réactivé : « C'est mon tour » (correction d'un oubli) ne repioche pas
    t.$("#bauto").click();
    t.$("#bautodraw").click();
    await t.act({ type: "turn", pid: t.run("myId") });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(myZone(t, "hand").length, hand);
  });

  test("pas pendant le choix de la main de départ", async () => {
    const { t } = await seated();
    const hand = myZone(t, "hand").length;
    await t.act({ type: "turn" });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(myZone(t, "hand").length, hand);
  });
});
