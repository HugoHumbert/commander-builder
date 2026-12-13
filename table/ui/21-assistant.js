// Table de jeu, interface : assistant de règles (Ollama ou Claude d'un joueur, partagé avec la table).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Assistant de règles ----------
   Un joueur qui a Ollama coche « Partager mon Ollama » : l'action « ai » l'annonce à la
   table (players[pid].ai = modèle). Hors de l'état, comme la soundboard : message « aiq »
   (question, relayée à tous par l'hôte) et « aia » (réponse, mise à jour en continu,
   envoyée par l'assistant désigné et relayée à tous). Tout le monde voit le fil, qui est une seule conversation : le
   modèle reçoit les derniers échanges (aiHistory) et l’hôte envoie le fil à chaque connexion (ailog).
   Chez l'assistant : termes de jeu (dictionnaire + une première passe du modèle), extraits
   des règles complètes (Rules.excerpts), texte Oracle et rulings des cartes citées
   (Scryfall), puis la réponse. Les numéros cités hors des extraits sont signalés.
   Avec Claude (clé d'API du joueur, appelée depuis son navigateur, jamais envoyée à la
   table) : une seule passe, avec l'outil « rules » (règles complètes locales, boucle
   tool_use) et la recherche web d'Anthropic ; les sources citées suivent la réponse. */
const AI_Q_MAX = 1200, // longueur d'une question
  AI_TXT_MAX = 12000, // longueur d'une réponse relayée
  AI_LOG_MAX = 30, // questions gardées dans le fil
  AI_TICK = 400, // au plus une mise à jour de la réponse par intervalle
  AI_RESEND_MS = 5000, // annonce « ai » renvoyée si elle n'a pas abouti
  AI_DEF_URL = "http://localhost:11434",
  // modèles conseillés, dans l'ordre de préférence, s'ils sont installés
  AI_PREF = [
    /^gpt-oss:20b/,
    /^qwen3:14b/,
    /^qwen3:8b/,
    /^qwen3/,
    /^gemma3:12b/,
  ];
// le premier est le modèle par défaut ; AI_HI sert au « second avis »
const AI_CLAUDE = ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
  AI_HI = "claude-opus-5-5",
  AI_API = "https://api.anthropic.com/v1",
  AI_LOOPS = 6, // allers-retours avec l'outil des règles
  AI_SRC_MAX = 5, // sources web affichées
  AI_HIST = 3, // échanges précédents donnés au modèle
  AI_HIST_MS = 30 * 60 * 1000, // … s'ils datent de moins de 30 min
  AI_HIST_TXT = 1500; // longueur gardée de chaque réponse précédente
let aiOn = store("cmdtable-ai") === true,
  aiEng = store("cmdtable-aieng") === "claude" ? "claude" : "ollama",
  aiKey = store("cmdtable-aikey") || "", // ne quitte jamais ce navigateur
  aiCModel =
    AI_CLAUDE.indexOf(store("cmdtable-aicmodel")) >= 0
      ? store("cmdtable-aicmodel")
      : AI_CLAUDE[0],
  aiWeb = store("cmdtable-aiweb") !== false,
  aiUrl = store("cmdtable-aiurl") || AI_DEF_URL,
  aiModel = store("cmdtable-aimodel") || "",
  aiOk = false, // Ollama joignable, modèle choisi
  aiModels = [],
  aiSent = undefined, // dernière annonce envoyée à la table
  aiSentAt = 0,
  aiBusy = false,
  aiTimer = 0,
  aiAc = { items: [], i: 0, from: -1 };
const aiLog = [], // { id, by, q, to, txt, st, bad, model, at }
  aiQueue = [],
  aiCardCache = new Map();

/* ----- Ollama (remplacés dans les tests) ----- */
const aiBase = () => String(aiUrl || AI_DEF_URL).replace(/\/+$/, "");
let aiTags = async () => {
  const r = await fetch(aiBase() + "/api/tags");
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  return (j.models || []).map((m) => m.name).filter(Boolean);
};
// conversation en flux : onPart({ content, thinking }) reçoit le texte cumulé
let aiChat = async (body, onPart) => {
  const r = await fetch(aiBase() + "/api/chat", {
    method: "POST",
    body: JSON.stringify(Object.assign({}, body, { stream: true })),
  });
  if (!r.ok && r.status !== 400) throw new Error("HTTP " + r.status);
  const acc = { content: "", thinking: "" },
    rd = r.body.getReader(),
    dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const x = await rd.read();
    if (x.done) break;
    buf += dec.decode(x.value, { stream: true });
    let k;
    while ((k = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, k).trim();
      buf = buf.slice(k + 1);
      if (!line) continue;
      const j = JSON.parse(line);
      if (j.error) throw new Error(j.error);
      if (j.message) {
        acc.content += j.message.content || "";
        acc.thinking += j.message.thinking || "";
        if (onPart) onPart(acc);
      }
    }
  }
  if (buf.trim()) {
    const j = JSON.parse(buf);
    if (j.error) throw new Error(j.error);
  }
  return acc;
};
// sans réflexion si le modèle ne la gère pas (gemma3…)
async function aiChatSafe(body, onPart) {
  try {
    return await aiChat(body, onPart);
  } catch (e) {
    if (body.think && /think/i.test(String(e.message)))
      return aiChat(Object.assign({}, body, { think: false }), onPart);
    throw e;
  }
}
// carte citée : texte Oracle, mots-clés et rulings (Scryfall), gardés pour la session
let aiCardInfo = async (name) => {
  if (aiCardCache.has(name)) return aiCardCache.get(name);
  const r = await fetch(
    "https://api.scryfall.com/cards/named?exact=" + encodeURIComponent(name),
  );
  if (!r.ok) throw new Error("carte inconnue");
  const c = await r.json(),
    faces = c.card_faces && !c.oracle_text ? c.card_faces : [c];
  let rulings = [];
  try {
    const rr = await fetch(c.rulings_uri);
    rulings = ((await rr.json()).data || []).map((x) => x.comment);
  } catch (e) {}
  const info = {
    name: c.name,
    keywords: c.keywords || [],
    text: faces
      .map(
        (f) =>
          f.name +
          " " +
          (f.mana_cost || "") +
          "\n" +
          (f.type_line || c.type_line || "") +
          "\n" +
          (f.oracle_text || "") +
          (f.power != null ? "\n" + f.power + "/" + f.toughness : "") +
          (f.loyalty != null ? "\nLoyalty: " + f.loyalty : ""),
      )
      .join("\n//\n"),
    rulings: rulings.slice(-10),
  };
  aiCardCache.set(name, info);
  return info;
};

