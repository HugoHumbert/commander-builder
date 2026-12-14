// Table de jeu, interface : chargement d'un deck (éditeur, texte), Scryfall, impressions françaises.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Chargement de deck ---------- */
function entriesOf(d) {
  return (d.cards || [])
    .filter((c) => c && c.name)
    .map((c) => ({
      name: String(c.name),
      qty: Math.max(1, c.qty | 0 || 1),
      variant: c.variant || "",
      cmd: !!c.cmd,
      comp: !!c.comp && !c.cmd,
      foil: !!c.foil,
      custom: c.proxyImg || c.custom || c.proxy || c.image || "",
      custom2: c.proxyImg2 || c.custom2 || "",
      // impression choisie : édition et numéro de collection
      ...(c.set && c.cn
        ? { set: String(c.set).toLowerCase(), cn: String(c.cn) }
        : {}),
    }));
}
// Jetons perso d'un deck de l'éditeur (d.tokens) : image comme un proxy (custom)
function tokensOf(d) {
  return (Array.isArray(d && d.tokens) ? d.tokens : [])
    .filter((t) => t && typeof t.name === "string" && t.name.trim())
    .map((t) => ({
      name: t.name.trim().slice(0, 80),
      tl: String(t.tl || "").slice(0, 120),
      pt: String(t.pt || "").slice(0, 12),
      custom: String(t.img || t.custom || ""),
      // verso (jeton double face, ex. L'Anneau vous tente)
      custom2: String(t.img2 || t.custom2 || ""),
    }));
}
function parseDeck(text) {
  text = String(text || "").trim();
  const out = [];
  if (text[0] === "{") {
    try {
      const j = JSON.parse(text);
      return {
        name: j.name || "",
        entries: entriesOf(j),
        back: typeof j.back === "string" ? j.back : "",
        tokens: tokensOf(j),
      };
    } catch (e) {}
  }
  let cmdSection = false,
    compSection = false;
  text.split(/\r?\n/).forEach((line) => {
    line = line.trim();
    if (!line || line.slice(0, 2) === "//" || line[0] === "#") return;
    const m = line.match(/^(\d+)x?\s+(.+)$/i);
    if (!m) {
      cmdSection = /^commander|^commandant/i.test(line);
      compSection = /^companion|^compagnon/i.test(line);
      return;
    }
    let rest = m[2],
      variant = "",
      cmd = cmdSection,
      foil = /\*f(oil)?\*/i.test(m[2]);
    const vs = rest.split(/\s{2,}\/\/\s{2,}/);
    if (vs.length > 1) {
      rest = vs[0];
      variant = vs[1].trim();
    }
    if (/\[[^\]]*commander[^\]]*\]/i.test(rest)) cmd = true;
    const comp = compSection || /\[[^\]]*companion[^\]]*\]/i.test(rest);
    let set = "",
      cn = "";
    rest = rest
      .replace(/\[[^\]]*\]/g, "")
      .replace(/\^[^^]*\^/g, "")
      .replace(/\*[^*]*\*/g, "")
      .replace(/\s\(([A-Za-z0-9]{2,6})\)(?:\s+(\S+))?\s*$/, (_, s, n) => {
        // (SET) 123 : l'impression choisie
        if (n) {
          set = s.toLowerCase();
          cn = n;
        }
        return "";
      })
      .trim();
    if (rest)
      out.push({
        name: rest,
        qty: parseInt(m[1], 10) || 1,
        variant: variant,
        cmd: cmd && !comp,
        comp: comp,
        foil: foil,
        custom: "",
        set: set,
        cn: cn,
      });
  });
  return { name: "", entries: out };
}
// Decks de l'éditeur : même navigateur, même stockage (clé « mtg-cmdr-decks »).
function editorDecks() {
  try {
    const o = JSON.parse(localStorage.getItem("mtg-cmdr-decks"));
    return (o && o.decks) || [];
  } catch (e) {
    return [];
  }
}
const front = (n) => n.split(" // ")[0].toLowerCase();
// Jetons, emblèmes et cartes d'aide (The Ring, Monarque, Initiative…) que la carte crée.
// Scryfall les range en « token », ou en « combo_piece » pour The Ring et consorts.
function partsOf(d) {
  return (d.all_parts || [])
    .filter(
      (p) =>
        p.id &&
        p.name !== d.name &&
        (p.component === "token" ||
          (p.component === "combo_piece" &&
            /token|emblem|dungeon|^card\b/i.test(p.type_line || ""))),
    )
    .map((p) => ({ id: p.id, name: p.name }));
}
/* Noms de jetons en français : Scryfall n'a aucun jeton imprimé en français, l'image
   reste anglaise et seul le nom (fn, affiché par Core.cardName) est traduit. Les mots
   viennent des types de créatures officiels ; « Elf Warrior » → « Guerrier elfe » (le
   dernier mot d'abord). Un mot inconnu : pas de traduction (pas de franglais). */
