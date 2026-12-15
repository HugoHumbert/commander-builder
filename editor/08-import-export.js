// Éditeur de decks : import / export (texte, JSON, Archidekt) et sauvegarde rapide.
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= import / export ================= */
const importDlg = $("#importDlg");
// destination de l'import : "new", "add" ou "replace" (nouveau deck par défaut)
let imMode = "new";
function paintImMode() {
  [...$("#imMode").children].forEach((x) =>
    x.classList.toggle("on", x.dataset.im === imMode),
  );
  const d = active() ? active().name : "";
  $("#imHint").textContent =
    imMode === "new"
      ? t("imHintNew")
      : t(imMode === "add" ? "imHintAdd" : "imHintReplace")(d);
}
$("#imMode").addEventListener("click", (e) => {
  const b = e.target.closest("[data-im]");
  if (!b) return;
  imMode = b.dataset.im;
  paintImMode();
});
$("#importBtn").onclick = () => {
  $("#importText").value = "";
  imMode = "new";
  paintImMode();
  importDlg.showModal();
};
$("#importClose").onclick = () => importDlg.close();
$("#fileBtn").onclick = () => $("#fileInp").click();
$("#fileInp").onchange = (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    $("#importText").value = rd.result;
    toast(t("tFileLoaded"));
  };
  rd.readAsText(f);
  e.target.value = "";
};
$("#doImportBtn").onclick = async () => {
  const v = $("#importText").value;
  importDlg.close();
  await doImport(v, imMode === "new" ? null : imMode);
};
const exportDlg = $("#exportDlg");
let exFmt = "txt";
const exportAs = (f) =>
  f === "json"
    ? exportJSON()
    : f === "var"
      ? exportVariant()
      : f === "archidekt"
        ? exportArchidekt()
        : exportPlain();
function paintExport() {
  $("#exportText").value = exportAs(exFmt);
}
function safeName() {
  return (active().name || "deck").replace(/[^\w\- ]/g, "").trim() || "deck";
}
$("#exportBtn").onclick = () => {
  exFmt = "txt";
  [...$("#exFmt").children].forEach((x) =>
    x.classList.toggle("on", x.dataset.f === "txt"),
  );
  $("#exDeckName").textContent = active().name;
  paintExport();
  exportDlg.showModal();
};
$("#exFmt").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  exFmt = b.dataset.f;
  [...e.currentTarget.children].forEach((x) =>
    x.classList.toggle("on", x === b),
  );
  paintExport();
});
$("#exCopy").onclick = () => {
  navigator.clipboard.writeText($("#exportText").value);
  toast(t("tCopied"));
};
$("#exDlTxt").onclick = () =>
  saveToFile(exFmt === "json" ? "txt" : exFmt, true);
$("#exDlJson").onclick = () => saveToFile("json", true);
$("#exportClose").onclick = () => exportDlg.close();

