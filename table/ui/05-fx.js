// Table de jeu, interface : effets déclenchés par une action (fx), annonces, lancers.
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Effets : sons et animations déclenchés par une action ---------- */
// Easter egg « tuyau métallique » (case dans l'aide) : un clang par action, une seule fois par rafale.
let pipeOn = store("cmdtable-pipe") === true,
  pipeAt = 0;
function setPipe(on) {
  pipeOn = !!on;
  store("cmdtable-pipe", pipeOn || null);
}
/* Début de tour automatique : quand mon tour commence par « tour suivant », je dégage
   mes permanents (#bauto, activé par défaut) et je pioche (#bautodraw, désactivé par
   défaut : il peut se passer des choses pendant l'entretien). Pas pour un tour donné à
   la main (« C'est mon tour » corrige souvent un oubli), ni pendant le choix de la main
   de départ. Différé : chez l'hôte, ces actions partiraient sinon avant celle du tour. */
let autoTurn = store("cmdtable-auto") !== false,
  autoDraw = store("cmdtable-autodraw") === true;
function setAuto(on) {
  autoTurn = !!on;
  store("cmdtable-auto", autoTurn);
}
function setAutoDraw(on) {
  autoDraw = !!on;
  store("cmdtable-autodraw", autoDraw);
}
function turnStart(a) {
  const m = me();
  if (
    !(autoTurn || autoDraw) ||
    a.pid ||
    a.first ||
    !m ||
    m.out ||
    m.kept === false
  )
    return;
  if (S.turn !== myId) return;
  setTimeout(() => {
    if (S.turn !== myId || !me()) return;
    if (
      autoTurn &&
      me().zones.battlefield.some((id) => (S.cards[id] || {}).tapped)
    )
      act({ type: "untapAll", pid: myId });
    if (autoDraw) act({ type: "draw", pid: myId, n: 1 });
  }, 0);
}
function fx(a) {
  const st0 = cbStep;
  cbStep = S.combat ? S.combat.step : null;
  if (pipeOn && a.type !== "online" && Date.now() - pipeAt > 250) {
    pipeAt = Date.now();
    sfx("pipe");
  }
  switch (a.type) {
    case "draw":
      sfx("draw");
      break;
    case "move":
    case "moveMany":
    case "token":
    case "mill":
      sfx("place");
      break;
    case "zoneAll":
      if (a.order) fxq.shuf.add(a.pid);
      sfx(a.order ? "shuffle" : "place");
      break;
    case "tap":
    case "untapAll":
      sfx("tap");
      break;
    case "keep":
      sfx("place");
      if (
        S.first &&
        S.first.ts === (a.ts || 0) &&
        S.first.by === (a.by || null)
      )
        showDraw(S.first);
      break;
    case "shuffle":
    case "mulligan":
    case "reset":
      fxq.shuf.add(a.pid);
      sfx("shuffle");
      break;
    case "join":
      sfx("shuffle");
      break;
    case "newGame":
      S.order.forEach((id) => fxq.shuf.add(id));
      sfx("shuffle");
      banner("Nouvelle partie");
      break;
    case "life":
      fxq.pop.add(a.pid);
      sfx(a.d < 0 ? "down" : "up");
      break;
    case "cmd":
      fxq.pop.add(a.pid);
      sfx(a.d > 0 ? "down" : "up");
      break;
    case "poison":
    case "pctr":
    case "counter":
    case "pt":
    case "fixpt":
    case "animate":
    case "tax":
      sfx("tick");
      break;
    case "turn":
      sfx(S.turn && S.turn === myId ? "myturn" : "turn");
      if (S.turn)
        banner(S.turn === myId ? "À toi de jouer" : "Tour de " + pname(S.turn));
      turnStart(a);
      break;
    case "concede":
      // victoire en mode Étoile : ce forfait élimine le second ennemi d'un joueur
      sfx(S.over && S.over.star && S.over.ts === a.ts ? "end" : "tick");
      break;
    case "reveal":
      sfx("flip");
      showReveal(a);
      break;
    case "ping":
      fxq.ping.set(a.cid, Date.now() + 2100);
      sfx("ping");
      break;
    case "face":
    case "transform":
      sfx("flip");
      break;
    case "discover":
      sfx("flip");
      showReveal({
        by: a.by,
        cids: a.ids,
        what: "en découvrant " + (a.n | 0),
      });
      break;
    case "attach":
    case "crew":
    case "station":
    case "base":
      sfx("tick");
      break;
    case "note":
      if (a.dice) sfx("dice");
      if (a.roll) showRoll(a);
      break;
    case "chat":
      if (a.by !== myId) sfx("tick");
      break;
    case "hurry":
      if (a.to === myId) showHurry(a);
      else if (a.by !== myId) sfx("tick");
      break;
    case "endGame":
      sfx("end");
      break;
    case "star":
      banner(S.star ? "Mode Étoile" : "Mode Étoile désactivé");
      break;
    case "combat": {
      const k = S.combat;
      if (a.op === "finish" && !a.nodmg && st0 === "damage") sfx("down");
      if (a.op === "dmg") sfx("down");
      else if (cbStep !== st0) {
        sfx(cbStep ? "turn" : "tick");
        if (cbStep === "attack")
          banner(
            k.defs.indexOf(myId) >= 0
              ? pname(k.by) + " t'attaque !"
              : pname(k.by) + " attaque",
          );
        else if (cbStep === "block") banner("Déclaration des bloqueurs");
        else if (cbStep === "damage") banner("Blessures de combat");
        else banner(a.op === "cancel" ? "Attaque annulée" : "Fin du combat");
      } else sfx("tick");
      break;
    }
  }
}
function banner(text) {
  const b = $("#banner");
  b.textContent = text;
  b.classList.remove("on");
  void b.offsetWidth;
  b.classList.add("on");
}
/* Tirage au sort du premier joueur : les noms défilent puis s'arrêtent sur l'élu. */
let drawT = [];
function showDraw(f) {
  const o = $("#drawfx"),
    live = S.order.filter((id) => !S.players[id].out),
    name = h("div", { class: "dname" }),
    res = h("div", { class: "dres" });
  drawT.forEach(clearTimeout);
  drawT = [];
  o.replaceChildren(
    h("div", { class: "dtitle" }, "🎲 Tirage au sort"),
    name,
    res,
  );
  o.className = "on";
  const show = (id) => {
    name.textContent = pname(id);
    name.style.color = (S.players[id] || {}).color || "";
  };
  // ~14 noms qui ralentissent, le dernier est l'élu
  const steps = 14,
    start = live.indexOf(f.pid) - steps + live.length * 20;
  let t = 0;
  for (let i = 0; i <= steps; i++) {
    t += 40 + i * i * 2.2;
    const id = live[(start + i) % live.length] || f.pid;
    drawT.push(
      setTimeout(() => {
        show(i === steps ? f.pid : id);
        if (i < steps) sfx("tick");
      }, t),
    );
  }
  drawT.push(
    setTimeout(() => {
      o.classList.add("done");
      res.textContent =
        f.pid === myId ? "Tu commences !" : pname(f.pid) + " commence !";
      sfx(f.pid === myId ? "myturn" : "turn");
    }, t + 60),
    setTimeout(() => (o.className = ""), t + 3200),
  );
}
/* Lancer de dé ou pile ou face : montré à toute la table, lanceur compris. Les
         valeurs défilent puis s'arrêtent sur le résultat porté par l'action. */