const TOK_FR = {
  advisor: "conseiller",
  ally: "allié",
  angel: "ange",
  ape: "singe",
  assassin: "assassin",
  avatar: "avatar",
  bat: "chauve-souris",
  bear: "ours",
  beast: "bête",
  berserker: "berserker",
  bird: "oiseau",
  boar: "sanglier",
  cat: "chat",
  centaur: "centaure",
  citizen: "citoyen",
  cleric: "clerc",
  construct: "assemblage",
  coward: "couard",
  demon: "démon",
  detective: "détective",
  devil: "diable",
  dinosaur: "dinosaure",
  djinn: "djinn",
  dog: "chien",
  dragon: "dragon",
  drake: "drakôn",
  druid: "druide",
  dwarf: "nain",
  eldrazi: "eldrazi",
  elemental: "élémental",
  elephant: "éléphant",
  elf: "elfe",
  faerie: "faerie",
  fish: "poisson",
  fox: "renard",
  frog: "grenouille",
  fungus: "fongus",
  germ: "germe",
  giant: "géant",
  gnome: "gnome",
  goat: "chèvre",
  goblin: "gobelin",
  golem: "golem",
  gremlin: "gremlin",
  griffin: "griffon",
  homunculus: "homoncule",
  horror: "horreur",
  horse: "cheval",
  human: "humain",
  hydra: "hydre",
  illusion: "illusion",
  imp: "diablotin",
  insect: "insecte",
  knight: "chevalier",
  kraken: "kraken",
  lizard: "lézard",
  merfolk: "ondin",
  minion: "serviteur",
  minotaur: "minotaure",
  monk: "moine",
  mouse: "souris",
  mutant: "mutant",
  myr: "myr",
  ninja: "ninja",
  octopus: "pieuvre",
  ogre: "ogre",
  ooze: "limon",
  orc: "orque",
  ox: "bœuf",
  peasant: "paysan",
  pegasus: "pégase",
  pest: "nuisible",
  phyrexian: "phyrexian",
  pirate: "pirate",
  plant: "plante",
  rabbit: "lapin",
  rat: "rat",
  rhino: "rhinocéros",
  robot: "robot",
  rogue: "gredin",
  samurai: "samouraï",
  saproling: "saprobionte",
  satyr: "satyre",
  scarecrow: "épouvantail",
  scion: "scion",
  serpent: "serpent",
  servo: "servo",
  shaman: "chaman",
  shapeshifter: "changeforme",
  sheep: "mouton",
  skeleton: "squelette",
  snake: "serpent",
  soldier: "soldat",
  spawn: "rejeton",
  sphinx: "sphinx",
  spider: "araignée",
  spirit: "esprit",
  squirrel: "écureuil",
  thopter: "thopter",
  treefolk: "sylvin",
  troll: "troll",
  turtle: "tortue",
  vampire: "vampire",
  wall: "mur",
  warrior: "guerrier",
  wizard: "sorcier",
  wolf: "loup",
  worm: "ver",
  wurm: "guivre",
  zombie: "zombie",
  // jetons non-créatures et cartes d'aide
  treasure: "trésor",
  clue: "indice",
  food: "nourriture",
  blood: "sang",
  gold: "or",
  map: "carte",
  shard: "éclat",
};
const TOK_FR_FULL = {
  "the monarch": "Le monarque",
  "the initiative": "L'initiative",
  "the ring": "L'Anneau",
};
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function frTokName(name) {
  const one = (n) => {
    const k = n.trim().toLowerCase();
    if (TOK_FR_FULL[k]) return TOK_FR_FULL[k];
    const em = /^(.+) emblem$/i.exec(n.trim());
    if (em) return "Emblème : " + em[1];
    const w = k.split(/\s+/).map((x) => TOK_FR[x]);
    if (!w.length || w.some((x) => !x)) return "";
    return cap1([w[w.length - 1]].concat(w.slice(0, -1)).join(" "));
  };
  const f = String(name || "")
    .split(" // ")
    .map(one);
  return f.every(Boolean) ? f.join(" // ") : "";
}
// recherche : un nom français (« Guerrier elfe », « Trésor ») → le nom anglais de Scryfall
function enTokQuery(q) {
  const k = q.trim().toLowerCase();
  for (const e in TOK_FR_FULL) if (TOK_FR_FULL[e].toLowerCase() === k) return e;
  const back = {};
  for (const e in TOK_FR) back[TOK_FR[e]] = back[TOK_FR[e]] || e;
  const w = k.split(/\s+/).map((x) => back[x]);
  if (!w.length || w.some((x) => !x)) return q;
  return w.slice(1).concat(w[0]).join(" ");
}
// Objet Scryfall d'un jeton → carte de la table (les deux faces d'un jeton double face).
function tokenOf(d) {
  const f = d.card_faces || [],
    f0 = f[0] || {},
    f1 = f[1],
    iu = d.image_uris || f0.image_uris || {},
    ptf = (x) => (x && x.power != null ? x.power + "/" + x.toughness : "");
  return {
    name: d.name,
    // toujours : le nom français n'est montré qu'à ceux qui jouent en français
    fn: frTokName(d.name),
    img: iu.normal || "",
    img2:
      !d.image_uris && f1 && f1.image_uris ? f1.image_uris.normal || "" : "",
    name2: f1 ? f1.name || "" : "",
    pt: ptf(d) || ptf(f0),
    pt2: f1 ? ptf(f1) : null,
    tl: d.type_line || f0.type_line || "",
    vig: (d.keywords || []).indexOf("Vigilance") >= 0,
    loy: d.loyalty || f0.loyalty || "",
  };
}
// Jetons, emblèmes, jetons double face (The Ring…), donjons (Undercity), cartes d'aide (The Monarch)
const TOKEN_Q =
  "(t:token or layout:token or layout:double_faced_token or layout:emblem or t:dungeon) ";