/* ================= sauvegarde rapide ================= */
// File System Access API (Chrome / Edge) : on garde, par deck, le fichier
// du dernier export (handle + format) dans IndexedDB pour pouvoir le
// réécrire directement, même après un rechargement de la page.
const canPickFile = !!window.showSaveFilePicker;
const handles = (() => {
  const mem = {};
  let dbp = null;
  const db = () =>
    dbp ||
    (dbp = new Promise((res, rej) => {
      const r = indexedDB.open("mtg-cmdr", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("handles");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  const req = async (mode, fn) => {
    const s = (await db()).transaction("handles", mode).objectStore("handles");
    return new Promise((res, rej) => {
      const q = fn(s);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  };
  return {
    async get(k) {
      if (k in mem) return mem[k];
      try {
        return (mem[k] = (await req("readonly", (s) => s.get(k))) || null);
      } catch (e) {
        return null;
      }
    },
    async set(k, v) {
      mem[k] = v;
      try {
        await req("readwrite", (s) => s.put(v, k));
      } catch (e) {}
    },
  };
})();
async function saveToFile(fmt, pick) {
  const d = active();
  if (!canPickFile) {
    download(safeName() + (fmt === "json" ? ".json" : ".txt"), exportAs(fmt));
    return;
  }
  let rec = pick ? null : await handles.get(d.id);
  try {
    if (!rec) {
      const json = fmt === "json";
      const handle = await showSaveFilePicker({
        suggestedName: safeName() + (json ? ".json" : ".txt"),
        types: [
          json
            ? {
                description: "JSON",
                accept: { "application/json": [".json"] },
              }
            : { description: "Text", accept: { "text/plain": [".txt"] } },
        ],
      });
      rec = { handle, fmt };
      await handles.set(d.id, rec);
    }
    const perm = { mode: "readwrite" };
    if (
      (await rec.handle.queryPermission(perm)) !== "granted" &&
      (await rec.handle.requestPermission(perm)) !== "granted"
    ) {
      toast(t("tSaveDenied"));
      return;
    }
    const w = await rec.handle.createWritable();
    await w.write(exportAs(rec.fmt));
    await w.close();
    toast(t("tSavedTo")(rec.handle.name));
    paintQuickSave();
  } catch (e) {
    if (e.name === "AbortError") return;
    // fichier déplacé / supprimé : on oublie le lien, le prochain
    // quick save redemandera le fichier
    if (e.name === "NotFoundError") {
      await handles.set(d.id, null);
      paintQuickSave();
    }
    toast(t("tSaveErr"));
  }
}
// par défaut (premier quick save du deck) : JSON, qui conserve tout
const quickSave = () => saveToFile("json", false);
async function paintQuickSave() {
  const b = $("#quickSaveBtn");
  if (!canPickFile) {
    b.title = t("ttQuickSaveDl");
    return;
  }
  const rec = await handles.get(active().id);
  b.classList.toggle("linked", !!rec);
  b.title = rec ? t("ttQuickSave")(rec.handle.name) : t("ttQuickSaveNew");
}
$("#quickSaveBtn").onclick = quickSave;
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
    e.preventDefault();
    quickSave();
  }
});
// Lignes regroupées par clé (une carte sur plusieurs lignes, proxys différents) :
// la première garde sa place, les quantités s'additionnent.
function mergeLines(items, keyOf) {
  const m = new Map();
  for (const i of items) {
    const k = keyOf(i),
      p = m.get(k);
    if (p) p.qty += i.qty;
    else m.set(k, { it: i, qty: i.qty });
  }
  return [...m.values()];
}
function exportPlain() {
  const d = active();
  const cmd = d.cards.filter((i) => i.cmd),
    comp = d.cards.filter((i) => i.comp && !i.cmd),
    rest = d.cards.filter((i) => !i.cmd && !i.comp);
  const ls = (a) =>
    mergeLines(a, (i) => normName(i.name))
      .map((x) => `${x.qty} ${x.it.name}`)
      .join("\n");
  let out = "";
  if (cmd.length) out += "Commander\n" + ls(cmd);
  if (comp.length) out += (out ? "\n\n" : "") + "Companion\n" + ls(comp);
  if (out) out += "\n\nDeck\n";
  out += ls(rest);
  return out;
}
function exportVariant() {
  return active()
    .cards.map(
      (i) => `${i.qty} ${i.name}` + (i.variant ? `  //  ${i.variant}` : ""),
    )
    .join("\n");
}
function exportJSON() {
  const d = active();
  return JSON.stringify(
    {
      name: d.name,
      groups: d.groups || [],
      ...(d.back ? { back: d.back } : {}),
      ...(d.tokens && d.tokens.length ? { tokens: d.tokens } : {}),
      cards: d.cards,
    },
    null,
    2,
  );
}
// Archidekt ne connaît pas les proxys : les lignes d'une même carte qui ne diffèrent que
// par le proxy ou la variante n'en font qu'une ; une autre édition reste à part.
function exportArchidekt() {
  const line = (it) => {
    const c = printOf(it);
    let s = "";
    if (c && c.set && c.collector_number)
      s += ` (${String(c.set).toUpperCase()}) ${c.collector_number}`;
    const cat = it.cmd
      ? "Commander"
      : it.comp
        ? "Companion"
        : c
          ? primType(c) === "Other"
            ? "Deck"
            : primType(c)
          : "Deck";
    if (it.foil) s += " *F*";
    return `${it.name}${s} [${cat}]`;
  };
  return mergeLines(active().cards, line)
    .map((x) => `${x.qty}x ${line(x.it)}`)
    .join("\n");
}
function download(fn, txt) {
  const b = new Blob([txt], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = fn;
  a.click();
}
// here : "add" ou "replace" pour importer dans le deck courant (mergeInto)
async function doImport(txt, here) {
  txt = txt.trim();
  if (!txt) {
    toast(t("tNothing"));
    return;
  }
  let name = lang === "fr" ? "Deck importé" : "Imported deck",
    groups = [],
    back = "",
    tokens = [],
    cards = [];
  if (txt[0] === "[" || txt[0] === "{") {
    try {
      const j = JSON.parse(txt);
      const arr = Array.isArray(j) ? j : j.cards || j.deck || [];
      if (j.name) name = j.name;
      if (j.groups) groups = j.groups;
      if (typeof j.back === "string") back = j.back;
      tokens = cleanTokens(j.tokens);
      cards = arr.map((x) => ({
        name: x.name,
        qty: x.qty || 1,
        variant: x.variant || "",
        group: x.group || "",
        cmd: !!x.cmd,
        comp: !!x.comp,
        status: x.status || "todo",
        foil: !!x.foil,
        proxyImg: x.proxyImg || "",
        ...(x.proxyImg2 ? { proxyImg2: x.proxyImg2 } : {}),
        ...(x.set && x.cn
          ? { set: String(x.set).toLowerCase(), cn: String(x.cn) }
          : {}),
      }));
    } catch (e) {
      toast(t("tBadJson"));
      return;
    }
  } else {
    let inCmd = false,
      inComp = false;
    for (const ln of txt.split("\n")) {
      let raw = ln.trim();
      if (!raw || raw.startsWith("//") || raw.startsWith("#")) continue;
      if (/^commander\b/i.test(raw)) {
        inCmd = true;
        inComp = false;
        continue;
      }
      if (/^(companion|compagnon)\b/i.test(raw)) {
        inComp = true;
        inCmd = false;
        continue;
      }
      if (
        /^(deck|creatures?|lands?|artifacts?|enchantments?|instants?|sorceries|planeswalkers?|sideboard|maybeboard)\b/i.test(
          raw,
        )
      ) {
        inCmd = false;
        inComp = false;
        continue;
      }
      let variant = "";
      const vi = raw.indexOf("  //  ");
      if (vi >= 0) {
        variant = raw.slice(vi + 6).trim();
        raw = raw.slice(0, vi).trim();
      }
      let isCmd = inCmd;
      if (/\[commander(\{[^}]*\})?\]/i.test(raw)) isCmd = true; // catégorie Archidekt
      const isComp = inComp || /\[companion(\{[^}]*\})?\]/i.test(raw);
      const isFoil = /\*f\*|\*foil\*/i.test(raw); // marqueur foil
      raw = raw
        .replace(/\[[^\]]*\]/g, "")
        .replace(/\^[^^]*\^/g, "")
        .replace(/\*[^*]*\*/g, "")
        .trim(); // [cat] ^have^ *foil*
      // (SET) 123 : l'impression choisie, gardée sur la carte
      let set = "",
        num = "";
      raw = raw
        .replace(
          /\s*\(([A-Za-z0-9]{2,6})\)(?:\s*([0-9A-Za-z\u2605-]+))?\s*$/,
          (_, s, n) => {
            set = s.toLowerCase();
            num = n || "";
            return "";
          },
        )
        .trim();
      let qty = 1,
        cn = raw;
      const mm = raw.match(/^(\d+)\s*[xX]?\s+(.+)$/);
      if (mm) {
        qty = parseInt(mm[1]);
        cn = mm[2].trim();
      }
      if (!cn) continue;
      cards.push({
        name: cn,
        qty,
        variant,
        group: "",
        cmd: isCmd && !isComp,
        comp: isComp,
        status: "todo",
        foil: isFoil,
        proxyImg: "",
        ...(set && num ? { set, cn: num } : {}),
      });
    }
  }
  if (!cards.length) {
    toast(t("tNothing"));
    return;
  }
  $("#status").style.display = "flex";
  $("#status").innerHTML =
    '<span class="spin"></span> ' + esc(t("loadingCards"));
  await fetchCollection(cards.map((c) => c.name));
  await fetchPrints(cards);
  for (const c of cards) {
    if (!cardOf(c.name)) {
      const r = await searchOne(c.name);
      if (r) c.name = r.name;
    } else c.name = cardOf(c.name).name;
  }
  pushUndo();
  if (here) {
    mergeInto(active(), cards, groups, back, here, tokens);
    $("#status").style.display = "none";
    return;
  }
  const d = {
    id: "d" + uidGen() + Date.now(),
    name,
    groups,
    cards,
    ...(back ? { back } : {}),
    ...(tokens.length ? { tokens } : {}),
  };
  decks.push(d);
  activeId = d.id;
  $("#status").style.display = "none";
  render();
  saveAll();
  toast(t("tImported")(name));
}
// Import dans le deck courant. Une carte déjà dans le deck garde sa ligne (variante,
// proxy, statut, groupe) et prend ce qui lui manque.
// - "add" : la plus grande des deux quantités, les nouvelles cartes à la suite ;
// - "replace" : la liste devient celle de l'import (quantités, commandant, compagnon,
//   foil), les cartes absentes de l'import sont retirées.
function mergeInto(d, cards, groups, back, mode, tokens) {
  const rep = mode === "replace",
    keep = new Set(),
    has = {};
  ["cmd", "comp", "foil"].forEach((k) => (has[k] = cards.some((c) => c[k])));
  let added = 0;
  const impN = {};
  for (const c of cards)
    impN[normName(c.name)] = (impN[normName(c.name)] || 0) + 1;
  for (const c of cards) {
    // une seule ligne importée pour une carte séparée en plusieurs lignes (proxys
    // différents) : on compare au total de ses lignes, qui restent toutes
    const sibs = d.cards.filter(
      (o) => !keep.has(o) && normName(o.name) === normName(c.name),
    );
    if (impN[normName(c.name)] === 1 && sibs.length > 1) {
      sibs.forEach((o) => keep.add(o));
      const sum = sibs.reduce((s, o) => s + o.qty, 0);
      if (c.qty > sum) {
        sibs[0].qty += c.qty - sum;
        added += c.qty - sum;
      } else if (rep && c.qty < sum) {
        // on retire d'abord sur la dernière ligne ; une ligne vidée disparaît
        let over = sum - c.qty;
        for (let i = sibs.length - 1; i >= 0 && over > 0; i--) {
          const k = Math.min(over, sibs[i].qty - (i === 0 ? 1 : 0));
          sibs[i].qty -= k;
          over -= k;
          if (!sibs[i].qty) keep.delete(sibs[i]);
        }
      }
      if (rep && has.foil) sibs.forEach((o) => (o.foil = c.foil));
      else if (c.foil) sibs.forEach((o) => (o.foil = true));
      continue;
    }
    const old = d.cards.find(
      (o) => !keep.has(o) && normName(o.name) === normName(c.name),
    );
    // un seul compagnon par deck : en ajout, celui du deck reste
    if (!rep && c.comp && d.cards.some((o) => o.comp && o !== old))
      c.comp = false;
    if (!old) {
      d.cards.push(c);
      keep.add(c);
      added += c.qty;
      continue;
    }
    keep.add(old);
    for (const k of ["variant", "group", "proxyImg", "proxyImg2"])
      if (!old[k] && c[k]) old[k] = c[k];
    // l'édition donnée par la liste est celle à afficher
    if (c.set && c.cn) {
      old.set = c.set;
      old.cn = c.cn;
    }
    if (rep) {
      added += Math.max(0, c.qty - old.qty);
      old.qty = c.qty;
      // une liste sans commandant (ou sans foil) ne les efface pas
      if (has.cmd || has.comp) {
        old.cmd = c.cmd;
        old.comp = c.comp;
      }
      if (has.foil) old.foil = c.foil;
      continue;
    }
    if (c.qty > old.qty) added += c.qty - old.qty;
    old.qty = Math.max(old.qty, c.qty);
    if (c.foil) old.foil = true;
    if (c.cmd && !old.comp) old.cmd = true;
    else if (c.comp && !old.cmd) old.comp = true;
  }
  const gone = rep ? d.cards.filter((o) => !keep.has(o)) : [];
  if (rep) d.cards = d.cards.filter((o) => keep.has(o));
  d.groups = d.groups || [];
  for (const g of groups) if (!d.groups.includes(g)) d.groups.push(g);
  if (back && !d.back) d.back = back;
  // jetons perso : ceux de l'import qui manquent (même en remplaçant, une liste texte n'en a pas)
  for (const tk of tokens || []) {
    d.tokens = d.tokens || [];
    if (!d.tokens.some((x) => normName(x.name) === normName(tk.name)))
      d.tokens.push(tk);
  }
  render();
  saveAll();
  toast(
    rep
      ? t("tReplaced")(
          d.name,
          gone.map((o) => o.name),
        )
      : t("tImportedHere")(added, d.name),
  );
}
