// Table de jeu, interface : panneau des règles complètes (sommaire, recherche, lecture d'une règle).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Règles complètes ----------
   Le texte officiel (table/rules/cr.js, ≈ 1 Mo, en anglais) n'est chargé qu'à la première
   ouverture du panneau, par une balise <script> (fetch est interdit en file://).
   Vues : sommaire, chapitre (702), groupe (702.19 et ses sous-règles), glossaire, recherche. */
let RDB = null,
  rulesWait = null,
  rTab = "ai", // onglet par défaut
  rView = null, // vue affichée hors recherche
  rSearchT = 0;
function loadRules() {
  if (RDB) return Promise.resolve(RDB);
  if (typeof CR_RAW !== "undefined") {
    RDB = Rules.parse(CR_RAW);
    return Promise.resolve(RDB);
  }
  if (!rulesWait)
    rulesWait = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "table/rules/cr.js";
      s.onload = () => {
        try {
          RDB = Rules.parse(CR_RAW);
          res(RDB);
        } catch (e) {
          rej(e);
        }
      };
      s.onerror = () => {
        rulesWait = null;
        rej(new Error("règles introuvables"));
      };
      document.head.append(s);
    });
  return rulesWait;
}
function setRules(open, tab) {
  const p = $("#rulesp"),
    b = $("#brules");
  p.hidden = !open;
  b.classList.toggle("on", open);
  b.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("rulesopen", open);
  if (!open) return rPopClose();
  b.classList.remove("news");
  rulesTab(tab || rTab);
  // l'assistant a besoin des règles pour vérifier les numéros cités
  if (!RDB)
    loadRules().then(
      () => aiPaint(),
      () => {},
    );
}
function rulesTab(t) {
  rTab = t;
  if (t !== "ai") rPopClose();
  $$("#rulesp [data-rtab]").forEach((x) =>
    x.setAttribute("aria-selected", String(x.dataset.rtab === t)),
  );
  $("#rprules").hidden = t !== "rules";
  $("#rpai").hidden = t !== "ai";
  if (t === "ai") {
    aiPaint();
    setTimeout(() => $("#aiq").focus(), 0);
    return;
  }
  if (!rView) rShow({ k: "toc" });
  else rRender();
}
// ouvre le panneau sur une règle (lien d'une réponse de l'assistant, d'une autre règle…)
function showRule(n) {
  rPopClose();
  setRules(true, "rules");
  $("#rq").value = "";
  const g = Rules.groupOf(n);
  rShow(
    g && g.indexOf(".") > 0 ? { k: "grp", n: g, hl: n } : { k: "ch", n: g },
  );
}
function rShow(v) {
  rView = v;
  rRender();
}
// affiche la vue courante (ou la recherche en cours), une fois les règles chargées
function rRender() {
  const view = $("#rview");
  if (!RDB) {
    view.replaceChildren(h("p", { class: "rmute" }, "Chargement des règles…"));
    loadRules().then(rRender, () =>
      view.replaceChildren(
        h(
          "p",
          { class: "rmute" },
          "Impossible de charger les règles (table/rules/cr.js).",
        ),
      ),
    );
    return;
  }
  const q = $("#rq").value.trim();
  if (q) return rSearch(q);
  const v = rView || { k: "toc" };
  if (v.k === "toc") rToc();
  else if (v.k === "ch") rChapter(v.n);
  else if (v.k === "grp") rGroup(v.n, v.hl);
  else if (v.k === "gl") rGlossary(v.hl);
}
// fil d'Ariane : Sommaire › 7. Additional Rules › 702. Keyword Abilities › 702.19
function rCrumb(parts) {
  $("#rcrumb").replaceChildren(
    ...[["Sommaire", { k: "toc" }]]
      .concat(parts)
      .map(([label, v], i, all) =>
        i === all.length - 1
          ? h("span", {}, label)
          : h("button", { class: "rlink", onclick: () => rShow(v) }, label),
      ),
  );
}
// texte d'une règle : les numéros cités deviennent des liens
function refText(txt) {
  const out = [];
  let at = 0;
  String(txt).replace(Rules.REF_RE, (m, n, i) => {
    if (i > at) out.push(txt.slice(at, i));
    out.push(
      Rules.has(RDB, n)
        ? h(
            "button",
            { class: "rref", "data-rref": n, title: "Voir la règle " + n },
            n,
          )
        : n,
    );
    at = i + m.length;
    return m;
  });
  if (at < txt.length) out.push(txt.slice(at));
  return out;
}
function ruleEl(r, hl, link) {
  return h(
    "div",
    {
      class: "rr" + (r.n === hl ? " hl" : "") + (Rules.isTitle(r) ? " rt" : ""),
      "data-rn": r.n,
    },
    link
      ? h(
          "button",
          {
            class: "rn rref",
            "data-rref": r.n,
            title: "Lire la règle dans son contexte",
          },
          r.n,
        )
      : h("b", { class: "rn" }, r.n),
    h("span", { class: "rtx" }, refText(r.t)),
    r.ex.map((e) =>
      h("div", { class: "rex" }, h("i", {}, "Exemple : "), refText(e)),
    ),
  );
}
function rToc() {
  rCrumb([]);
  $("#rview").replaceChildren(
    h(
      "p",
      { class: "rmute" },
      "Règles complètes officielles, en anglais (seule version à jour), en vigueur au " +
        RDB.date +
        ". La recherche comprend aussi les termes de jeu en français.",
    ),
    ...RDB.sections.map((s) =>
      h(
        "section",
        { class: "rsec" },
        h("h4", {}, s.n + ". " + s.t),
        s.ch.map((n) =>
          h(
            "button",
            { class: "rlink rch", onclick: () => rShow({ k: "ch", n: n }) },
            n + ". " + RDB.chapters[n].t,
          ),
        ),
      ),
    ),
    h(
      "section",
      { class: "rsec" },
      h("h4", {}, "Glossaire"),
      h(
        "button",
        { class: "rlink rch", onclick: () => rShow({ k: "gl" }) },
        "Glossaire (" + RDB.glossary.length + " termes)",
      ),
    ),
  );
  $("#rview").scrollTop = 0;
}
function secOf(ch) {
  return RDB.sections.find((s) => s.n === ch.sec) || { n: "", t: "" };
}
function rChapter(n) {
  const ch = RDB.chapters[n];
  if (!ch) return rShow({ k: "toc" });
  const s = secOf(ch);
  rCrumb([
    [s.n + ". " + s.t, { k: "toc" }],
    [n + ". " + ch.t, null],
  ]);
  const heads = ch.rules
    .map((i) => RDB.rules[i])
    .filter((r) => /^\d{3}\.\d+$/.test(r.n));
  $("#rview").replaceChildren(
    h("h3", { class: "rtitle" }, n + ". " + ch.t),
    ...heads.map((r) =>
      h(
        "button",
        { class: "rlink rgi", onclick: () => rShow({ k: "grp", n: r.n }) },
        h("b", {}, r.n),
        " ",
        r.t.length > 110 ? r.t.slice(0, 108) + "…" : r.t,
      ),
    ),
  );
  $("#rview").scrollTop = 0;
}
function rGroup(n, hl) {
  const rs = Rules.groupRules(RDB, n);
  if (!rs.length) return rShow({ k: "toc" });
  const chn = n.split(".")[0],
    ch = RDB.chapters[chn],
    s = secOf(ch);
  rCrumb([
    [s.n + ". " + s.t, { k: "toc" }],
    [chn + ". " + ch.t, { k: "ch", n: chn }],
    [n, null],
  ]);
  // groupes voisins du même chapitre
  const heads = ch.rules
      .map((i) => RDB.rules[i].n)
      .filter((x) => /^\d{3}\.\d+$/.test(x)),
    k = heads.indexOf(n),
    nav = h(
      "div",
      { class: "rnav" },
      k > 0
        ? h(
            "button",
            {
              class: "rlink",
              onclick: () => rShow({ k: "grp", n: heads[k - 1] }),
            },
            "‹ " + heads[k - 1],
          )
        : h("span"),
      k >= 0 && k < heads.length - 1
        ? h(
            "button",
            {
              class: "rlink",
              onclick: () => rShow({ k: "grp", n: heads[k + 1] }),
            },
            heads[k + 1] + " ›",
          )
        : h("span"),
    );
  $("#rview").replaceChildren(...rs.map((r) => ruleEl(r, hl)), nav);
  const t = hl && $(`#rview [data-rn="${hl}"]`);
  if (t && t.scrollIntoView) t.scrollIntoView({ block: "center" });
  else $("#rview").scrollTop = 0;
}
function glossEl(g, hl) {
  return h(
    "div",
    { class: "rgl" + (g.term === hl ? " hl" : ""), "data-gl": g.term },
    h("b", {}, g.term),
    h("div", {}, refText(g.def)),
  );
}
function rGlossary(hl) {
  rCrumb([["Glossaire", null]]);
  $("#rview").replaceChildren(...RDB.glossary.map((g) => glossEl(g, hl)));
  const t =
    hl && Array.from($$("#rview [data-gl]")).find((e) => e.dataset.gl === hl);
  if (t && t.scrollIntoView) t.scrollIntoView({ block: "start" });
  else $("#rview").scrollTop = 0;
}
function rSearch(q) {
  const r = Rules.search(RDB, q, 60);
  if (r.num) {
    $("#rq").value = "";
    return showRule(r.num);
  }
  rCrumb([["Recherche", null]]);
  const en = Rules.toEnglish(q),
    hint =
      Rules.fold(en) !== Rules.fold(q)
        ? h("p", { class: "rmute" }, "Recherché en anglais : « " + en + " »")
        : null;
  if (!r.glossary.length && !r.rules.length) {
    $("#rview").replaceChildren(
      hint || "",
      h("p", { class: "rmute" }, "Aucune règle ne correspond."),
    );
    return;
  }
  $("#rview").replaceChildren(
    hint || "",
    ...r.glossary.map((g) => glossEl(g)),
    ...r.rules.map((x) => ruleEl(x, null, true)),
  );
  $("#rview").scrollTop = 0;
}