let rollT = [];
function showRoll(a) {
  const r = a.roll || {};
  if (r.first) {
    if (S.players[r.first]) showDraw({ pid: r.first });
    return;
  }
  const o = $("#rollfx"),
    coin = !!r.coin,
    n = Math.max(2, r.n | 0 || 6),
    face = (v) => (coin ? (v === "pile" ? "Pile" : "Face") : String(v)),
    val = h("div", { class: "rval" + (coin ? " coin" : "") }),
    res = h("div", { class: "dres" });
  rollT.forEach(clearTimeout);
  rollT = [];
  o.replaceChildren(
    h(
      "div",
      { class: "dtitle" },
      (coin ? "🪙 " : "🎲 ") +
        (a.by === myId ? "Tu lances " : pname(a.by) + " lance ") +
        (r.label || "un dé"),
    ),
    val,
    res,
  );
  o.className = "on";
  let t = 0;
  for (let i = 0; i < 10; i++) {
    t += 45 + i * i * 3;
    const k = i;
    rollT.push(
      setTimeout(() => {
        val.textContent = coin
          ? face(k % 2 ? "pile" : "face")
          : String(1 + rnd(n));
      }, t),
    );
  }
  rollT.push(
    setTimeout(() => {
      val.textContent = face(r.v);
      o.classList.add("done");
      const crit = !coin && n === 20 && (r.v === 20 || r.v === 1);
      o.classList.toggle("crit", crit && r.v === 20);
      o.classList.toggle("fumble", crit && r.v === 1);
      res.textContent = crit
        ? r.v === 20
          ? "Critique !"
          : "Échec critique…"
        : coin
          ? ""
          : "sur " + n;
    }, t + 60),
    setTimeout(() => (o.className = ""), t + 3000),
  );
}
/* Un joueur me presse : bruit désagréable, table qui tremble et son petit mot. */
function showHurry(a) {
  const o = $("#hurryfx");
  o.replaceChildren(
    h("div", { class: "dtitle" }, "⏳ " + pname(a.by) + " s'impatiente"),
    h(
      "div",
      { class: "hmsg" },
      "« " + Core.HURRY[(a.i >>> 0) % Core.HURRY.length] + " »",
    ),
  );
  o.className = "";
  void o.offsetWidth;
  o.className = "on";
  document.body.classList.remove("shake");
  void document.body.offsetWidth;
  document.body.classList.add("shake");
  sfx("hurry");
  clearTimeout(showHurry.t);
  showHurry.t = setTimeout(() => {
    o.className = "";
    document.body.classList.remove("shake");
  }, 4000);
}
// presser un adversaire : au plus une fois toutes les HURRY_MS par joueur visé
const HURRY_MS = 10000,
  hurried = {};