const TOKCACHE = new Map();
async function fetchTokens(ids) {
  const need = ids.filter((id) => !TOKCACHE.has(id));
  for (let i = 0; i < need.length; i += 75) {
    try {
      const r = await fetch("https://api.scryfall.com/cards/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifiers: need.slice(i, i + 75).map((id) => ({ id: id })),
        }),
      });
      const j = await r.json();
      (j.data || []).forEach((d) => TOKCACHE.set(d.id, d));
    } catch (e) {}
  }
  return ids.map((id) => TOKCACHE.get(id)).filter(Boolean);
}
// « Equipped creature gets +2/+1 » (bonus fixe, en début de ligne) → "+2/+1"
function eqbOf(ot) {
  const m =
    /(?:^|\n)(?:Equipped|Enchanted) creature gets ([+-]\d+)\/([+-]\d+)(?! for each)(?! until)/.exec(
      ot || "",
    );
  return m ? m[1] + "/" + m[2] : "";
}
// Vaisseau : « It's an artifact creature at 8+. », sinon le plus haut seuil « N+ | »
function stationOf(ot) {
  const m = /artifact creature at (\d+)\+/i.exec(ot || "");
  if (m) return +m[1];
  let n = 0;
  String(ot || "").replace(/(?:^|\n)(\d+)\+ \|/g, (x, k) => {
    n = Math.max(n, +k);
  });
  return n;
}
// Force / endurance « * » : la phrase qui dit comment la calculer
function starTxt(pt, ot) {
  if (!/\*/.test(pt)) return "";
  const m = /[^.\n]*(?:power|toughness)[^.\n]*equal[^.\n]*\.?/i.exec(ot || "");
  return m ? m[0].trim().slice(0, 240) : "";
}
/* ---------- Impressions françaises (montrées selon la langue de chacun : faceImg) ---------- */
const frKey = (n) => String(n).split(" //")[0].trim().toLowerCase(),
  FR_NONE_MS = 14 * 864e5,
  // version des entrées de cache : avant la 2, une image pouvait être un cadre vide
  FR_V = 2;
