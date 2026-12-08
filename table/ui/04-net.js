// Table de jeu, interface : réseau PeerJS (act, hôte / invité), identité, entrer / quitter la table.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Réseau (pair-à-pair, l'hôte fait autorité sur l'ordre des actions) ---------- */
function setStatus(t) {
  $("#status").textContent = t;
}
function bcast(msg, except) {
  conns.forEach((c) => {
    if (c !== except && c.open)
      try {
        c.send(msg);
      } catch (e) {}
  });
}
function applyAct(a) {
  Core.apply(S, a);
  fx(a);
  render();
}
function act(a) {
  a.by = myId;
  a.ts = Date.now();
  if (isHost) hostApply(a);
  else if (hostConn && hostConn.open) hostConn.send({ t: "act", a: a });
  else
    toast(
      paused
        ? "Table en pause : attends le retour de l'hôte."
        : "Pas connecté à la table.",
    );
}
function hostApply(a) {
  applyAct(a);
  bcast({ t: "act", a: a });
  clearTimeout(saveT);
  saveT = setTimeout(saveHost, 800);
}
function saveHost() {
  if (isHost && !left)
    store("cmdtable-save", { code: code, t: Date.now(), s: S });
}
function newCode() {
  return Array.from(
    { length: 6 },
    () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[rnd(31)],
  ).join("");
}
function startHost(resume) {
  const sv = resume ? store("cmdtable-save") : null;
  isHost = true;
  code = sv ? sv.code : newCode();
  if (sv) {
    S = sv.s;
    S.order.forEach((id) => {
      S.players[id].online = false;
    });
  }
  enterApp();
  if (me()) me().online = true;
  if (typeof Peer === "undefined") {
    setStatus("Hors ligne : mode solo");
    return;
  }
  openPeer();
}
function openPeer() {
  setStatus("Ouverture de la table…");
  const p = (peer = new Peer(PREFIX + code));
  p.on("open", () => setStatus("Table ouverte"));
  p.on("connection", (c) => {
    c.on("open", () => {
      conns.push(c);
      c.last = Date.now();
      c.send({ t: "state", s: S, have: Array.from(IMG.keys()) });
    });
    c.on("data", (d) => hostData(c, d));
    c.on("close", () => dropConn(c));
    c.on("error", () => dropConn(c));
  });
  p.on("disconnected", () => {
    if (left || peer !== p) return;
    setStatus("Serveur de rendez-vous perdu, reconnexion…");
    try {
      p.reconnect();
    } catch (e) {}
  });
  p.on("error", (e) => {
    if (left || peer !== p) return;
    if (e.type === "unavailable-id") {
      setStatus("Code de table encore réservé, nouvel essai…");
      try {
        p.destroy();
      } catch (x) {}
      setTimeout(() => {
        if (!left && peer === p) openPeer();
      }, 3000);
    } else
      setStatus(
        "Réseau : " +
          (e.type || e.message || "erreur") +
          " (jeu local possible)",
      );
  });
}
function hostData(c, d) {
  if (!d || c.dead) return;
  c.last = Date.now();
  if (d.t === "hello") {
    c.pid = d.pid;
    if (S.players[d.pid] && !S.players[d.pid].online)
      hostApply({
        type: "online",
        pid: d.pid,
        v: true,
        by: d.pid,
        ts: Date.now(),
      });
  } else if (d.t === "act" && d.a) {
    if (d.a.type === "join" && d.a.player) c.pid = d.a.player.id;
    // l'auteur est celui de la connexion (les règles vérifient le propriétaire via by)
    if (c.pid) d.a.by = c.pid;
    hostApply(d.a);
  } else if (d.t === "img") {
    if (d.k && d.d && !IMG.has(d.k)) {
      putImg(d.k, d.d);
      bcast({ t: "img", k: d.k, d: d.d }, c);
    }
  } else if (d.t === "need")
    (d.ks || []).forEach((k) => {
      const v = IMG.get(k);
      if (v) c.send({ t: "img", k: k, d: v });
    });
  else if (d.t === "cur") {
    // l'auteur est celui de la connexion, jamais celui annoncé dans le message
    if (c.pid && S.players[c.pid])
      bcast({ t: "cur", p: c.pid, z: curRecv(c.pid, d.z) }, c);
  } else if (d.t === "ping") c.send({ t: "pong" });
  else if (d.t === "bye") dropConn(c);
}
// Un joueur dont la connexion tombe reste à table, marqué hors ligne : le compteur de joueurs suit.
function dropConn(c) {
  if (c.dead) return;
  c.dead = true;
  conns = conns.filter((x) => x !== c);
  try {
    c.close();
  } catch (e) {}
  if (
    c.pid &&
    S.players[c.pid] &&
    S.players[c.pid].online &&
    !conns.some((x) => x.pid === c.pid)
  )
    hostApply({
      type: "online",
      pid: c.pid,
      v: false,
      by: c.pid,
      ts: Date.now(),
    });
  render();
}
function startJoin(c) {
  if (typeof Peer === "undefined") {
    toast("Bibliothèque réseau indisponible : vérifie ta connexion.");
    return;
  }
  isHost = false;
  code = c;
  enterApp();
  connectHost();
}
function connectHost() {
  if (left || ended) return;
  setStatus(
    paused
      ? PAUSE_TXT
      : retry
        ? "Reconnexion à la table…"
        : "Connexion à la table…",
  );
  if (peer)
    try {
      peer.destroy();
    } catch (e) {}
  const p = (peer = new Peer());
  p.on("open", () => {
    const hc = (hostConn = p.connect(PREFIX + code, { reliable: true }));
    hc.on("open", () => {
      retry = 0;
      lastPong = Date.now();
      setStatus("Connecté");
      if (paused) {
        paused = false;
        toast("L'hôte est de retour : la partie reprend.");
      }
      hc.send({ t: "hello", pid: myId });
    });
    hc.on("data", clientData);
    hc.on("close", () => lostHost(p));
    hc.on("error", () => lostHost(p));
  });
  p.on("error", (e) => {
    if (peer !== p) return;
    setStatus(
      paused
        ? PAUSE_TXT
        : e.type === "peer-unavailable"
          ? "Table introuvable pour l'instant : vérifie le code (nouvel essai…)"
          : "Réseau : " + (e.type || "erreur"),
    );
    lostHost(p, true);
  });
}
function lostHost(p, quiet) {
  if (left || ended || peer !== p || retryT) return;
  if (!quiet && !paused) setStatus("Connexion à l'hôte perdue, reconnexion…");
  retryT = setTimeout(
    () => {
      retryT = 0;
      connectHost();
    },
    // 1,5 s, 2,5 s… puis toutes les 5 s : l'hôte qui recharge sa page est vite retrouvé
    Math.min(5000, 1500 + 1000 * retry++),
  );
}
function clientData(d) {
  if (!d) return;
  lastPong = Date.now();
  if (d.t === "state") {
    S = d.s;
    imgWait.clear();
    prev.clear();
    render();
    const have = new Set(d.have || []),
      mineKeys = new Set();
    Object.keys(S.cards).forEach((id) => {
      const c = S.cards[id];
      if (c.owner === myId && /^p:/.test(c.img) && !have.has(c.img))
        mineKeys.add(c.img);
    });
    mineKeys.forEach((k) => {
      const v = IMG.get(k);
      if (v) sendImg(k);
      else
        imgdb.get(k).then((x) => {
          if (x) {
            putImg(k, x);
            sendImg(k);
          }
        });
    });
    if (!me() && !askedDeck) {
      askedDeck = true;
      openDeck(wantDeck);
    }
  } else if (d.t === "act") applyAct(d.a);
  else if (d.t === "cur") curRecv(d.p, d.z);
  else if (d.t === "img") putImg(d.k, d.d);
  else if (d.t === "pause") {
    paused = true;
    setStatus(PAUSE_TXT);
    toast("L'hôte a mis la table en pause : elle reprendra à son retour.");
  } else if (d.t === "end") {
    ended = true;
    forgetBack();
    setStatus("Table fermée par l'hôte");
    toast("L'hôte a fermé la table.");
    try {
      peer.destroy();
    } catch (e) {}
  }
}
setInterval(() => {
  const now = Date.now();
  if (isHost)
    conns.slice().forEach((c) => {
      if (now - c.last > 16000) dropConn(c);
    });
  else if (hostConn && hostConn.open && !left && !ended) {
    try {
      hostConn.send({ t: "ping" });
    } catch (e) {}
    if (now - lastPong > 16000) {
      const p = peer;
      try {
        hostConn.close();
      } catch (e) {}
      lostHost(p);
    }
  }
}, 4000);
// Identité à la table : celle de cet onglet (sessionStorage, gardée par F5), sinon celle
// enregistrée pour ce code (pour retrouver sa place dans un onglet rouvert), mais
// seulement si aucun autre onglet du navigateur ne s'en sert : le localStorage est commun
// à tous les onglets, et deux onglets avec la même identité se feraient passer l'un
// pour l'autre.
const LIVE_MS = 7000;
function sessId(c, v) {
  try {
    if (v === undefined)
      return JSON.parse(sessionStorage.getItem("cmdtable-id-" + c));
    sessionStorage.setItem("cmdtable-id-" + c, JSON.stringify(v));
  } catch (e) {}
  return null;
}
function pickId(c) {
  const ids = store("cmdtable-ids") || {},
    live = store("cmdtable-live") || {},
    tab = sessId(c);
  let id = tab || ids[c];
  if (!tab && id && live[id] && Date.now() - live[id] < LIVE_MS) id = null;
  id = id || uid();
  ids[c] = id;
  store("cmdtable-ids", ids);
  sessId(c, id);
  return id;
}
// battement de cet onglet : « cette identité est en jeu ici »
function beat(off) {
  if (!myId) return;
  const live = store("cmdtable-live") || {},
    now = Date.now();
  Object.keys(live).forEach((k) => {
    if (now - live[k] > 864e5) delete live[k];
  });
  if (off) delete live[myId];
  else live[myId] = now;
  store("cmdtable-live", live);
}
setInterval(() => {
  if (!left && !$("#app").hidden) beat();
}, 2500);
window.addEventListener("pagehide", () => beat(true));
function enterApp() {
  left = false;
  ended = false;
  paused = false;
  retry = 0;
  myId = pickId(code);
  beat();
  try {
    history.replaceState(null, "", "#" + code);
  } catch (e) {}
  $("#lobby").hidden = true;
  $("#app").hidden = false;
  $("#bcode").textContent = code;
  render();
  if (isHost) {
    saveHost();
    if (!me() && !askedDeck) {
      askedDeck = true;
      openDeck(wantDeck);
    }
  }
}
function backToLobby() {
  beat(true);
  left = true;
  clearTimeout(retryT);
  retryT = 0;
  clearTimeout(saveT);
  const p = peer;
  peer = null;
  hostConn = null;
  conns = [];
  setTimeout(() => {
    try {
      if (p) p.destroy();
    } catch (e) {}
  }, 200);
  S = Core.newState();
  sel.clear();
  prev.clear();
  clearCursors();
  isHost = false;
  askedDeck = false;
  overSeen = 0;
  logSig = "";
  closeModal();
  $("#over").style.display = "none";
  hidePreview();
  try {
    history.replaceState(null, "", location.pathname + location.search);
  } catch (e) {}
  $("#app").hidden = true;
  $("#lobby").hidden = false;
  showResume();
}
async function leaveTable() {
  if (
    !(await confirmBox(
      isHost
        ? "Tu es l'hôte : quitter ferme la table pour tout le monde. Continuer ?"
        : "Quitter la table ? Ton plateau sera retiré de la partie.",
      "Quitter",
    ))
  )
    return false;
  forgetBack();
  if (isHost) {
    bcast({ t: "end" });
    store("cmdtable-save", null);
  } else if (hostConn && hostConn.open) {
    if (me()) act({ type: "leave", pid: myId });
    try {
      hostConn.send({ t: "bye" });
    } catch (e) {}
  }
  backToLobby();
  return true;
}
// Retour à l'accueil du site : la table est mise en pause, pas fermée (« Quitter » le fait).
// L'hôte la garde (cmdtable-save, « Reprendre ma table ») et prévient les invités, qui
// attendent son retour en réessayant de se connecter ; un invité garde son plateau (hors
// ligne) et retrouve sa place par « Revenir à la table » (cmdtable-back).
const PAUSE_TXT = "Table en pause : l'hôte va revenir…";
function forgetBack() {
  store("cmdtable-back", null);
}
function pauseTable() {
  if (isHost) {
    saveHost();
    bcast({ t: "pause" });
  } else {
    if (me()) store("cmdtable-back", { code: code, t: Date.now() });
    if (hostConn && hostConn.open)
      try {
        hostConn.send({ t: "bye" });
      } catch (e) {}
  }
  backToLobby();
}
function goHome(e) {
  e.preventDefault();
  if (!$("#app").hidden) pauseTable();
  setTimeout(() => nav("index.html"), 300);
}
function nav(url) {
  location.assign(url);
}
