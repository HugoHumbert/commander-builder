// Table de jeu : règles complètes (Rules, panneau « Règles ») et assistant de règles (Ollama).
const { describe, test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { openTable, makeHub, editorDeck, waitFor } = require("./table-helpers");

const Rules = require("../table/rules.js");
const RAW = new Function(
  fs.readFileSync(
    path.join(__dirname, "..", "table", "rules", "cr.js"),
    "utf8",
  ) + "; return CR_RAW;",
)();
const DB = Rules.parse(RAW);

const opened = [];
const open = async (o) => {
  const t = await openTable({
    ...o,
    setup: (w) => {
      w.CR_RAW = RAW;
      if (o && o.setup) o.setup(w);
    },
  });
  opened.push(t);
  return t;
};
afterEach(() => opened.splice(0).forEach((t) => t.close()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const JUDITH = "Judith, the Scourge Diva";
const DECK = editorDeck([
  { name: JUDITH, cmd: true, variant: "Dame Papillon" },
  { name: "Lightning Bolt", variant: "Éclair" },
  { name: "Mountain", qty: 10 },
]);

describe("règles complètes (Rules)", () => {
  test("lecture du texte officiel : sections, chapitres, règles, exemples, glossaire", () => {
    assert.match(DB.date, /2026/);
    assert.equal(DB.sections.length, 9);
    assert.ok(DB.rules.length > 3000, DB.rules.length);
    assert.ok(DB.glossary.length > 500);
    assert.equal(DB.chapters["702"].t, "Keyword Abilities");
    assert.equal(DB.rules[DB.index["702.19"]].t, "Trample");
    assert.ok(
      DB.rules.some((r) => r.ex.length),
      "exemples rattachés à leur règle",
    );
    assert.ok(DB.glossary.some((g) => g.term === "Deathtouch"));
  });

  test("régression : le groupe 702.19 ne contient pas 702.190 et suivantes", () => {
    const ns = Rules.groupRules(DB, "702.19").map((r) => r.n);
    assert.ok(ns.length >= 5);
    assert.ok(
      ns.every((n) => /^702\.19[a-z]?$/.test(n)),
      ns.join(" "),
    );
  });

  test("recherche : numéro, mot anglais, terme français", () => {
    assert.equal(Rules.search(DB, "702.19c").num, "702.19c");
    assert.equal(Rules.search(DB, "règle 903").num, "903");
    assert.equal(Rules.search(DB, "trample").rules[0].n, "702.19");
    const fr = Rules.search(DB, "piétinement");
    assert.equal(fr.rules[0].n, "702.19", "piétinement → trample");
    assert.ok(
      Rules.search(DB, "contact mortel").glossary.some(
        (g) => g.term === "Deathtouch",
      ),
    );
    assert.deepEqual(
      Rules.termsIn(DB, "Le piétinement marche-t-il avec le contact mortel ?")
        .slice(0, 2)
        .sort(),
      ["deathtouch", "trample"],
    );
  });

  test("extraits pour l'assistant : mots-clés, glossaire, couches appelées par le texte des cartes, budget", () => {
    const x = Rules.excerpts(DB, {
      keywords: ["Deathtouch", "Trample"],
      terms: [],
      question: "trample deathtouch blocker damage",
      text: "Creatures your opponents control lose all abilities.",
      budget: 15000,
    });
    const ns = x.rules.map((r) => r.n);
    ["702.2c", "702.19b", "613.1"].forEach((n) => assert.ok(ns.includes(n), n));
    assert.ok(x.glossary.some((g) => g.term === "Trample"));
    assert.ok(Rules.excerptText(x).length <= 15000 + 2000, "budget tenu");
    assert.deepEqual(Rules.refsIn("Voir [702.19b] et 613.1, pas 6/6."), [
      "702.19b",
      "613.1",
    ]);
  });

  test("régression : les questions sur la mort du commandant, le nettoyage ou l'endurance à 0 reçoivent les règles qui tranchent", () => {
    const has = (q, ns) => {
      const x = Rules.excerpts(DB, {
        terms: Rules.termsIn(DB, q),
        question: Rules.toEnglish(q),
        budget: 16000,
      });
      const got = x.rules.map((r) => r.n);
      ns.forEach((n) => assert.ok(got.includes(n), q + " → " + n));
    };
    has(
      "Mon commandant meurt et je choisis de le renvoyer dans la zone de commandement. Les capacités « quand une créature meurt » se déclenchent-elles ?",
      ["903.9a", "700.4"],
    );
    has(
      "Mon commandant a l'infection. Ses blessures comptent-elles pour les 21 blessures de commandant ?",
      ["903.10a", "702.90b"],
    );
    has("Puis-je lancer un éphémère pendant l'étape de nettoyage ?", [
      "514.3a",
    ]);
    has("Un -X/-X tue-t-il une créature indestructible ?", ["704.5f"]);
  });

  test("mise à jour automatique : lien TXT de la page de Wizards, version embarquée", () => {
    const U = require("../table/rules/update.js");
    const page =
      '<a href="https://media.wizards.com/2026/downloads/MagicCompRules 20261106.pdf" target="_blank">PDF</a>' +
      '<a href="https://media.wizards.com/2026/downloads/MagicCompRules 20261106.txt" target="_blank">TXT</a>';
    assert.equal(
      U.findTxtUrl(page),
      "https://media.wizards.com/2026/downloads/MagicCompRules%2020261106.txt",
    );
    assert.equal(
      U.findTxtUrl(page.replace(/ 2026/g, "%202026")),
      "https://media.wizards.com/2026/downloads/MagicCompRules%2020261106.txt",
    );
    assert.equal(U.findTxtUrl("<p>rien</p>"), null);
    // le texte embarqué est celui que l'on compare au téléchargement
    assert.equal(
      U.currentRaw(path.join(__dirname, "..", "table", "rules", "cr.js")),
      RAW,
    );
  });
});

describe("panneau des règles", () => {
  test("sommaire, chapitre, groupe, recherche en français, liens entre règles, Échap", async () => {
    const t = await open({});
    await t.host();
    t.$("#brules").click();
    assert.equal(t.$("#rulesp").hidden, false);
    // l'assistant est l'onglet par défaut
    assert.equal(t.$("#rpai").hidden, false);
    assert.equal(t.$("#rprules").hidden, true);
    t.$('[data-rtab="rules"]').click();
    await waitFor(() => t.$$("#rview .rch").length > 100, { msg: "sommaire" });
    t.$$("#rview .rch")
      .find((b) => b.textContent === "702. Keyword Abilities")
      .click();
    const trample = t
      .$$("#rview .rgi")
      .find((b) => /^702\.19 Trample$/.test(b.textContent));
    assert.ok(trample, "groupe 702.19 dans le chapitre");
    trample.click();
    assert.ok(t.$('#rview [data-rn="702.19b"]'));
    assert.match(t.$("#rcrumb").textContent, /702\. Keyword Abilities/);
    // recherche en français
    t.$("#rq").value = "piétinement";
    t.$("#rq").dispatchEvent(new t.window.Event("input"));
    await sleep(250);
    assert.match(
      t.$("#rview").textContent,
      /Recherché en anglais : « trample »/,
    );
    assert.ok(t.$('#rview [data-rn="702.19"]'));
    // un numéro mène à la règle, surlignée
    t.$("#rq").value = "702.19c";
    t.$("#rq").dispatchEvent(
      new t.window.KeyboardEvent("keydown", { key: "Enter" }),
    );
    assert.equal(t.$("#rview .rr.hl").dataset.rn, "702.19c");
    // un numéro cité dans le texte est un lien
    const link = t.$('#rview [data-rn="702.19c"] .rtx [data-rref]');
    assert.ok(link, "lien vers une autre règle");
    link.click();
    assert.equal(t.$("#rview .rr.hl").dataset.rn, link.dataset.rref);
    t.document.dispatchEvent(
      new t.window.KeyboardEvent("keydown", { key: "Escape" }),
    );
    assert.equal(t.$("#rulesp").hidden, true);
  });
});

describe("assistant de règles", () => {
  /** faux Ollama : les requêtes reçues vont dans window.__ai */
  function fakeOllama(t, answer) {
    t.run(`
      window.__ai = [];
      aiTags = async () => ["qwen3:14b", "gemma3:4b"];
      aiCardInfo = async (n) => ({
        name: n,
        keywords: [],
        text: n + "\\nLegendary Creature\\nOther creatures you control get +1/+0.",
        rulings: ["Judith's ability counts each creature."],
      });
      aiChat = async (body, onPart) => {
        window.__ai.push(body);
        if (body.format) return { content: JSON.stringify({ question_en: "Does Judith have trample?", terms: ["trample"] }), thinking: "" };
        const txt = ${JSON.stringify(answer)};
        if (onPart) onPart({ content: txt.slice(0, 10), thinking: "" });
        await new Promise((r) => setTimeout(r, 5));
        return { content: txt, thinking: "…" };
      };`);
  }
  async function table() {
    const hub = makeHub();
    const a = await open({ hub, editor: DECK });
    fakeOllama(
      a,
      "Non : elle n'a pas le piétinement [702.19b]. Voir aussi [100.1] et [999.1].",
    );
    const code = await a.host("Alice");
    await a.pickEditorDeck("Rakdos");
    await a.play();
    const b = await open({ hub, editor: DECK });
    await b.join(code, "Bob");
    await b.pickEditorDeck("Rakdos");
    await b.play();
    return { a, b, hub, code };
  }

  test("un joueur partage son Ollama ; un autre cite une carte par son nom de proxy et toute la table voit la réponse", async () => {
    const { a, b } = await table();
    // sans assistant : on ne peut pas demander
    b.$("#brules").click();
    b.$('[data-rtab="ai"]').click();
    assert.equal(b.$("#aisend").disabled, true);
    assert.match(b.$("#aiwho").textContent, /Aucun joueur ne partage/);
    // Alice active le partage
    a.$("#aion").click();
    await waitFor(() => a.run("me().ai") === "qwen3:14b", {
      msg: "annonce du modèle",
    });
    await waitFor(
      () => /l'Ollama de Alice \(qwen3:14b\)/.test(b.$("#aiwho").textContent),
      {
        msg: "Bob voit l'assistant",
      },
    );
    assert.equal(b.$("#aisend").disabled, false);
    // autocomplétion : le nom de proxy propose la carte, le vrai nom est inséré
    const ta = b.$("#aiq");
    ta.value = "Est-ce que @Dame";
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new b.window.Event("input"));
    assert.equal(b.$("#aiac").hidden, false);
    assert.match(b.$("#aiac .aiaci").textContent, /Dame Papillon/);
    assert.match(b.$("#aiac .aiaci small").textContent, new RegExp(JUDITH));
    ta.dispatchEvent(
      new b.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    assert.equal(ta.value, "Est-ce que @" + JUDITH + " ");
    // Maj + Entrée : retour à la ligne, pas d'envoi
    ta.value = "@Dame Papillon a-t-elle";
    ta.dispatchEvent(
      new b.window.KeyboardEvent("keydown", {
        key: "Enter",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    assert.equal(ta.value, "@Dame Papillon a-t-elle");
    // un nom de proxy tapé à la main après @ est converti ; Entrée envoie
    ta.value = "@Dame Papillon a-t-elle le piétinement ?";
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new b.window.Event("input"));
    assert.equal(b.$("#aiac").hidden, true, "pas de liste après le nom");
    ta.dispatchEvent(
      new b.window.KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    assert.equal(ta.value, "", "question envoyée");
    // chez Alice : la question arrive, le modèle reçoit le vrai nom, la carte et les extraits
    await waitFor(() => a.run("window.__ai.length") >= 2, {
      msg: "Ollama interrogé",
    });
    const bodies = a.run("window.__ai");
    assert.equal(bodies[0].model, "qwen3:14b");
    assert.equal(bodies[1].think, true);
    const prompt = bodies[1].messages[1].content;
    assert.match(
      prompt,
      new RegExp("\\[\\[" + JUDITH + "\\]\\] a-t-elle le piétinement"),
    );
    assert.match(prompt, /Other creatures you control get \+1\/\+0/);
    assert.match(prompt, /702\.19b /, "règles du piétinement");
    assert.match(
      prompt,
      /613\.1 /,
      "couches : le texte de la carte change la force",
    );
    // la réponse arrive chez Bob : liens vers les règles, numéro inconnu barré, alerte
    await waitFor(() => b.$(".aia.done"), { msg: "réponse reçue" });
    assert.ok(b.$('.aia [data-rref="702.19b"]'));
    assert.equal(b.$(".aia .rbad").textContent, "999.1");
    assert.match(b.$(".aia .aiwarn").textContent, /100\.1/);
    assert.match(b.$(".aiqt").textContent, new RegExp(JUDITH));
    // Alice voit aussi le fil, avec une pastille tant que son panneau est fermé
    assert.ok(a.$("#brules").classList.contains("news"));
    assert.equal(a.run("aiLog.length"), 1);
    // un lien ouvre la règle dans une fenêtre, sans quitter la conversation
    b.$('.aia [data-rref="702.19b"]').click();
    await waitFor(() => b.$("#rpop:not([hidden]) .rr.hl"), {
      msg: "règle ouverte",
    });
    assert.equal(b.$("#rpop .rr.hl").dataset.rn, "702.19b");
    assert.match(b.$("#rpop .rph2").textContent, /702\.19/);
    assert.doesNotMatch(b.$("#rpop .rph2").textContent, /null/);
    assert.match(b.$("#rpop").textContent, /Trample/);
    assert.equal(b.$("#rpai").hidden, false, "conversation toujours affichée");
    // un numéro dans la fenêtre y ouvre l'autre règle, « ← » revient
    const other = b.$("#rpop .rtx [data-rref]");
    if (other) {
      const n = other.dataset.rref;
      other.click();
      await waitFor(() => b.$("#rpop .rr.hl")?.dataset.rn === n, {
        msg: "autre règle",
      });
      b.$("#rpop [data-rpback]").click();
      assert.equal(b.$("#rpop .rr.hl").dataset.rn, "702.19b");
    }
    // Échap ferme la fenêtre, pas le panneau
    b.document.dispatchEvent(
      new b.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    assert.equal(b.$("#rpop").hidden, true);
    assert.equal(b.$("#rulesp").hidden, false);
    // « Règles complètes » depuis la fenêtre : l'onglet des règles, sur cette règle
    b.$('.aia [data-rref="702.19b"]').click();
    await waitFor(() => !b.$("#rpop").hidden, { msg: "rouverte" });
    b.$("#rpop [data-rpfull]").click();
    await waitFor(() => b.$("#rview .rr.hl"), { msg: "règles complètes" });
    assert.equal(b.$("#rview .rr.hl").dataset.rn, "702.19b");
    assert.equal(b.$("#rpop").hidden, true);
    // Alice arrête le partage
    a.$("#aion").click();
    await waitFor(() => b.run(`S.players["${a.run("myId")}"].ai`) === null, {
      msg: "arrêt",
    });
  });

  test("régression : l'assistant répond aussi aux questions qui ne sont pas les premières du fil", async () => {
    const { a, b } = await table();
    a.$("#aion").click();
    await waitFor(() => b.run(`!!aiProvider()`), { msg: "assistant visible" });
    b.run(`aiAsk("Première question ?")`);
    await waitFor(() => b.$$(".aia.done").length === 1, { msg: "réponse 1" });
    b.run(`aiAsk("Deuxième question ?")`);
    b.run(`aiAsk("Troisième question ?")`);
    await waitFor(() => b.$$(".aia.done").length === 3, {
      msg: "réponses 2 et 3",
    });
  });

  test("une seule conversation pour la table : le modèle voit les échanges précédents, un joueur qui arrive reçoit le fil", async () => {
    const { a, b, hub, code } = await table();
    a.$("#aion").click();
    await waitFor(() => b.run(`!!aiProvider()`), { msg: "assistant visible" });
    b.run(`aiAsk("@Dame Papillon a-t-elle le piétinement ?")`);
    await waitFor(() => b.$(".aia.done"), { msg: "première réponse" });
    // Alice relance sans nommer la carte : le modèle reçoit l'échange de Bob et la carte
    a.run(`aiAsk("Et si elle gagne le vol ?")`);
    await waitFor(() => a.run("window.__ai.length") >= 4, {
      msg: "question de suivi",
    });
    const prompt = a.run("window.__ai[3].messages[1].content");
    assert.match(prompt, /Échanges précédents de la table/);
    assert.match(prompt, /Bob : \[\[Judith, the Scourge Diva\]\] a-t-elle/);
    assert.match(prompt, /elle n'a pas le piétinement \[702\.19b\]/);
    assert.match(prompt, /Question d'Alice : Et si elle gagne le vol \?/);
    assert.match(prompt, /Other creatures you control get \+1\/\+0/);
    // la première question, elle, partait seule
    assert.doesNotMatch(
      a.run("window.__ai[1].messages[1].content"),
      /Échanges précédents/,
    );
    await waitFor(() => b.$$(".aia.done").length === 2, { msg: "suivi reçu" });
    // Carol arrive en cours de partie : elle reçoit tout le fil, réponses comprises
    const c = await open({ hub, editor: DECK });
    await c.join(code, "Carol");
    await waitFor(() => c.$$(".aie").length === 2, { msg: "fil reçu" });
    assert.equal(c.run("aiLog.map((e) => e.st).join()"), "done,done");
    assert.match(c.run("aiLog[1].q"), /Et si elle gagne le vol/);
    assert.match(c.run("aiLog[0].txt"), /piétinement/);
    // et peut relancer à son tour
    await c.pickEditorDeck("Rakdos");
    await c.play();
    c.run(`aiAsk("Et avec trois créatures ?")`);
    await waitFor(() => c.$$(".aia.done").length === 3, {
      msg: "réponse à Carol",
    });
    assert.match(
      a.run("window.__ai[window.__ai.length - 1].messages[1].content"),
      /Alice : Et si elle gagne le vol/,
    );
  });

  test("seul l'assistant désigné peut répondre : une fausse réponse d'un autre joueur est ignorée", async () => {
    const { a, b } = await table();
    a.$("#aion").click();
    await waitFor(() => b.run(`!!aiProvider()`), { msg: "assistant visible" });
    // Alice (l'assistant) répond lentement
    a.run("aiChat = () => new Promise(() => {})");
    b.run("aiAsk('Une question ?')");
    await waitFor(() => a.run("aiLog.length") === 1, { msg: "question reçue" });
    const id = a.run("aiLog[0].id");
    b.run(
      `hostConn.send({ t: "aia", id: "${id}", txt: "fausse réponse", st: "done" })`,
    );
    await sleep(40);
    assert.notEqual(a.run("aiLog[0].txt"), "fausse réponse");
    assert.notEqual(b.run("aiLog[0].txt"), "fausse réponse");
  });

  test("assistant Claude : clé Anthropic, outil de recherche dans les règles, recherche web et sources ; la clé reste chez son propriétaire", async () => {
    const { a, b } = await table();
    const KEY = "sk-ant-test-123";
    a.run(`
      window.__cl = [];
      aiClaudeCheck = async (key, model) => { window.__clk = key; return model; };
      aiClaude = async (body, onText) => {
        window.__cl.push(JSON.parse(JSON.stringify(body)));
        if (window.__cl.length === 1)
          return { stop_reason: "tool_use", content: [
            { type: "thinking", thinking: "", signature: "sig" },
            { type: "text", text: "Je vérifie." },
            { type: "tool_use", id: "tu1", name: "rules", input: { refs: ["702.2"], terms: ["deathtouch"] } },
          ] };
        const txt = "Oui : une seule blessure suffit [702.2b], et le piétinement suit [702.19c].";
        onText(txt.slice(0, 8));
        return { stop_reason: "end_turn", content: [
          { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "deathtouch trample" } },
          { type: "text", text: txt, citations: [
            { type: "web_search_result_location", url: "https://judge.example/q1", title: "Deathtouch + trample" },
            { type: "web_search_result_location", url: "javascript:alert(1)", title: "piège" },
          ] },
        ] };
      };`);
    a.$("#aion").click();
    a.$("#aieng").value = "claude";
    a.$("#aieng").dispatchEvent(new a.window.Event("change"));
    assert.equal(a.$("#aiollama").hidden, true);
    assert.equal(a.$("#aiclaude").hidden, false);
    assert.match(a.$("#aistatus").textContent, /clé/i, "clé demandée");
    a.$("#aikey").value = KEY;
    a.$("#aikey").dispatchEvent(new a.window.Event("change"));
    // Sonnet par défaut
    await waitFor(() => a.run("me().ai") === "claude-sonnet-5-5", {
      msg: "annonce de Claude",
    });
    assert.equal(a.run("window.__clk"), KEY);
    await waitFor(() => /Claude/.test(b.$("#aiwho").textContent), {
      msg: "Bob voit Claude",
    });
    b.run("aiAsk('@Dame Papillon a le contact mortel et le piétinement ?')");
    await waitFor(() => b.$(".aia.done"), { msg: "réponse reçue" });
    const reqs = a.run("window.__cl");
    assert.equal(reqs.length, 2, "un aller-retour pour l'outil des règles");
    assert.equal(reqs[0].model, "claude-sonnet-5-5");
    assert.ok(reqs[0].tools.some((x) => x.name === "rules"));
    assert.ok(
      reqs[0].tools.some((x) => /^web_search_/.test(x.type)),
      "recherche web activée par défaut",
    );
    assert.match(reqs[0].messages[0].content, new RegExp(JUDITH));
    // le résultat de l'outil contient le texte des règles demandées, la réflexion est renvoyée telle quelle
    assert.equal(reqs[1].messages[1].content[0].signature, "sig");
    const res = reqs[1].messages[2].content[0];
    assert.equal(res.type, "tool_result");
    assert.equal(res.tool_use_id, "tu1");
    assert.match(res.content, /702\.2b /);
    // chez Bob : la réponse finale seule, liens, pas d'alerte (702.2b fournie par l'outil), sources sûres
    assert.doesNotMatch(b.$(".aia.done").textContent, /Je vérifie/);
    assert.ok(b.$('.aia [data-rref="702.2b"]'));
    assert.equal(b.$(".aia .aiwarn"), null);
    const src = b.$$(".aia .aisrc a");
    assert.equal(src.length, 1);
    assert.equal(src[0].href, "https://judge.example/q1");
    assert.equal(src[0].target, "_blank");
    // la clé n'a jamais quitté le navigateur d'Alice
    assert.doesNotMatch(JSON.stringify(b.run("S")), /sk-ant/);
    assert.doesNotMatch(b.run("JSON.stringify(aiLog)"), /sk-ant/);
    assert.equal(b.run("store('cmdtable-aikey')"), null);
    // second avis : Bob redemande à Opus, sur le compte d'Alice
    assert.match(b.$(".aia.done [data-aihi]").textContent, /Opus/);
    b.$(".aia.done [data-aihi]").click();
    await waitFor(() => b.$$(".aia.done").length === 2, {
      msg: "avis d'Opus",
    });
    const last = a.run("window.__cl[window.__cl.length - 1]");
    assert.equal(last.model, "claude-opus-5-5");
    assert.match(last.messages[0].content, new RegExp(JUDITH));
    assert.match(b.$$(".aiqh")[1].textContent, /à Opus/);
    assert.equal(
      b.$$(".aie")[1].querySelector("[data-aihi]"),
      null,
      "pas de bouton sous une réponse d'Opus",
    );
    assert.equal(a.run("aiCModel"), "claude-sonnet-5-5", "réglage inchangé");
  });

  test("Claude : lecture du flux SSE (morceaux coupés n'importe où), en-têtes et erreurs de l'API", async () => {
    const t = await open({ editor: DECK });
    const ev = (o) =>
      "event: " + o.type + "\ndata: " + JSON.stringify(o) + "\n\n";
    const sse =
      ev({ type: "message_start", message: { id: "m" } }) +
      ev({
        type: "content_block_start",
        index: 0,
        content_block: { type: "thinking", thinking: "" },
      }) +
      ev({
        type: "content_block_delta",
        index: 0,
        delta: { type: "signature_delta", signature: "S1" },
      }) +
      ev({ type: "content_block_stop", index: 0 }) +
      ev({
        type: "content_block_start",
        index: 1,
        content_block: { type: "text", text: "" },
      }) +
      ev({
        type: "content_block_delta",
        index: 1,
        delta: { type: "text_delta", text: "Oui, é" },
      }) +
      ev({
        type: "content_block_delta",
        index: 1,
        delta: { type: "text_delta", text: "videmment." },
      }) +
      ev({
        type: "content_block_delta",
        index: 1,
        delta: {
          type: "citations_delta",
          citation: { url: "https://x.test", title: "X" },
        },
      }) +
      ev({ type: "content_block_stop", index: 1 }) +
      ev({
        type: "content_block_start",
        index: 2,
        content_block: { type: "tool_use", id: "t1", name: "rules", input: {} },
      }) +
      ev({
        type: "content_block_delta",
        index: 2,
        delta: { type: "input_json_delta", partial_json: '{"refs":["70' },
      }) +
      ev({
        type: "content_block_delta",
        index: 2,
        delta: { type: "input_json_delta", partial_json: '2.2"]}' },
      }) +
      ev({ type: "content_block_stop", index: 2 }) +
      ev({
        type: "message_delta",
        delta: { stop_reason: "tool_use" },
        usage: {},
      }) +
      ev({ type: "message_stop" });
    t.window.__sse = sse;
    // absents de jsdom, présents dans les navigateurs
    t.window.TextEncoder = TextEncoder;
    t.window.TextDecoder = TextDecoder;
    t.run(`
      window.__req = null;
      fetch = async (url, o) => {
        window.__req = { url, o };
        const enc = new TextEncoder().encode(window.__sse);
        let at = 0;
        return { ok: true, status: 200, body: { getReader: () => ({
          read: async () => {
            if (at >= enc.length) return { done: true };
            const n = 7 + (at % 13);
            const v = enc.slice(at, at + n);
            at += n;
            return { done: false, value: v };
          } }) } };
      };
      aiKey = "sk-ant-x";
      window.__parts = [];
      aiClaude({ model: "claude-opus-5-5", fallbacks: "default", messages: [] }, (s) => window.__parts.push(s))
        .then((r) => (window.__res = r), (e) => (window.__res = { err: e.message }));`);
    await waitFor(() => t.run("window.__res"), { msg: "flux lu" });
    const r = t.run("window.__res");
    assert.equal(r.err, undefined, "pas d'erreur");
    assert.equal(r.stop_reason, "tool_use");
    assert.deepEqual(r.content[0], {
      type: "thinking",
      thinking: "",
      signature: "S1",
    });
    assert.equal(r.content[1].text, "Oui, évidemment.");
    assert.equal(r.content[1].citations[0].url, "https://x.test");
    assert.deepEqual(r.content[2].input, { refs: ["702.2"] });
    assert.equal(t.run("window.__parts.at(-1)"), "Oui, évidemment.");
    const req = t.run("window.__req");
    assert.equal(req.url, "https://api.anthropic.com/v1/messages");
    assert.equal(req.o.headers["x-api-key"], "sk-ant-x");
    assert.equal(req.o.headers["anthropic-version"], "2026-10-21");
    assert.equal(
      req.o.headers["anthropic-dangerous-direct-browser-access"],
      "true",
    );
    assert.equal(
      req.o.headers["anthropic-beta"],
      "server-side-fallback-2026-07-01",
    );
    assert.equal(JSON.parse(req.o.body).stream, true);
    // erreur de l'API : son message, clé refusée expliquée
    t.run(`
      window.__res = null;
      fetch = async () => ({ ok: false, status: 401, json: async () => ({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
      aiClaude({ model: "claude-haiku-5-5", messages: [] }).then((r) => (window.__res = r), (e) => (window.__res = { err: e.message }));`);
    await waitFor(() => t.run("window.__res"), { msg: "erreur lue" });
    assert.match(t.run("window.__res.err"), /clé refusée.*invalid x-api-key/);
  });

  test("Ollama injoignable : explication avec la variable OLLAMA_ORIGINS, rien d'annoncé", async () => {
    const t = await open({ editor: DECK });
    t.run(`aiTags = async () => { throw new Error("Failed to fetch"); }`);
    await t.host();
    await t.pickEditorDeck("Rakdos");
    await t.play();
    t.$("#aion").click();
    await waitFor(() => /ne répond pas/.test(t.$("#aistatus").textContent), {
      msg: "erreur",
    });
    assert.match(
      t.$("#aistatus").textContent,
      /OLLAMA_ORIGINS=https:\/\/commander\.test/,
    );
    assert.equal(t.run("me().ai || null"), null);
    assert.equal(t.run("store('cmdtable-ai')"), true, "réglage gardé");
  });
});