/* ----- Claude (API Anthropic, appelée directement depuis ce navigateur ; remplacés dans les tests) ----- */
const aiHeaders = (key, beta) =>
  Object.assign(
    {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2026-10-21",
      // la clé est celle du joueur, dans son propre navigateur
      "anthropic-dangerous-direct-browser-access": "true",
    },
    beta ? { "anthropic-beta": beta } : {},
  );
async function aiApiErr(r) {
  let m = "HTTP " + r.status;
  try {
    const j = await r.json();
    if (j.error && j.error.message) m = j.error.message;
  } catch (e) {}
  if (r.status === 401) m = "clé refusée par Anthropic (" + m + ")";
  return new Error(m);
}
// vérifie la clé et le modèle (sans rien facturer)
let aiClaudeCheck = async (key, model) => {
  const r = await fetch(AI_API + "/models/" + model, {
    headers: aiHeaders(key),
  });
  if (!r.ok) throw await aiApiErr(r);
  return (await r.json()).display_name || model;
};
// requête en flux (SSE) : onText(texte de la réponse en cours) ; renvoie les blocs complets
let aiClaude = async (body, onText) => {
  const fb = body.fallbacks ? "server-side-fallback-2026-07-01" : null;
  const r = await fetch(AI_API + "/messages", {
    method: "POST",
    headers: aiHeaders(aiKey, fb),
    body: JSON.stringify(Object.assign({}, body, { stream: true })),
  });
  if (!r.ok) throw await aiApiErr(r);
  const blocks = [],
    json = {},
    out = { content: blocks, stop_reason: null },
    rd = r.body.getReader(),
    dec = new TextDecoder();
  let buf = "";
  const text = () =>
    blocks
      .filter((b) => b && b.type === "text")
      .map((b) => b.text)
      .join("");
  const ev = (j) => {
    if (j.type === "error")
      throw new Error((j.error && j.error.message) || "erreur de l'API");
    if (j.type === "content_block_start")
      blocks[j.index] = JSON.parse(JSON.stringify(j.content_block));
    else if (j.type === "content_block_delta") {
      const b = blocks[j.index],
        d = j.delta;
      if (!b) return;
      if (d.type === "text_delta") {
        b.text = (b.text || "") + d.text;
        if (onText) onText(text());
      } else if (d.type === "thinking_delta")
        b.thinking = (b.thinking || "") + d.thinking;
      else if (d.type === "signature_delta") b.signature = d.signature;
      else if (d.type === "input_json_delta")
        json[j.index] = (json[j.index] || "") + d.partial_json;
      else if (d.type === "citations_delta")
        (b.citations = b.citations || []).push(d.citation);
    } else if (j.type === "content_block_stop") {
      const b = blocks[j.index];
      if (b && json[j.index] != null)
        try {
          b.input = JSON.parse(json[j.index] || "{}");
        } catch (e) {
          b.input = {};
        }
    } else if (j.type === "message_delta" && j.delta)
      out.stop_reason = j.delta.stop_reason || out.stop_reason;
  };
  for (;;) {
    const x = await rd.read();
    if (x.done) break;
    buf += dec.decode(x.value, { stream: true });
    let k;
    while ((k = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, k).trim();
      buf = buf.slice(k + 1);
      if (line.indexOf("data:") === 0) ev(JSON.parse(line.slice(5)));
    }
  }
  out.content = blocks.filter(Boolean);
  return out;
};

