// Table de jeu, interface : combat (barre, clics, pastilles, flèches).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Combat ---------- */
// cbTarget : joueur visé par les prochains clics de l'attaquant ;
// cbPick : moitié d'un blocage en cours { blk } (ma créature) ou { att } (l'attaquant).
let cbTarget = null,
  cbPick = null,
  cbStep = null;
function startAttack() {
  const m = me();
  if (!m || m.out) return;
  if (S.combat) return toast("Un combat est déjà en cours.");
  const opps = S.order.filter((id) => id !== myId && !S.players[id].out);
  if (!opps.length) return toast("Personne à attaquer.");
  if (opps.length === 1)
    return act({ type: "combat", op: "start", defs: opps });
  const chosen = new Set();
  const go = h(
    "button",
    {
      class: "primary",
      id: "cbgo",
      disabled: true,
      onclick: () => {
        closeModal();
        act({
          type: "combat",
          op: "start",
          defs: opps.filter((id) => chosen.has(id)),
        });
      },
    },
    "Attaquer",
  );
  const pills = h(
    "div",
    { class: "cbpls" },
    opps.map((id) =>
      h(
        "button",
        {
          class: "pill",
          "data-def": id,
          style: "--pc:" + S.players[id].color,
          onclick: (e) => {
            if (chosen.has(id)) chosen.delete(id);
            else chosen.add(id);
            e.currentTarget.classList.toggle("on", chosen.has(id));
            go.disabled = !chosen.size;
          },
        },
        S.players[id].name,
      ),
    ),
    h(
      "button",
      {
        class: "pill",
        onclick: () => {
          opps.forEach((id) => chosen.add(id));
          $$(".cbpls [data-def]").forEach((b) => b.classList.add("on"));
          go.disabled = false;
        },
      },
      "Tout le monde",
    ),
  );
  openModal(
    "Qui attaques-tu ?",
    h("div", { class: "cbask" }, pills, h("div", { class: "row" }, go)),
    { small: true },
  );
}
// Clic sur une carte du champ de bataille pendant un combat : vrai si le clic est pris.
function combatClick(d) {
  const k = S.combat,
    c = d.c;
  if (!k || !c || c.zone !== "battlefield" || d.pile) return false;
  if (k.step === "attack" && k.by === myId && d.mine) {
    if (!Core.isCreature(c)) return false;
    const to = k.defs.indexOf(cbTarget) >= 0 ? cbTarget : k.defs[0],
      ids = (sel.has(c.id) && sel.size > 1 ? Array.from(sel) : [c.id]).filter(
        (id) => Core.isCreature(S.cards[id]),
      );
    if (k.att[c.id] === to)
      act({ type: "combat", op: "att", cids: ids, to: null });
    else if (c.tapped) toast("Une créature engagée ne peut pas attaquer.");
    else act({ type: "combat", op: "att", cids: ids, to: to });
    return true;
  }
  if (k.step === "block" && k.defs.indexOf(myId) >= 0) {
    const mineAtt = Object.keys(k.att).filter((id) => k.att[id] === myId);
    if (d.mine && Core.isCreature(c)) {
      if (k.blk[c.id]) {
        act({ type: "combat", op: "blk", cids: [c.id], on: null });
        cbPick = null;
      } else if (c.tapped) toast("Une créature engagée ne peut pas bloquer.");
      else if (!mineAtt.length) toast("Aucune créature ne t'attaque.");
      else if (cbPick && cbPick.att) {
        act({ type: "combat", op: "blk", cids: [c.id], on: cbPick.att });
        cbPick = null;
      } else if (mineAtt.length === 1) {
        act({ type: "combat", op: "blk", cids: [c.id], on: mineAtt[0] });
        cbPick = null;
      } else {
        cbPick = cbPick && cbPick.blk === c.id ? null : { blk: c.id };
        render();
      }
      return true;
    }
    if (k.att[c.id] === myId) {
      if (cbPick && cbPick.blk) {
        act({
          type: "combat",
          op: "blk",
          cids: [cbPick.blk],
          on: c.id,
        });
        cbPick = null;
      } else {
        cbPick = cbPick && cbPick.att === c.id ? null : { att: c.id };
        render();
      }
      return true;
    }
    return false;
  }
  return false;
}
// carte affichée pour id : la dernière de son groupe
function cbLead(id) {
  const x = S.cards[id];
  return x ? Core.grpLead(S, x).id : id;
}
// Classes et pastille d'une carte du champ de bataille engagée dans le combat.
function combatMark(c, e) {
  const k = S.combat;
  if (!k) return;
  const pk = cbPick && (cbPick.blk === c.id || cbPick.att === c.id);
  if (pk) e.classList.add("cbpick");
  // les attaquants sont numérotés (un groupe compte pour un) : le bloqueur porte le
  // numéro de celui qu'il bloque
  const units = [];
  Object.keys(k.att).forEach((id) => {
    const l = cbLead(id);
    if (units.indexOf(l) < 0) units.push(l);
  });
  const num = (id) => units.indexOf(cbLead(id)) + 1;
  const to = k.att[c.id];
  if (to) {
    const mem = Core.grpMembers(S, c).map((x) => x.id),
      nb = Object.keys(k.blk).filter((b) => mem.indexOf(k.blk[b]) >= 0).length;
    e.classList.add("atk");
    e.style.setProperty("--ac", (S.players[to] || {}).color || "#d43348");
    e.append(
      h(
        "div",
        {
          class: "cbtag atk",
          style: "--pc:" + (S.players[to] || {}).color,
        },
        ico("swords"),
        h("b", {}, num(c.id)),
        h("span", {}, pname(to)),
        nb ? ico("shield") : null,
      ),
    );
    return;
  }
  const on = k.blk[c.id];
  if (on && S.cards[on]) {
    e.classList.add("blk");
    e.append(
      h(
        "div",
        {
          class: "cbtag blk",
          title: "Bloque " + Core.faceName(S.cards[on]),
        },
        ico("shield"),
        h("b", {}, num(on)),
      ),
    );
    return;
  }
  // créatures qui peuvent encore être choisies : léger contour
  if (
    c.ctrl === myId &&
    !c.tapped &&
    Core.isCreature(c) &&
    ((k.step === "attack" && k.by === myId) ||
      (k.step === "block" && k.defs.indexOf(myId) >= 0))
  )
    e.classList.add("cbcan");
}
// pastille « −X » à côté des PV d'un joueur attaqué : ce qu'il perd s'il ne bloque rien
function threatEl(p) {
  const th = Core.combatThreat(S, p.id);
  if (!th || !th.all) return null;
  return h(
    "span",
    {
      class: "lthreat" + (th.lethal ? " lethal" : ""),
      title:
        "Attaqué : " +
        Core.pl(th.all, "blessure") +
        " sans blocage (" +
        p.life +
        " → " +
        (p.life - th.all) +
        " PV)" +
        (th.now !== th.all
          ? ", " + th.now + " avec les blocages choisis"
          : "") +
        (th.lethal ? " · mortel" : ""),
    },
    (th.lethal ? "☠ " : "") + "−" + th.all,
  );
}
// détail pour le défenseur, dans la barre de combat
function threatTxt(pid) {
  const th = Core.combatThreat(S, pid),
    p = S.players[pid];
  if (!th || !th.all) return null;
  const nc = Object.keys(th.cmd)
    .map(
      (id) =>
        ((p.cmd || {})[id] || 0) +
        th.cmd[id] +
        "/" +
        Core.CMD_LETHAL +
        " de " +
        Core.cardName(S.cards[id]),
    )
    .join(", ");
  return h(
    "span",
    { class: "cbthreat" + (th.lethal ? " lethal" : "") },
    "Sans blocage : −" +
      th.all +
      " PV (" +
      p.life +
      " → " +
      (p.life - th.all) +
      ")" +
      (th.now !== th.all ? " · avec tes blocages : −" + th.now : "") +
      (nc ? " · commandant " + nc : "") +
      (th.lethal ? " · ☠ mortel" : ""),
  );
}
function combatBar() {
  const k = S.combat;
  if (!k) {
    cbPick = null;
    return null;
  }
  const cs = Core.combatants(S),
    iAtt = k.by === myId,
    iDef = k.defs.indexOf(myId) >= 0,
    mine = iAtt || iDef,
    rdy = !!k.ready[myId],
    att = Object.keys(k.att);
  const STEP = {
    attack: "1 · Attaquants",
    block: "2 · Bloqueurs",
    damage: "3 · Blessures",
  };
  let hint = "",
    extra = null,
    okLabel = "Prêt",
    pend = false;
  if (k.step === "attack") {
    if (iAtt) {
      hint = att.length
        ? Core.pl(att.length, "créature") +
          " · clique pour en ajouter ou en retirer"
        : "Clique sur tes créatures qui attaquent";
      okLabel = "Valider l'attaque";
      const to = k.defs.indexOf(cbTarget) >= 0 ? cbTarget : k.defs[0];
      const free = me()
        ? me()
            .zones.battlefield.map((id) => S.cards[id])
            .filter((c) => c && !c.tapped && Core.isCreature(c) && !k.att[c.id])
        : [];
      extra = h(
        "span",
        { class: "cbx" },
        k.defs.length > 1
          ? k.defs.map((id) =>
              h(
                "button",
                {
                  class: "pill" + (id === to ? " on" : ""),
                  "data-cbto": id,
                  style: "--pc:" + S.players[id].color,
                  title: "Les prochains clics attaquent " + pname(id),
                  onclick: () => {
                    cbTarget = id;
                    render();
                  },
                },
                "→ " +
                  pname(id) +
                  " (" +
                  att.filter((a) => k.att[a] === id).length +
                  ")",
              ),
            )
          : null,
        free.length
          ? h(
              "button",
              {
                id: "cball",
                title: "Toutes tes créatures dégagées attaquent " + pname(to),
                onclick: () =>
                  act({
                    type: "combat",
                    op: "att",
                    cids: free.map((c) => c.id),
                    to: to,
                  }),
              },
              "Toutes",
            )
          : null,
      );
    } else
      hint =
        pname(k.by) +
        " choisit ses attaquants" +
        (att.length ? " (" + att.length + ")" : "") +
        "…";
  } else if (k.step === "block") {
    if (iDef) {
      const mineAtt = att.filter((id) => k.att[id] === myId);
      hint = !mineAtt.length
        ? "Personne ne t'attaque"
        : cbPick && cbPick.blk
          ? "Clique sur l'attaquant que " +
            Core.faceName(S.cards[cbPick.blk]) +
            " bloque"
          : cbPick && cbPick.att
            ? "Clique sur ta créature qui bloque " +
              Core.faceName(S.cards[cbPick.att])
            : mineAtt.length === 1
              ? "Clique sur tes créatures qui bloquent"
              : "Clique sur ta créature, puis sur l'attaquant qu'elle bloque";
      okLabel = "Valider les blocages";
    } else
      hint =
        plist(k.defs) +
        " " +
        (k.defs.length > 1 ? "choisissent" : "choisit") +
        " leurs bloqueurs…";
  } else {
    const dmg = Core.combatDamage(S),
      ids = Object.keys(dmg).filter((id) => dmg[id].n);
    hint = ids.length
      ? "Non bloqués : " +
        ids
          .map((id) => {
            const nc = Object.values(dmg[id].cmd).reduce((a, b) => a + b, 0);
            return (
              pname(id) +
              " " +
              dmg[id].n +
              (nc ? " (dont " + nc + " de commandant)" : "")
            );
          })
          .join(", ")
      : "Aucune blessure aux joueurs";
    if (k.dealt) hint += " · infligées";
    // étape des blessures : l'attaquant résout tout d'un seul bouton (#cbok plus bas)
    pend = !!ids.length && !k.dealt;
    okLabel = pend
      ? "Infliger les blessures et terminer"
      : "Terminer le combat";
    if (!iAtt) hint += " · " + pname(k.by) + " termine le combat";
    else if (pend)
      extra = h(
        "button",
        {
          id: "cbnodmg",
          class: "mini",
          title:
            "Termine le combat sans retirer de PV (blessures déjà comptées à la main, par exemple)",
          onclick: () => act({ type: "combat", op: "finish", nodmg: true }),
        },
        "sans blessures",
      );
  }
  const dmgStep = k.step === "damage";
  return h(
    "div",
    { id: "combatbar", class: "cbar" },
    h(
      "span",
      { class: "cbt" },
      ico("swords"),
      h("b", {}, pname(k.by) + " → " + plist(k.defs)),
      h("small", {}, STEP[k.step]),
    ),
    h("span", { class: "cbh" }, hint),
    iDef && k.step !== "damage" ? threatTxt(myId) : null,
    extra,
    dmgStep
      ? null
      : h(
          "span",
          { class: "cbr" },
          cs.map((id) =>
            h(
              "span",
              {
                class: "cbready" + (k.ready[id] ? " on" : ""),
                style: "--pc:" + S.players[id].color,
                title: k.ready[id] ? "Prêt" : "En attente",
              },
              (k.ready[id] ? "✓ " : "○ ") + pname(id),
            ),
          ),
        ),
    dmgStep && iAtt
      ? h(
          "button",
          {
            id: "cbok",
            class: "primary",
            title: pend
              ? "Retire les PV des joueurs (et ajoute les blessures de commandant), puis termine le combat. Initiative, piétinement, lien de vie… restent à gérer à la main."
              : "Termine le combat",
            onclick: () => act({ type: "combat", op: "finish" }),
          },
          okLabel,
        )
      : mine && !dmgStep
        ? h(
            "button",
            {
              id: "cbok",
              class: rdy ? "on" : "primary",
              title: rdy
                ? "Clique pour reprendre la main"
                : "Passe à l'étape suivante quand tout le monde est prêt",
              onclick: () => act({ type: "combat", op: "ready", v: !rdy }),
            },
            rdy ? "Prêt ✓" : okLabel,
          )
        : null,
    iAtt && !k.dealt && !dmgStep
      ? h(
          "button",
          {
            id: "cbcancel",
            title: "Annule l'attaque et dégage les créatures engagées par elle",
            onclick: () => act({ type: "combat", op: "cancel" }),
          },
          "Annuler l'attaque",
        )
      : null,
  );
}
// Flèches du combat : attaquant → joueur attaqué (couleur du joueur), bloqueur → attaquant.
// Calque SVG fixe, recalculé à chaque image tant que dure le combat (cartes déplacées,
// animations, zoom) ; le DOM n'est réécrit que si le tracé change.
let arrowRaf = 0,
  arrowSig = "";
