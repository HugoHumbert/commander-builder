// Table de jeu, interface : soundboard (petits sons des joueurs, entendus par toute la table).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Soundboard ----------
   Chaque joueur range ses sons (fichiers audio courts, en data URL) dans IndexedDB.
   Hors de l'état et des actions, comme les curseurs : message « sbd » (données, une fois
   par connexion) puis « sb » (jouer). L'hôte garde les données reçues et s'assure que
   chaque invité les a avant de lui relayer un « sb ». */
const SB_MAX_BYTES = 500 * 1024, // taille maximale d'un fichier
  SB_MAX_MS = 8000, // un son est coupé au-delà
  SB_GAP_MS = 700, // au plus un son par joueur dans cet intervalle
  SB_NAME_MAX = 28;
const sbdb = kv("cmdtable-snd", "snd"),
  SND = new Map(), // clé → data URL (mes sons et ceux reçus)
  sbPlaying = new Map(), // joueur → audio en cours
  sbSent = new Set(); // clés déjà envoyées à l'hôte sur hostConn
let mySounds = [], // [{ k, name }]
  sbSentConn = null,
  sbLast = 0,
  sbOn = store("cmdtable-sb") !== false,
  sbVol = volOf(store("cmdtable-sbvol"), 1);
// volume d'un son de la soundboard : réglage du panneau × volume général
const sbLevel = () => 0.8 * sbVol * vol;
function setSbVol(v) {
  sbVol = volOf(v, sbVol);
  store("cmdtable-sbvol", sbVol === 1 ? null : sbVol);
  sbVolSync();
}
// curseur du panneau et sons en cours
function sbVolSync() {
  const r = $("#sbvol");
  if (r) r.value = String(Math.round(sbVol * 100));
  sbPlaying.forEach((a) => {
    try {
      a.volume = sbLevel();
    } catch (e) {}
  });
}
// lecture d'un son (remplacé dans les tests : jsdom ne joue pas l'audio)
let sbAudio = (d) => new Audio(d);

sbdb.get("list").then((l) => {
  if (!Array.isArray(l)) return;
  mySounds = l
    .filter((s) => s && s.k && s.d)
    .map((s) => {
      SND.set(s.k, s.d);
      return { k: s.k, name: s.name };
    });
  paintSb();
});
function saveSounds() {
  sbdb.set(
    "list",
    mySounds.map((s) => ({ k: s.k, name: s.name, d: SND.get(s.k) })),
  );
}
const sbKey = (d) => "s" + hashKey(d).slice(1);
function readUrl(f) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}
async function addSounds(files) {
  const big = [];
  for (const f of Array.from(files || [])) {
    if (
      !/^audio\//.test(f.type) &&
      !/\.(mp3|ogg|oga|wav|m4a|aac|opus|webm|flac)$/i.test(f.name)
    )
      continue;
    if (f.size > SB_MAX_BYTES) {
      big.push(f.name);
      continue;
    }
    const d = await readUrl(f),
      k = sbKey(d);
    SND.set(k, d);
    if (!mySounds.some((s) => s.k === k))
      mySounds.push({
        k: k,
        name: f.name.replace(/\.[^.]+$/, "").slice(0, SB_NAME_MAX) || "Son",
      });
  }
  saveSounds();
  paintSb();
  if (big.length)
    toast(
      (big.length > 1 ? "Fichiers trop lourds" : "Fichier trop lourd") +
        " (500 Ko au plus, quelques secondes) : " +
        big.join(", "),
      6000,
    );
}
async function renameSound(k) {
  const s = mySounds.find((x) => x.k === k);
  if (!s) return;
  const n = await askBox("Nom du son", s.name);
  if (n == null || !n.trim()) return;
  s.name = n.trim().slice(0, SB_NAME_MAX);
  saveSounds();
  paintSb();
}
function removeSound(k) {
  mySounds = mySounds.filter((s) => s.k !== k);
  saveSounds();
  paintSb();
}

/* ----- réseau ----- */
// envoie les données à une connexion qui ne les a pas encore, puis l'ordre de jouer
function sbSendTo(c, m) {
  if (!c.open) return;
  c.sbHas = c.sbHas || new Set();
  try {
    if (!c.sbHas.has(m.k)) {
      const d = SND.get(m.k);
      if (!d) return;
      c.send({ t: "sbd", k: m.k, d: d });
      c.sbHas.add(m.k);
    }
    c.send(m);
  } catch (e) {}
}
function playSound(k) {
  const s = mySounds.find((x) => x.k === k);
  if (!s || !me()) return;
  const now = Date.now();
  if (now - sbLast < SB_GAP_MS) return;
  sbLast = now;
  const m = { t: "sb", k: k, n: s.name, p: myId };
  sbHear(m);
  if (isHost) conns.forEach((c) => sbSendTo(c, m));
  else if (hostConn && hostConn.open) {
    if (sbSentConn !== hostConn) {
      sbSent.clear();
      sbSentConn = hostConn;
    }
    try {
      if (!sbSent.has(k)) {
        hostConn.send({ t: "sbd", k: k, d: SND.get(k) });
        sbSent.add(k);
      }
      hostConn.send(m);
    } catch (e) {}
  }
}
// hôte : messages de soundboard d'un invité (renvoie false si ce n'en est pas un)
function sbHostData(c, d) {
  if (d.t === "sbd") {
    if (d.k && typeof d.d === "string" && d.d.length < SB_MAX_BYTES * 1.5) {
      if (!SND.has(d.k)) SND.set(d.k, d.d);
      c.sbHas = c.sbHas || new Set();
      c.sbHas.add(d.k);
    }
    return true;
  }
  if (d.t !== "sb") return false;
  // l'auteur est celui de la connexion
  if (!c.pid || !S.players[c.pid] || !SND.has(d.k)) return true;
  const now = Date.now();
  if (now - (c.sbAt || 0) < SB_GAP_MS) return true;
  c.sbAt = now;
  const m = {
    t: "sb",
    k: d.k,
    n: String(d.n || "").slice(0, SB_NAME_MAX),
    p: c.pid,
  };
  sbHear(m);
  conns.forEach((x) => x !== c && sbSendTo(x, m));
  return true;
}
// invité : messages de soundboard de l'hôte
function sbClientData(d) {
  if (d.t === "sbd") {
    if (d.k && d.d) SND.set(d.k, d.d);
    return true;
  }
  if (d.t === "sb") {
    sbHear(d);
    return true;
  }
  return false;
}