$("#brules").onclick = () => setRules($("#rulesp").hidden);
$("#rpclose").onclick = () => setRules(false);
$$("#rulesp [data-rtab]").forEach(
  (b) => (b.onclick = () => rulesTab(b.dataset.rtab)),
);
$("#rq").addEventListener("input", () => {
  clearTimeout(rSearchT);
  rSearchT = setTimeout(rRender, 180);
});
$("#rq").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    clearTimeout(rSearchT);
    rRender();
  } else if (e.key === "Escape" && $("#rq").value) {
    $("#rq").value = "";
    rRender();
    e.stopPropagation();
  }
});
/* ----- fenêtre d'une règle citée dans la conversation : l'assistant reste affiché ----- */
let rPopHist = []; // règles ouvertes dans la fenêtre, pour « ← »
function rPop(n) {
  const box = $("#rpop"),
    v = box.querySelector(".rpopv");
  box.hidden = false;
  if (!RDB) {
    v.replaceChildren(h("p", { class: "rmute" }, "Chargement des règles…"));
    loadRules().then(() => {
      if (!box.hidden && rPopHist[rPopHist.length - 1] === n) rPopPaint(n);
    });
    return;
  }
  rPopPaint(n);
}
function rPopPaint(n) {
  const box = $("#rpop"),
    v = box.querySelector(".rpopv"),
    g = Rules.groupOf(n),
    grp = g && g.indexOf(".") > 0 ? Rules.groupRules(RDB, g) : [],
    rs = grp.length ? grp : Rules.has(RDB, n) ? [RDB.rules[RDB.index[n]]] : [];
  box.querySelector(".rph2").replaceChildren(
    // pas de null : replaceChildren l'écrirait en texte
    ...(rPopHist.length > 1
      ? [
          h(
            "button",
            { class: "rlink", "data-rpback": "", title: "Règle précédente" },
            "←",
          ),
        ]
      : []),
    h("b", {}, "Règle " + n),
    h("button", { class: "rlink", "data-rpfull": n }, "Règles complètes"),
    h(
      "button",
      {
        class: "rpx",
        "data-rpclose": "",
        title: "Fermer (Échap)",
        "aria-label": "Fermer",
      },
      "✕",
    ),
  );
  v.replaceChildren(
    ...(rs.length
      ? rs.map((r) => ruleEl(r, n, false))
      : RDB.chapters[g]
        ? [h("p", {}, g + ". " + RDB.chapters[g].t)]
        : [
            h(
              "p",
              { class: "rmute" },
              "Cette règle n'existe pas dans les règles complètes.",
            ),
          ]),
  );
  const hl = v.querySelector(".rr.hl");
  v.scrollTop = 0;
  if (hl && hl.scrollIntoView) hl.scrollIntoView({ block: "nearest" });
}
function rPopClose() {
  const box = $("#rpop");
  if (box) box.hidden = true;
  rPopHist = [];
}
// liens vers une règle, partout dans le panneau : dans la conversation, une fenêtre ;
// ailleurs, la règle dans les règles complètes
$("#rulesp").addEventListener("click", (e) => {
  const t = e.target;
  if (t.id === "rpop") return rPopClose();
  const x =
    t.closest && t.closest("[data-rpback], [data-rpfull], [data-rpclose]");
  if (x) {
    e.preventDefault();
    if (x.dataset.rpfull) showRule(x.dataset.rpfull);
    else if (x.hasAttribute("data-rpclose")) rPopClose();
    else {
      rPopHist.pop();
      rPopPaint(rPopHist[rPopHist.length - 1]);
    }
    return;
  }
  const b = t.closest && t.closest("[data-rref]");
  if (!b) return;
  e.preventDefault();
  if (b.closest("#rpai, #rpop")) {
    rPopHist.push(b.dataset.rref);
    rPop(b.dataset.rref);
  } else showRule(b.dataset.rref);
});
document.addEventListener("keydown", (e) => {
  if (
    e.key !== "Escape" ||
    $("#rulesp").hidden ||
    $("#ask").style.display === "grid" ||
    $("#modal").style.display === "grid" ||
    !$("#aiac").hidden
  )
    return;
  if (!$("#rpop").hidden) return rPopClose();
  setRules(false);
});
