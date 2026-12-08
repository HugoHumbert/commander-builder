// Table de jeu, interface : raccourcis clavier.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Raccourcis clavier ---------- */
function targets(any) {
  if (sel.size && !any) return Array.from(sel);
  const c =
    hover &&
    hover.isConnected &&
    !hover.classList.contains("back") &&
    !hover.closest("#modal,#reveal")
      ? S.cards[hover.dataset.cid]
      : null;
  return c && (any || c.ctrl === myId) ? [c.id] : [];
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const a = $("#ask");
    if (a._done) a.querySelector("#askno").click();
    else if ($("#menu").style.display === "block") closeMenu();
    else if ($("#reveal").style.display === "grid")
      $("#reveal").style.display = "none";
    else if ($("#modal").style.display === "grid") closeModal();
    else if (picking) endPick();
    else if (cbPick) {
      cbPick = null;
      render();
    } else clearSel();
    return;
  }
  if (
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    $("#app").hidden ||
    (e.target.closest && e.target.closest("input,textarea,select"))
  )
    return;
  if ($("#ask")._done || $("#modal").style.display === "grid") return;
  const m = me(),
    k = e.key.toLowerCase();
  if (!m) return;
  const ids = targets(),
    onBf = ids.filter((id) => S.cards[id].zone === "battlefield");
  if (k === "z") {
    if (!e.repeat) loupe(true);
    return;
  }
  if (k === "d") act({ type: "draw", pid: myId, n: 1 });
  else if (k === "u") act({ type: "untapAll", pid: myId });
  else if (k === "a") startAttack();
  else if (k === "s") act({ type: "shuffle", pid: myId, order: libOrder() });
  else if (k === "n") passTurn();
  else if (k === "?") openHelp();
  else if (k === "p") {
    const t = targets(true);
    if (t.length) act({ type: "ping", cid: t[0] });
  } else if (k === "t" && onBf.length)
    act({ type: "tap", cids: onBf, v: !S.cards[onBf[0]].tapped });
  else if (k === "x" && onBf.length) groupKey(onBf, e.shiftKey);
  else if (k === "f" && onBf.length) act({ type: "face", cid: onBf[0] });
  else if (k === "r" && onBf.some((id) => S.cards[id].img2))
    onBf
      .filter((id) => S.cards[id].img2)
      .forEach((id) => act({ type: "transform", cid: id }));
  else if ((k === "+" || k === "=") && onBf.length)
    onBf.forEach((id) => act({ type: "counter", cid: id, k: "+1/+1", d: 1 }));
  else if (k === "-" && onBf.length)
    onBf.forEach((id) => act({ type: "counter", cid: id, k: "-1/-1", d: 1 }));
  else if (ids.length && "gehb".indexOf(k) >= 0 && k.length === 1) {
    const zone = { g: "graveyard", e: "exile", h: "hand", b: "library" }[k],
      go = ids.filter(
        (id) => S.cards[id].zone !== zone && S.cards[id].zone !== "library",
      );
    if (go.length) {
      hidePreview();
      moveTo(go, zone, k === "b" ? "bottom" : undefined);
    }
  } else return;
  e.preventDefault();
});
function openHelp() {
  const rows = [
    ["Clic sur une carte du champ de bataille", "Engager / dégager"],
    ["Clic sur une carte en main", "La jouer"],
    [
      "Glisser-déposer",
      "Déplacer entre les zones, vers un adversaire pour donner le contrôle",
    ],
    [
      "Clic droit",
      "Menu de la carte, de la pile, du joueur ou du champ de bataille",
    ],
    [
      "Glisser sur le champ de bataille vide",
      "Sélection au lasso (Ctrl+clic : ajouter une carte)",
    ],
    ["Clic sur la bibliothèque", "Piocher"],
    ["D", "Piocher"],
    ["U", "Dégager tous mes permanents"],
    [
      "A",
      "Attaquer : choisir les joueurs, cliquer ses attaquants, puis ses bloqueurs",
    ],
    ["S", "Mélanger ma bibliothèque"],
    ["N", "Tour suivant"],
    ["T", "Engager la carte survolée / la sélection"],
    ["F", "Retourner face cachée"],
    ["R", "Transformer une carte double face"],
    [
      "X",
      "Grouper les cartes identiques (ex. des jetons), ou sortir une carte de son groupe",
    ],
    ["Maj + X", "Dégrouper tout le groupe"],
    [
      "Glisser un équipement / une aura sur une créature",
      "L'attacher (ou clic droit → Équiper)",
    ],
    [
      "Clic droit sur le champ de bataille",
      "Modifier mes créatures ou celles de la table : toutes, les jetons, ou les non-jetons",
    ],
    [
      "G · E · H · B",
      "Carte survolée vers cimetière · exil · main · dessous de bibliothèque",
    ],
    ["+ · −", "Marqueur +1/+1 · -1/-1 (ils s'annulent)"],
    ["P", "Pointer la carte survolée pour toute la table"],
    ["Z (maintenu)", "Loupe : grossit la partie de la carte sous la souris"],
    ["Ctrl + molette · − 100 % +", "Dézoomer / zoomer le plateau"],
    ["Maj + clic sur ± des PV", "±5"],
    ["Échap", "Fermer / désélectionner"],
  ];
  const pipeBox = h(
    "label",
    { class: "pipe" },
    h("input", {
      type: "checkbox",
      id: "pipe",
      onchange: (e) => {
        setPipe(e.target.checked);
        if (pipeOn) {
          pipeAt = Date.now();
          if (muted) toast("Les sons sont coupés (bouton 🔇).");
          else sfx("pipe");
        }
      },
    }),
    "🔩 Mode tuyau métallique : un grand « clang » à chaque action, pour toi seulement. Ça ne sert à rien.",
  );
  const curBox = h(
    "label",
    { class: "pipe" },
    h("input", {
      type: "checkbox",
      id: "showcur",
      onchange: (e) => setCursors(e.target.checked),
    }),
    "🖱️ Afficher les curseurs des autres joueurs",
  );
  const sounds = [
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
  ];
  openModal(
    "Aide et raccourcis",
    [
      h(
        "div",
        { class: "score", style: "grid-template-columns:auto 1fr" },
        rows.map((r) => [
          h("span", {}, r[0].length < 14 ? h("kbd", {}, r[0]) : r[0]),
          h("span", { style: "color:var(--mute)" }, r[1]),
        ]),
      ),
      h(
        "div",
        { class: "rowf" },
        h("h4", {}, "Écouter les sons"),
        sounds.map((x) =>
          h(
            "button",
            {
              class: "pill",
              onclick: () => {
                if (muted) toast("Les sons sont coupés (bouton 🔇).");
                else sfx(pipeOn ? "pipe" : x[0]);
              },
            },
            x[1],
          ),
        ),
      ),
      curBox,
      pipeBox,
    ],
    { small: true },
  );
  curBox.firstChild.checked = curShow;
  pipeBox.firstChild.checked = pipeOn;
}
