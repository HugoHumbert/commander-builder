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
$("#blayout").onclick = () => {
  setLayout(!side);
  render();
};
$("#btrim").onclick = () => setTrim(!trim);
$("#bsound").onclick = () => {
  muted = !muted;
  store("cmdtable-muted", muted);
  soundIcon();
  if (!muted) sfx("tick");
};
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
  store("cmdtable-log", on);
  render();
}
$("#loghide").onclick = () => setLog(false);
$("#logtab").onclick = () => setLog(true);
{
  const lo = store("cmdtable-log");
  document.body.classList.toggle(
    "nolog",
    lo === false || (lo == null && innerWidth <= 800),
  );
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