// Scryfall : impression française sans scan (« Localized Image Not Available »)
const frBlank = (d) => /^(placeholder|missing)$/.test(d.image_status || "");
// entrée de cache vérifiée (image réelle ou vide, nom)
const frOk = (m) => !!m && m.v === FR_V;
function frOf(d) {
  const f = d.card_faces || [],
    iu = d.image_uris || (f[0] && f[0].image_uris) || {},
    blank = frBlank(d);
  return {
    v: FR_V,
    img: blank ? "" : iu.normal || "",
    img2:
      !blank && !d.image_uris && f[1] && f[1].image_uris
        ? f[1].image_uris.normal || ""
        : "",
    name:
      d.printed_name ||
      f
        .map((x) => x.printed_name)
        .filter(Boolean)
        .join(" // ") ||
      "",
  };
}
// Trouve l'impression française de chaque carte (fimg / fimg2, nom fn), gardée à côté de
// l'image anglaise : chaque joueur voit les cartes dans sa langue. D'abord celles déjà
// trouvées (par la table, ou par l'éditeur dans « mtg-cmdr-fr »), puis une recherche
// « lang:fr » groupée par paquets de 20 cartes. Les proxys perso aussi (carte originale).
async function frenchCards(entries, onProgress) {
  const mine = store("cmdtable-fr") || {},
    ed = store("mtg-cmdr-fr") || {},
    now = Date.now(),
    todo = [];
  const wants = (e) => e.found && e.img;
  entries.forEach((e) => {
    if (!wants(e)) return;
    const k = frKey(e.name),
      m = mine[k],
      recent = m && now - m.t < FR_NONE_MS;
    if (m && m.none && recent) return;
    if (frOk(m) && (m.img || recent)) return;
    const x = ed[k];
    if (frOk(x) && x.img && (!e.img2 || x.img2)) return;
    if (todo.indexOf(k) < 0) todo.push(k);
  });
  const names = {};
  entries.forEach(
    (e) => (names[frKey(e.name)] = e.name.split(" //")[0].trim()),
  );
  for (let i = 0; i < todo.length; i += 20) {
    const part = todo.slice(i, i + 20);
    if (onProgress) onProgress(i, todo.length);
    if (i) await new Promise((r) => setTimeout(r, 110));
    const q =
      "lang:fr (" +
      part.map((k) => '!"' + names[k].replace(/"/g, "") + '"').join(" or ") +
      ")";
    let data = [];
    try {
      const r = await fetch(
        "https://api.scryfall.com/cards/search?unique=cards&q=" +
          encodeURIComponent(q),
      );
      if (r.ok) data = (await r.json()).data || [];
    } catch (e) {
      continue; // réseau : on réessaiera au prochain chargement
    }
    const got = {};
    data.forEach((d) => {
      if (d.lang && d.lang !== "fr") return;
      const k = frKey(d.name),
        v = frOf(d);
      // une impression avec une vraie image l'emporte sur un cadre vide
      if (!got[k] || (!got[k].img && v.img))
        got[k] = Object.assign(v, { name: v.name || (got[k] || {}).name });
    });
    part.forEach((k) => {
      mine[k] = got[k]
        ? Object.assign(got[k], { t: now })
        : { none: 1, t: now };
    });
  }
  // cadre vide pour la recherche groupée (une impression par carte) : une autre
  // impression française, la plus récente qui a une vraie image
  for (const k of todo.filter((k) => mine[k] && mine[k].name && !mine[k].img)) {
    try {
      await new Promise((r) => setTimeout(r, 90));
      const r = await fetch(
        "https://api.scryfall.com/cards/search?unique=prints&order=released&dir=desc&q=" +
          encodeURIComponent('lang:fr !"' + names[k].replace(/"/g, "") + '"'),
      );
      const d = r.ok
        ? ((await r.json()).data || []).find(
            (d) => (!d.lang || d.lang === "fr") && frOf(d).img,
          )
        : null;
      if (d)
        mine[k] = Object.assign(frOf(d), {
          name: frOf(d).name || mine[k].name,
          t: now,
        });
    } catch (e) {}
  }
  // impression choisie (édition + numéro) : sa version française seulement, sinon
  // l'image anglaise de cette édition ; le nom est traduit dans tous les cas
  const pk = Array.from(
    new Set(entries.filter(wants).map(printKey).filter(Boolean)),
  );
  for (const k of pk) {
    const m = mine["@" + k],
      recent = m && now - m.t < FR_NONE_MS;
    if ((m && m.none && recent) || (frOk(m) && (m.img || recent))) continue;
    try {
      const r = await fetch("https://api.scryfall.com/cards/" + k + "/fr");
      mine["@" + k] = r.ok
        ? Object.assign(frOf(await r.json()), { t: now })
        : { none: 1, t: now };
    } catch (e) {}
    await new Promise((res) => setTimeout(res, 90));
  }
  store("cmdtable-fr", mine);
  entries.forEach((e) => {
    if (!wants(e)) return;
    const k = frKey(e.name),
      m = frOk(mine[k]) ? mine[k] : null,
      x = ed[k],
      // image : la nôtre (vérifiée), sinon celle de l'éditeur si elle est vérifiée
      f = m && m.img ? m : frOk(x) && x.img ? x : null,
      p = printKey(e) ? mine["@" + printKey(e)] || {} : null,
      name = (m && m.name) || (x && x.name);
    if (name) e.fn = name;
    const im = p ? (frOk(p) && p.img ? p : null) : f;
    if (p && p.name) e.fn = p.name;
    if (!im || !im.img) return;
    e.fimg = im.img;
    if (e.img2 && im.img2) e.fimg2 = im.img2;
  });
}
async function fetchCards(entries, onProgress) {
  const names = Array.from(new Set(entries.map((e) => front(e.name)))),
    map = {};
  const put = (d) => {
    const f = d.card_faces || [],
      f0 = f[0] || {},
      iu = d.image_uris || f0.image_uris || {};
    const v = {
      img: iu.normal || "",
      img2:
        !d.image_uris && f[1] && f[1].image_uris
          ? f[1].image_uris.normal || ""
          : "",
      tl: d.type_line || f0.type_line || "",
      pt:
        d.power != null
          ? d.power + "/" + d.toughness
          : f0.power != null
            ? f0.power + "/" + f0.toughness
            : "",
      pt2: f[1]
        ? f[1].power != null
          ? f[1].power + "/" + f[1].toughness
          : ""
        : null,
      name2: f[1] ? f[1].name || "" : "",
    };
    const ot = d.oracle_text || f0.oracle_text || "";
    v.parts = partsOf(d);
    v.mv = d.cmc != null ? d.cmc : f0.cmc || 0;
    v.mc = d.mana_cost || f0.mana_cost || "";
    v.mc2 = f[1] ? f[1].mana_cost || "" : "";
    v.eqb = eqbOf(ot);
    v.st = /spacecraft/i.test(v.tl) ? stationOf(ot) : 0;
    v.stx = starTxt(v.pt, ot);
    v.vig = (d.keywords || []).indexOf("Vigilance") >= 0;
    // loyauté imprimée d'un planeswalker (recto, verso)
    v.loy = d.loyalty || f0.loyalty || "";
    v.loy2 = f[1] ? f[1].loyalty || "" : "";
    map[front(d.name)] = v;
    return v;
  };
  // /cards/collection ne trouve pas toujours les cartes double face : repli sur /cards/named.
  for (let i = 0; i < names.length; i += 75) {
    try {
      const r = await fetch("https://api.scryfall.com/cards/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifiers: names.slice(i, i + 75).map((n) => ({ name: n })),
        }),
      });
      const j = await r.json();
      (j.data || []).forEach(put);
      for (const nf of j.not_found || []) {
        try {
          const r2 = await fetch(
            "https://api.scryfall.com/cards/named?fuzzy=" +
              encodeURIComponent(nf.name),
          );
          if (r2.ok) map[nf.name.toLowerCase()] = put(await r2.json());
        } catch (e) {}
        await new Promise((res) => setTimeout(res, 90));
      }
    } catch (e) {}
    if (onProgress) onProgress(Math.min(names.length, i + 75), names.length);
    await new Promise((res) => setTimeout(res, 110));
  }
  entries.forEach((e) => {
    const v = map[front(e.name)];
    e.img = v ? v.img : "";
    e.img2 = v ? v.img2 : "";
    e.tl = v ? v.tl : "";
    e.pt = v ? v.pt : "";
    e.pt2 = v ? v.pt2 : null;
    e.name2 = v ? v.name2 : "";
    e.mv = v ? v.mv : 0;
    e.mc = v ? v.mc : "";
    e.mc2 = v ? v.mc2 : "";
    e.parts = v ? v.parts : [];
    e.eqb = v ? v.eqb : "";
    e.st = v ? v.st : 0;
    e.stx = v ? v.stx : "";
    e.vig = v ? v.vig : false;
    e.loy = v ? v.loy : "";
    e.loy2 = v ? v.loy2 : "";
    e.found = !!v;
  });
  await fetchPrints(entries, put);
}
// Impression choisie (e.set, e.cn) : son image remplace celle par défaut. Une édition
// ou un numéro qui désigne une autre carte est ignoré.
const printKey = (e) => (e.set && e.cn ? e.set + "/" + e.cn : "");
async function fetchPrints(entries, put) {
  const keys = Array.from(new Set(entries.map(printKey).filter(Boolean))),
    got = {};
  for (let i = 0; i < keys.length; i += 75) {
    try {
      const r = await fetch("https://api.scryfall.com/cards/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifiers: keys.slice(i, i + 75).map((k) => ({
            set: k.split("/")[0],
            collector_number: k.slice(k.indexOf("/") + 1),
          })),
        }),
      });
      const j = await r.json();
      (j.data || []).forEach((d) => {
        got[String(d.set).toLowerCase() + "/" + d.collector_number] = {
          name: d.name,
          v: put(Object.assign({}, d, { all_parts: [] })),
        };
      });
    } catch (e) {}
    await new Promise((res) => setTimeout(res, 110));
  }
  entries.forEach((e) => {
    const g = got[printKey(e)];
    if (!g || front(g.name) !== front(e.name)) {
      e.set = e.cn = "";
      return;
    }
    e.img = g.v.img;
    e.img2 = g.v.img2;
  });
}
let wantDeck = null,
  myTokens = store("cmdtable-tokens") || [],
  // jetons perso du deck (éditeur) : { name, tl, pt, img }, img = URL ou clé p:
  myCustomTokens = store("cmdtable-ctokens") || [];
