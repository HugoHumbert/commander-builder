// Table de jeu, interface : barre du haut, journal, accueil et démarrage.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Barre du haut, accueil ---------- */
decorate();
$("#bdeck").onclick = () => openDeck();
$("#buntap").onclick = () => me() && act({ type: "untapAll", pid: myId });
$("#btoken").onclick = openToken;
$("#bdice").onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect(),
    roll = (n, label) => () => {
      const v = 1 + rnd(n);
      act({
        type: "note",
        dice: true,
        roll: { n: n, v: v, label: label },
        text: myName + " lance " + label + " : " + v + ".",
      });
    };
  showMenu(
    [
      ["Dé 6", roll(6, "un dé 6")],
      ["Dé 20", roll(20, "un dé 20")],
      [
        "Dé à X faces…",
        async () => {
          const n = await askN("Nombre de faces", 100);
          if (n) roll(n, "un dé " + n)();
        },
      ],
      [
        "Pile ou face",
        () => {
          const v = rnd(2) ? "pile" : "face";
          act({
            type: "note",
            dice: true,
            roll: { coin: true, v: v, label: "une pièce" },
            text: myName + " joue à pile ou face : " + v + ".",
          });
        },
      ],
      S.order.length ? "-" : null,
      S.order.length
        ? [
            "Tirer au sort qui commence",
            () => {
              const pid = S.order[rnd(S.order.length)];
              act({
                type: "note",
                dice: true,
                roll: { first: pid },
                text: "Tirage au sort : " + pname(pid) + " commence.",
              });
              act({ type: "turn", pid: pid, first: true });
            },
          ]
        : null,
    ],
    r.left,
    r.bottom + 2,
  );
};
$("#battack").onclick = startAttack;
$("#bturn").onclick = passTurn;
// Passer le tour d'un autre joueur (touche N par mégarde) demande confirmation.
async function passTurn() {
  if (!S.order.length) return;
  const t = S.players[S.turn];
  if (
    t &&
    t.id !== myId &&
    !t.out &&
    !(await confirmBox(
      "Ce n'est pas ton tour : passer le tour de " + t.name + " ?",
      "Passer son tour",
    ))
  )
    return;
  act({ type: "turn" });
}
$("#bend").onclick = openEnd;
setTrim(trim);
setLayout(side);
/* ---------- Réglages : panneau sous le bouton ⚙, à l'écart des boutons de jeu ---------- */
function setPanel(open) {
  const p = $("#setp"),
    b = $("#bset");
  p.hidden = !open;
  b.setAttribute("aria-expanded", String(open));
  b.classList.toggle("on", open);
  if (!open) return;
  const r = b.getBoundingClientRect();
  p.style.top = r.bottom + 6 + "px";
  p.style.right = Math.max(8, innerWidth - r.right) + "px";
  // plus haut que la fenêtre : le panneau défile
  p.style.maxHeight = Math.max(200, innerHeight - r.bottom - 14) + "px";
}
$("#bset").onclick = () => {
  syncGameSet();
  setPanel($("#setp").hidden);
};
// Réglages de la partie (communs à la table), resynchronisés à chaque rendu
function syncGameSet() {
  const n = S.order.length,
    st = $("#bstar");
  st.checked = !!S.star;
  st.disabled = !S.star && n !== 5;
  $("#starhint").textContent = S.star
    ? "Chacun affronte les deux joueurs qui ne sont pas ses voisins"
    : n === 5
      ? "5 joueurs en pentagone : chacun affronte ses deux non-voisins"
      : "Il faut exactement 5 joueurs (" + n + " à table)";
  $("#bseats").disabled = n < 2;
}
$("#bstar").onchange = (e) => act({ type: "star", on: e.target.checked });
// nouvel ordre tiré au sort, différent de l'actuel ; confirmation en cours de partie
function seatsOrder() {
  let o = S.order.slice();
  for (let i = 0; i < 20 && o.join() === S.order.join(); i++)
    o = shuffled(S.order.slice());
  return o;
}
async function shuffleSeats() {
  if (S.order.length < 2) return;
  if (
    S.turnNo > 1 &&
    !S.over &&
    !(await confirmBox(
      "La partie est en cours : changer l'ordre des tours maintenant ?",
      "Mélanger",
    ))
  )
    return;
  act({ type: "seats", order: seatsOrder() });
}
$("#bseats").onclick = shuffleSeats;
// un clic ailleurs ou Échap referme le panneau (un réglage, non)
document.addEventListener("pointerdown", (e) => {
  if ($("#setp").hidden || !e.target.closest) return;
  if (!e.target.closest("#setp, #bset")) setPanel(false);
});
document.addEventListener(
  "keydown",
  (e) => {
    if (e.key !== "Escape" || $("#setp").hidden) return;
    setPanel(false);
    e.stopImmediatePropagation();
  },
  true,
);
$("#blayout").onchange = (e) => {
  setLayout(e.target.checked);
  render();
};
$("#btrim").onchange = (e) => setTrim(e.target.checked);
$("#blang").value = appLang();
$("#blang").onchange = (e) => setLang(e.target.value);
$("#bauto").checked = autoTurn;
$("#bauto").onchange = (e) => setAuto(e.target.checked);
$("#bautodraw").checked = autoDraw;
$("#bautodraw").onchange = (e) => setAutoDraw(e.target.checked);
$("#bsound").onchange = (e) => {
  muted = !e.target.checked;
  store("cmdtable-muted", muted);
  if (!muted) sfx("tick");
};
$("#bvol").value = String(Math.round(vol * 100));
$("#bvol").oninput = (e) => setVol(Number(e.target.value) / 100);
// petit clic pour entendre le niveau choisi
$("#bvol").onchange = () => sfx("tick");
$("#showcur").checked = curShow;
$("#showcur").onchange = (e) => setCursors(e.target.checked);
$("#pipe").checked = pipeOn;
$("#pipe").onchange = (e) => {
  setPipe(e.target.checked);
  if (pipeOn) {
    pipeAt = Date.now();
    if (muted) toast("Les sons sont coupés (réglage « Sons »).");
    else sfx("pipe");
  }
};
// écouter chaque son (le tuyau à la place, s'il est activé)
$("#slisten").replaceChildren(
  h("small", {}, "Écouter :"),
  ...[
    ["draw", "Pioche"],
    ["place", "Poser"],
    ["tap", "Engager"],
    ["flip", "Retourner"],
    ["shuffle", "Mélange"],
    ["dice", "Dé"],
    ["tick", "Compteur"],
    ["turn", "Tour"],
    ["myturn", "Mon tour"],
    ["hurry", "On me presse"],
  ].map(([k, label]) =>
    h(
      "button",
      {
        class: "pill",
        onclick: () => {
          if (muted) toast("Les sons sont coupés (réglage « Sons »).");
          else sfx(pipeOn ? "pipe" : k);
        },
      },
      label,
    ),
  ),
);
$("#bhelp").onclick = openHelp;
$("#bleave").onclick = leaveTable;
$("#bzout").onclick = () => zoomStep(-1);
$("#bzin").onclick = () => zoomStep(1);
$("#bzval").onclick = resetZoom;
setZoom(store("cmdtable-zoom") || 1);
$("#bhome").onclick = goHome;
// journal : le titre le masque, l'onglet à droite le rouvre (mémorisé)
function setLog(on) {
  document.body.classList.toggle("nolog", !on);
  $("#showlog").checked = !!on;
  store("cmdtable-log", on);
  render();
}
$("#loghide").onclick = () => setLog(false);
$("#logtab").onclick = () => setLog(true);
$("#showlog").onchange = (e) => setLog(e.target.checked);
{
  const lo = store("cmdtable-log");
  document.body.classList.toggle(
    "nolog",
    lo === false || (lo == null && innerWidth <= 800),
  );
  $("#showlog").checked = !document.body.classList.contains("nolog");
}
$("#bcode").onclick = () => {
  const txt = /^https?:/.test(location.protocol)
      ? location.href.split("#")[0] + "#" + code
      : code,
    ok = () =>
      toast(txt === code ? "Code copié : " + code : "Lien d'invitation copié");
  if (navigator.clipboard)
    navigator.clipboard.writeText(txt).then(ok, () => toast("Code : " + code));
  else toast("Code : " + code);
};
$("#chat").onsubmit = (e) => {
  e.preventDefault();
  const v = $("#chatin").value.trim();
  if (v) act({ type: "chat", text: v });
  $("#chatin").value = "";
};
$("#modal").addEventListener("pointerdown", (e) => {
  if (e.target === $("#modal")) closeModal();
});
$("#reveal").addEventListener("click", () => {
  $("#reveal").style.display = "none";
});
window.addEventListener("resize", render);
function getName() {
  myName = $("#lname").value.trim().slice(0, 20) || "Joueur";
  store("cmdtable-name", myName);
  return myName;
}
function showResume() {
  const bk = store("cmdtable-back"),
    rj = $("#lrejoin"),
    okb = !!(bk && bk.code && Date.now() - bk.t < 864e5);
  rj.hidden = !okb;
  if (okb) rj.textContent = "Revenir à la table " + bk.code;
  const sv = store("cmdtable-save"),
    b = $("#lresume"),
    ok = !!(sv && sv.code && sv.s && Date.now() - sv.t < 864e5);
  b.hidden = !ok;
  if (ok)
    b.textContent =
      "Reprendre ma table " +
      sv.code +
      " (" +
      Core.pl(sv.s.order.length, "joueur") +
      ")";
}
$("#lname").value = store("cmdtable-name") || "";
try {
  wantDeck = new URLSearchParams(location.search).get("deck");
} catch (e) {}
if (location.hash.length > 1)
  $("#lcode").value = location.hash.slice(1).toUpperCase();
showResume();
$("#lhost").onclick = () => {
  getName();
  startHost(false);
};
$("#lresume").onclick = () => {
  getName();
  startHost(true);
};
$("#lrejoin").onclick = () => {
  const bk = store("cmdtable-back");
  if (!bk || !bk.code) return;
  getName();
  startJoin(bk.code);
};
$("#ljoin").onclick = () => {
  const c = $("#lcode").value.trim().toUpperCase();
  if (c.length < 4) {
    toast("Entre le code de la table.");
    return;
  }
  getName();
  startJoin(c);
};
$("#lcode").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("#ljoin").click();
});
window.addEventListener("beforeunload", (e) => {
  if (isHost && !left && S.order.length) {
    saveHost();
    e.preventDefault();
    e.returnValue = "";
  }
});
window.addEventListener("pagehide", () => {
  if (!isHost && hostConn && hostConn.open)
    try {
      hostConn.send({ t: "bye" });
    } catch (e) {}
});