function arrowLoop() {
  if (!S.combat || $("#app").hidden) {
    arrowRaf = 0;
    arrowSig = "";
    const o = $("#cbarrows");
    if (o) o.remove();
    return;
  }
  drawArrows();
  arrowRaf = requestAnimationFrame(arrowLoop);
}
function arrowPath(a, b0, bend) {
  const dx = b0.x - a.x,
    dy0 = b0.y - a.y;
  // la pointe s'arrête au bord de la cible (sans cacher les PV ni la carte)
  const cx0 = (a.x + b0.x) / 2 - dy0 * bend,
    cy0 = (a.y + b0.y) / 2 + dx * bend,
    vx = b0.x - cx0,
    vy = b0.y - cy0,
    vl = Math.hypot(vx, vy) || 1,
    edge = Math.min(
      (b0.w || 0) / 2 / (Math.abs(vx / vl) || 1e-6),
      (b0.h || 0) / 2 / (Math.abs(vy / vl) || 1e-6),
    ),
    b = {
      x: b0.x - (vx / vl) * (edge + 3),
      y: b0.y - (vy / vl) * (edge + 3),
    };
  return arrowPath0(a, b, bend);
}
function arrowPath0(a, b, bend) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = Math.hypot(dx, dy) || 1;
  // point de contrôle décalé sur le côté : courbe douce, flèches parallèles distinctes
  const cx = (a.x + b.x) / 2 - (dy / len) * len * bend,
    cy = (a.y + b.y) / 2 + (dx / len) * len * bend;
  const tx = b.x - cx,
    ty = b.y - cy,
    tl = Math.hypot(tx, ty) || 1,
    ux = tx / tl,
    uy = ty / tl,
    s = 13;
  const head = [
    [b.x, b.y],
    [b.x - ux * s - uy * s * 0.55, b.y - uy * s + ux * s * 0.55],
    [b.x - ux * s + uy * s * 0.55, b.y - uy * s - ux * s * 0.55],
  ]
    .map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1))
    .join(" ");
  // la ligne s'arrête à la base de la pointe
  const ex = b.x - ux * s * 0.8,
    ey = b.y - uy * s * 0.8;
  return {
    d:
      "M" +
      a.x.toFixed(1) +
      " " +
      a.y.toFixed(1) +
      " Q" +
      cx.toFixed(1) +
      " " +
      cy.toFixed(1) +
      " " +
      ex.toFixed(1) +
      " " +
      ey.toFixed(1),
    head: head,
  };
}
function drawArrows() {
  const k = S.combat,
    NS = "http://www.w3.org/2000/svg";
  const center = (el) => {
    const r = el.getBoundingClientRect();
    return r.width || r.height
      ? {
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          w: r.width,
          h: r.height,
        }
      : null;
  };
  const target = (pid) => {
    const e =
      $('.bhead[data-head="' + pid + '"] .grp.life') ||
      $('.bhead[data-head="' + pid + '"]');
    return e && center(e);
  };
  // un attaquant non bloqué vise le joueur ; bloqué, sa flèche va vers son ou ses bloqueurs
  // une carte groupée part de la carte affichée du groupe, et une seule flèche par trajet
  const list = [],
    seen = {};
  Object.keys(k.att).forEach((id, i) => {
    const el = $('.bf .card[data-cid="' + cbLead(id) + '"]'),
      a = el && center(el),
      color = (S.players[k.att[id]] || {}).color || "#d43348",
      blockers = Object.keys(k.blk)
        .filter((b) => k.blk[b] === id)
        .map(cbLead)
        .filter((b) => {
          const key = cbLead(id) + ">" + b;
          if (seen[key]) return false;
          return (seen[key] = true);
        });
    if (!a) return;
    // bloqué mais son bloqueur est parti : il reste bloqué, sans flèche
    if (!blockers.length && (k.was || []).indexOf(id) >= 0) return;
    if (!Object.keys(k.blk).some((b) => k.blk[b] === id)) {
      const key = cbLead(id) + ">" + k.att[id];
      if (seen[key]) return;
      seen[key] = true;
      const b = target(k.att[id]);
      if (b)
        list.push({
          cls: "a",
          color: color,
          a: a,
          b: b,
          bend: 0.12 + (i % 3) * 0.05,
        });
      return;
    }
    blockers.forEach((bid, j) => {
      const be = $('.bf .card[data-cid="' + bid + '"]'),
        b = be && center(be);
      if (b)
        list.push({
          cls: "a blk",
          color: color,
          a: a,
          b: b,
          bend: 0.1 + j * 0.08,
        });
    });
  });
  const paths = list.map((l) => Object.assign(arrowPath(l.a, l.b, l.bend), l));
  const sig = paths.map((p) => p.cls + p.color + p.d).join("|");
  if (sig === arrowSig && $("#cbarrows")) return;
  arrowSig = sig;
  let svg = $("#cbarrows");
  if (!svg) {
    svg = document.createElementNS(NS, "svg");
    svg.setAttribute("id", "cbarrows");
    svg.setAttribute("aria-hidden", "true");
    document.body.append(svg);
  }
  svg.replaceChildren();
  paths.forEach((p) => {
    const g = document.createElementNS(NS, "g"),
      path = document.createElementNS(NS, "path"),
      head = document.createElementNS(NS, "polygon");
    g.setAttribute("class", "arw " + p.cls);
    g.setAttribute("style", "--ac:" + p.color);
    path.setAttribute("d", p.d);
    head.setAttribute("points", p.head);
    g.append(path, head);
    svg.append(g);
  });
}