function hurry(pid) {
  if (!me() || pid === myId || !S.players[pid]) return;
  const now = Date.now();
  if (now - (hurried[pid] || 0) < HURRY_MS)
    return toast("Patience… toi aussi, tu peux attendre un peu.");
  hurried[pid] = now;
  act({ type: "hurry", to: pid, i: rnd(Core.HURRY.length) });
  toast("Message envoyé à " + pname(pid) + ".");
}
// cartes révélées : montrées à tout le monde, y compris à celui qui les révèle
function showReveal(a) {
  const cs = (a.cids || []).map((id) => S.cards[id]).filter(Boolean);
  if (!cs.length) return;
  // son auteur les a déjà dans la fenêtre de cartes (revealTop)
  if (a.look && a.by === myId) return;
  const r = $("#reveal");
  r.replaceChildren(
    h(
      "div",
      {},
      h(
        "h2",
        {},
        a.by === myId
          ? "Tu révèles" +
              (a.what
                ? " " +
                  a.what
                    .replace(/\bsa\b/g, "ta")
                    .replace(/\bson\b/g, "ton")
                    .replace(/\bses\b/g, "tes")
                : "")
          : pname(a.by) + " révèle" + (a.what ? " " + a.what : ""),
      ),
      h(
        "div",
        { class: "grid" },
        cs
          .slice(0, 12)
          .map((c) =>
            h(
              "div",
              { class: "cell" },
              cardEl(c, { peek: true, face: true }),
              h("small", {}, Core.cardName(c)),
            ),
          ),
      ),
      cs.length > 12
        ? h(
            "small",
            { class: "more" },
            "+ " +
              Core.pl(cs.length - 12, "autre carte", "autres cartes") +
              " (voir le journal)",
          )
        : null,
    ),
  );
  r.style.display = "grid";
  clearTimeout(showReveal.t);
  showReveal.t = setTimeout(() => {
    r.style.display = "none";
  }, 7000);
}
