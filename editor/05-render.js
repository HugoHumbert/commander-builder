// Éditeur de decks : rendu de la liste (render, lignes, groupes, updateStats).
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= rendu ================= */
function renderMana(mc) {
  if (!mc) return '<span class="none">—</span>';
  const s = [...mc.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  if (!s.length) return '<span class="none">—</span>';
  return s
    .map((x) => `<img src="${SVG(x)}" alt="{${x}}" loading="lazy">`)
    .join("");
}
function displayName(it) {
  const c = cardOf(it.name);
  if (lang === "fr") {
    const k = normName(it.name);
    const fd = frData[k];
    if (fd && fd.name) return fd.name;
    if (frHint[k]) return frHint[k];
  }
  return c ? c.name : it.name;
}
function groupsFor(cards) {
  const g = {};
  for (const it of cards) {
    const c = cardOf(it.name);
    let key;
    const hasGrp = it.group && it.group.trim();
    if (groupBy === "custom")
      key = hasGrp
        ? "g:" + it.group.trim()
        : it.cmd
          ? "Commander"
          : it.comp
            ? "Companion"
            : "__none";
    else if (it.cmd) key = "Commander";
    else if (it.comp) key = "Companion";
    else if (!c) key = "__load";
    else if (groupBy === "type") key = primType(c);
    else if (groupBy === "cmc")
      key = typeOf(c).includes("Land")
        ? "__lands"
        : hasX(c)
          ? "__X"
          : "__c" + (c.cmc != null ? c.cmc : 0);
    else if (groupBy === "color") key = colorCat(c);
    else key = it.group && it.group.trim() ? "g:" + it.group.trim() : "__none";
    (g[key] = g[key] || []).push(it);
  }
  let keys = Object.keys(g);
  function rank(k) {
    if (k === "Commander") return -1000;
    if (k === "Companion") return -999;
    if (groupBy === "type") {
      const o = [
        "Creature",
        "Planeswalker",
        "Instant",
        "Sorcery",
        "Artifact",
        "Enchantment",
        "Battle",
        "Land",
        "Other",
      ];
      return o.indexOf(k);
    }
    if (groupBy === "color") {
      const o = [
        "White",
        "Blue",
        "Black",
        "Red",
        "Green",
        "Multicolor",
        "Colorless",
        "Lands",
      ];
      return o.indexOf(k);
    }
    if (groupBy === "cmc") {
      if (k === "__lands") return 999;
      if (k === "__X") return 900;
      if (k.startsWith("__c")) return +k.slice(3);
      return 500;
    }
    if (groupBy === "custom") {
      if (k === "__none") return 9999;
      if (k.startsWith("g:")) {
        const gi = active().groups.indexOf(k.slice(2));
        return gi < 0 ? 5000 : gi;
      }
    }
    return 0;
  }
  keys.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  for (const k of keys)
    g[k].sort((a, b) => {
      const ca = cardOf(a.name) ? cardOf(a.name).cmc || 0 : 0,
        cb = cardOf(b.name) ? cardOf(b.name).cmc || 0 : 0;
      return ca - cb || displayName(a).localeCompare(displayName(b));
    });
  const label = (k) => {
    if (k === "Commander") return t("Commander");
    if (k === "Companion") return t("Companion");
    if (k === "__load") return t("loading");
    if (k === "__lands" || k === "Lands") return t("Lands");
    if (k === "__X") return t("costX");
    if (k.startsWith("__c")) return t("cost") + " " + k.slice(3);
    if (k === "__none") return t("noGroup");
    if (k.startsWith("g:")) return k.slice(2);
    return t(k) || k;
  };
  return keys.map((k) => [k, label(k), g[k]]);
}
function matchFilter(it) {
  if (!filterQ) return true;
  const q = filterQ.toLowerCase();
  return (
    it.name.toLowerCase().includes(q) ||
    (it.variant || "").toLowerCase().includes(q) ||
    displayName(it).toLowerCase().includes(q)
  );
}
function render() {
  renderDeckSel();
  applyStaticI18n();
  $("#customBar").style.display = groupBy === "custom" ? "flex" : "none";
  layout();
  const d = active();
  const list = $("#list");
  list.innerHTML = "";
  const shown = d.cards.filter(matchFilter);
  if (!d.cards.length) {
    list.innerHTML = `<div class="empty-state"><div class="big">${esc(t("emptyBig"))}</div>${esc(t("emptyHint"))}</div>`;
    updateStats();
    return;
  }
  const groups = groupsFor(shown);
  lastKeys = groups.map((g) => g[0]);
  for (const [key, gl, items] of groups) {
    const n = items.reduce((s, i) => s + i.qty, 0);
    if (!items.length) continue;
    const sec = document.createElement("section");
    sec.className = "group";
    const isC = key === "Commander";
    const isCol = collapsed.has(key);
    sec.innerHTML = `<div class="ghead ${isC ? "cmd" : ""}"><span class="chev">${isCol ? "▸" : "▾"}</span><span class="gname ${isC ? "cmd" : ""}">${esc(gl)}</span><span class="gcount">${n}</span></div>`;
    sec._items = items; // pour recalculer le compteur sans tout redessiner
    sec.querySelector(".ghead").onclick = () => {
      if (collapsed.has(key)) collapsed.delete(key);
      else collapsed.add(key);
      render();
    };
    if (groupBy === "custom" && (key.startsWith("g:") || key === "__none")) {
      const gname = key === "__none" ? "" : key.slice(2);
      sec.addEventListener("dragover", (e) => {
        if (dragItem) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          sec.classList.add("dropok");
        }
      });
      sec.addEventListener("dragleave", (e) => {
        if (!sec.contains(e.relatedTarget)) sec.classList.remove("dropok");
      });
      sec.addEventListener("drop", (e) => {
        if (!dragItem) return;
        e.preventDefault();
        dragItem.group = gname;
        dragItem = null;
        render();
        saveAll();
      });
    }
    if (!isCol) for (const it of items) sec.appendChild(rowEl(it));
    list.appendChild(sec);
  }
  updateStats();
}
function rowEl(it) {
  const c = cardOf(it.name);
  const pc = printOf(it),
    image = pc ? enImg(pc) : "";
  const r = document.createElement("div");
  r.className = "row";
  const dfc =
    c && c.card_faces && !c.image_uris ? ' <span class="dfc">◧</span>' : "";
  const ident = commanderIdentity();
  const off =
    c &&
    active().cards.some((x) => x.cmd) &&
    (c.color_identity || []).some((x) => !ident.has(x));
  let groupSel = "";
  if (groupBy === "custom") {
    const opts = [`<option value="">${esc(t("noneOpt"))}</option>`]
      .concat(
        (active().groups || []).map(
          (g) =>
            `<option ${it.group === g ? "selected" : ""} value="${escAttr(g)}">${esc(g)}</option>`,
        ),
      )
      .join("");
    groupSel = `<select class="grpsel" title="${esc(t("gCustom"))}">${opts}</select>`;
  }
  r.innerHTML = `<span class="qty"><button>−</button><span class="n">${it.qty}</span><button>+</button></span>
    <span class="mana">${c ? renderMana(manaOf(c)) : ""}</span>
    <span class="cname"><button class="crown ${it.cmd ? "on" : ""}" title="${esc(t("markCmd"))}">♛</button>${it.comp || isCompanion(c) ? `<button class="crown comp ${it.comp ? "on" : ""}" title="${esc(t("markComp"))}">◈</button>` : ""}<span class="nm ${off ? "bad" : ""} ${frPending(it.name) ? "tr" : ""}" data-has="${image ? 1 : 0}" data-k="${escAttr(normName(it.name))}">${esc(displayName(it))}${dfc}</span></span>
    <span class="vwrap"><input value="${escAttr(it.variant || "")}" placeholder="${esc(t("variantPh"))}"><button class="split" title="${esc(t("splitTip"))}" ${it.qty > 1 && !it.cmd && !it.comp ? "" : "hidden"}>⧉</button>${groupSel}</span>
    <button class="rm">✕</button>
    <button class="stbox ${it.status || "todo"}" title="${esc(statusTip(it.status || "todo"))}"></button>
    <label class="foil" title="Foil"><input type="checkbox" ${it.foil ? "checked" : ""}></label>
    <button class="pimg ${it.proxyImg2 ? "two" : ""}" title="${esc(t("imgTip"))}">🖼</button>`;
  const [minus, plus] = r.querySelectorAll(".qty button"),
    split = r.querySelector(".split");
  const paintSplit = () =>
    (split.hidden = !(it.qty > 1 && !it.cmd && !it.comp));
  minus.onclick = () => {
    it.qty--;
    if (it.qty <= 0) {
      active().cards = active().cards.filter((x) => x !== it);
      render();
    } else {
      r.querySelector(".n").textContent = it.qty;
      paintSplit();
      updateStats();
      renderDeckSel();
    }
    saveAll();
  };
  plus.onclick = () => {
    it.qty++;
    r.querySelector(".n").textContent = it.qty;
    paintSplit();
    updateStats();
    renderDeckSel();
    saveAll();
  };
  split.onclick = (e) => {
    e.stopPropagation();
    splitCopy(it);
  };
  r.querySelector(".rm").onclick = () => {
    pushUndo();
    active().cards = active().cards.filter((x) => x !== it);
    render();
    saveAll();
  };
  r.querySelector(".crown").onclick = (e) => {
    e.stopPropagation();
    it.cmd = !it.cmd;
    if (it.cmd) it.comp = false;
    render();
    saveAll();
  };
  const compB = r.querySelector(".crown.comp");
  if (compB)
    compB.onclick = (e) => {
      e.stopPropagation();
      // un seul compagnon par deck
      const on = !it.comp;
      active().cards.forEach((x) => (x.comp = false));
      it.comp = on;
      if (on) it.cmd = false;
      render();
      saveAll();
    };
  const inp = r.querySelector(".vwrap input");
  inp.oninput = () => {
    it.variant = inp.value;
    saveAll();
  };
  const gs = r.querySelector(".grpsel");
  if (gs) {
    gs.onclick = (e) => e.stopPropagation();
    gs.onchange = () => {
      it.group = gs.value;
      saveAll();
      render();
    };
  }
  if (groupBy === "custom") {
    r.draggable = true;
    r.addEventListener("dragstart", (e) => {
      if (e.target.closest("input,select,button")) {
        e.preventDefault();
        return;
      }
      dragItem = it;
      r.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      try {
        e.dataTransfer.setData("text/plain", it.name);
      } catch (_) {}
    });
    r.addEventListener("dragend", () => {
      dragItem = null;
      r.classList.remove("dragging");
      document
        .querySelectorAll(".group.dropok")
        .forEach((s) => s.classList.remove("dropok"));
    });
  }
  const stb = r.querySelector(".stbox");
  stb.onclick = () => {
    pushUndo();
    const ord = ["todo", "wip", "done"];
    it.status = ord[(ord.indexOf(it.status || "todo") + 1) % 3];
    stb.className = "stbox " + it.status;
    stb.title = statusTip(it.status);
    updateStats();
    saveAll();
  };
  const foilCb = r.querySelector(".foil input");
  foilCb.onchange = () => {
    pushUndo();
    it.foil = foilCb.checked;
    updateStats();
    saveAll();
  };
  const pi = r.querySelector(".pimg");
  paintImgBtn(pi, it.proxyImg);
  pi.onclick = () => openImgDlg(it);
  dropZone(r, (d) =>
    linkImage(d, (ref) => {
      pushUndo();
      it.proxyImg = ref;
      paintImgBtn(pi, ref);
      saveAll();
      toast(t("imgLinked")(displayName(it)));
    }),
  );
  let piHover = false;
  pi.addEventListener("mouseenter", (e) => {
    piHover = true;
    imgUrl(it.proxyImg).then((u) => u && piHover && showPrevSrc(u, e));
  });
  pi.addEventListener("mousemove", movePrev);
  pi.addEventListener("mouseleave", () => {
    piHover = false;
    hidePrev();
  });
  const nm = r.querySelector(".nm");
  if (image) {
    nm.addEventListener("mouseenter", (e) => showPrev(it, e));
    nm.addEventListener("mousemove", movePrev);
    nm.addEventListener("mouseleave", hidePrev);
    nm.addEventListener("click", () => showModal(it));
  }
  return r;
}
// Une copie passe sur une nouvelle ligne du même nom, juste en dessous, avec sa propre
// variante, son propre proxy et son statut (ex. plusieurs marais aux images différentes).
function splitCopy(it) {
  if (!(it.qty > 1)) return;
  pushUndo();
  const d = active();
  it.qty--;
  const n = {
    name: it.name,
    qty: 1,
    variant: "",
    group: it.group || "",
    cmd: false,
    comp: false,
    status: "todo",
    foil: !!it.foil,
    proxyImg: "",
  };
  if (it.set && it.cn) Object.assign(n, { set: it.set, cn: it.cn });
  d.cards.splice(d.cards.indexOf(it) + 1, 0, n);
  render();
  saveAll();
  toast(t("tSplit")(displayName(it)));
}
function renderDeckSel() {
  const sel = $("#deckSel");
  sel.innerHTML = "";
  decks.forEach((d) => {
    const o = document.createElement("option");
    o.value = d.id;
    o.textContent = `${d.name}  (${deckTotal(d)})`;
    sel.appendChild(o);
  });
  sel.value = activeId;
}
// nombre de cartes du deck : le compagnon est hors des 100 cartes
function deckTotal(d) {
  return d.cards.reduce((s, i) => s + (i.comp ? 0 : i.qty), 0);
}
function isCompanion(c) {
  return (
    !!c &&
    ((c.keywords || []).includes("Companion") ||
      /^Companion —/m.test(c.oracle_text || ""))
  );
}
function updateStats() {
  const d = active();
  const total = deckTotal(d);
  const cEl = $("#count");
  cEl.textContent = `${total} / 100`;
  cEl.className = "count" + (total !== 100 ? " bad" : "");
  for (const sec of $("#list").querySelectorAll(".group"))
    if (sec._items)
      sec.querySelector(".gcount").textContent = sec._items.reduce(
        (s, i) => s + i.qty,
        0,
      );
  const tal = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  for (const it of d.cards) {
    const c = cardOf(it.name);
    if (!c || typeOf(c).includes("Land")) continue;
    const mc = manaOf(c);
    for (const m of mc.matchAll(/\{([^}]+)\}/g))
      for (const ch of m[1].replace(/[^WUBRG]/g, ""))
        if (tal[ch] != null) tal[ch] += it.qty;
  }
  const sum = Object.values(tal).reduce((a, b) => a + b, 0) || 1;
  const el = $("#pips");
  el.innerHTML = "";
  for (const c of ["W", "U", "B", "R", "G"])
    if (tal[c]) {
      const s = document.createElement("span");
      s.className = "pip";
      s.innerHTML = `<span class="dot" style="background:var(${COLOR[c]})"></span><b>${Math.round((100 * tal[c]) / sum)}%</b>`;
      el.appendChild(s);
    }
  // légalité
  const iss = legalityIssues();
  const chip = $("#legchip"),
    dot = chip.querySelector(".ld");
  if (iss.length) {
    dot.style.background = "var(--red)";
    $("#legtxt").textContent = t("issuesN")(iss.length);
  } else {
    dot.style.background = "var(--green)";
    $("#legtxt").textContent = t("legal");
  }
  const doneN = d.cards.reduce(
    (s, i) => s + (i.status === "done" ? i.qty : 0),
    0,
  );
  const foilN = d.cards.reduce((s, i) => s + (i.foil ? i.qty : 0), 0);
  $("#doneN").textContent = doneN;
  $("#totN").textContent = total;
  $("#foilN").textContent = foilN;
  paintTrProg();
}
function legalityIssues() {
  const d = active();
  const issues = [];
  const total = deckTotal(d);
  if (total !== 100) issues.push(t("legTotal")(total));
  const cmds = d.cards.filter((i) => i.cmd);
  if (!cmds.length) issues.push(t("legNoCmd"));
  const comps = d.cards.filter((i) => i.comp);
  if (comps.length > 1 || comps.some((i) => i.qty > 1))
    issues.push(t("legComp"));
  const ident = commanderIdentity();
  // une carte peut tenir sur plusieurs lignes (proxys différents) : on compte par nom
  const per = new Map();
  for (const it of d.cards) {
    const k = normName(it.name),
      p = per.get(k) || { it, n: 0 };
    if (!it.cmd) p.n += it.qty;
    per.set(k, p);
  }
  for (const { it, n } of per.values()) {
    const c = cardOf(it.name);
    if (!c) continue;
    const mx = maxCopies(c);
    if (n > mx)
      issues.push(t("legDup")(displayName(it), n, mx === Infinity ? "∞" : mx));
    if (cmds.length && (c.color_identity || []).some((x) => !ident.has(x)))
      issues.push(t("legColor")(displayName(it)));
  }
  return issues;
}
