// Table de jeu, interface : réseau PeerJS (act, hôte / invité), identité, entrer / quitter la table.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Réseau (pair-à-pair, l'hôte fait autorité sur l'ordre des actions) ---------- */
function setStatus(t) {
  const s = $("#status");
  s.textContent = t;
  s.title = t === STUCK_TXT ? STUCK_HELP : t;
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
      aiSendLog(c);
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
  if (sbHostData(c, d) || aiHostData(c, d)) return;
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
      // gardée : l'hôte qui recharge sa table la retrouve, même si l'auteur est parti
      putImg(d.k, d.d, true);
      bcast({ t: "img", k: d.k, d: d.d }, c);
    }
  } else if (d.t === "need")
    // table reprise : une image gardée n'est en mémoire que si elle a été affichée
    (d.ks || []).forEach(async (k) => {
      const v = IMG.get(k) || (await imgdb.get(k));
      if (!v || c.dead) return;
      putImg(k, v);
      try {
        c.send({ t: "img", k: k, d: v });
      } catch (e) {}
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
// Une connexion qui ne s'ouvre pas en CONN_MS est abandonnée puis relancée : sans relais
// TURN, deux réseaux trop fermés (4G, VPN, wifi d'entreprise) ne se joignent jamais, et
// PeerJS ne signale alors aucune erreur. Après deux échecs : statut court STUCK_TXT, et
// l'explication STUCK_HELP en infobulle et en message (le statut est masqué sur écran étroit).
let CONN_MS = 15000;
const STUCK_TXT = "Connexion impossible pour l'instant, nouvel essai…",
  STUCK_HELP =
    "La connexion directe avec l'hôte n'aboutit pas. Un réseau trop fermé (4G, VPN, wifi d'entreprise ou d'école) peut la bloquer : essaie un autre réseau, coupe le VPN, ou demande à un autre joueur d'héberger. Nouvel essai en continu.";
function connFail(p) {
  if (peer !== p || retryT) return;
  stuckN++;
  if (!paused) {
    setStatus(stuckN >= 2 ? STUCK_TXT : "L'hôte ne répond pas, nouvel essai…");
    if (stuckN % 4 === 2) toast(STUCK_HELP, 12000);
  }
  lostHost(p, true);
  try {
    p.destroy();
  } catch (e) {}
}
function connectHost() {
  if (left || ended) return;
  setStatus(
    paused
      ? PAUSE_TXT
      : stuckN >= 2
        ? STUCK_TXT
        : retry
          ? "Reconnexion à la table…"
          : "Connexion à la table…",
  );
  // l'ancien pair n'est plus « peer » avant sa destruction : ses événements de fermeture
  // ne relancent pas un second essai
  const old = peer;
  peer = null;
  if (old)
    try {
      old.destroy();
    } catch (e) {}
  const p = (peer = new Peer());
  let opened = false;
  setTimeout(() => {
    if (!opened) connFail(p);
  }, CONN_MS);
  p.on("open", () => {
    const hc = (hostConn = p.connect(PREFIX + code, { reliable: true }));
    hc.on("open", () => {
      opened = true;
      retry = 0;
      stuckN = 0;
      lastPong = Date.now();
      setStatus("Connecté");
      if (paused) {
        paused = false;
        toast("L'hôte est de retour : la partie reprend.");
      }
      hc.send({ t: "hello", pid: myId });
    });
    hc.on("data", clientData);
    // échec de la négociation (ICE) avant l'ouverture : même cas qu'une connexion muette
    hc.on("close", () => (opened ? lostHost(p) : connFail(p)));
    hc.on("error", () => (opened ? lostHost(p) : connFail(p)));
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
  if (sbClientData(d) || aiClientData(d)) return;
  if (d.t === "state") {
    S = d.s;
    imgWait.clear();
    prev.clear();
    render();
    // mes images que l'hôte n'a pas (il a pu recharger sa page) : recto, verso et dos
    const have = new Set(d.have || []),
      mineKeys = new Set(),
      mine = (k) => {
        if (/^p:/.test(k || "") && !have.has(k)) mineKeys.add(k);
      };
    Object.keys(S.cards).forEach((id) => {
      const c = S.cards[id];
      if (c.owner !== myId) return;
      mine(c.img);
      mine(c.img2);
    });
    if (me()) mine(me().back);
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
  stuckN = 0;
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
// view = false : la page s'en va (⌂), la table reste affichée jusqu'au départ.
function backToLobby(view = true) {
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
  if (view) showLobby();
  else showResume();
}
function showLobby() {
  $("#app").hidden = true;
  $("#lobby").hidden = false;
  showResume();
}
// Retour par « Précédent » sur une page gardée en cache après ⌂.
addEventListener("pageshow", (e) => {
  if (e.persisted && left && !$("#app").hidden) showLobby();
});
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
function pauseTable(view = true) {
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
  backToLobby(view);
}
function goHome(e) {
  e.preventDefault();
  if (!$("#app").hidden) pauseTable(false);
  setTimeout(() => nav("index.html"), 300);
}
function nav(url) {
  location.assign(url);
}
