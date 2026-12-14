// Table de jeu : moteur de règles (objet Core). Pur et déterministe, sans DOM :
// chargé tel quel par les tests (tests/table-helpers.js, loadCore).
/* Règles d'état de la table : fonctions pures, sans DOM, identiques chez tous les joueurs.
   Tout aléa (ordre de mélange, dé) est tiré par l'auteur de l'action et transmis dedans. */
const Core = (function () {
  "use strict";
  const PUBLIC = { battlefield: 1, graveyard: 1, exile: 1, command: 1 };
  const ZN = {
    library: "bibliothèque",
    hand: "main",
    battlefield: "champ de bataille",
    graveyard: "cimetière",
    exile: "exil",
    command: "zone de commandement",
  };
  // petits mots pour presser un joueur (action « hurry »)
  const HURRY = [
    "J'ai commandé une pizza. Elle est arrivée. Je l'ai finie.",
    "Mon commandant a demandé sa retraite anticipée.",
    "J'ai fait mon testament. Je te lègue mes terrains.",
    "Il y a un dinosaure dans mon deck. Il est mort de vieillesse.",
    "Le mana ne s'abîme pas. Moi, si.",
    "Tu réfléchis avec un seul neurone engagé, ou les deux ?",
    "Fais un mulligan de cerveau, gros terrain de base.",
    "T'as la vitesse d'un mur 0/4 et le charisme aussi.",
    "Même ton deck a l'air de s'ennuyer, espèce de jeton 1/1.",
    "Si la lenteur était une couleur, tu serais mono-toi.",
    "Ton cerveau est engagé. Il se dégage quand, au juste ?",
    "Ce n'est pas une insulte, tête de Forêt. C'est un constat chronométré.",
    "Mes jetons ont eu le temps de se reproduire.",
    "J'ai entendu la pile se résoudre toute seule par ennui.",
    "Même les Sagas avancent plus vite que toi.",
    "Ton sablier a demandé un marqueur temps supplémentaire.",
    "Mes terrains se sont dégagés, engagés et redégagés.",
    "Je crois que mon commandant vient de prendre racine.",
    "Pose un terrain, n'importe lequel. Même un Marais, je ne juge pas.",
    "On n'est pas en train de jouer un tour, on regarde une saison entière.",
    "Mes créatures n'ont plus le mal d'invocation. Elles ont le mal d'attendre.",
    "Le format Commander se joue à 4, pas en 4 heures.",
    "J'ai eu le temps de construire un deck entier pendant ton entretien.",
    "Tu cherches une réponse dans ta bibliothèque ou dans tes souvenirs ?",
    "Ton deck a demandé à être mélangé, juste pour se passer le temps.",
    "Si tu as un sort de temps supplémentaire, c'est maintenant qu'il faut le jouer.",
    "Je vieillis, tu sais. J'ai un marqueur -1/-1 par minute.",
  ];
  const START_LIFE = 40,
    CMD_LETHAL = 21;
  function newState() {
    return {
      players: {},
      order: [],
      cards: {},
      turn: null,
      turnNo: 0,
      over: null,
      // tirage au sort du premier joueur : null = à faire quand chacun aura gardé sa main
      first: null,
      // mode Étoile : { seats: [5 joueurs dans l'ordre des tours] } ou null
      star: null,
      log: [],
    };
  }
  function newZones() {
    return {
      library: [],
      hand: [],
      battlefield: [],
      graveyard: [],
      exile: [],
      command: [],
    };
  }
  const LIFE_MERGE_MS = 3500;
  function say(s, a, m) {
    s.log.push({ p: a.by || null, m: m, t: a.ts || 0 });
    if (s.log.length > 400) s.log.splice(0, s.log.length - 400);
  }
  function pl(n, one, many) {
    return n + " " + (n > 1 ? many || one + "s" : one);
  }
  function detach(s, c) {
    const p = s.players[c.ctrl];
    if (!p) return;
    const z = p.zones[c.zone];
    const i = z ? z.indexOf(c.id) : -1;
    if (i >= 0) z.splice(i, 1);
  }
  /* Copie (CR 707) : la carte prend les valeurs copiables d'une autre (sa face visible
           seulement, CR 707.8 ; celles d'une copie sont déjà copiées, CR 707.3). Elle garde
           ses marqueurs, bonus, état engagé, équipements (CR 707.2). c.orig garde ses propres
           valeurs : elle les reprend en quittant le champ de bataille ou sur demande. */
  const COPY_KEYS = [
    "name",
    "label",
    "fn",
    "vn",
    "img",
    "img2",
    "oimg",
    "oimg2",
    "fimg",
    "fimg2",
    "pt",
    "pt2",
    "name2",
    "pn",
    "mv",
    "mc",
    "mc2",
    "eqb",
    "st",
    "stx",
    "vig",
    "loy",
    "loy2",
    "tl",
  ];
  function copyVals(src) {
    const back = !!(src.side && src.img2),
      fns = String(src.fn || "").split(" // ");
    return {
      name: faceName(src),
      label: back ? "" : src.label,
      fn: src.img2 ? fns[back ? 1 : 0] || "" : src.fn,
      vn: back ? "" : src.vn,
      img: back ? src.img2 : src.img,
      img2: "",
      oimg: (back ? src.oimg2 : src.oimg) || "",
      oimg2: "",
      fimg: (back ? src.fimg2 : src.fimg) || "",
      fimg2: "",
      pt: back && src.pt2 != null ? src.pt2 : src.pt,
      pt2: null,
      name2: "",
      pn: src.pn,
      mv: src.mv,
      mc: back ? src.mc2 : src.mc,
      mc2: "",
      eqb: src.eqb,
      st: src.st,
      stx: src.stx,
      vig: src.vig,
      loy: faceLoy(src),
      loy2: "",
      tl: faceTl(src),
    };
  }
  function uncopy(c) {
    if (!c.orig) return;
    COPY_KEYS.forEach((k) => (c[k] = c.orig[k]));
    c.orig = null;
  }
  // nom d'origine d'une copie (pour l'aperçu et le journal)
  function origName(c) {
    return c.orig ? cardName(Object.assign({}, c.orig, { side: 0 })) : "";
  }
  function clean(c) {
    uncopy(c);
    c.tapped = false;
    c.counters = {};
    c.mod = null;
    c.eot = null;
    c.faceDown = false;
    c.side = 0;
    c.att = null;
    c.crew = false;
    c.base = null;
    c.fix = null;
    c.anim = null;
    c.grp = null;
  }
  // Hors du champ de bataille, une carte revient toujours à son propriétaire et un jeton disparaît.
  function place(s, c, pid, zone, pos) {
    detach(s, c);
    if (c.token && zone !== "battlefield") {
      delete s.cards[c.id];
      return false;
    }
    if (zone !== "battlefield") {
      clean(c);
      if (s.players[c.owner]) pid = c.owner;
    }
    const p = s.players[pid];
    if (!p) {
      delete s.cards[c.id];
      return false;
    }
    c.ctrl = pid;
    c.zone = zone;
    // une carte remise dans la bibliothèque corrige une pioche ratée (CR 704.5b)
    if (zone === "library") p.empty = false;
    const z = p.zones[zone];
    if (typeof pos === "number")
      z.splice(Math.max(0, Math.min(z.length, pos)), 0, c.id);
    else if (zone === "library" && pos !== "bottom") z.unshift(c.id);
    else z.push(c.id);
    return true;
  }
  function setLibrary(p, order) {
    const have = p.zones.library.slice();
    const set = new Set(have);
    const out = [];
    (order || []).forEach((id) => {
      if (set.has(id)) {
        out.push(id);
        set.delete(id);
      }
    });
    have.forEach((id) => {
      if (set.has(id)) out.push(id);
    });
    p.zones.library = out;
  }
  function draw(s, p, n) {
    let k = 0;
    for (let i = 0; i < n && p.zones.library.length; i++) {
      place(s, s.cards[p.zones.library[0]], p.id, "hand");
      k++;
    }
    return k;
  }
  const webUrl = (u) =>
    /^https:\/\//.test(u || "") ? String(u).slice(0, 500) : "";
  function mkCard(d, pid) {
    return {
      id: String(d.id),
      owner: pid,
      ctrl: pid,
      name: String(d.name || "Carte").slice(0, 150),
      label: String(d.label || "").slice(0, 80),
      // nom imprimé de l'édition française (« Recto // Verso » pour une double face)
      fn: String(d.fn || "").slice(0, 160),
      // nom de proxy (variante de l'éditeur), gardé même quand l'image le montre déjà
      vn: String(d.vn || "").slice(0, 80),
      img: d.img || "",
      img2: d.img2 || "",
      // carte originale (image Scryfall) d'un proxy perso, recto / verso
      oimg: webUrl(d.oimg),
      oimg2: webUrl(d.oimg2),
      // impression française (Scryfall) : montrée à ceux qui jouent en français
      fimg: webUrl(d.fimg),
      fimg2: webUrl(d.fimg2),
      pt: d.pt || "",
      pt2: d.pt2 != null ? String(d.pt2).slice(0, 20) : null,
      name2: String(d.name2 || "").slice(0, 150),
      // nom du fichier proxy (recto, verso) : sert aux recherches
      pn: String(d.pn || "").slice(0, 200),
      foil: !!d.foil,
      mv: +d.mv || 0,
      // coût de mana (recto, verso) : sert à la dévotion
      mc: String(d.mc || "").slice(0, 80),
      mc2: String(d.mc2 || "").slice(0, 80),
      eqb: String(d.eqb || "").slice(0, 12),
      st: d.st | 0,
      stx: String(d.stx || "").slice(0, 240),
      // vigilance : ne s'engage pas en attaquant
      vig: !!d.vig,
      // loyauté imprimée d'un planeswalker (recto, verso), « X » compris
      loy: String(d.loy || "").slice(0, 4),
      loy2: String(d.loy2 || "").slice(0, 4),
      // groupe de cartes identiques (même clé, même contrôleur, sur le champ de bataille)
      grp: null,
      att: null,
      crew: false,
      base: null,
      // force / endurance fixée { p, t, eot } : remplace la valeur imprimée
      fix: null,
      // devenir une créature / ne plus l'être { cr, eot }
      anim: null,
      tl: d.tl || "",
      cmd: !!d.cmd,
      // compagnon : hors du deck, commence dans la zone de commandement
      comp: !!d.comp && !d.cmd,
      token: !!d.token,
      tapped: false,
      faceDown: false,
      side: 0,
      counters: {},
      casts: 0,
      x: d.x || 0,
      y: d.y || 0,
      zone: "library",
    };
  }
  function clamp(v, a, b) {
    v = +v;
    if (!isFinite(v)) v = a;
    return Math.max(a, Math.min(b, v));
  }
  // Nom de la face visible : « A // B » d'une carte qui se transforme devient A ou B.
  function faceName(c) {
    if (!c.img2) return c.name;
    const n = c.name.split(" // ");
    return c.side ? c.name2 || n[1] || c.name : n[0];
  }
  // langue de celui qui regarde (posée par l'interface) : le nom français (fn) n'est
  // montré qu'en français. Chaque client applique les actions : son journal suit sa langue.
  const opts = { fr: true };
  // nom à montrer (journal, aperçu) : le nom de proxy s'il y en a un, sauf au verso
  // d'une carte double face
  function cardName(c) {
    if (c.vn && !(c.img2 && c.side)) return c.vn;
    if (c.fn && opts.fr) {
      if (!c.img2) return c.fn;
      const f = c.fn.split(" // ");
      if (c.side ? f[1] : f[0]) return c.side ? f[1] : f[0];
    }
    return faceName(c);
  }
  function shown(c) {
    return c.faceDown ? "une carte face cachée" : cardName(c);
  }
  function sgn(n) {
    return (n >= 0 ? "+" : "") + n;
  }
  // Force / endurance affichées : valeur imprimée (face visible) + marqueurs + bonus.
  // Ligne de type de la face visible (« A // B » pour une carte double face).
  function faceTl(c) {
    const t = String(c.tl || "");
    if (!c.img2) return t;
    const v = t.split(" // ");
    return v[c.side ? 1 : 0] || v[0];
  }
  // Planeswalker (face visible) : arrive avec ses marqueurs loyauté (CR 306.5b)
  const LOY = "loyauté";
  function isPw(c) {
    return !!c && !c.faceDown && /planeswalker/i.test(faceTl(c));
  }
  function faceLoy(c) {
    return String((c.side && c.img2 ? c.loy2 : c.loy) || "");
  }
  // pose la loyauté imprimée si la carte n'a pas encore de marqueur loyauté
  function enterLoy(c) {
    const n = parseInt(faceLoy(c), 10);
    if (isPw(c) && n > 0 && !(c.counters || {})[LOY]) {
      c.counters = c.counters || {};
      c.counters[LOY] = n;
    }
  }
  // Est-ce une créature en ce moment ? Un vaisseau l'est à partir de son seuil de
  // marqueurs charge, un véhicule une fois piloté (c.crew, jusqu'à la fin du tour).
  // c.anim = { cr, eot } : devenue créature (cr vrai) ou ne l'est plus (cr faux)
  function isCreature(c) {
    if (c.faceDown) return false;
    if (c.anim) return !!c.anim.cr;
    return natCreature(c);
  }
  // créature d'après sa ligne de type (et pilotage, charge), sans « devenir une créature »
  function natCreature(c) {
    if (c.faceDown) return false;
    const t = faceTl(c);
    if (/spacecraft|vaisseau/i.test(t) && c.st)
      return ((c.counters && c.counters.charge) || 0) >= c.st || !!c.crew;
    if (/vehicle|véhicule/i.test(t)) return !!c.crew;
    if (/creature|créature/i.test(t)) return true;
    if (!t) return !!c.pt;
    return !!c.crew;
  }
  // Cartes (équipements, auras) attachées à la carte id.
  function attachedTo(s, id) {
    const out = [];
    if (!s) return out;
    for (const k in s.cards) {
      const x = s.cards[k];
      if (x.att === id && x.zone === "battlefield") out.push(x);
    }
    return out;
  }
  function eqOf(x) {
    const m = /^([+-]\d+)\/([+-]\d+)$/.exec(x.eqb || "");
    return m ? { p: +m[1], t: +m[2] } : null;
  }
  // Force / endurance affichées : valeur imprimée (face visible, ou valeur choisie pour *)
  // + marqueurs + bonus + équipements / auras attachés (si s est fourni).
  function ptOf(c, s) {
    // valeur fixée (« devient 0/1 ») : remplace l'imprimée, le reste s'y ajoute
    const base = c.fix
        ? c.fix.p + "/" + c.fix.t
        : String((c.side && c.pt2 != null ? c.pt2 : c.pt) || ""),
      k = c.counters || {},
      m = c.mod || {},
      e = c.eot || {},
      eq = { p: 0, t: 0 },
      n = (k["+1/+1"] || 0) - (k["-1/-1"] || 0);
    attachedTo(s, c.id).forEach((x) => {
      const b = eqOf(x);
      if (b) {
        eq.p += b.p;
        eq.t += b.t;
      }
    });
    const dp = n + (m.p || 0) + (e.p || 0) + eq.p,
      dt = n + (m.t || 0) + (e.t || 0) + eq.t;
    if (!base && !dp && !dt) return null;
    const star = /\*/.test(base),
      bs = c.base;
    const one = (b, d, set) => {
      b = (b || "").trim();
      if (/\*/.test(b) && set != null) b = String(set);
      if (!b) return sgn(d);
      if (/^-?\d+$/.test(b)) return String(+b + d);
      return d ? b + sgn(d) : b;
    };
    const v = base.split("/");
    return {
      txt:
        one(v[0], dp, bs ? bs.p : null) + "/" + one(v[1], dt, bs ? bs.t : null),
      dp: dp,
      dt: dt,
      eq: eq,
      off: !isCreature(c),
      star: star && !bs,
      fixed: !!c.fix,
    };
  }
  // Dévotion (CR 700.5) : symboles de mana de chaque couleur dans les coûts des
  // permanents contrôlés ; un hybride compte pour chacune de ses couleurs.
  const COLORS = ["W", "U", "B", "R", "G"];
  function devotion(s, pid) {
    const out = { W: 0, U: 0, B: 0, R: 0, G: 0 },
      p = s.players[pid];
    if (!p) return out;
    p.zones.battlefield.forEach((id) => {
      const c = s.cards[id];
      if (!c || c.faceDown) return;
      const mc = String((c.side && c.img2 ? c.mc2 : c.mc) || "");
      (mc.match(/\{[^}]+\}/g) || []).forEach((sym) =>
        COLORS.forEach((k) => {
          if (sym.indexOf(k) >= 0) out[k]++;
        }),
      );
    });
    return out;
  }
  function powerOf(c, s) {
    const v = ptOf(c, s);
    const p = v ? parseInt(v.txt.split("/")[0], 10) : 0;
    return isFinite(p) ? Math.max(0, p) : 0;
  }
  // Les équipements / auras d'une carte se rangent juste derrière elle, décalés vers le haut.
  function stackAtt(s, host) {
    const p = s.players[host.ctrl];
    if (!p) return;
    const z = p.zones.battlefield,
      atts = attachedTo(s, host.id).filter((x) => x.ctrl === host.ctrl);
    if (!atts.length) return;
    atts.forEach((x) => {
      const i = z.indexOf(x.id);
      if (i >= 0) z.splice(i, 1);
    });
    const hi = z.indexOf(host.id);
    z.splice(hi < 0 ? z.length : hi, 0, ...atts.map((x) => x.id));
    const up = host.y >= 6;
    atts.forEach((x, i) =>
      setPos(x, host.x + 1.2 * (i + 1), host.y + (up ? -5 : 5) * (i + 1)),
    );
  }
  // Groupe de cartes identiques : les cartes restent distinctes, elles partagent c.grp,
  // leur contrôleur et leur position ; la table n'affiche que la dernière (grpLead).
  function grpMembers(s, c) {
    if (!c) return [];
    const p = c.grp && c.zone === "battlefield" && s.players[c.ctrl];
    if (!p) return [c];
    return p.zones.battlefield
      .map((id) => s.cards[id])
      .filter((x) => x && x.grp === c.grp);
  }
  // groupe choisi par le joueur (cartes différentes, clé « m:… ») : pas de signature commune,
  // et la table montre toutes ses cartes en pile
  function grpMixed(c) {
    return !!(c && typeof c.grp === "string" && c.grp.indexOf("m:") === 0);
  }
  function grpLead(s, c) {
    const m = grpMembers(s, c);
    return m[m.length - 1] || c;
  }
  // ce qui doit être pareil pour rester dans un groupe
  function grpSig(c) {
    return JSON.stringify([
      c.name,
      c.img,
      c.pt,
      c.label,
      !!c.token,
      c.tapped,
      c.faceDown,
      c.side,
      c.counters || {},
      c.mod || null,
      c.eot || null,
      !!c.crew,
      c.base || null,
      c.fix || null,
      c.anim || null,
      // attachées à des créatures différentes : pas la même place, pas le même groupe
      c.att || null,
      // une copie ne se groupe pas avec l'original (elle redevient autre chose en partant)
      c.orig ? c.orig.name : null,
    ]);
  }
  // identifiants + tous les membres de leurs groupes (sans doublon)
  function expandGrp(s, ids) {
    const out = [],
      seen = {};
    ids.slice(0, 400).forEach((id) => {
      const c = s.cards[id];
      (c ? grpMembers(s, c).map((x) => x.id) : [id]).forEach((k) => {
        if (!seen[k]) {
          seen[k] = 1;
          out.push(k);
        }
      });
    });
    return out;
  }
  // Une carte qui ne ressemble plus aux autres sort de son groupe (décalée pour se voir) ;
  // un groupe réduit à une carte disparaît.
  function grpPrune(s) {
    s.order.forEach((pid) => {
      const p = s.players[pid];
      if (!p) return;
      const by = {};
      p.zones.battlefield.forEach((id) => {
        const c = s.cards[id];
        if (c && c.grp) (by[c.grp] = by[c.grp] || []).push(c);
      });
      for (const g in by) {
        const m = by[g],
          sig = grpSig(m[m.length - 1]);
        m.forEach((c) => {
          if (!grpMixed(c) && grpSig(c) !== sig) {
            c.grp = null;
            setPos(c, c.x + 9, c.y);
          }
        });
        const rest = m.filter((c) => c.grp);
        if (rest.length < 2) rest.forEach((c) => (c.grp = null));
      }
    });
  }
  function targetsOf(s, a) {
    const ids = Array.isArray(a.cids) ? a.cids : [a.cid];
    return expandGrp(s, ids)
      .map((id) => s.cards[id])
      .filter((c) => c && c.zone === "battlefield");
  }
  function names(cs) {
    if (cs.length === 1) return shown(cs[0]);
    if (cs.length <= 3)
      return (
        cs.slice(0, -1).map(shown).join(", ") +
        " et " +
        shown(cs[cs.length - 1])
      );
    return cs.length + " cartes";
  }
  function nextTurn(s, from) {
    const o = s.order,
      i = o.indexOf(from);
    for (let k = 1; k <= o.length; k++) {
      const id = o[(i + k + o.length) % o.length];
      if (!s.players[id].out) return id;
    }
    return s.players[from] ? from : null;
  }
  function resetPlayer(s, p, order) {
    Object.keys(s.cards).forEach((id) => {
      const c = s.cards[id];
      if (c.owner !== p.id) return;
      detach(s, c);
      if (c.token) {
        delete s.cards[id];
        return;
      }
      clean(c);
      c.casts = 0;
      c.ctrl = p.id;
      c.zone = c.cmd || c.comp ? "command" : "library";
      p.zones[c.zone].push(c.id);
    });
    setLibrary(p, order);
    p.life = START_LIFE;
    p.poison = 0;
    p.cmd = {};
    p.ctr = {};
    p.out = false;
    p.empty = false;
    p.mull = 0;
    p.kept = false;
    p.lands = null;
    draw(s, p, 7);
  }
  // Mulligan de Londres (CR 103.5) : en gardant, on met au-dessous autant de cartes que
  // de mulligans pris ; le premier est gratuit (CR 103.5c, conseillé aussi en duel Commander).
  const mullBottom = (p) => Math.max(0, (p.mull || 0) - 1);
  // terrains joués depuis la main par ce joueur pendant le tour en cours
  function landsPlayed(s, pid) {
    const p = s.players[pid],
      l = p && p.lands;
    return l && l.t === (s.turnNo || 0) ? l.n : 0;
  }
  /* Premier joueur tiré au sort (CR 103.1) dès que tous les joueurs encore en lice ont
           gardé leur main, à au moins deux. Le hasard vient de l'action (a.first, choisi par
           le client), le cœur reste déterministe. s.first vaut null tant que le tirage est à
           faire ; undefined (anciennes sauvegardes) : pas de tirage. */
  function drawFirst(s, a) {
    if (s.first !== null) return;
    const live = s.order.filter((id) => !s.players[id].out);
    if (live.length < 2 || !live.every((id) => s.players[id].kept)) return;
    const pid = live.indexOf(a.first) >= 0 ? a.first : live[0];
    s.turn = pid;
    s.turnNo = 1;
    s.combat = null;
    s.first = {
      pid: pid,
      n: live.length,
      ts: a.ts || 0,
      by: a.by || null,
    };
    say(
      s,
      a,
      "🎲 Tirage au sort entre les " +
        live.length +
        " joueurs : " +
        s.players[pid].name +
        " commence la partie.",
    );
  }
  // raison pour laquelle un joueur a perdu, ou "" (CR 704.5a, 704.5c, 903.10a)
  function lethal(s, p) {
    if (p.life <= 0) return p.life + " PV";
    if (p.poison >= 10) return p.poison + " marqueurs poison";
    if (p.empty) return "pioche dans une bibliothèque vide";
    for (const k in p.cmd || {})
      if (p.cmd[k] >= CMD_LETHAL)
        return (
          p.cmd[k] +
          " blessures de " +
          (s.cards[k] ? cardName(s.cards[k]).split(",")[0] : "commandant")
        );
    return "";
  }
  function toFront(s, c) {
    const p = s.players[c.ctrl];
    if (!p) return;
    const z = p.zones.battlefield,
      i = z.indexOf(c.id);
    if (i >= 0) {
      z.splice(i, 1);
      z.push(c.id);
    }
  }
  function setPos(c, x, y) {
    c.x = clamp(x, 0, 95);
    c.y = clamp(y, 0, 90);
  }
  // Déplace une carte ; renvoie null si rien n'a bougé, sinon de quoi rédiger le journal.
  function doMove(s, cid, to, o) {
    const c = s.cards[cid];
    if (!c || !to || !ZN[to.zone]) return null;
    const r = {
      name: cardName(c),
      from: c.zone,
      fromCtrl: c.ctrl,
      wasDown: c.faceDown,
    };
    if (!place(s, c, to.pid, to.zone, to.pos)) {
      r.gone = true;
      return r;
    }
    // une créature qui quitte le champ de bataille laisse tomber ses équipements
    if (r.from === "battlefield" && c.zone !== "battlefield")
      attachedTo(s, c.id).forEach((x) => (x.att = null));
    if (c.zone === "battlefield") {
      if (o && o.x != null) setPos(c, o.x, o.y);
      if (r.from !== "battlefield") {
        c.faceDown = !!(o && o.faceDown);
        c.tapped = !!(o && o.tapped);
        // jouer directement l'autre face (carte modale double face, ex. un Pathway)
        c.side = o && o.side && c.img2 ? 1 : 0;
        if (c.side) r.name = cardName(c);
        enterLoy(c);
        if (c.cmd && r.from === "command") c.casts = (c.casts || 0) + 1;
        // terrain joué depuis la main : compté pour ce tour (CR 305.2)
        if (
          r.from === "hand" &&
          !c.faceDown &&
          /\bLand\b/.test(faceTl(c)) &&
          s.players[c.ctrl]
        ) {
          const p = s.players[c.ctrl],
            t = s.turnNo || 0;
          p.lands = {
            t: t,
            n: (p.lands && p.lands.t === t ? p.lands.n : 0) + 1,
          };
        }
      }
    }
    r.c = c;
    r.shown = (PUBLIC[r.from] && !r.wasDown) || (PUBLIC[c.zone] && !c.faceDown);
    return r;
  }
  function where(zone, pos) {
    return (
      ZN[zone] +
      (zone === "library"
        ? pos === "bottom"
          ? " (dessous)"
          : " (dessus)"
        : "")
    );
  }

  // Combat : s.combat = { by (attaquant), step: attack | block | damage, defs (joueurs
  // attaqués), att { créature: joueur attaqué }, blk { bloqueur: attaquant bloqué },
  // ready { joueur: true }, tapped (engagées par l'attaque), dealt (blessures infligées) }.
  // On passe à l'étape suivante quand tous les joueurs concernés sont prêts.
  function combatants(s) {
    const k = s.combat;
    if (!k) return [];
    return [k.by]
      .concat(k.defs)
      .filter((id) => s.players[id] && !s.players[id].out);
  }
  function plist(s, ids) {
    const n = ids.map((id) => (s.players[id] || {}).name || "?");
    return n.length > 1
      ? n.slice(0, -1).join(", ") + " et " + n[n.length - 1]
      : n[0] || "";
  }
  // Une carte qui quitte le champ de bataille (ou change de contrôleur) sort du combat.
  function combatPrune(s) {
    const k = s.combat;
    if (!k) return;
    if (!s.players[k.by] || s.players[k.by].out) {
      s.combat = null;
      return;
    }
    k.defs = k.defs.filter((id) => s.players[id] && !s.players[id].out);
    if (!k.defs.length) {
      s.combat = null;
      return;
    }
    for (const id in k.att) {
      const c = s.cards[id];
      if (
        !c ||
        c.zone !== "battlefield" ||
        c.ctrl !== k.by ||
        k.defs.indexOf(k.att[id]) < 0
      )
        delete k.att[id];
    }
    for (const id in k.blk) {
      const c = s.cards[id];
      if (
        !c ||
        c.zone !== "battlefield" ||
        !k.att[k.blk[id]] ||
        k.att[k.blk[id]] !== c.ctrl
      )
        delete k.blk[id];
    }
  }
  // Attaquants bloqués : ceux qui ont un bloqueur, et ceux qui en avaient un à la fin
  // des blocages (k.was) : une créature bloquée le reste si son bloqueur s'en va (CR 509.1h).
  function blockedSet(k) {
    const out = {};
    for (const b in k.blk) out[k.blk[b]] = true;
    (k.was || []).forEach((id) => (out[id] = true));
    return out;
  }
  // Blessures des attaquants non bloqués : { joueur: { n, cmd: { commandant: n } } }
  function combatDamage(s) {
    const k = s.combat,
      out = {};
    if (!k) return out;
    const blocked = blockedSet(k);
    for (const id in k.att) {
      const c = s.cards[id];
      if (!c || blocked[id]) continue;
      const n = powerOf(c, s),
        d = out[k.att[id]] || (out[k.att[id]] = { n: 0, cmd: {} });
      d.n += n;
      if (c.cmd && n) d.cmd[c.id] = (d.cmd[c.id] || 0) + n;
    }
    return out;
  }
  /* Ce que risque un joueur attaqué (étapes attaquants et bloqueurs) : blessures si rien
           n'est bloqué (all), avec les blocages déjà choisis (now), et blessures de commandant
           (cmd { carte: n }, sans blocage). lethal : mortel sans blocage (PV ou 21 d'un commandant). */
  function combatThreat(s, pid) {
    const k = s.combat,
      p = s.players[pid];
    if (!k || !p || k.step === "damage") return null;
    const ids = Object.keys(k.att).filter(
      (id) => k.att[id] === pid && s.cards[id],
    );
    if (!ids.length) return null;
    const blocked = blockedSet(k);
    let all = 0,
      now = 0;
    const cmd = {};
    ids.forEach((id) => {
      const c = s.cards[id],
        n = powerOf(c, s);
      all += n;
      if (!blocked[id]) now += n;
      if (c.cmd && n) cmd[id] = (cmd[id] || 0) + n;
    });
    const cmdLethal = Object.keys(cmd).some(
      (id) => ((p.cmd || {})[id] || 0) + cmd[id] >= CMD_LETHAL,
    );
    return {
      all: all,
      now: now,
      cmd: cmd,
      lethal: p.life - all <= 0 || cmdLethal,
    };
  }
  // blessures de combat des attaquants non bloqués (PV et blessures de commandant)
  function dealCombat(s, a, who) {
    const k = s.combat,
      d = combatDamage(s);

    k.dealt = true;
    const parts = [];
    Object.keys(d).forEach((pid) => {
      const p = s.players[pid];
      if (!p || !d[pid].n) return;
      p.life -= d[pid].n;
      p.cmd = p.cmd || {};
      let nc = 0;
      for (const cid in d[pid].cmd) {
        p.cmd[cid] = (p.cmd[cid] || 0) + d[pid].cmd[cid];
        nc += d[pid].cmd[cid];
      }
      parts.push(
        p.name +
          " (" +
          d[pid].n +
          (nc ? ", dont " + nc + " de commandant" : "") +
          ")",
      );
    });
    say(
      s,
      a,
      parts.length
        ? who + " inflige ses blessures de combat : " + parts.join(", ") + "."
        : "Aucune blessure de combat à infliger.",
    );
  }
  function combatStep(s, a, who) {
    const k = s.combat;
    const by = s.players[k.by];
    if (k.step === "attack") {
      const ids = Object.keys(k.att);
      if (!ids.length) {
        s.combat = null;
        say(s, a, by.name + " n'attaque avec aucune créature.");
        return;
      }
      ids.forEach((id) => {
        const c = s.cards[id];
        if (!c.tapped && !c.vig) {
          c.tapped = true;
          k.tapped.push(id);
        }
      });
      k.step = "block";
      say(
        s,
        a,
        by.name +
          " attaque " +
          k.defs
            .filter((d) => ids.some((id) => k.att[id] === d))
            .map(
              (d) =>
                s.players[d].name +
                " avec " +
                names(
                  ids.filter((id) => k.att[id] === d).map((id) => s.cards[id]),
                ),
            )
            .join(", ") +
          ".",
      );
    } else if (k.step === "block") {
      const bl = Object.keys(k.blk);
      k.step = "damage";
      k.was = Object.keys(blockedSet(k));
      if (!bl.length) say(s, a, "Aucune créature ne bloque.");
      Object.keys(k.att).forEach((aid) => {
        const bs = bl.filter((b) => k.blk[b] === aid).map((b) => s.cards[b]);
        if (bs.length)
          say(
            s,
            a,
            s.players[bs[0].ctrl].name +
              " bloque " +
              shown(s.cards[aid]) +
              " avec " +
              names(bs) +
              ".",
          );
      });
    } else {
      s.combat = null;
      say(s, a, "Fin du combat.");
      return;
    }
    k.ready = {};
  }
  function apply(s, a) {
    const r = apply1(s, a);
    combatPrune(s);
    grpPrune(s);
    starPrune(s, a);
    return r;
  }
  /* Étoile : 5 joueurs en pentagone (sièges = ordre des tours à l'activation). Les
           ennemis d'un joueur sont les deux joueurs qui ne sont pas ses voisins ; il gagne
           quand ils sont tous deux éliminés. */
  function starFoes(s, pid) {
    const st = s.star;
    const i = st ? st.seats.indexOf(pid) : -1;
    if (i < 0) return [];
    return [st.seats[(i + 2) % 5], st.seats[(i + 3) % 5]];
  }
  function starRole(s, pid, other) {
    if (!s.star || pid === other || s.star.seats.indexOf(other) < 0) return "";
    const f = starFoes(s, pid);
    return !f.length ? "" : f.indexOf(other) >= 0 ? "enemy" : "ally";
  }
  function starPrune(s, a) {
    const st = s.star;
    if (!st) return;
    if (s.order.length !== 5 || st.seats.some((id) => !s.players[id])) {
      s.star = null;
      say(s, a, "Mode Étoile désactivé : il faut exactement 5 joueurs.");
      return;
    }
    if (s.over) return;
    const w = st.seats.find(
      (id) =>
        !s.players[id].out && starFoes(s, id).every((f) => s.players[f].out),
    );
    if (!w) return;
    s.over = { winner: w, ts: a.ts || 0, star: true };
    say(
      s,
      a,
      "Étoile : " +
        s.players[w].name +
        " a éliminé ses deux ennemis et remporte la partie !",
    );
  }
  function apply1(s, a) {
    const me = s.players[a.by];
    const who = me ? me.name : "Quelqu'un";
    switch (a.type) {
      case "join": {
        const d = a.player;
        if (!d || !d.id) break;
        Object.keys(s.cards).forEach((id) => {
          const c = s.cards[id];
          if (c.owner === d.id) {
            detach(s, c);
            delete s.cards[id];
          }
        });
        let p = s.players[d.id];
        if (!p) {
          p = s.players[d.id] = { id: d.id, zones: newZones() };
          s.order.push(d.id);
          if (!s.turn) {
            s.turn = d.id;
            s.turnNo = 1;
          }
        }
        p.name = String(d.name || "Joueur").slice(0, 20);
        p.color = d.color || "#c9a45c";
        p.deck = String(d.deck || "").slice(0, 60);
        // dos des cartes du deck : URL web ou clé p:… d'une image partagée
        p.back = typeof d.back === "string" ? d.back.slice(0, 500) : "";
        p.online = true;
        // un joueur qui s'installe avant le 2e tour : le tirage au sort est (re)fait
        if ((s.turnNo || 0) <= 1) s.first = null;
        (a.cards || []).forEach((x) => {
          const c = mkCard(x, d.id);
          s.cards[c.id] = c;
        });
        resetPlayer(s, p, a.order);
        say(
          s,
          a,
          p.name +
            " s'installe avec « " +
            (p.deck || "un deck") +
            " » et pioche 7 cartes.",
        );
        break;
      }
      case "leave": {
        const p = s.players[a.pid];
        if (!p) break;
        Object.keys(s.cards).forEach((id) => {
          const c = s.cards[id];
          if (!c) return;
          if (c.owner === p.id) {
            detach(s, c);
            delete s.cards[id];
          } else if (c.ctrl === p.id) place(s, c, c.owner, "battlefield");
        });
        const next = s.turn === p.id ? nextTurn(s, p.id) : s.turn;
        delete s.players[p.id];
        s.order = s.order.filter((id) => id !== p.id);
        s.turn = next === p.id || !s.players[next] ? s.order[0] || null : next;
        say(
          s,
          a,
          p.name +
            (a.by === p.id ? " quitte la table." : " est retiré de la table."),
        );
        break;
      }
      case "reset": {
        const p = s.players[a.pid];
        if (!p) break;
        resetPlayer(s, p, a.order);
        say(s, a, p.name + " recommence avec son deck et pioche 7 cartes.");
        break;
      }
      case "endGame": {
        const w = s.players[a.winner];
        s.over = { winner: w ? w.id : null, ts: a.ts || 0 };
        say(
          s,
          a,
          who +
            " termine la partie. " +
            (w ? "Victoire de " + w.name + " !" : "Pas de vainqueur désigné."),
        );
        break;
      }
      case "newGame": {
        s.order.forEach((id) =>
          resetPlayer(s, s.players[id], (a.orders || {})[id]),
        );
        s.over = null;
        s.combat = null;
        s.turnNo = s.order.length ? 1 : 0;
        s.turn = s.players[a.first] ? a.first : s.order[0] || null;
        s.first = null;
        say(
          s,
          a,
          who +
            " lance une nouvelle partie. " +
            (s.order.length > 1
              ? "Le premier joueur sera tiré au sort quand chacun aura gardé sa main."
              : ""),
        );
        break;
      }
      case "online": {
        const p = s.players[a.pid];
        if (p) p.online = !!a.v;
        break;
      }
      case "concede": {
        const p = s.players[a.pid];
        if (!p) break;
        p.out = a.v !== false;
        say(
          s,
          a,
          p.name + (p.out ? " est éliminé." : " revient dans la partie."),
        );
        if (p.out && s.turn === p.id) {
          const n = nextTurn(s, p.id);
          if (n && n !== p.id) {
            s.turn = n;
            s.turnNo++;
            say(s, a, "Tour " + s.turnNo + " : " + s.players[n].name + ".");
          }
        }
        break;
      }
      case "move": {
        const r = doMove(s, a.cid, a.to, a);
        if (!r) break;
        if (r.gone) {
          say(s, a, who + " retire le jeton " + r.name + ".");
          break;
        }
        const c = r.c;
        if (r.from === "battlefield" && c.zone === "battlefield") {
          if (r.fromCtrl !== c.ctrl)
            say(
              s,
              a,
              s.players[c.ctrl].name +
                " prend le contrôle de " +
                shown(c) +
                ".",
            );
        } else if (!(
          r.from === c.zone &&
          r.fromCtrl === c.ctrl &&
          c.zone === "hand"
        )) {
          say(
            s,
            a,
            who +
              " déplace " +
              (r.shown ? r.name : "une carte") +
              " : " +
              ZN[r.from] +
              " → " +
              where(c.zone, a.to.pos) +
              ".",
          );
        }
        break;
      }
      case "moveMany": {
        if (!a.to || !ZN[a.to.zone]) break;
        const names = [];
        let n = 0;
        (a.cids || []).forEach((id) => {
          const r = doMove(s, id, a.to, null);
          if (r) {
            n++;
            if (r.gone || r.shown) names.push(r.name);
          }
        });
        if (n)
          say(
            s,
            a,
            who +
              " déplace " +
              pl(n, "carte") +
              " → " +
              where(a.to.zone, a.to.pos) +
              (names.length ? " : " + names.join(", ") : "") +
              ".",
          );
        break;
      }
      case "zoneAll": {
        const p = s.players[a.pid];
        if (!p || !p.zones[a.from] || !ZN[a.to] || a.from === a.to) break;
        const ids = p.zones[a.from].slice();
        if (!ids.length) break;
        ids.forEach((id) =>
          doMove(s, id, { pid: p.id, zone: a.to, pos: "bottom" }, null),
        );
        if (a.order) setLibrary(p, a.order);
        say(
          s,
          a,
          p.name +
            " déplace " +
            pl(ids.length, "carte") +
            " : " +
            ZN[a.from] +
            " → " +
            ZN[a.to] +
            (a.order ? ", puis mélange" : "") +
            ".",
        );
        break;
      }
      case "pos": {
        const c = s.cards[a.cid];
        if (c && c.zone === "battlefield") {
          // éloigner un équipement de sa créature le détache
          if (c.att) {
            const h0 = s.cards[c.att];
            c.att = null;
            say(
              s,
              a,
              who +
                " détache " +
                shown(c) +
                (h0 ? " de " + shown(h0) : "") +
                ".",
            );
          }
          // un groupe se déplace d'un bloc
          grpMembers(s, c).forEach((m) => {
            setPos(m, a.x, a.y);
            toFront(s, m);
            stackAtt(s, m);
          });
        }
        break;
      }
      case "posMany": {
        const moved = [];
        (a.items || []).slice(0, 400).forEach((it) => {
          const c = s.cards[it.cid];
          if (c && c.zone === "battlefield")
            grpMembers(s, c).forEach((m) => {
              setPos(m, it.x, it.y);
              moved.push(m);
            });
        });
        moved.forEach((c) => stackAtt(s, c));
        break;
      }
      case "group": {
        const cs = expandGrp(s, a.cids || [])
          .map((id) => s.cards[id])
          .filter((c) => c && c.zone === "battlefield");
        if (!cs.length) break;
        const lead = cs[0];
        if (a.mix) {
          // pile de cartes au choix : même contrôleur, pas d'attache (elle suit sa créature)
          const m = cs.filter((c) => c.ctrl === lead.ctrl && !c.att);
          if (m.length < 2 || lead.att) break;
          const g = "m:" + lead.id;
          m.forEach((c) => {
            c.grp = g;
            setPos(c, lead.x, lead.y);
            if (c !== lead) toFront(s, c);
          });
          toFront(s, lead);
          m.forEach((c) => stackAtt(s, c));
          say(
            s,
            a,
            who +
              " groupe " +
              m.length +
              " cartes : " +
              m.map((c) => shown(c)).join(", ") +
              ".",
          );
          break;
        }
        const sig = grpSig(lead),
          m = cs.filter((c) => c.ctrl === lead.ctrl && grpSig(c) === sig);
        if (m.length < 2) break;
        const g = grpMixed(lead) ? lead.id : lead.grp || lead.id;
        m.forEach((c) => {
          c.grp = g;
          setPos(c, lead.x, lead.y);
          if (c !== lead) toFront(s, c);
        });
        // la carte choisie reste celle qu'on voit, au-dessus du groupe
        toFront(s, lead);
        say(
          s,
          a,
          who +
            " groupe " +
            grpMembers(s, lead).length +
            " × " +
            shown(lead) +
            ".",
        );
        break;
      }
      case "ungroup": {
        const cs = (a.cids || [])
          .slice(0, 400)
          .map((id) => s.cards[id])
          .filter((c) => c && c.grp && c.zone === "battlefield");
        if (!cs.length) break;
        const all = grpMembers(s, cs[0]),
          whole = cs.length >= all.length,
          mixed = grpMixed(cs[0]);
        cs.forEach((c, i) => {
          c.grp = null;
          // posées à côté du groupe, une largeur de carte plus loin (8 par rangée)
          const k = whole ? i : i + 1;
          const w = c.tapped ? 13 : 9;
          setPos(c, c.x + w * (k % 8), c.y + 18 * Math.floor(k / 8));
          toFront(s, c);
        });
        say(
          s,
          a,
          who +
            (mixed
              ? whole
                ? " dégroupe " + pl(cs.length, "carte") + "."
                : " sort " +
                  cs.map((c) => shown(c)).join(", ") +
                  " de son groupe."
              : whole
                ? " dégroupe les " + cs.length + " × " + shown(cs[0]) + "."
                : " sort " +
                  pl(cs.length, "carte") +
                  " " +
                  shown(cs[0]) +
                  " de son groupe."),
        );
        break;
      }
      case "tap": {
        expandGrp(s, a.cids || []).forEach((id) => {
          const c = s.cards[id];
          if (c && c.zone === "battlefield")
            c.tapped = a.v == null ? !c.tapped : !!a.v;
        });
        break;
      }
      case "untapAll": {
        const p = s.players[a.pid];
        if (!p) break;
        p.zones.battlefield.forEach((id) => {
          if (s.cards[id]) s.cards[id].tapped = false;
        });
        say(s, a, p.name + " dégage ses permanents.");
        break;
      }
      case "draw": {
        const p = s.players[a.pid];
        if (!p) break;
        const n = a.n || 1,
          k = draw(s, p, n);
        // piocher dans une bibliothèque vide fait perdre (CR 704.5b)
        if (k < n) p.empty = true;
        say(
          s,
          a,
          p.name +
            " pioche " +
            pl(k, "carte") +
            (k < n ? " : bibliothèque vide !" : "."),
        );
        break;
      }
      case "mill": {
        const p = s.players[a.pid];
        if (!p) break;
        const names = [],
          to = a.to === "exile" ? "exile" : "graveyard";
        for (let i = 0; i < (a.n || 1) && p.zones.library.length; i++) {
          const c = s.cards[p.zones.library[0]];
          names.push(cardName(c));
          place(s, c, p.id, to);
        }
        say(
          s,
          a,
          p.name +
            (to === "exile" ? " exile " : " meule ") +
            pl(names.length, "carte") +
            " du dessus : " +
            names.join(", ") +
            ".",
        );
        break;
      }
      case "shuffle": {
        const p = s.players[a.pid];
        if (!p) break;
        setLibrary(p, a.order);
        say(s, a, p.name + " mélange sa bibliothèque.");
        break;
      }
      case "mulligan": {
        const p = s.players[a.pid];
        if (!p || p.kept !== false) break;
        p.zones.hand
          .slice()
          .forEach((id) => place(s, s.cards[id], p.id, "library"));
        setLibrary(p, a.order);
        draw(s, p, 7);
        p.mull = (p.mull || 0) + 1;
        const n = mullBottom(p);
        say(
          s,
          a,
          p.name +
            " fait " +
            (p.mull === 1
              ? "un mulligan (gratuit)"
              : "son " + p.mull + "e mulligan") +
            " et repioche 7 cartes" +
            (n ? " : il en remettra " + n + " sous sa bibliothèque." : "."),
        );
        break;
      }
      case "keep": {
        const p = s.players[a.pid];
        if (!p || p.kept !== false) break;
        const n = Math.min(mullBottom(p), p.zones.hand.length),
          ids = Array.from(new Set(a.cids || [])).filter(
            (id) => p.zones.hand.indexOf(id) >= 0,
          );
        if (ids.length !== n) break;
        ids.forEach((id) => place(s, s.cards[id], p.id, "library", "bottom"));
        p.kept = true;
        say(
          s,
          a,
          p.name +
            " garde sa main de " +
            pl(p.zones.hand.length, "carte") +
            (n ? " et met " + pl(n, "carte") + " sous sa bibliothèque." : "."),
        );
        drawFirst(s, a);
        break;
      }
      case "counter": {
        const cs = targetsOf(s, a),
          k = String(a.k).slice(0, 16),
          d = a.d | 0;
        if (!cs.length || !d) break;
        let gone = 0;
        cs.forEach((c) => {
          c.counters[k] = (c.counters[k] || 0) + d;
          if (c.counters[k] <= 0) delete c.counters[k];
          // Les marqueurs +1/+1 et -1/-1 s'annulent deux à deux (CR 704.5q).
          const pc = c.counters["+1/+1"] || 0,
            mc = c.counters["-1/-1"] || 0,
            g = Math.min(pc, mc);
          if (g) {
            if (pc === g) delete c.counters["+1/+1"];
            else c.counters["+1/+1"] = pc - g;
            if (mc === g) delete c.counters["-1/-1"];
            else c.counters["-1/-1"] = mc - g;
            gone += g;
          }
        });
        say(
          s,
          a,
          who +
            (d > 0 ? " ajoute " : " retire ") +
            pl(Math.abs(d), "marqueur") +
            " " +
            k +
            (cs.length > 1 ? " à chacune de " : " sur ") +
            names(cs) +
            (gone
              ? " (" + pl(gone, "paire") + " +1/+1 et -1/-1 s'annulent)"
              : "") +
            ".",
        );
        break;
      }
      case "pt": {
        const cs = targetsOf(s, a);
        if (!cs.length) break;
        if (a.reset) {
          const hit = cs.filter((c) => c.mod || c.eot);
          if (!hit.length) break;
          hit.forEach((c) => (c.mod = c.eot = null));
          say(s, a, who + " retire les bonus de " + names(hit) + ".");
          break;
        }
        const dp = Math.trunc(clamp(a.p || 0, -99, 99)),
          dt = Math.trunc(clamp(a.t || 0, -99, 99));
        if (!dp && !dt) break;
        const f = a.eot ? "eot" : "mod";
        cs.forEach((c) => {
          const m = c[f] || { p: 0, t: 0 };
          m.p += dp;
          m.t += dt;
          c[f] = m.p || m.t ? m : null;
        });
        say(
          s,
          a,
          who +
            " donne " +
            sgn(dp) +
            "/" +
            sgn(dt) +
            " à " +
            names(cs) +
            (a.eot ? " jusqu'à la fin du tour." : "."),
        );
        break;
      }
      case "fixpt": {
        const cs = targetsOf(s, a);
        if (!cs.length) break;
        if (a.reset) {
          const hit = cs.filter((c) => c.fix);
          if (!hit.length) break;
          hit.forEach((c) => (c.fix = null));
          say(
            s,
            a,
            who + " rend sa force / endurance imprimée à " + names(hit) + ".",
          );
          break;
        }
        const fp = Math.trunc(clamp(+a.p || 0, -99, 999)),
          ft = Math.trunc(clamp(+a.t || 0, -99, 999));
        cs.forEach((c) => (c.fix = { p: fp, t: ft, eot: !!a.eot }));
        say(
          s,
          a,
          who +
            " fixe la force / endurance de " +
            names(cs) +
            " à " +
            fp +
            "/" +
            ft +
            (a.eot ? " jusqu'à la fin du tour." : "."),
        );
        break;
      }
      case "attach": {
        const c = s.cards[a.cid];
        if (!c || c.zone !== "battlefield") break;
        if (!a.to) {
          if (!c.att) break;
          const h0 = s.cards[c.att];
          c.att = null;
          say(
            s,
            a,
            who + " détache " + shown(c) + (h0 ? " de " + shown(h0) : "") + ".",
          );
          break;
        }
        const host = s.cards[a.to];
        if (
          !host ||
          host === c ||
          host.zone !== "battlefield" ||
          host.att === c.id
        )
          break;
        c.att = host.id;
        // ses propres équipements tombent : on n'empile pas les attaches
        attachedTo(s, c.id).forEach((x) => (x.att = null));
        if (c.ctrl === host.ctrl) stackAtt(s, host);
        say(
          s,
          a,
          who +
            (/equipment|équipement/i.test(faceTl(c))
              ? " équipe "
              : " attache ") +
            shown(c) +
            " sur " +
            shown(host) +
            ".",
        );
        break;
      }
      case "copy": {
        const c = s.cards[a.cid];
        if (!c || c.zone !== "battlefield" || c.faceDown) break;
        if (a.reset) {
          if (!c.orig) break;
          const was = cardName(c);
          uncopy(c);
          c.side = 0;
          say(
            s,
            a,
            was + " n'est plus une copie : redevient " + cardName(c) + ".",
          );
          break;
        }
        const src = s.cards[a.of];
        if (!src || src.id === c.id || src.faceDown) break;
        const before = c.orig ? origName(c) : cardName(c),
          vals = copyVals(src);
        if (!c.orig) {
          c.orig = {};
          COPY_KEYS.forEach((k) => (c.orig[k] = c[k]));
        }
        Object.assign(c, vals);
        c.side = 0;
        say(
          s,
          a,
          who + " : " + before + " devient une copie de " + cardName(c) + ".",
        );
        break;
      }
      case "animate": {
        const cs = targetsOf(s, a);
        if (!cs.length) break;
        if (a.reset) {
          const hit = cs.filter((c) => c.anim);
          if (!hit.length) break;
          // la force / endurance donnée en devenant créature part avec
          hit.forEach((c) => {
            if (c.anim.cr && c.anim.pt) c.fix = null;
            c.anim = null;
          });
          const now = hit.filter(isCreature);
          say(
            s,
            a,
            names(hit) +
              (now.length
                ? hit.length > 1
                  ? " redeviennent des créatures."
                  : " redevient une créature."
                : hit.length > 1
                  ? " ne sont plus des créatures."
                  : " n'est plus une créature."),
          );
          break;
        }
        const eot = !!a.eot,
          withPt = a.cr && isFinite(a.p) && isFinite(a.t) && a.p !== null;
        cs.forEach((c) => {
          c.anim = { cr: !!a.cr, eot: eot, pt: !!withPt };
          if (withPt)
            c.fix = {
              p: Math.trunc(clamp(+a.p, -99, 999)),
              t: Math.trunc(clamp(+a.t, -99, 999)),
              eot: eot,
            };
        });
        const v = a.cr && cs.length === 1 ? ptOf(cs[0], s) : null;
        say(
          s,
          a,
          a.cr
            ? who +
                " anime " +
                names(cs) +
                " : " +
                (cs.length > 1
                  ? "ce sont des créatures"
                  : "c'est une créature") +
                (v ? " " + v.txt : "") +
                (eot ? " jusqu'à la fin du tour." : ".")
            : names(cs) +
                (cs.length > 1
                  ? " ne sont plus des créatures"
                  : " n'est plus une créature") +
                (eot ? " jusqu'à la fin du tour." : "."),
        );
        break;
      }
      case "crew": {
        const c = s.cards[a.cid];
        if (!c || c.zone !== "battlefield") break;
        c.crew = !c.crew;
        const veh = /vehicle|véhicule/i.test(faceTl(c));
        say(
          s,
          a,
          who +
            (c.crew
              ? (veh ? " pilote " : " anime ") +
                shown(c) +
                " : c'est une créature jusqu'à la fin du tour."
              : (veh ? " arrête de piloter " : " n'anime plus ") +
                shown(c) +
                "."),
        );
        break;
      }
      case "station": {
        const c = s.cards[a.cid];
        if (!c || c.zone !== "battlefield") break;
        const w = a.with ? s.cards[a.with] : null;
        if (w && (w === c || w.zone !== "battlefield" || w.tapped)) break;
        const n = w ? powerOf(w, s) : Math.trunc(clamp(a.n, 0, 99));
        const was = isCreature(c);
        if (w) w.tapped = true;
        if (n) c.counters.charge = (c.counters.charge || 0) + n;
        const tot = c.counters.charge || 0;
        say(
          s,
          a,
          who +
            " stationne " +
            shown(c) +
            (w ? " avec " + shown(w) : "") +
            " : +" +
            n +
            " charge (" +
            tot +
            (c.st ? "/" + c.st : "") +
            ")" +
            (!was && isCreature(c) ? ". C'est maintenant une créature !" : "."),
        );
        break;
      }
      case "base": {
        const c = s.cards[a.cid];
        if (!c || c.zone !== "battlefield") break;
        if (a.reset) c.base = null;
        else
          c.base = {
            p: Math.trunc(clamp(a.p, -99, 999)),
            t: Math.trunc(clamp(a.t, -99, 999)),
          };
        say(
          s,
          a,
          who +
            (c.base
              ? " fixe la valeur de * de " +
                shown(c) +
                " : " +
                c.base.p +
                "/" +
                c.base.t +
                "."
              : " efface la valeur de * de " + shown(c) + "."),
        );
        break;
      }
      case "discover": {
        // Découvrir N : exiler du dessus jusqu'à un non-terrain de valeur ≤ N ; le lancer
        // gratuitement ou le mettre en main ; le reste dessous, dans un ordre aléatoire.
        const p = s.players[a.pid];
        if (!p) break;
        const lib = p.zones.library,
          ids = (a.ids || []).map(String);
        if (!ids.length || ids.some((id, i) => lib[i] !== id)) break;
        const hit = a.hit && ids.indexOf(a.hit) >= 0 ? a.hit : null,
          rest = (a.rest || []).filter(
            (id) => ids.indexOf(id) >= 0 && id !== hit,
          );
        ids.forEach((id) => {
          if (id !== hit && rest.indexOf(id) < 0) rest.push(id);
        });
        const nm = ids.map((id) => cardName(s.cards[id])),
          hn = hit ? cardName(s.cards[hit]) : "",
          to =
            ["battlefield", "hand", "graveyard"].indexOf(a.to) >= 0
              ? a.to
              : "hand";
        rest.forEach((id) => place(s, s.cards[id], p.id, "library", "bottom"));
        if (hit) doMove(s, hit, { pid: p.id, zone: to }, a);
        say(
          s,
          a,
          who +
            " découvre " +
            (a.n | 0) +
            " : exile " +
            nm.join(", ") +
            ". " +
            (hit
              ? to === "hand"
                ? "Met " + hn + " dans sa main"
                : "Lance " + hn + " sans payer son coût"
              : "Aucune carte ne convient") +
            (rest.length
              ? " ; " +
                pl(rest.length, "carte") +
                " sous la bibliothèque, dans un ordre aléatoire."
              : "."),
        );
        break;
      }
      case "life": {
        const p = s.players[a.pid];
        if (!p) break;
        const before = p.life;
        p.life =
          a.set != null ? clamp(a.set, -999, 9999) | 0 : p.life + (a.d | 0);
        const d = p.life - before,
          last = s.log[s.log.length - 1],
          msg = (n) =>
            p.name + " : " + (n >= 0 ? "+" : "") + n + " PV (" + p.life + ").";
        // même joueur, même auteur, quelques secondes plus tard : on cumule dans la même ligne
        if (
          a.set == null &&
          last &&
          last.life === p.id &&
          last.p === (a.by || null) &&
          (a.ts || 0) - last.t < LIFE_MERGE_MS
        ) {
          last.d += d;
          last.t = a.ts || 0;
          last.m = msg(last.d);
          break;
        }
        say(s, a, msg(d));
        const l = s.log[s.log.length - 1];
        l.life = p.id;
        l.d = d;
        break;
      }
      case "poison": {
        const p = s.players[a.pid];
        if (!p) break;
        p.poison = Math.max(0, p.poison + (a.d | 0));
        say(s, a, p.name + " : " + pl(p.poison, "marqueur") + " poison.");
        break;
      }
      case "pctr": {
        const p = s.players[a.pid];
        if (!p) break;
        const k = String(a.k).slice(0, 16);
        p.ctr = p.ctr || {};
        p.ctr[k] = Math.max(0, (p.ctr[k] || 0) + (a.d | 0));
        say(s, a, p.name + " : " + k + " " + p.ctr[k] + ".");
        if (!p.ctr[k]) delete p.ctr[k];
        break;
      }
      // Blessures de commandant : comptées par commandant (donc par partenaire), 21 du même = défaite.
      case "cmd": {
        const p = s.players[a.pid],
          k = String(a.cid);
        if (!p) break;
        const c = s.cards[k];
        const v = Math.max(0, (p.cmd[k] || 0) + (a.d | 0)),
          diff = v - (p.cmd[k] || 0);
        if (!diff) break;
        p.cmd[k] = v;
        if (!v) delete p.cmd[k];
        p.life -= diff;
        say(
          s,
          a,
          p.name +
            " : " +
            pl(v, "blessure") +
            " de commandant de " +
            (c ? cardName(c) : "?") +
            " (" +
            p.life +
            " PV)." +
            (v >= CMD_LETHAL ? " Mortel !" : ""),
        );
        break;
      }
      // compagnon : payer {3} pour le mettre en main (rituel, une fois)
      case "companion": {
        const c = s.cards[a.cid];
        if (!c || !c.comp || c.zone !== "command" || c.owner !== a.by) break;
        const p = s.players[c.owner];
        if (!p || !doMove(s, c.id, { pid: p.id, zone: "hand" }, null)) break;
        say(
          s,
          a,
          p.name +
            " paie {3} : son compagnon " +
            cardName(c) +
            " rejoint sa main.",
        );
        break;
      }
      case "star": {
        if (!a.on) {
          if (!s.star) break;
          s.star = null;
          say(s, a, who + " désactive le mode Étoile.");
          break;
        }
        if (s.order.length !== 5) break;
        s.star = { seats: s.order.slice() };
        say(
          s,
          a,
          who +
            " active le mode Étoile : chacun affronte les deux joueurs qui ne sont pas ses voisins. " +
            s.order
              .map(
                (id) =>
                  s.players[id].name +
                  " → " +
                  starFoes(s, id)
                    .map((f) => s.players[f].name)
                    .join(" et "),
              )
              .join(" ; ") +
            ".",
        );
        break;
      }
      case "seats": {
        // nouvel ordre des tours (et des places) : les mêmes joueurs, une seule fois chacun
        const o = Array.isArray(a.order) ? a.order : [];
        if (
          o.length !== s.order.length ||
          new Set(o).size !== o.length ||
          o.some((id) => s.order.indexOf(id) < 0)
        )
          break;
        s.order = o.slice();
        if (s.star) s.star.seats = o.slice();
        say(
          s,
          a,
          who +
            " mélange l'ordre des joueurs : " +
            o.map((id) => s.players[id].name).join(" → ") +
            "." +
            (s.star
              ? " Mode Étoile : nouveaux voisins, nouveaux ennemis."
              : ""),
        );
        break;
      }
      case "tax": {
        const c = s.cards[a.cid];
        if (!c || !c.cmd) break;
        c.casts = Math.max(0, (c.casts || 0) + (a.d | 0));
        say(
          s,
          a,
          "Taxe de commandant de " + cardName(c) + " : +" + c.casts * 2 + ".",
        );
        break;
      }
      case "token": {
        const p = s.players[a.pid];
        if (!p || !a.card) break;
        const d = a.card;
        d.token = true;
        const c = mkCard(d, p.id);
        c.zone = "battlefield";
        setPos(c, d.x, d.y);
        enterLoy(c); // copie d'un planeswalker
        s.cards[c.id] = c;
        p.zones.battlefield.push(c.id);
        say(
          s,
          a,
          p.name +
            " crée un jeton " +
            cardName(c) +
            (c.pt ? " " + c.pt : "") +
            ".",
        );
        break;
      }
      case "face": {
        const c = s.cards[a.cid];
        if (!c || c.zone !== "battlefield") break;
        c.faceDown = !c.faceDown;
        say(
          s,
          a,
          who +
            (c.faceDown
              ? " retourne une carte face cachée."
              : " révèle " + cardName(c) + "."),
        );
        break;
      }
      case "transform": {
        const c = s.cards[a.cid];
        if (!c || !c.img2) break;
        const was = shown(c);
        c.side = c.side ? 0 : 1;
        // une face planeswalker (ex. Jace, prodige de Vryn) arrive avec sa loyauté
        if (c.zone === "battlefield") enterLoy(c);
        say(
          s,
          a,
          who +
            " transforme " +
            was +
            (c.faceDown ? "." : " en " + cardName(c) + "."),
        );
        break;
      }
      case "turn": {
        const pid = s.players[a.pid] ? a.pid : nextTurn(s, s.turn);
        if (!pid) break;
        s.turn = pid;
        s.combat = null;
        s.turnNo = a.first ? 1 : (s.turnNo || 0) + 1;
        // fin du tour : les bonus « jusqu'à la fin du tour » disparaissent
        for (const id in s.cards) {
          if (s.cards[id].eot) s.cards[id].eot = null;
          if (s.cards[id].fix && s.cards[id].fix.eot) s.cards[id].fix = null;
          if (s.cards[id].anim && s.cards[id].anim.eot) s.cards[id].anim = null;
          if (s.cards[id].crew) s.cards[id].crew = false;
        }
        say(s, a, "Tour " + s.turnNo + " : " + s.players[pid].name + ".");
        break;
      }
      case "reveal": {
        const names = (a.cids || [])
          .map((id) => s.cards[id] && cardName(s.cards[id]))
          .filter(Boolean);
        if (!names.length) break;
        say(
          s,
          a,
          who +
            " révèle " +
            (a.what ? a.what + " : " : "") +
            names.join(", ") +
            ".",
        );
        break;
      }
      case "combat": {
        const k = s.combat,
          by = a.by;
        const ok = (c) =>
          c && c.zone === "battlefield" && c.ctrl === by && isCreature(c);
        if (a.op === "start") {
          if (k || !me || me.out) break;
          const defs = (a.defs || []).filter(
            (id, i, l) =>
              id !== by &&
              s.players[id] &&
              !s.players[id].out &&
              l.indexOf(id) === i,
          );
          if (!defs.length) break;
          s.combat = {
            by: by,
            step: "attack",
            defs: defs,
            att: {},
            blk: {},
            ready: {},
            tapped: [],
            dealt: false,
          };
          say(s, a, who + " passe à l'attaque contre " + plist(s, defs) + ".");
        } else if (!k) break;
        else if (a.op === "att") {
          if (k.step !== "attack" || by !== k.by) break;
          expandGrp(s, a.cids || []).forEach((id) => {
            const c = s.cards[id];
            if (!ok(c)) return;
            if (a.to && !c.tapped && k.defs.indexOf(a.to) >= 0)
              k.att[id] = a.to;
            else delete k.att[id];
          });
          k.ready = {};
        } else if (a.op === "blk") {
          if (k.step !== "block" || k.defs.indexOf(by) < 0) break;
          expandGrp(s, a.cids || []).forEach((id) => {
            const c = s.cards[id];
            if (!ok(c)) return;
            if (a.on && !c.tapped && k.att[a.on] === by) k.blk[id] = a.on;
            else delete k.blk[id];
          });
          k.ready = {};
        } else if (a.op === "ready") {
          const cs = combatants(s);
          if (cs.indexOf(by) < 0) break;
          if (a.v === false) delete k.ready[by];
          else k.ready[by] = true;
          if (cs.every((id) => k.ready[id])) combatStep(s, a, who);
        } else if (a.op === "dmg") {
          if (k.step !== "damage" || by !== k.by || k.dealt) break;
          dealCombat(s, a, who);
        } else if (a.op === "finish") {
          // un seul bouton pour l'attaquant : blessures (sauf nodmg), puis fin du combat
          if (k.step !== "damage" || by !== k.by) break;
          if (!k.dealt && !a.nodmg) dealCombat(s, a, who);
          s.combat = null;
          say(s, a, "Fin du combat.");
        } else if (a.op === "cancel") {
          if (by !== k.by) break;
          if (!k.dealt)
            k.tapped.forEach((id) => {
              const c = s.cards[id];
              if (c && c.zone === "battlefield") c.tapped = false;
            });
          s.combat = null;
          say(s, a, who + " annule son attaque.");
        }
        break;
      }
      case "ping":
        break;
      case "note": {
        say(s, a, String(a.text || "").slice(0, 400));
        break;
      }
      case "chat": {
        say(s, a, who + " : " + String(a.text || "").slice(0, 200));
        break;
      }
      case "hurry": {
        const p = s.players[a.to];
        if (!me || !p || p.id === a.by) break;
        say(
          s,
          a,
          "⏳ " +
            who +
            " presse " +
            p.name +
            " : « " +
            HURRY[(a.i >>> 0) % HURRY.length] +
            " »",
        );
        break;
      }
      // assistant de règles : le joueur partage son Ollama (nom du modèle) ou l'arrête
      case "ai": {
        if (!me) break;
        const m = a.model ? String(a.model).slice(0, 60) : null;
        if ((me.ai || null) === m) break;
        me.ai = m;
        say(
          s,
          a,
          m
            ? "🧑‍⚖️ " + who + " partage son assistant de règles (" + m + ")."
            : "🧑‍⚖️ " + who + " ne partage plus son assistant de règles.",
        );
        break;
      }
    }
    return s;
  }
  return {
    opts: opts,
    newState: newState,
    apply: apply,
    nextTurn: nextTurn,
    CMD_LETHAL: CMD_LETHAL,
    START_LIFE: START_LIFE,
    mullBottom: mullBottom,
    landsPlayed: landsPlayed,
    starFoes: starFoes,
    starRole: starRole,
    HURRY: HURRY,
    lethal: lethal,
    ptOf: ptOf,
    faceName: faceName,
    natCreature: natCreature,
    devotion: devotion,
    cardName: cardName,
    origName: origName,
    faceTl: faceTl,
    isCreature: isCreature,
    isPw: isPw,
    faceLoy: faceLoy,
    LOY: LOY,
    attachedTo: attachedTo,
    powerOf: powerOf,
    combatants: combatants,
    combatDamage: combatDamage,
    combatThreat: combatThreat,
    grpMembers: grpMembers,
    grpLead: grpLead,
    grpSig: grpSig,
    grpMixed: grpMixed,
    pl: pl,
    expandGrp: expandGrp,
  };
})();
if (typeof module !== "undefined") module.exports = Core;