function openDeck(preId) {
  const saved = store("cmdtable-decks") || {},
    eds = editorDecks();
  let prep = null,
    busy = false;
  const dn = h("input", {
      placeholder: "Nom du deck",
      style: "flex:1",
      id: "dname",
    }),
    info = h("small", { id: "dinfo", style: "color:var(--mute)" }),
    warn = h("div", { id: "dwarn" }),
    list = h("div", { class: "dl", id: "dlist" });
  const ta = h("textarea", {
    id: "dtext",
    placeholder:
      "Colle ici ta liste : « 1 Nom de carte » par ligne, format Archidekt, ou l'export JSON de l'éditeur de decks.",
  });
  const paste = h(
    "div",
    { hidden: true, style: "display:grid;gap:6px" },
    ta,
    h(
      "div",
      {},
      h(
        "button",
        {
          id: "dparse",
          onclick: () => {
            const p = parseDeck(ta.value);
            if (!p.entries.length)
              return toast("Aucune carte reconnue dans la liste.");
            load(p.name || dn.value, p.entries, p.back, p.tokens);
          },
        },
        "Analyser la liste",
      ),
    ),
  );
  const file = h("input", {
    type: "file",
    accept: ".txt,.json,.dek",
    id: "dfile",
    hidden: true,
    onchange: async () => {
      const f = file.files[0];
      if (!f) return;
      const p = parseDeck(await f.text());
      if (!p.entries.length)
        return toast("Aucune carte reconnue dans ce fichier.");
      load(
        p.name || f.name.replace(/\.[^.]+$/, ""),
        p.entries,
        p.back,
        p.tokens,
      );
    },
  });
  const thumb = (th, en) => {
    const r = en.res || { st: "none" };
    th.style.backgroundImage = "";
    th.classList.toggle(
      "miss",
      !!en.custom && "perm noroot missing".indexOf(r.st) >= 0,
    );
    if (r.st === "file") {
      r.thumb = r.thumb || URL.createObjectURL(r.file);
      setBg(th, r.thumb);
    } else if (r.url) setBg(th, r.url);
    else if (en.img) setBg(th, (frWanted() && en.fimg) || en.img);
  };
  const summary = () => {
    const es = prep.entries,
      total = es.reduce((n, e) => n + e.qty, 0),
      ncmd = es.filter((e) => e.cmd).length,
      ncomp = es.filter((e) => e.comp).length,
      px = []
        .concat(
          es.filter((e) => e.custom).map((e) => e.res),
          es.filter((e) => e.custom2).map((e) => e.res2 || {}),
          prep.back.custom ? [prep.back.res || {}] : [],
        )
        .map((res) => ({ res: res })),
      bad = px.filter((e) => "perm noroot missing".indexOf(e.res.st) >= 0);
    info.textContent =
      total +
      " cartes · " +
      ncmd +
      " commandant(s) · " +
      (ncomp ? ncomp + " compagnon · " : "") +
      (px.length - bad.length) +
      " image(s) proxy prête(s)" +
      (bad.length ? " · " + bad.length + " indisponible(s)" : "") +
      (prep.back.custom
        ? "perm noroot missing".indexOf((prep.back.res || {}).st) >= 0
          ? " · dos des cartes indisponible"
          : " · dos des cartes personnalisé"
        : "") +
      ". Coche la case d'une carte pour la désigner commandant.";
    const perm = Array.from(
        new Set(bad.filter((e) => e.res.st === "perm").map((e) => e.res.root)),
      ),
      noroot = Array.from(
        new Set(
          bad.filter((e) => e.res.st === "noroot").map((e) => e.res.root),
        ),
      );
    const legacy = bad.some((e) => e.res.legacy),
      nf = es.filter((e) => !e.found).length;
    warn.replaceChildren();
    if (perm.length || noroot.length || legacy)
      warn.append(
        h(
          "div",
          { class: "warnbox" },
          h(
            "span",
            {},
            bad.length +
              " image(s) proxy de l'éditeur ne sont pas encore lisibles. Sans elles, ces cartes afficheront l'image Scryfall.",
          ),
          h(
            "div",
            { class: "rowf" },
            perm.map((n) =>
              h(
                "button",
                {
                  class: "primary",
                  "data-auth": n,
                  onclick: async () => {
                    await plib.authorize(n);
                    refresh();
                  },
                },
                "Réautoriser le dossier « " + n + " »",
              ),
            ),
            noroot.map((n) =>
              h(
                "button",
                {
                  class: "primary",
                  "data-addroot": n,
                  onclick: async () => {
                    if (await plib.pick(n)) refresh();
                  },
                },
                "Choisir le dossier « " + n + " »…",
              ),
            ),
            legacy
              ? h(
                  "button",
                  {
                    "data-addroot": "",
                    onclick: async () => {
                      if (await plib.pick()) refresh();
                    },
                  },
                  "Ajouter un dossier de proxys…",
                )
              : null,
          ),
        ),
      );
    if (nf)
      warn.append(
        h(
          "small",
          { style: "color:var(--gold)" },
          nf +
            " carte(s) introuvable(s) sur Scryfall : elles seront jouables avec leur nom seul.",
        ),
      );
  };
  const drawList = () => {
    list.replaceChildren();
    prep.entries.forEach((en) => {
      const th = h("div", { class: "th" });
      thumb(th, en);
      const url = h("input", {
        placeholder: "URL d'image proxy",
        value: /^https?:/i.test(en.custom) ? en.custom : "",
        onchange: async () => {
          en.custom = url.value.trim();
          en.res = await resolveCustom(en.custom);
          thumb(th, en);
          summary();
        },
      });
      const up = h("input", {
        type: "file",
        accept: "image/*",
        hidden: true,
        onchange: async () => {
          if (!up.files[0]) return;
          try {
            en.custom = await shrink(up.files[0]);
            en.res = { st: "data", url: en.custom };
            url.value = "";
            thumb(th, en);
            summary();
          } catch (e) {
            toast("Image illisible.");
          }
        },
      });
      list.append(
        h(
          "div",
          { class: "r", "data-name": en.name },
          th,
          h(
            "span",
            {},
            en.qty +
              "× " +
              en.name +
              (en.found ? "" : " (introuvable sur Scryfall)") +
              (en.comp ? " (compagnon)" : ""),
            en.variant ? h("span", { class: "v" }, "  " + en.variant) : null,
          ),
          h("input", {
            type: "checkbox",
            title: "Commandant",
            checked: en.cmd,
            onchange: (e) => {
              en.cmd = e.target.checked;
              summary();
            },
          }),
          url,
          up,
          h(
            "button",
            {
              class: "dimg",
              title: "Image du proxy depuis un fichier",
              onclick: () => up.click(),
            },
            "Image…",
          ),
        ),
      );
    });
  };
  const refresh = async () => {
    if (!prep) return;
    for (const en of prep.entries) {
      en.res = await resolveCustom(en.custom);
      en.res2 = await resolveCustom(en.custom2);
    }
    prep.back.res = await resolveCustom(prep.back.custom);
    for (const tk of prep.toks) {
      tk.res = await resolveCustom(tk.custom);
      tk.res2 = await resolveCustom(tk.custom2);
    }
    drawList();
    summary();
    goBtn.disabled = false;
  };
  const load = async (name, entries, back, toks) => {
    prep = null;
    goBtn.disabled = true;
    list.replaceChildren();
    warn.replaceChildren();
    dn.value = name || dn.value;
    info.textContent = "Récupération des cartes sur Scryfall…";
    await fetchCards(entries, (a, b) => {
      info.textContent = "Cartes : " + a + " / " + b;
    });
    // toujours : les autres joueurs peuvent jouer en français
    info.textContent = "Impressions françaises…";
    await frenchCards(entries, (a, b) => {
      info.textContent = "Impressions françaises : " + a + " / " + b;
    });
    await plib.load();
    prep = {
      entries: entries,
      back: { custom: back || "" },
      toks: (toks || []).map((t) => Object.assign({}, t)),
    };
    await refresh();
  };
  const go = async () => {
    if (!prep || busy) return;
    busy = true;
    goBtn.disabled = true;
    const local = (r) => r && (r.st === "file" || r.st === "data"),
      name = dn.value.trim() || "Deck",
      todo =
        prep.entries.filter((en) => local(en.res)).length +
        prep.entries.filter((en) => local(en.res2)).length +
        (local(prep.back.res) ? 1 : 0) +
        prep.toks.filter((tk) => local(tk.res)).length +
        prep.toks.filter((tk) => local(tk.res2)).length,
      keys = [];
    let i = 0;
    // image finale d'un proxy : URL web, ou clé p:… d'une image locale réduite
    const finalOf = async (r) => {
      if (!r) return "";
      if (r.st === "url") return r.url;
      if (!local(r)) return "";
      info.textContent = "Préparation des images proxy : " + ++i + " / " + todo;
      try {
        if (!r.key) {
          const d = r.st === "file" ? await shrink(r.file) : r.url;
          r.key = hashKey(d);
          putImg(r.key, d, true);
        } else if (!IMG.has(r.key)) putImg(r.key, r.url, true);
        keys.push(r.key);
        return r.key;
      } catch (e) {
        return "";
      }
    };
    for (const en of prep.entries) {
      en.final = await finalOf(en.res);
      en.final2 = await finalOf(en.res2);
    }
    const back = await finalOf(prep.back.res);
    for (const tk of prep.toks) {
      tk.final = await finalOf(tk.res);
      tk.final2 = await finalOf(tk.res2);
    }
    const cards = [];
    prep.entries.forEach((en) => {
      for (let k = 0; k < en.qty; k++)
        cards.push({
          id: uid(),
          name: en.name,
          img: en.final || en.img,
          // verso : proxy perso du verso, sinon l'image Scryfall
          img2: en.final2 || en.img2,
          // carte originale (Scryfall) d'un proxy perso, montrée avec Alt
          oimg: en.final ? en.img || "" : "",
          oimg2: en.final2 ? en.img2 || "" : "",
          fimg: en.fimg || "",
          fimg2: en.fimg2 || "",
          name2: en.name2,
          pn: [proxyName(en.custom, en.res), proxyName(en.custom2, en.res2)]
            .filter(Boolean)
            .join(" // "),
          label: en.final ? "" : en.variant,
          vn: en.variant || "",
          fn: en.fn || "",
          tl: en.tl,
          pt: en.pt,
          pt2: en.pt2,
          cmd: en.cmd,
          comp: !!en.comp && !en.cmd,
          foil: en.foil,
          mv: en.mv,
          mc: en.mc,
          mc2: en.mc2,
          eqb: en.eqb,
          st: en.st,
          stx: en.stx,
          vig: en.vig,
          loy: en.loy,
          loy2: en.loy2,
        });
    });
    saved[name] = {
      entries: prep.entries.map((en) => ({
        name: en.name,
        qty: en.qty,
        variant: en.variant,
        cmd: en.cmd,
        comp: !!en.comp,
        foil: en.foil,
        custom: /^data:/.test(en.custom) ? en.res.key || "" : en.custom,
        ...(en.set && en.cn ? { set: en.set, cn: en.cn } : {}),
        custom2: /^data:/.test(en.custom2 || "")
          ? (en.res2 && en.res2.key) || ""
          : en.custom2 || "",
      })),
      back: /^data:/.test(prep.back.custom)
        ? (prep.back.res && prep.back.res.key) || ""
        : prep.back.custom,
      tokens: prep.toks.map((tk) => ({
        name: tk.name,
        tl: tk.tl,
        pt: tk.pt,
        img: /^data:/.test(tk.custom)
          ? (tk.res && tk.res.key) || ""
          : tk.custom,
        img2: /^data:/.test(tk.custom2)
          ? (tk.res2 && tk.res2.key) || ""
          : tk.custom2,
      })),
    };
    store("cmdtable-decks", saved);
    const seen = {};
    myTokens = [];
    prep.entries.forEach((en) =>
      (en.parts || []).forEach((t) => {
        if (seen[t.id]) return;
        seen[t.id] = 1;
        myTokens.push(t);
      }),
    );
    store("cmdtable-tokens", myTokens);
    myCustomTokens = prep.toks.map((tk) => ({
      name: tk.name,
      tl: tk.tl,
      pt: tk.pt,
      img: tk.final || "",
      img2: tk.final2 || "",
    }));
    store("cmdtable-ctokens", myCustomTokens);
    const used = S.order
        .filter((id) => id !== myId)
        .map((id) => S.players[id].color),
      color =
        (me() && me().color) ||
        COLORS.find((c) => used.indexOf(c) < 0) ||
        COLORS[S.order.length % COLORS.length];
    Array.from(new Set(keys)).forEach(sendImg);
    act({
      type: "join",
      player: {
        id: myId,
        name: myName,
        color: color,
        deck: name,
        back: back,
      },
      cards: cards,
      order: shuffled(cards.filter((c) => !c.cmd && !c.comp).map((c) => c.id)),
    });
    busy = false;
    closeModal();
  };
  const goBtn = h(
    "button",
    { class: "primary", id: "dgo", disabled: true, onclick: go },
    "Entrer en jeu avec ce deck",
  );
  const count = (d) =>
      (d.cards || d.entries || []).reduce((n, c) => n + (c.qty | 0 || 1), 0),
    nprox = (d) =>
      (d.cards || d.entries || []).filter((c) => c.proxyImg || c.custom).length,
    plural = (n, w) => n + " " + w + (n > 1 ? "s" : "");
  // Une seule liste : les decks de l'éditeur (lus à chaque ouverture et à chaque
  // modification dans un autre onglet, donc toujours à jour), puis les decks importés
  // ici. La copie gardée d'un deck de l'éditeur déjà joué n'est pas montrée : la
  // version de l'éditeur la remplace.
  const pick = h("div", { class: "dpick", id: "dpick" });
  let chosen = null;
  const savedDeck = (k) =>
    saved[k].entries ? saved[k] : { entries: parseDeck(saved[k].text).entries };
  const loadSaved = (k) => {
    const d = saved[k];
    load(
      k,
      d.entries
        ? entriesOf({ cards: d.entries })
        : parseDeck(d.text).entries.map((e) =>
            Object.assign(e, { custom: (d.custom || {})[e.name] || "" }),
          ),
      d.back,
      tokensOf(d),
    );
  };
  const row = (d, name, kind, fn) => {
    const key = kind + ":" + name,
      n = count(d),
      p = nprox(d);
    return h(
      "div",
      { class: "drow" },
      h(
        "button",
        {
          class: "dpk" + (chosen === key ? " on" : ""),
          [kind === "ed" ? "data-ed" : "data-saved"]: name,
          onclick: (e) => {
            chosen = key;
            pick
              .querySelectorAll(".dpk.on")
              .forEach((b) => b.classList.remove("on"));
            e.currentTarget.classList.add("on");
            fn();
          },
        },
        h("span", { class: "dnm" }, name),
        h(
          "span",
          { class: "dmeta" },
          plural(n, "carte") + (p ? " · " + plural(p, "proxy") : ""),
        ),
        h("span", { class: "dsrc" }, kind === "ed" ? "éditeur" : "importé"),
      ),
      kind === "saved"
        ? h(
            "button",
            {
              class: "dx",
              "data-forget": name,
              title: "Oublier ce deck importé",
              onclick: () => {
                delete saved[name];
                store("cmdtable-decks", saved);
                if (chosen === key) chosen = null;
                fillPick();
              },
            },
            "×",
          )
        : null,
    );
  };
  const fillPick = () => {
    const ed = editorDecks(),
      edNames = new Set(ed.map((d) => d.name)),
      rows = ed.map((d) =>
        row(d, d.name, "ed", () =>
          load(d.name, entriesOf(d), d.back, tokensOf(d)),
        ),
      );
    Object.keys(saved)
      .filter((k) => !edNames.has(k))
      .forEach((k) =>
        rows.push(row(savedDeck(k), k, "saved", () => loadSaved(k))),
      );
    pick.replaceChildren(
      ...(rows.length
        ? rows
        : [
            h(
              "small",
              { style: "color:var(--mute)" },
              "Aucun deck dans ce navigateur : ouvre l'éditeur de decks ici, ou importe une liste ci-dessous.",
            ),
          ]),
    );
  };
  fillPick();
  // l'éditeur enregistre à chaque modification : la liste suit un autre onglet
  const onStorage = (e) => {
    if (e.key === "mtg-cmdr-decks") fillPick();
  };
  addEventListener("storage", onStorage);
  openModal(
    "Charger un deck",
    [
      h(
        "div",
        { class: "dsec" },
        pick,
        h(
          "small",
          { class: "dhint" },
          "Les decks de l'éditeur sont toujours dans leur dernière version, même sans cliquer sur Enregistrer. Les decks importés restent dans ce navigateur.",
        ),
      ),
      h(
        "div",
        { class: "rowf" },
        h("h4", {}, "Importer"),
        // le champ fichier natif reste caché : un bouton comme son voisin
        file,
        h(
          "button",
          { id: "dfilebtn", onclick: () => file.click() },
          "Choisir un fichier…",
        ),
        h(
          "button",
          {
            id: "dpaste",
            onclick: () => {
              paste.hidden = !paste.hidden;
            },
          },
          "Coller une liste…",
        ),
      ),
      paste,
      h("div", { class: "rowf" }, dn, goBtn),
      info,
      warn,
      list,
    ],
    { onClose: () => removeEventListener("storage", onStorage) },
  );
  const pre = preId && eds.find((d) => d.id === preId);
  if (pre) {
    chosen = "ed:" + pre.name;
    fillPick();
    load(pre.name, entriesOf(pre), pre.back, tokensOf(pre));
  }
}
