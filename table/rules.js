// Table de jeu : règles complètes de Magic (objet Rules). Pur, sans DOM : lecture du texte
// officiel (CR_RAW, chargé à la demande depuis table/rules/cr.js), recherche, extraits pour
// l'assistant de règles. Chargé tel quel par les tests.
const Rules = (function () {
  "use strict";
  // sans casse ni accents
  const fold = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  // numéro de règle : 702, 702.19, 702.19c
  const NUM_RE = /^(\d{3})(?:\.(\d+)([a-z])?)?\.?$/;
  const REF_RE = /\b(\d{3}\.\d+[a-z]?)\b/g;

  /* Lecture du fichier texte officiel (MagicCompRules.txt).
     Sommaire, puis le corps (à partir du second « 1. Game Concepts »), le glossaire
     (second « Glossary ») et les crédits. */
  function parse(raw) {
    const lines = String(raw || "")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/);
    const date = (/effective as of ([^.]+)\./.exec(
      lines.slice(0, 6).join(" "),
    ) || [])[1];
    const at = (re, from) => {
      for (let i = from || 0; i < lines.length; i++)
        if (re.test(lines[i])) return i;
      return -1;
    };
    const toc0 = at(/^1\. Game Concepts\s*$/),
      body0 = at(/^1\. Game Concepts\s*$/, toc0 + 1),
      glo0 = at(/^Glossary\s*$/, body0 + 1),
      cred0 = at(/^Credits\s*$/, glo0 + 1);
    const sections = [], // { n: "7", t: "Additional Rules", ch: ["700", …] }
      chapters = {}, // "702" → { n, t, sec, rules: [indices] }
      rules = [], // { n: "702.19c", t, ex: [] }
      index = {};
    let sec = null,
      last = null;
    for (let i = body0; i >= 0 && i < (glo0 < 0 ? lines.length : glo0); i++) {
      const l = lines[i].trim();
      if (!l) continue;
      let m;
      if ((m = /^(\d)\. (.+)$/.exec(l))) {
        sec = { n: m[1], t: m[2], ch: [] };
        sections.push(sec);
        last = null;
      } else if ((m = /^(\d{3})\. (.+)$/.exec(l))) {
        chapters[m[1]] = { n: m[1], t: m[2], sec: sec && sec.n, rules: [] };
        if (sec) sec.ch.push(m[1]);
        last = null;
      } else if ((m = /^(\d{3})\.(\d+)([a-z]?)\.? (.+)$/.exec(l))) {
        const n = m[1] + "." + m[2] + m[3];
        last = { n: n, t: m[4], ex: [] };
        index[n] = rules.length;
        rules.push(last);
        if (chapters[m[1]]) chapters[m[1]].rules.push(rules.length - 1);
      } else if (last && /^Example:/.test(l))
        last.ex.push(l.replace(/^Example:\s*/, ""));
      else if (last) last.t += "\n" + l;
    }
    const glossary = [];
    if (glo0 >= 0) {
      let cur = null;
      for (let i = glo0 + 1; i < (cred0 < 0 ? lines.length : cred0); i++) {
        const l = lines[i].trim();
        if (!l) {
          cur = null;
          continue;
        }
        if (!cur) {
          cur = { term: l, def: "" };
          glossary.push(cur);
        } else cur.def += (cur.def ? "\n" : "") + l;
      }
    }
    return {
      date: date || "",
      sections: sections,
      chapters: chapters,
      rules: rules,
      index: index,
      glossary: glossary.filter((g) => g.def),
    };
  }

  // règle « titre » d'un groupe (702.19 « Trample ») : texte court, sans point final
  const isTitle = (r) => r.t.length < 60 && !/[.:]$/.test(r.t);
  // 702.19c → 702.19 ; 702.19 → 702.19 ; 702 → 702
  function groupOf(n) {
    const m = NUM_RE.exec(String(n));
    if (!m) return null;
    return m[2] ? m[1] + "." + m[2] : m[1];
  }
  // règles d'un groupe : 702.19 et ses sous-règles 702.19a, b…
  function groupRules(db, g) {
    const m = NUM_RE.exec(g);
    if (!m) return [];
    const ch = db.chapters[m[1]];
    if (!ch) return [];
    if (!m[2]) return ch.rules.map((i) => db.rules[i]);
    const head = m[1] + "." + m[2];
    return ch.rules
      .map((i) => db.rules[i])
      .filter(
        (r) =>
          r.n === head ||
          (r.n.startsWith(head) && /^[a-z]$/.test(r.n.slice(head.length))),
      );
  }
  // une règle existe-t-elle ? (chapitre ou règle numérotée)
  function has(db, n) {
    n = String(n).replace(/\.$/, "");
    return !!(db.chapters[n] || db.index[n] != null);
  }

  /* Termes de jeu français → anglais : la recherche et l'assistant travaillent sur le
     texte anglais (les règles à jour n'existent qu'en anglais). Expressions d'abord. */
  const FR = [
    ["actions basees sur un etat", "state-based actions"],
    ["action basee sur un etat", "state-based actions"],
    ["effet de remplacement", "replacement effect"],
    ["effets de remplacement", "replacement effect"],
    ["effet de prevention", "prevention effect"],
    ["capacite declenchee", "triggered ability"],
    ["capacites declenchees", "triggered ability"],
    ["capacite activee", "activated ability"],
    ["capacites activees", "activated ability"],
    ["capacite statique", "static ability"],
    ["capacite de mana", "mana ability"],
    ["mal d'invocation", "summoning sickness"],
    ["taxe de commandant", "commander tax"],
    ["blessures de commandant", "combat damage commander"],
    ["zone de commandement", "command zone"],
    ["etape de nettoyage", "cleanup step"],
    ["nettoyage", "cleanup step"],
    ["defense absolue", "shroud"],
    ["second souffle", "split second"],
    ["identite couleur", "color identity"],
    ["champ de bataille", "battlefield"],
    ["phase de combat", "combat phase"],
    ["etape d'entretien", "upkeep step"],
    ["etape de pioche", "draw step"],
    ["etape de fin", "end step"],
    ["fin du tour", "end of turn cleanup"],
    ["points de vie", "life total"],
    ["double initiative", "double strike"],
    ["contact mortel", "deathtouch"],
    ["lien de vie", "lifelink"],
    ["defense talismanique", "hexproof"],
    ["trompe-la-mort", "undying"],
    ["face cachee", "face-down"],
    ["double face", "double-faced"],
    ["regle de la legende", "legend rule"],
    ["cout additionnel", "additional cost"],
    ["cout alternatif", "alternative cost"],
    ["cout de mana", "mana cost"],
    ["valeur de mana", "mana value"],
    ["piétinement", "trample"],
    ["pietinement", "trample"],
    ["vol", "flying"],
    ["initiative", "first strike"],
    ["vigilance", "vigilance"],
    ["defenseur", "defender"],
    ["celerite", "haste"],
    ["portee", "reach"],
    ["menace", "menace"],
    ["linceul", "shroud"],
    ["indestructible", "indestructible"],
    ["protection", "protection"],
    ["garde", "ward"],
    ["intimidation", "intimidate"],
    ["peur", "fear"],
    ["flanquement", "flanking"],
    ["ombre", "shadow"],
    ["persistance", "persist"],
    ["infection", "infect"],
    ["toxique", "toxic"],
    ["proliferer", "proliferate"],
    ["proliferation", "proliferate"],
    ["rebond", "rebound"],
    ["cascade", "cascade"],
    ["convocation", "convoke"],
    ["devorement", "devour"],
    ["exaltation", "exalted"],
    ["annihilateur", "annihilator"],
    ["equiper", "equip"],
    ["equipement", "equipment"],
    ["enchanter", "enchant"],
    ["mue", "morph"],
    ["manifester", "manifest"],
    ["deguisement", "disguise"],
    ["suspension", "suspend"],
    ["evanescence", "vanishing"],
    ["echo", "echo"],
    ["recyclage", "cycling"],
    ["folie", "madness"],
    ["affinite", "affinity"],
    ["mutation", "mutate"],
    ["aventure", "adventure"],
    ["piloter", "crew"],
    ["equipage", "crew"],
    ["vehicule", "vehicle"],
    ["regenerer", "regenerate"],
    ["regeneration", "regenerate"],
    ["dephasage", "phasing"],
    ["partenaire", "partner"],
    ["compagnon", "companion"],
    ["commandant", "commander"],
    ["pile", "stack"],
    ["priorite", "priority"],
    ["couche", "layer"],
    ["couches", "layer"],
    ["jeton", "token"],
    ["jetons", "token"],
    ["copie", "copy"],
    ["copier", "copy"],
    ["controleur", "controller"],
    ["proprietaire", "owner"],
    ["cible", "target"],
    ["cibler", "target"],
    ["contrer", "counter spell"],
    ["marqueur", "counter"],
    ["marqueurs", "counter"],
    ["sacrifier", "sacrifice"],
    ["detruire", "destroy"],
    ["exiler", "exile"],
    ["exil", "exile"],
    ["cimetiere", "graveyard"],
    ["bibliotheque", "library"],
    ["entretien", "upkeep"],
    ["piocher", "draw"],
    ["pioche", "draw"],
    ["degager", "untap"],
    ["engager", "tap"],
    ["bloqueur", "blocking creature"],
    ["bloquer", "block"],
    ["attaquer", "attack"],
    ["attaquant", "attacking creature"],
    ["blessures", "damage"],
    ["degats", "damage"],
    ["lancer", "cast"],
    ["sort", "spell"],
    ["ephemere", "instant"],
    ["rituel", "sorcery"],
    ["creature", "creature"],
    ["artefact", "artifact"],
    ["enchantement", "enchantment"],
    ["loyaute", "loyalty"],
    ["terrain", "land"],
    ["legendaire", "legendary"],
    ["transformer", "transform"],
    ["embleme", "emblem"],
    ["poison", "poison counter"],
    ["monarque", "monarch"],
    ["bataille", "battle"],
    ["saga", "saga"],
    ["chapitre", "chapter"],
    ["mulligan", "mulligan"],
    ["meurt", "dies"],
    ["meurent", "dies"],
    ["mourir", "dies"],
    ["endurance", "toughness"],
  ];
  // texte replié, apostrophes unifiées, élisions détachées (« l'infection » → « l' infection »)
  const elide = (x) =>
    fold(x)
      .replace(/[’']/g, "'")
      .replace(/\b(qu|[cdjlmnst])'(?=[a-z])/g, "$1' ");
  // « contact mortel » → « deathtouch » (les mots déjà anglais restent)
  function toEnglish(q) {
    let s = " " + elide(q) + " ";
    FR.forEach(([fr, en]) => {
      const f = elide(fr);
      const re = new RegExp(
        "(^|[^a-z'-])" +
          f.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&") +
          "(?=[^a-z'-]|$)",
        "g",
      );
      s = s.replace(re, (all, pre) => pre + "⟦" + en + "⟧");
    });
    return s.replace(/[⟦⟧]/g, "").replace(/\s+/g, " ").trim();
  }
  // termes de jeu reconnus dans une question (dictionnaire français, puis titres anglais
  // des capacités et actions mot-clé : « trample », « proliferate »…)
  function termsIn(db, q) {
    const out = [],
      f = " " + elide(q) + " ";
    FR.forEach(([fr, en]) => {
      const re = new RegExp(
        "(^|[^a-z'-])" +
          elide(fr).replace(/[.*+?^${}()|[\]\\-]/g, "\\$&") +
          "(?=[^a-z'-]|$)",
      );
      if (re.test(f) && out.indexOf(en) < 0) out.push(en);
    });
    if (db)
      db.rules.forEach((r) => {
        if (!/^70[12]\.\d+$/.test(r.n) || !isTitle(r)) return;
        const t = fold(r.t);
        if (
          t.length > 3 &&
          f.indexOf(" " + t + " ") >= 0 &&
          out.indexOf(r.t) < 0
        )
          out.push(r.t);
      });
    return out;
  }
  const STOP = new Set(
    "a an the of to in on and or is are be it its if as at by for from with that this than then there their they them can may when what which who whose whom will would does do did not no any all each one two de la le les des du un une et ou est sont que qui quoi dans sur pour par avec sans au aux en ce cette ces son sa ses mon ma mes ton ta tes il elle ils elles on je tu nous vous se si ne pas plus est-ce quand comment".split(
      " ",
    ),
  );
  const words = (s) =>
    fold(s)
      .split(/[^a-z0-9+/'-]+/)
      .map((w) => w.replace(/^'+|'+$/g, ""))
      .filter((w) => w.length > 1 && !STOP.has(w));

  /* Recherche : numéro (« 702.19 ») → la règle ; sinon mots (français ou anglais),
     tous présents, classés par pertinence. Renvoie { num, glossary: [], rules: [] }. */
  function search(db, q, max) {
    max = max || 80;
    const t = String(q || "").trim();
    const nm = NUM_RE.exec(t.replace(/^(?:r[eè]gle|rule)\s+/i, ""));
    if (nm) {
      const n = groupOf(t.replace(/^(?:r[eè]gle|rule)\s+/i, "")),
        exact = t.replace(/^(?:r[eè]gle|rule)\s+/i, "").replace(/\.$/, "");
      if (has(db, exact) || has(db, n))
        return { num: has(db, exact) ? exact : n, glossary: [], rules: [] };
    }
    const en = toEnglish(t),
      ws = Array.from(new Set(words(en)));
    if (!ws.length) return { num: null, glossary: [], rules: [] };
    const fq = fold(en),
      // un mot suffit : les règles qui en contiennent le plus passent devant
      need = 1;
    const nhit = (txt) => {
      const f = fold(txt);
      return ws.filter((w) => f.indexOf(w) >= 0).length;
    };
    const hit = (txt) => nhit(txt) === ws.length;
    const glossary = db.glossary
      .filter(
        (g) => hit(g.term + " " + g.def) || ws.some((w) => fold(g.term) === w),
      )
      .map((g) => ({
        g: g,
        s:
          (fold(g.term) === fq ? 100 : 0) +
          (hit(g.term) ? 20 : 0) +
          (ws.indexOf(fold(g.term)) >= 0 ? 30 : 0),
      }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 12)
      .map((x) => x.g);
    const rules = [];
    db.rules.forEach((r) => {
      const all = r.t + " " + r.ex.join(" "),
        k = nhit(all);
      if (k < need) return;
      const f = fold(r.t);
      let s = k * 100;
      if (isTitle(r) && f === fq) s += 200;
      else if (isTitle(r) && hit(r.t)) s += 60;
      ws.forEach((w) => {
        let k = f.indexOf(w),
          c = 0;
        while (k >= 0 && c < 5) {
          c++;
          k = f.indexOf(w, k + 1);
        }
        s += c * 3;
      });
      if (f.indexOf(fq) >= 0) s += 15;
      s -= Math.min(10, r.t.length / 200);
      rules.push({ r: r, s: s });
    });
    rules.sort((a, b) => b.s - a.s);
    return {
      num: null,
      glossary: glossary,
      rules: rules.slice(0, max).map((x) => x.r),
    };
  }

  // texte Oracle → règles à joindre (couches, types de terrain, remplacement, copie…)
  const TEXT_RULES = [
    [
      /lose[s]? all abilities|\b(?:is|are) (?:every|all|a|an|the chosen)\b|in addition to (?:its|their) other types|base power|gets? [+-]\d+\/[+-]\d+|get [+-]\d+\/[+-]\d+|becomes? (?:a|an|the)\b|gain control/i,
      ["613.1", "613.2", "613.3", "613.4", "613.7", "613.8"],
    ],
    [
      /basic land types?|nonbasic lands?|\bare (?:Mountains|Islands|Swamps|Forests|Plains)\b/i,
      ["305.6", "305.7"],
    ],
    [/\binstead\b|\bwould\b/i, ["614.1", "614.5", "614.6", "616.1"]],
    [/\bprevent/i, ["615.1"]],
    [/\bcop(?:y|ies)\b/i, ["707.1", "707.2", "707.10"]],
    [/\bcommander\b/i, ["903.3", "903.8", "903.9"]],
  ];
  // question (en anglais) → règles qui tranchent souvent ces sujets
  const QUESTION_RULES = [
    [/\bcommander\b|\bcommand zone\b/i, ["903.3", "903.8", "903.9", "903.10"]],
    [/\bdies\b|\bdie\b|\bdied\b/i, ["700.4", "603.6c", "603.10a"]],
    [/\bcleanup\b/i, ["514.3"]],
    [/\btoughness\b|\bindestructible\b|-x\/-x/i, ["704.5f", "704.5g"]],
    [/\binfect\b|\bpoison\b/i, ["702.90"]],
  ];
  /* Extraits pour l'assistant : règles citées, groupes des mots-clés (702.19 Trample…),
     définitions du glossaire et règles qu'elles citent, puis meilleurs résultats de la
     recherche par terme. Budget en caractères. Renvoie { rules: [r], glossary: [g] }. */
  function excerpts(db, o) {
    const budget = o.budget || 24000,
      seen = new Set(),
      out = [],
      gl = [];
    let used = 0;
    const size = (r) => r.n.length + r.t.length + r.ex.join(" ").length + 12;
    const add = (r) => {
      if (!r || seen.has(r.n)) return true;
      const k = size(r);
      if (used + k > budget) return false;
      seen.add(r.n);
      used += k;
      out.push(r);
      return true;
    };
    const addGroup = (g, cap) => {
      const rs = groupRules(db, g).slice(0, cap || 40);
      rs.forEach(add);
    };
    // 1. règles nommées dans la question ou par l'utilisateur
    (o.refs || []).forEach((n) => {
      if (db.index[n] != null) add(db.rules[db.index[n]]);
      else if (db.chapters[n]) addGroup(n, 12);
      else addGroup(groupOf(n), 20);
    });
    // 1 bis. texte des cartes : les tournures qui appellent des règles précises
    TEXT_RULES.forEach(([re, gs]) => {
      if (re.test(o.text || "")) gs.forEach((g) => addGroup(g, 12));
    });
    // 1 ter. sujets de la question
    const qt = (o.question || "") + " " + (o.terms || []).join(" ");
    QUESTION_RULES.forEach(([re, gs]) => {
      if (re.test(qt)) gs.forEach((g) => addGroup(g, 12));
    });
    // 2. mots-clés des cartes et termes : titre de groupe dans 701 / 702 / 7xx
    const titles = {};
    db.rules.forEach((r) => {
      if (/^\d{3}\.\d+$/.test(r.n) && isTitle(r)) titles[fold(r.t)] = r.n;
    });
    const terms = Array.from(
      new Set(
        (o.keywords || [])
          .concat(o.terms || [])
          .map((x) => String(x).trim())
          .filter(Boolean),
      ),
    );
    terms.forEach((k) => {
      const g = titles[fold(k)];
      if (g) addGroup(g, 25);
    });
    // 3. glossaire : définition, et les règles qu'elle cite (« See rule 702.19 »)
    terms.forEach((k) => {
      const g = db.glossary.find((x) => fold(x.term) === fold(k));
      if (!g || gl.indexOf(g) >= 0) return;
      gl.push(g);
      used += g.term.length + g.def.length;
      (g.def.match(REF_RE) || [])
        .slice(0, 2)
        .forEach((n) => addGroup(groupOf(n), 10));
    });
    // 4. recherche plein texte, terme par terme, puis sur toute la question
    const queries = terms.concat(o.question ? [o.question] : []);
    for (let round = 0; round < 6; round++)
      queries.forEach((q) => {
        const r = search(db, q, 12).rules[round];
        if (r) add(r);
      });
    // dans l'ordre des règles
    out.sort((a, b) => db.index[a.n] - db.index[b.n]);
    return { rules: out, glossary: gl };
  }
  // texte des extraits, tel que l'assistant le reçoit
  function excerptText(x) {
    return x.glossary
      .map((g) => "Glossary — " + g.term + ": " + g.def.replace(/\n/g, " "))
      .concat(
        x.rules.map(
          (r) =>
            r.n +
            " " +
            r.t.replace(/\n/g, " ") +
            r.ex.map((e) => "\n  Example: " + e).join(""),
        ),
      )
      .join("\n");
  }
  // numéros de règle cités dans un texte (702.19c, [613.4b]…)
  function refsIn(s) {
    return Array.from(new Set(String(s || "").match(REF_RE) || []));
  }

  return {
    parse: parse,
    fold: fold,
    groupOf: groupOf,
    groupRules: groupRules,
    has: has,
    isTitle: isTitle,
    toEnglish: toEnglish,
    termsIn: termsIn,
    search: search,
    excerpts: excerpts,
    excerptText: excerptText,
    refsIn: refsIn,
    REF_RE: REF_RE,
  };
})();
if (typeof module !== "undefined") module.exports = Rules;
