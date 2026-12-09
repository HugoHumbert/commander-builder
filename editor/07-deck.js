// Éditeur de decks : filtre, groupement, gestion des decks, groupes perso, légalité.
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= filtre ================= */
function layout() {
  const R = document.documentElement.style;
  const h = $("header").offsetHeight;
  R.setProperty("--headerH", h + "px");
  const ch = $("#colhead").offsetHeight || 0;
  const cbH = groupBy === "custom" ? $("#customBar").offsetHeight || 0 : 0;
  R.setProperty("--customBarTop", h + ch + "px");
  R.setProperty("--gheadTop", h + ch + cbH + "px");
}
addEventListener("resize", layout);
$("#filter").addEventListener("input", (e) => {
  filterQ = e.target.value.trim();
  render();
});
$("#filter").addEventListener("input", (e) => {
  $("#filterClr").classList.toggle("on", !!e.target.value);
});
$("#filterClr").onclick = () => {
  const f = $("#filter");
  f.value = "";
  filterQ = "";
  $("#filterClr").classList.remove("on");
  render();
  f.focus();
};
$("#add").addEventListener("input", () => {
  $("#addClr").classList.toggle("on", !!$("#add").value);
});
$("#addClr").onclick = () => {
  addInp.value = "";
  $("#addClr").classList.remove("on");
  closeAC();
  addInp.focus();
};
$("#collapseAll").onclick = () => {
  if (lastKeys.some((k) => !collapsed.has(k)))
    lastKeys.forEach((k) => collapsed.add(k));
  else collapsed.clear();
  render();
};
$("#bulkStatus").onclick = () => {
  const d = active();
  if (!d.cards.length) return;
  pushUndo();
  const ord = ["todo", "wip", "done"];
  const first = d.cards[0].status || "todo";
  const uniform = d.cards.every((c) => (c.status || "todo") === first);
  const target = uniform ? ord[(ord.indexOf(first) + 1) % 3] : "done";
  d.cards.forEach((c) => (c.status = target));
  render();
  saveAll();
};
$("#bulkFoil").onclick = () => {
  const d = active();
  if (!d.cards.length) return;
  pushUndo();
  const allFoil = d.cards.every((c) => c.foil);
  d.cards.forEach((c) => (c.foil = !allFoil));
  render();
  saveAll();
};
$("#undoBtn").onclick = () => doUndo();
// la table de jeu lit ce deck (et ses dossiers de proxys) dans le même stockage
$("#playBtn").onclick = async () => {
  await saveAll();
  window.open(
    "table-de-jeu-commander.html?deck=" + encodeURIComponent(active().id),
    "_blank",
  );
};

/* ================= groupement ================= */
$("#groupseg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  groupBy = b.dataset.g;
  [...e.currentTarget.children].forEach((x) =>
    x.classList.toggle("on", x === b),
  );
  render();
});

/* ================= gestion decks ================= */
$("#deckSel").addEventListener("change", (e) => {
  activeId = e.target.value;
  hydrateActive();
  saveAll();
});
$("#newDeck").onclick = () =>
  askPrompt(t("promptNew"), "", (name) => {
    pushUndo();
    name = name || t("promptNew");
    const d = {
      id: "d" + uidGen() + Date.now(),
      name,
      groups: [],
      cards: [],
    };
    decks.push(d);
    activeId = d.id;
    render();
    saveAll();
    toast(t("tDeckCreated"));
  });
$("#renDeck").onclick = () =>
  askPrompt(t("promptRename"), active().name, (name) => {
    if (!name) return;
    active().name = name;
    render();
    saveAll();
  });
$("#dupDeck").onclick = () => {
  pushUndo();
  const s = active();
  const d = {
    id: "d" + uidGen() + Date.now(),
    name: s.name + " (copie)",
    groups: [...(s.groups || [])],
    cards: s.cards.map((c) => ({ ...c })),
    ...(s.back ? { back: s.back } : {}),
    ...(s.tokens ? { tokens: s.tokens.map((x) => ({ ...x })) } : {}),
  };
  decks.push(d);
  activeId = d.id;
  render();
  saveAll();
  toast(t("tDeckDup"));
};
$("#delDeck").onclick = () => {
  if (decks.length <= 1) {
    toast(t("tCantDelLast"));
    return;
  }
  askPrompt(t("promptDelete")(active().name), "", (v) => {
    if ((v || "").trim().toUpperCase() !== DELWORD()) {
      toast(t("tCancelled"));
      return;
    }
    pushUndo();
    decks = decks.filter((d) => d.id !== activeId);
    activeId = decks[0].id;
    render();
    saveAll();
    toast(t("tDeckDel"));
  });
};