/* ----- réglages ----- */
function setAiOn(on) {
  aiOn = !!on;
  store("cmdtable-ai", aiOn || null);
  $("#aion").checked = aiOn;
  $("#aicfg").hidden = !aiOn;
  if (aiOn) aiCheck();
  else {
    aiOk = false;
    aiSync();
    aiPaint();
  }
}
function aiStatus(txt, bad) {
  const s = $("#aistatus");
  s.textContent = txt;
  s.classList.toggle("bad", !!bad);
}
// aide quand Ollama ne répond pas : la page doit être autorisée (OLLAMA_ORIGINS)
function aiCorsHelp() {
  const o = location.origin;
  if (!o || o === "null")
    return "Page ouverte en fichier local : Ollama la refuse. Ouvre la table depuis le site (https://hugohumbert.github.io/commander-builder/), ou autorise toutes les pages avec la variable d'environnement OLLAMA_ORIGINS=* puis redémarre Ollama.";
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(o))
    return "Vérifie qu'Ollama est lancé.";
  return (
    "Vérifie qu'Ollama est lancé et qu'il autorise cette page : variable d'environnement OLLAMA_ORIGINS=" +
    o +
    " (plusieurs adresses séparées par des virgules), puis redémarre Ollama."
  );
}
const aiCurModel = () => (aiEng === "claude" ? aiCModel : aiModel);
function aiShowEng() {
  $("#aieng").value = aiEng;
  $("#aiollama").hidden = aiEng !== "ollama";
  $("#aiclaude").hidden = aiEng !== "claude";
}
async function aiCheckClaude() {
  if (!aiKey) {
    aiOk = false;
    aiStatus(
      "Colle ta clé d'API Anthropic (console.anthropic.com). Elle reste dans ce navigateur : les autres joueurs ne la voient pas, mais chaque question est facturée sur ton compte.",
      true,
    );
  } else {
    aiStatus("Vérification de la clé…");
    const key = aiKey,
      model = aiCModel;
    try {
      const nm = await aiClaudeCheck(key, model);
      if (key !== aiKey || model !== aiCModel || aiEng !== "claude") return;
      aiOk = true;
      aiStatus("Connecté. La table peut poser ses questions à " + nm + ".");
    } catch (e) {
      if (key !== aiKey || model !== aiCModel || aiEng !== "claude") return;
      aiOk = false;
      aiStatus(
        "Claude ne répond pas : " + (e && e.message ? e.message : e),
        true,
      );
    }
  }
  aiSync();
  aiPaint();
}
async function aiCheck() {
  aiShowEng();
  if (aiEng === "claude") return aiCheckClaude();
  aiStatus("Connexion à Ollama…");
  try {
    aiModels = await aiTags();
    if (aiEng !== "ollama") return;
  } catch (e) {
    if (aiEng !== "ollama") return;
    aiOk = false;
    aiModels = [];
    aiFillModels();
    aiStatus("Ollama ne répond pas à " + aiBase() + ". " + aiCorsHelp(), true);
    aiSync();
    aiPaint();
    return;
  }
  if (!aiModels.length) {
    aiOk = false;
    aiFillModels();
    aiStatus(
      "Aucun modèle installé : par exemple « ollama pull qwen3:14b ».",
      true,
    );
  } else {
    if (aiModels.indexOf(aiModel) < 0) {
      const re = AI_PREF.find((r) => aiModels.some((m) => r.test(m)));
      aiModel = re ? aiModels.find((m) => re.test(m)) : aiModels[0];
      store("cmdtable-aimodel", aiModel);
    }
    aiOk = true;
    aiFillModels();
    aiStatus("Connecté. La table peut poser ses questions à " + aiModel + ".");
  }
  aiSync();
  aiPaint();
}
function aiFillModels() {
  const s = $("#aimodel");
  s.replaceChildren(
    ...aiModels.map((m) =>
      h("option", { value: m, selected: m === aiModel }, m),
    ),
  );
  s.disabled = !aiModels.length;
}
// annonce à la table le modèle partagé (ou l'arrêt), quand l'état ne le dit pas encore
// appelé à chaque rendu : aussi l'en-tête de l'assistant, qui dépend de l'état (qui partage)
let aiWhoSig = "";
function aiSync() {
  const pv = aiProvider(),
    sig = (pv ? pv.id + "|" + pv.ai + "|" + pv.name : "") + "|" + !!me();
  if (sig !== aiWhoSig) {
    aiWhoSig = sig;
    aiPaint();
  }
  const m = me();
  if (!m) return;
  const want = aiOn && aiOk ? aiCurModel() : null;
  if ((m.ai || null) === want) {
    aiSent = want;
    return;
  }
  if (aiSent === want && Date.now() - aiSentAt < AI_RESEND_MS) return;
  aiSent = want;
  aiSentAt = Date.now();
  act({ type: "ai", model: want });
}

/* ----- qui répond ----- */
function aiProvider() {
  const m = me();
  if (m && m.ai && aiOn && aiOk) return m;
  return (
    S.order
      .map((id) => S.players[id])
      .find((p) => p && p.ai && p.online !== false && p.id !== myId) || null
  );
}