/* ----- écoute ----- */
function sbHear(m) {
  const d = SND.get(m.k),
    p = S.players[m.p];
  if (!d || !p) return;
  sbBubble(p.name, m.n);
  if (muted || !sbLevel() || (!sbOn && m.p !== myId)) return;
  const old = sbPlaying.get(m.p);
  if (old)
    try {
      old.pause();
    } catch (e) {}
  try {
    const a = sbAudio(d);
    a.volume = sbLevel();
    sbPlaying.set(m.p, a);
    const r = a.play();
    if (r && r.catch) r.catch(() => {});
    setTimeout(() => {
      if (sbPlaying.get(m.p) !== a) return;
      try {
        a.pause();
      } catch (e) {}
      sbPlaying.delete(m.p);
    }, SB_MAX_MS);
  } catch (e) {}
}
// bulle « 🔊 Alice : Nom du son », en bas à gauche, quelques secondes
function sbBubble(who, name) {
  const box = $("#sbfx"),
    b = h("div", { class: "sbb" }, "🔊 ", h("b", {}, who), " : " + name);
  box.append(b);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => b.classList.add("fade"), 2600);
  setTimeout(() => b.remove(), 3200);
}

/* ----- panneau ----- */
function paintSb() {
  // page fermée pendant la lecture d'IndexedDB (tests)
  if (!document) return;
  const list = $("#sblist");
  if (!list) return;
  list.replaceChildren(
    ...mySounds.map((s) =>
      h(
        "span",
        { class: "sbi" },
        h(
          "button",
          {
            class: "sbplay",
            "data-sb": s.k,
            title: "Faire entendre à toute la table",
          },
          "▶ " + s.name,
        ),
        h(
          "button",
          { class: "sbx", "data-sbren": s.k, title: "Renommer" },
          "✎",
        ),
        h("button", { class: "sbx", "data-sbdel": s.k, title: "Retirer" }, "✕"),
      ),
    ),
  );
  $("#sbempty").hidden = mySounds.length > 0;
}
function setSbPanel(open) {
  const p = $("#sbp"),
    b = $("#bsb");
  p.hidden = !open;
  b.setAttribute("aria-expanded", String(open));
  b.classList.toggle("on", open);
  if (!open) return;
  paintSb();
  const r = b.getBoundingClientRect();
  p.style.top = r.bottom + 6 + "px";
  p.style.left =
    Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + "px";
}
function setSbOn(on) {
  sbOn = !!on;
  store("cmdtable-sb", sbOn ? null : false);
  const c = $("#bsbon");
  if (c) c.checked = sbOn;
  if (!sbOn)
    sbPlaying.forEach((a, pid) => {
      if (pid === myId) return;
      try {
        a.pause();
      } catch (e) {}
      sbPlaying.delete(pid);
    });
}
$("#bsb").onclick = () => setSbPanel($("#sbp").hidden);
$("#sbadd").onclick = () => $("#sbfile").click();
$("#sbfile").onchange = async (e) => {
  await addSounds(e.target.files);
  e.target.value = "";
};
$("#sblist").onclick = (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.sb) playSound(t.dataset.sb);
  else if (t.dataset.sbren) renameSound(t.dataset.sbren);
  else if (t.dataset.sbdel) removeSound(t.dataset.sbdel);
};
$("#sbvol").oninput = (e) => setSbVol(Number(e.target.value) / 100);
sbVolSync();
$("#bsbon").checked = sbOn;
$("#bsbon").onchange = (e) => setSbOn(e.target.checked);
document.addEventListener("pointerdown", (e) => {
  if ($("#sbp").hidden || !e.target.closest) return;
  if (!e.target.closest("#sbp, #bsb, #ask")) setSbPanel(false);
});
document.addEventListener(
  "keydown",
  (e) => {
    if (
      e.key !== "Escape" ||
      $("#sbp").hidden ||
      $("#ask").style.display === "grid"
    )
      return;
    setSbPanel(false);
    e.stopImmediatePropagation();
  },
  true,
);
paintSb();