/* ================= groupes perso ================= */
const groupsDlg = $("#groupsDlg");
$("#groupsBtn").onclick = () => {
  renderGroups();
  groupsDlg.showModal();
};
$("#groupsClose").onclick = () => groupsDlg.close();
$("#addGroupBtn").onclick = () => {
  const v = $("#newGroupInp").value.trim();
  if (!v) return;
  const d = active();
  d.groups = d.groups || [];
  if (!d.groups.includes(v)) d.groups.push(v);
  $("#newGroupInp").value = "";
  renderGroups();
  render();
  saveAll();
};
$("#newGroupInp").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("#addGroupBtn").click();
  }
});
function renderGroups() {
  const d = active();
  d.groups = d.groups || [];
  const box = $("#glist");
  box.innerHTML = "";
  d.groups.forEach((g, i) => {
    const row = document.createElement("div");
    row.className = "grow";
    row.innerHTML = `<input value="${escAttr(g)}"><button title="↑">↑</button><button title="↓">↓</button><button title="✕">✕</button>`;
    const [inp, up, down, del] = [
      row.querySelector("input"),
      ...row.querySelectorAll("button"),
    ];
    inp.onchange = () => {
      const old = d.groups[i],
        nw = inp.value.trim() || old;
      d.groups[i] = nw;
      d.cards.forEach((c) => {
        if (c.group === old) c.group = nw;
      });
      saveAll();
      render();
    };
    up.onclick = () => {
      if (i > 0) {
        [d.groups[i - 1], d.groups[i]] = [d.groups[i], d.groups[i - 1]];
        renderGroups();
        render();
        saveAll();
      }
    };
    down.onclick = () => {
      if (i < d.groups.length - 1) {
        [d.groups[i + 1], d.groups[i]] = [d.groups[i], d.groups[i + 1]];
        renderGroups();
        render();
        saveAll();
      }
    };
    del.onclick = () => {
      const gone = d.groups.splice(i, 1)[0];
      d.cards.forEach((c) => {
        if (c.group === gone) c.group = "";
      });
      renderGroups();
      render();
      saveAll();
    };
    box.appendChild(row);
  });
}

/* ================= jetons perso ================= */
// d.tokens = [{ name, tl, pt, img }] : img est une image comme celle d'un proxy (lien,
// fichier d'un dossier des proxys). La table les propose dans « Créer un jeton ».
function cleanTokens(arr) {
  return (Array.isArray(arr) ? arr : [])
    .filter((x) => x && typeof x.name === "string" && x.name.trim())
    .map((x) => ({
      name: x.name.trim().slice(0, 80),
      tl: String(x.tl || "").slice(0, 120),
      pt: String(x.pt || "").slice(0, 12),
      img: String(x.img || ""),
      ...(x.img2 ? { img2: String(x.img2) } : {}),
    }));
}
const tokDlg = $("#tokDlg");
$("#tokBtn").onclick = () => {
  renderTokens();
  tokDlg.showModal();
};
// fermer : les jetons sans nom ne sont pas gardés
$("#tokClose").onclick = () => tokDlg.close();
tokDlg.addEventListener("close", () => {
  const d = active(),
    n = (d.tokens || []).length;
  d.tokens = (d.tokens || []).filter((x) => x.name.trim());
  if (!d.tokens.length) delete d.tokens;
  if ((d.tokens || []).length !== n) saveAll();
  paintTokBtn();
});
$("#tokAdd").onclick = () => {
  pushUndo();
  const d = active();
  d.tokens = d.tokens || [];
  d.tokens.push({ name: "", tl: "", pt: "", img: "" });
  renderTokens();
  saveAll();
  const ins = $("#tlist").querySelectorAll(".tn");
  if (ins.length) ins[ins.length - 1].focus();
};
function renderTokens() {
  const d = active(),
    box = $("#tlist");
  $("#tokDeck").textContent = d.name;
  box.innerHTML = "";
  if (!(d.tokens || []).length)
    box.innerHTML = `<div class="tempty">${esc(t("tokEmpty"))}</div>`;
  (d.tokens || []).forEach((tk) => {
    const row = document.createElement("div");
    row.className = "trow";
    row.innerHTML = `<button class="pimg timg" title="${esc(t("tokImg"))}">🖼</button><input class="tn" placeholder="${esc(t("tokName"))}" value="${escAttr(tk.name)}"><input class="tt" placeholder="${esc(t("tokType"))}" value="${escAttr(tk.tl)}"><input class="tp" placeholder="${esc(t("tokPt"))}" value="${escAttr(tk.pt)}"><button class="trm" title="✕">✕</button>`;
    const [img, rm] = row.querySelectorAll("button");
    paintImgBtn(img, tk.img);
    img.classList.toggle("two", !!tk.img2); // verso aussi
    img.onclick = () => openTokImg(tk);
    dropZone(row, (dd) =>
      linkImage(dd, (ref) => {
        pushUndo();
        tk.img = ref;
        paintImgBtn(img, ref);
        saveAll();
      }),
    );
    for (const [cls, k] of [
      ["tn", "name"],
      ["tt", "tl"],
      ["tp", "pt"],
    ]) {
      const inp = row.querySelector("." + cls);
      inp.oninput = () => {
        tk[k] = inp.value;
        saveAll();
      };
    }
    rm.onclick = () => {
      pushUndo();
      d.tokens = d.tokens.filter((x) => x !== tk);
      renderTokens();
      saveAll();
      paintTokBtn();
    };
    box.appendChild(row);
  });
}
function paintTokBtn() {
  const b = $("#tokBtn"),
    n = (active().tokens || []).filter((x) => x.name.trim()).length;
  b.classList.toggle("on", n > 0);
  b.title = t("ttTok")(n);
}

/* ================= légalité ================= */
const legDlg = $("#legDlg");
$("#legchip").onclick = () => {
  const iss = legalityIssues();
  const ul = $("#leglist");
  ul.innerHTML = "";
  if (!iss.length) {
    const li = document.createElement("li");
    li.className = "ok";
    li.textContent = t("legOk");
    ul.appendChild(li);
  } else
    iss.forEach((m) => {
      const li = document.createElement("li");
      li.textContent = m;
      ul.appendChild(li);
    });
  legDlg.showModal();
};
$("#legClose").onclick = () => legDlg.close();