/* ----- cartes citées : [[Nom]] ; le nom de proxy devient le vrai nom ----- */
// cartes que je vois : zones publiques de tous, ma main et ma bibliothèque
function aiCardPool() {
  const out = new Map();
  S.order.forEach((pid) => {
    const p = S.players[pid];
    if (!p) return;
    ["battlefield", "graveyard", "exile", "command"]
      .concat(pid === myId ? ["hand", "library"] : [])
      .forEach((z) =>
        (p.zones[z] || []).forEach((id) => {
          const c = S.cards[id];
          if (!c || !c.name || (c.faceDown && c.owner !== myId)) return;
          const e = out.get(c.name) || { name: c.name, alt: new Set() };
          [Core.cardName(c), c.vn, c.fn].forEach((n) => {
            if (n && n !== c.name) e.alt.add(n);
          });
          out.set(c.name, e);
        }),
      );
  });
  return Array.from(out.values());
}
// @ citant une carte : au début du texte ou après une espace, une parenthèse, un guillemet
const AI_AT_RE = /(?:^|[\s(«"'’])@([^\n@]*)$/;
// [[Nom de proxy]] et @Nom de proxy → [[Vrai nom]]
function aiResolve(q) {
  const pool = aiCardPool();
  // @Nom : le plus long nom (vrai ou de proxy) de la partie qui suit le @
  const names = [];
  pool.forEach((e) =>
    [e.name]
      .concat(Array.from(e.alt))
      .forEach((n) => names.push({ f: Rules.fold(n), len: n.length, e: e })),
  );
  names.sort((a, b) => b.len - a.len);
  let out = "";
  for (let i = 0; i < q.length;) {
    if (q[i] === "@" && (i === 0 || /[\s(«"'’]/.test(q[i - 1]))) {
      const rest = Rules.fold(q.slice(i + 1, i + 1 + 160)),
        hit = names.find(
          (x) =>
            rest.startsWith(x.f) &&
            !/[\p{L}\p{N}]/u.test(rest.charAt(x.f.length)),
        );
      if (hit) {
        out += "[[" + hit.e.name + "]]";
        i += 1 + hit.len;
        continue;
      }
    }
    out += q[i++];
  }
  q = out;
  return q.replace(/\[\[([^\]\n]+)\]\]/g, (all, n) => {
    const f = Rules.fold(n.trim());
    const e =
      pool.find((x) => Rules.fold(x.name) === f) ||
      pool.find((x) => Array.from(x.alt).some((a) => Rules.fold(a) === f));
    return "[[" + (e ? e.name : n.trim()) + "]]";
  });
}
const aiNamesIn = (q) =>
  Array.from(
    new Set(
      Array.from(String(q).matchAll(/\[\[([^\]\n]+)\]\]/g), (m) => m[1].trim()),
    ),
  );

/* ----- autocomplétion de @ (ou [[) dans la question ----- */
function aiAcUpdate() {
  const ta = $("#aiq"),
    before = ta.value.slice(0, ta.selectionStart),
    at = AI_AT_RE.exec(before),
    m = at || /\[\[([^\]\n]*)$/.exec(before);
  if (!m) return aiAcClose();
  const f = Rules.fold(m[1]);
  const items = aiCardPool()
    .map((e) => {
      const names = [e.name].concat(Array.from(e.alt));
      const k = names
        .map((n) => Rules.fold(n).indexOf(f))
        .filter((x) => x >= 0);
      return k.length ? { e: e, s: Math.min.apply(null, k) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.s - b.s || a.e.name.localeCompare(b.e.name))
    .slice(0, 8)
    .map((x) => x.e);
  aiAc = {
    items: items,
    i: 0,
    at: !!at,
    from: before.length - m[1].length - (at ? 1 : 2),
  };
  const box = $("#aiac");
  // après un @, une espace sans carte qui corresponde : la phrase continue
  if (!items.length && at && /\s/.test(m[1])) return aiAcClose();
  if (!items.length) {
    box.replaceChildren(
      h("div", { class: "aiacn" }, "Aucune carte de la partie ne correspond."),
    );
    box.hidden = false;
    return;
  }
  box.replaceChildren(
    ...items.map((e, i) =>
      h(
        "button",
        {
          type: "button",
          role: "option",
          class: "aiaci" + (i === aiAc.i ? " on" : ""),
          "data-i": i,
          onmousedown: (ev) => {
            ev.preventDefault();
            aiAcPick(i);
          },
        },
        e.alt.size ? Array.from(e.alt)[0] : e.name,
        e.alt.size ? h("small", {}, e.name) : null,
      ),
    ),
  );
  box.hidden = false;
}
function aiAcClose() {
  $("#aiac").hidden = true;
  aiAc = { items: [], i: 0, from: -1 };
}
function aiAcPick(i) {
  const e = aiAc.items[i],
    ta = $("#aiq");
  if (!e || aiAc.from < 0) return aiAcClose();
  const ins = aiAc.at ? "@" + e.name + " " : "[[" + e.name + "]] ";
  ta.value =
    ta.value.slice(0, aiAc.from) + ins + ta.value.slice(ta.selectionStart);
  const at = aiAc.from + ins.length;
  ta.setSelectionRange(at, at);
  aiAcClose();
  ta.focus();
}

/* ----- fil de la table ----- */
// hi : second avis demandé au modèle le plus sûr (AI_HI), si l'assistant est Claude
function aiAsk(text, hi) {
  text = String(text || "")
    .trim()
    .slice(0, AI_Q_MAX);
  if (!text || !me()) return false;
  const pv = aiProvider();
  if (!pv) {
    toast("Aucun joueur ne partage d'assistant de règles (réglages ⚙).");
    return false;
  }
  const m = { t: "aiq", id: uid(), q: aiResolve(text), to: pv.id, by: myId };
  if (hi) m.hi = true;
  aiRecv(m);
  if (isHost) bcast(m);
  else if (hostConn && hostConn.open)
    try {
      hostConn.send(m);
    } catch (e) {}
  return true;
}
function aiaClean(d) {
  return {
    t: "aia",
    id: String(d.id || "").slice(0, 40),
    txt: String(d.txt || "").slice(0, AI_TXT_MAX),
    st: ["think", "write", "done", "err"].indexOf(d.st) >= 0 ? d.st : "write",
    bad: Array.isArray(d.bad) ? d.bad.slice(0, 20).map(String) : [],
    model: String(d.model || "").slice(0, 60),
    src: aiSrcClean(d.src),
  };
}
// sources web d'une réponse : liens http(s) seulement
function aiSrcClean(a) {
  return (Array.isArray(a) ? a : [])
    .filter((s) => s && /^https?:\/\//i.test(String(s.u || "")))
    .slice(0, AI_SRC_MAX)
    .map((s) => ({
      u: String(s.u).slice(0, 500),
      t: String(s.t || s.u).slice(0, 120),
    }));
}
// hôte : question d'un invité (auteur = la connexion), réponse de l'assistant désigné
function aiHostData(c, d) {
  if (d.t === "aiq") {
    if (!c.pid || !S.players[c.pid] || typeof d.q !== "string") return true;
    const m = {
      t: "aiq",
      id: String(d.id || uid()).slice(0, 40),
      q: d.q.slice(0, AI_Q_MAX * 2),
      to: String(d.to || ""),
      by: c.pid,
    };
    if (d.hi === true) m.hi = true;
    aiRecv(m);
    bcast(m, c);
    return true;
  }
  if (d.t === "aia") {
    const e = aiLog.find((x) => x.id === d.id);
    if (!e || e.to !== c.pid) return true;
    const m = aiaClean(d);
    aiRecv(m);
    bcast(m, c);
    return true;
  }
  return false;
}
// hôte : le fil envoyé à un joueur qui se connecte (arrivée en cours de partie, rechargement)
function aiSendLog(c) {
  if (!aiLog.length) return;
  const now = Date.now();
  try {
    c.send({
      t: "ailog",
      log: aiLog.map((e) => ({
        id: e.id,
        by: e.by,
        q: e.q,
        to: e.to,
        txt: e.txt,
        st: e.st,
        bad: e.bad,
        src: e.src,
        model: e.model,
        hi: e.hi,
        age: now - e.at,
      })),
    });
  } catch (x) {}
}
// invité : fil reçu de l'hôte, fusionné avec le mien (ordre de l'hôte, puis mes entrées)
function aiMergeLog(log) {
  if (!Array.isArray(log)) return;
  const now = Date.now(),
    out = [];
  log.slice(-AI_LOG_MAX).forEach((d) => {
    if (!d || typeof d.q !== "string") return;
    const a = aiaClean(d),
      st =
        ["wait", "think", "write", "done", "err"].indexOf(d.st) >= 0
          ? d.st
          : "wait",
      old = aiLog.find((x) => x.id === a.id);
    if (!a.id || out.some((x) => x.id === a.id)) return;
    if (old) {
      if (st === "done" || st === "err" || old.st === "wait")
        Object.assign(old, { txt: a.txt, st: st, bad: a.bad, src: a.src });
      if (a.model) old.model = a.model;
      out.push(old);
      return;
    }
    out.push({
      id: a.id,
      by: String(d.by || "").slice(0, 40),
      q: d.q.slice(0, AI_Q_MAX * 2),
      to: String(d.to || "").slice(0, 40),
      hi: d.hi === true,
      txt: a.txt,
      st: st,
      bad: a.bad,
      src: a.src,
      model: a.model,
      at: now - Math.max(0, Number(d.age) || 0),
    });
  });
  const mine = aiLog.filter((x) => !out.includes(x));
  aiLog.splice(0, aiLog.length, ...out.concat(mine).slice(-AI_LOG_MAX));
  aiPaint();
}
function aiClientData(d) {
  if (d.t === "ailog") aiMergeLog(d.log);
  else if (d.t === "aiq") aiRecv(d);
  else if (d.t === "aia") aiRecv(aiaClean(d));
  else return false;
  return true;
}
function aiRecv(m) {
  if (m.t === "aiq") {
    if (aiLog.some((x) => x.id === m.id)) return;
    aiLog.push({
      id: m.id,
      by: m.by,
      q: m.q,
      to: m.to,
      hi: m.hi === true,
      txt: "",
      st: "wait",
      bad: [],
      src: [],
      model: "",
      at: Date.now(),
    });
    while (aiLog.length > AI_LOG_MAX) aiLog.shift();
    if (m.to === myId) {
      aiQueue.push(m.id);
      aiNext();
    }
    if (m.by !== myId && $("#rulesp").hidden)
      $("#brules").classList.add("news");
  } else if (m.t === "aia") {
    const e = aiLog.find((x) => x.id === m.id);
    if (!e) return;
    e.txt = m.txt;
    e.st = m.st;
    e.bad = m.bad || [];
    e.src = m.src || [];
    if (m.model) e.model = m.model;
  }
  aiPaint();
}
// réponse envoyée à la table (et affichée chez moi)
function aiEmit(m) {
  aiRecv(m);
  if (isHost) bcast(m);
  else if (hostConn && hostConn.open)
    try {
      hostConn.send(m);
    } catch (e) {}
}

/* ----- chez l'assistant : préparer et poser la question à Ollama ----- */
const AI_SYS =
  "Tu es un arbitre de Magic: The Gathering qui aide une table de Commander. Réponds en français, clairement et brièvement.\n" +
  "Les questions viennent des différents joueurs de la table, dans une même conversation : une question peut faire suite aux échanges précédents, fournis avant elle.\n" +
  "Appuie-toi d'abord sur les extraits des règles complètes (en anglais) et sur le texte Oracle et les rulings des cartes fournis.\n" +
  "Cite chaque règle utilisée par son numéro entre crochets, par exemple [702.19c]. Ne cite que des numéros présents dans les extraits. Si les extraits ne suffisent pas pour trancher, dis-le.\n" +
  "Méthode : 1) relève dans les extraits le texte exact des règles qui tranchent la question et des capacités des cartes ; 2) applique-les à la lettre, étape par étape, sans rien supposer d'autre (une capacité ne fait que ce que son texte dit) ; 3) vérifie ton résultat contre ces règles. Ta réponse finale : la réponse courte en une phrase, puis l'explication pas à pas.";
const AI_TERMS_SYS =
  "You translate Magic: The Gathering rules questions into English and list the game terms a judge would look up in the Comprehensive Rules (keyword abilities, game concepts, steps, zones), 3 to 8 short terms in their official English wording.";
// le fil est une seule conversation : les derniers échanges répondus avant cette question
function aiHistory(e) {
  const i = aiLog.indexOf(e);
  return aiLog
    .slice(0, i < 0 ? aiLog.length : i)
    .filter(
      (x) =>
        x.st === "done" && x.txt && e.at - x.at < AI_HIST_MS && x.at <= e.at,
    )
    .slice(-AI_HIST);
}
function aiName(pid) {
  const p = S.players[pid];
  return p && p.name ? p.name : "un joueur";
}
// « Question de Bob », « Question d'Alice »
function aiOf(name) {
  return (/^[aeiouyhàâéèêëîïôöûü]/i.test(name) ? "d'" : "de ") + name;
}
function aiPrompt(e, cards, x) {
  const hist = aiHistory(e);
  return (
    (hist.length
      ? "Échanges précédents de la table (la question peut y faire suite) :\n" +
        hist
          .map(
            (h) =>
              aiName(h.by) +
              " : " +
              h.q +
              "\nRéponse : " +
              (h.txt.length > AI_HIST_TXT
                ? h.txt.slice(0, AI_HIST_TXT) + "…"
                : h.txt),
          )
          .join("\n\n") +
        "\n\n"
      : "") +
    "Question " +
    aiOf(aiName(e.by)) +
    " : " +
    e.q +
    "\n\n" +
    (cards.length
      ? "Cartes citées :\n" +
        cards
          .map(
            (c) =>
              c.text +
              (c.rulings.length
                ? "\nRulings:\n- " + c.rulings.join("\n- ")
                : ""),
          )
          .join("\n\n") +
        "\n\n"
      : "") +
    "Extraits des règles complètes :\n" +
    Rules.excerptText(x)
  );
}
function aiNext() {
  if (aiBusy || !aiQueue.length) return;
  const id = aiQueue.shift(),
    e = aiLog.find((x) => x.id === id);
  if (!e) return aiNext();
  aiBusy = true;
  aiRun(e).finally(() => {
    aiBusy = false;
    aiNext();
  });
}
async function aiRun(e) {
  const model = e.hi && aiEng === "claude" ? AI_HI : aiCurModel(),
    emit = (o) =>
      aiEmit(aiaClean(Object.assign({ id: e.id, model: model }, o)));
  try {
    if (!aiOn || !aiOk) throw new Error("assistant arrêté");
    emit({ st: "think", txt: "" });
    const db = await loadRules();
    // une question de suivi (« et si elle a le vol ? ») reprend les cartes et les termes
    // des échanges précédents
    const ctx = aiHistory(e)
        .map((x) => x.q)
        .concat(e.q),
      cards = [];
    for (const n of Array.from(
      new Set(aiNamesIn(e.q).concat(...ctx.map(aiNamesIn))),
    ).slice(0, 6))
      try {
        cards.push(await aiCardInfo(n));
      } catch (x) {
        cards.push({ name: n, keywords: [], text: n, rulings: [] });
      }
    const known = Rules.termsIn(db, ctx.join("\n"));
    if (aiEng === "claude")
      return await aiRunClaude(e, model, db, cards, known, emit);
    // 1. la question en anglais et ses termes de jeu (sans réflexion : rapide)
    let p1 = {};
    try {
      const r1 = await aiChatSafe({
        model: model,
        think: false,
        format: {
          type: "object",
          properties: {
            question_en: { type: "string" },
            terms: { type: "array", items: { type: "string" } },
          },
          required: ["question_en", "terms"],
        },
        options: { temperature: 0, num_ctx: 8192 },
        messages: [
          { role: "system", content: AI_TERMS_SYS },
          {
            role: "user",
            content:
              "Question: " +
              e.q +
              "\nKnown game terms (official English): " +
              known.join(", ") +
              "\nCards: " +
              cards
                .map((c) => c.name + " (" + c.keywords.join(", ") + ")")
                .join("; "),
          },
        ],
      });
      p1 = JSON.parse(r1.content) || {};
    } catch (x) {}
    const ex = Rules.excerpts(db, {
      refs: Rules.refsIn(e.q),
      keywords: [].concat(...cards.map((c) => c.keywords)),
      terms: known.concat(Array.isArray(p1.terms) ? p1.terms.map(String) : []),
      question: String(p1.question_en || Rules.toEnglish(e.q)),
      text: cards.map((c) => c.text).join("\n"),
      budget: 22000,
    });
    // 2. la réponse, envoyée à la table au fil de l'eau
    let last = 0;
    const r2 = await aiChatSafe(
      {
        model: model,
        think: true,
        options: { num_ctx: 16384 },
        messages: [
          { role: "system", content: AI_SYS },
          { role: "user", content: aiPrompt(e, cards, ex) },
        ],
      },
      (acc) => {
        if (Date.now() - last < AI_TICK) return;
        last = Date.now();
        const t = aiClean(acc.content);
        emit({ st: t ? "write" : "think", txt: t });
      },
    );
    const txt = aiClean(r2.content) || "(pas de réponse)",
      inEx = new Set(ex.rules.map((r) => r.n));
    emit({
      st: "done",
      txt: txt,
      bad: Rules.refsIn(txt).filter((n) => !inEx.has(n)),
    });
  } catch (err) {
    emit({
      st: "err",
      txt:
        "L'assistant n'a pas pu répondre : " +
        (err && err.message ? err.message : err),
    });
  }
}
/* ----- chez l'assistant, avec Claude : outil « rules » (règles complètes locales) et recherche web ----- */
const AI_SYS_CLAUDE =
  "Tu es un arbitre de Magic: The Gathering qui répond aux questions de règles d'une table de Commander, en français.\n" +
  "Les questions viennent des différents joueurs de la table, dans une même conversation : une question peut faire suite aux échanges précédents, fournis avant elle.\n" +
  "Tu reçois la question, le texte Oracle et les rulings des cartes citées, et des extraits des règles complètes (Comprehensive Rules, version en vigueur, en anglais). L'outil « rules » donne le texte de toute autre règle, par numéro ou par terme anglais : sers-t'en dès qu'une règle utile manque aux extraits." +
  " Si la recherche web est disponible, utilise-la pour les interactions délicates : une réponse d'arbitre ou un ruling officiel sur la même question vaut d'être retrouvé.\n" +
  "Cite chaque règle utilisée par son numéro entre crochets, par exemple [702.19c], et seulement des règles dont tu as lu le texte (extraits ou outil). Les noms de cartes s'écrivent [[Nom]].\n" +
  "Ta réponse, lue par des joueurs autour de la table : d'abord la réponse en une phrase, puis l'explication en quelques points courts. Pas de titre, pas de préambule. Si un doute subsiste, dis-le.";
const AI_TOOL_RULES = {
  name: "rules",
  description:
    "Look up the Magic: The Gathering Comprehensive Rules (current version, English). Give rule numbers (e.g. 702.19, 613.4c; a group number returns its subrules) and/or English game terms (keyword abilities, game concepts, e.g. 'trample', 'state-based actions'). Returns the matching rule texts and glossary entries.",
  input_schema: {
    type: "object",
    properties: {
      refs: {
        type: "array",
        items: { type: "string" },
        description: "Rule numbers",
      },
      terms: {
        type: "array",
        items: { type: "string" },
        description: "English game terms",
      },
    },
  },
};
async function aiRunClaude(e, model, db, cards, known, emit) {
  const ex = Rules.excerpts(db, {
      refs: Rules.refsIn(e.q),
      keywords: [].concat(...cards.map((c) => c.keywords)),
      terms: known,
      question: Rules.toEnglish(e.q),
      text: cards.map((c) => c.text).join("\n"),
      budget: 16000,
    }),
    given = new Set(ex.rules.map((r) => r.n)),
    tools = [AI_TOOL_RULES].concat(
      aiWeb
        ? [{ type: "web_search_20260318", name: "web_search", max_uses: 3 }]
        : [],
    ),
    messages = [{ role: "user", content: aiPrompt(e, cards, ex) }];
  let segs = [], // textes de la réponse en cours (depuis le dernier appel à l'outil)
    last = 0,
    stop = null;
  const src = [];
  for (let i = 0; i < AI_LOOPS; i++) {
    const before = segs.join("");
    const body = {
      model: model,
      max_tokens: 16000,
      system: AI_SYS_CLAUDE,
      tools: tools,
      messages: messages,
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
    };
    // repli d'Anthropic si le modèle refuse (Haiku n'en a pas)
    if (!/haiku/.test(model)) body.fallbacks = "default";
    const r = await aiClaude(body, (t) => {
      if (Date.now() - last < AI_TICK) return;
      last = Date.now();
      emit({ st: "write", txt: aiClean(before + t) });
    });
    stop = r.stop_reason;
    messages.push({ role: "assistant", content: r.content });
    r.content.forEach((b) =>
      (b.citations || []).forEach((c) => {
        if (c.url && !src.some((s) => s.u === c.url))
          src.push({ u: c.url, t: c.title || c.url });
      }),
    );
    const said = r.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("");
    if (stop === "tool_use") {
      // la réponse finale vient après les recherches
      segs = [];
      const res = r.content
        .filter((b) => b.type === "tool_use")
        .map((b) => {
          const inp = b.input || {},
            x = Rules.excerpts(db, {
              refs: (inp.refs || []).map(String).slice(0, 12),
              terms: (inp.terms || []).map(String).slice(0, 12),
              budget: 12000,
            });
          x.rules.forEach((y) => given.add(y.n));
          return {
            type: "tool_result",
            tool_use_id: b.id,
            content:
              b.name === "rules"
                ? Rules.excerptText(x) || "No matching rule."
                : "Unknown tool.",
          };
        });
      messages.push({ role: "user", content: res });
      emit({ st: "think", txt: "" });
      continue;
    }
    segs.push(said);
    // pause d'une recherche web côté serveur : on relance pour la suite
    if (stop === "pause_turn") continue;
    break;
  }
  if (stop === "refusal") throw new Error("Claude a refusé de répondre.");
  const txt = aiClean(segs.join("")) || "(pas de réponse)";
  emit({
    st: "done",
    txt: txt,
    bad: Rules.refsIn(txt).filter((n) => !given.has(n)),
    src: src,
  });
}
// réflexion écrite dans la réponse par certains modèles : retirée
const aiClean = (s) =>
  String(s || "")
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
    .trim();

/* ----- affichage ----- */
// texte de réponse : paragraphes, listes, **gras**, [[cartes]], numéros de règle → liens
function aiInline(s) {
  const out = [],
    re =
      /\*\*([^*]+)\*\*|\[\[([^\]\n]+)\]\]|\[?\b(\d{3}\.\d+[a-z]?)\b\]?|\*([^*\n]+)\*/g;
  let at = 0,
    m;
  while ((m = re.exec(s))) {
    if (m.index > at) out.push(s.slice(at, m.index));
    if (m[1]) out.push(h("b", {}, m[1]));
    else if (m[2]) out.push(h("b", { class: "aicard" }, m[2]));
    else if (m[3])
      out.push(
        RDB && !Rules.has(RDB, m[3])
          ? h(
              "span",
              { class: "rbad", title: "Cette règle n'existe pas" },
              m[3],
            )
          : h(
              "button",
              {
                class: "rref",
                "data-rref": m[3],
                title: "Voir la règle " + m[3],
              },
              m[3],
            ),
      );
    else if (m[4]) out.push(h("i", {}, m[4]));
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}
function aiText(txt) {
  const out = [];
  let list = null;
  String(txt)
    .split(/\n/)
    .forEach((l) => {
      const li = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l);
      if (li) {
        if (!list) out.push((list = h("ul")));
        list.append(h("li", {}, aiInline(li[1])));
        return;
      }
      list = null;
      const t = l.replace(/^#+\s*/, "").trim();
      if (t) out.push(h("p", {}, aiInline(t)));
    });
  return out;
}
function aiWhoEl() {
  const pv = aiProvider();
  if (pv) {
    const cl = /^claude/.test(pv.ai);
    return [
      "Réponses de ",
      h(
        "b",
        {},
        cl
          ? "Claude" + (pv.id === myId ? "" : " (clé de " + pv.name + ")")
          : pv.id === myId
            ? "mon Ollama"
            : "l'Ollama de " + pv.name,
      ),
      " (" +
        pv.ai +
        "). " +
        (cl
          ? "Vérifie les règles citées en cas de doute."
          : "À vérifier en cas de doute : un modèle local peut se tromper sur les interactions complexes."),
    ];
  }
  return [
    "Aucun joueur ne partage d'assistant. Avec Ollama ou une clé d'API Anthropic, coche « Partager mon assistant avec la table » dans les réglages ⚙. ",
    h(
      "button",
      { class: "rlink", onclick: () => rulesTab("rules") },
      "Règles complètes",
    ),
  ];
}
function aiPaint() {
  if (!document || !$("#aithread")) return;
  $("#aiwho").replaceChildren(...aiWhoEl());
  const can = !!aiProvider() && !!me();
  $("#aisend").disabled = !can;
  const box = $("#aithread"),
    stick = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  const now = Date.now();
  box.replaceChildren(
    ...(aiLog.length
      ? aiLog.map((e) => {
          const p = S.players[e.by],
            pv = S.players[e.to],
            gone =
              e.st !== "done" && e.st !== "err" && pv && pv.online === false,
            sec = Math.max(0, Math.round((now - e.at) / 1000));
          return h(
            "div",
            { class: "aie", "data-ai": e.id },
            h(
              "div",
              { class: "aiqh" },
              h("b", {}, p ? p.name : "?"),
              e.hi ? " demande un second avis à Opus :" : " demande :",
            ),
            h("div", { class: "aiqt" }, aiInline(e.q)),
            h(
              "div",
              { class: "aia " + e.st },
              e.txt ? aiText(e.txt) : null,
              gone
                ? h(
                    "p",
                    { class: "aist" },
                    "L'assistant n'est plus à la table.",
                  )
                : e.st === "wait"
                  ? h(
                      "p",
                      { class: "aist" },
                      "En attente de l'assistant… " + sec + " s",
                    )
                  : e.st === "think" && !e.txt
                    ? h("p", { class: "aist" }, "Réflexion… " + sec + " s")
                    : null,
              e.bad.length
                ? h(
                    "p",
                    { class: "aiwarn" },
                    "⚠ Règles citées sans avoir été fournies à l'assistant, à vérifier : ",
                    aiInline(e.bad.join(", ")),
                  )
                : null,
              e.src && e.src.length
                ? h(
                    "p",
                    { class: "aisrc" },
                    "Sources : ",
                    ...e.src.flatMap((s, i) => [
                      i ? ", " : "",
                      h(
                        "a",
                        {
                          href: s.u,
                          target: "_blank",
                          rel: "noopener noreferrer",
                        },
                        s.t,
                      ),
                    ]),
                  )
                : null,
              e.model && (e.st === "done" || e.st === "err")
                ? h("small", { class: "aimod" }, e.model)
                : null,
              // second avis : sous une réponse de Claude qui n'est pas d'Opus
              e.st === "done" &&
                /^claude-/.test(e.model) &&
                e.model !== AI_HI &&
                me()
                ? h(
                    "button",
                    {
                      class: "rlink aihi",
                      "data-aihi": e.id,
                      title:
                        "Repose la question à Opus 5.5, le modèle le plus sûr (environ 10 centimes, sur le compte de l'assistant)",
                      onclick: () => aiAsk(e.q, true),
                    },
                    "Redemander à Opus",
                  )
                : null,
            ),
          );
        })
      : [
          h(
            "p",
            { class: "rmute" },
            "Pose une question de règles : c’est une conversation commune, toute la table voit les questions et les réponses et chacun peut relancer. Tape @ pour citer une carte de la partie (son nom de proxy devient le vrai nom de la carte).",
          ),
        ]),
  );
  if (stick) box.scrollTop = box.scrollHeight;
  // compteur de secondes tant qu'une réponse est attendue
  const pending = aiLog.some(
    (e) => e.st === "wait" || (e.st === "think" && !e.txt),
  );
  if (pending && !aiTimer)
    aiTimer = setInterval(() => {
      if ($("#rulesp").hidden || rTab !== "ai") return;
      aiPaint();
    }, 1000);
  else if (!pending && aiTimer) {
    clearInterval(aiTimer);
    aiTimer = 0;
  }
}

/* ----- branchements ----- */
$("#aion").checked = aiOn;
$("#aicfg").hidden = !aiOn;
aiShowEng();
$("#aikey").value = aiKey;
$("#aicmodel").value = aiCModel;
$("#aiweb").checked = aiWeb;
$("#aieng").onchange = (e) => {
  aiEng = e.target.value === "claude" ? "claude" : "ollama";
  store("cmdtable-aieng", aiEng === "claude" ? "claude" : null);
  aiOk = false;
  aiSync();
  aiCheck();
};
$("#aikey").onchange = (e) => {
  aiKey = e.target.value.trim();
  store("cmdtable-aikey", aiKey || null);
  aiOk = false;
  aiCheck();
};
$("#aicmodel").onchange = (e) => {
  aiCModel =
    AI_CLAUDE.indexOf(e.target.value) >= 0 ? e.target.value : AI_CLAUDE[0];
  store("cmdtable-aicmodel", aiCModel);
  aiCheck();
};
$("#aiweb").onchange = (e) => {
  aiWeb = e.target.checked;
  store("cmdtable-aiweb", aiWeb ? null : false);
};
$("#aiurl").value = aiUrl === AI_DEF_URL ? "" : aiUrl;
$("#aion").onchange = (e) => setAiOn(e.target.checked);
$("#aiurl").onchange = (e) => {
  aiUrl = e.target.value.trim() || AI_DEF_URL;
  store("cmdtable-aiurl", aiUrl === AI_DEF_URL ? null : aiUrl);
  aiCheck();
};
$("#aimodel").onchange = (e) => {
  aiModel = e.target.value;
  store("cmdtable-aimodel", aiModel);
  aiStatus("Connecté. La table peut poser ses questions à " + aiModel + ".");
  aiSync();
  aiPaint();
};
$("#aiform").onsubmit = (e) => {
  e.preventDefault();
  if (aiAsk($("#aiq").value)) $("#aiq").value = "";
};
$("#aiq").addEventListener("input", aiAcUpdate);
$("#aiq").addEventListener("click", aiAcUpdate);
$("#aiq").addEventListener("blur", () => setTimeout(aiAcClose, 100));
$("#aiq").addEventListener("keydown", (e) => {
  if (!$("#aiac").hidden && aiAc.items.length) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = aiAc.items.length;
      aiAc.i = (aiAc.i + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      $$("#aiac .aiaci").forEach((b, i) =>
        b.classList.toggle("on", i === aiAc.i),
      );
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      aiAcPick(aiAc.i);
      return;
    }
  }
  if (e.key === "Escape" && !$("#aiac").hidden) {
    e.preventDefault();
    e.stopPropagation();
    aiAcClose();
    return;
  }
  // Entrée envoie, Maj + Entrée passe à la ligne
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("#aiform").requestSubmit
      ? $("#aiform").requestSubmit()
      : $("#aiform").onsubmit(e);
  }
});
if (aiOn) aiCheck();
