// Table de jeu, interface : IndexedDB, images proxy partagées, dossiers de proxys de l'éditeur (plib).
// Script classique chargé par table-de-jeu-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ---------- Stockage local (IndexedDB) ---------- */
// « mtg-cmdr / handles » est la base de l'éditeur de decks : on y lit (et complète) ses dossiers de proxys.
function kv(dbName, storeName) {
  let dbp = null;
  const db = () =>
    dbp ||
    (dbp = new Promise((res, rej) => {
      const r = indexedDB.open(dbName, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(storeName);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  const req = async (mode, fn) => {
    const s = (await db()).transaction(storeName, mode).objectStore(storeName);
    return new Promise((res, rej) => {
      const q = fn(s);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  };
  return {
    get: (k) => req("readonly", (s) => s.get(k)).catch(() => null),
    set: (k, v) => req("readwrite", (s) => s.put(v, k)).catch(() => null),
  };
}
const edb = kv("mtg-cmdr", "handles"),
  imgdb = kv("cmdtable", "img");

/* ---------- Images proxy partagées ----------
   Une image locale est réduite en JPEG, rangée sous une clé « p:<empreinte> » et envoyée aux autres
   joueurs à part de l'état de la table : les cartes ne portent que la clé. */
const IMG = new Map(),
  imgWait = new Set();
let needQ = new Set(),
  needT = 0;
function hashKey(d) {
  let a = 0x811c9dc5,
    b = 5381;
  for (let i = 0; i < d.length; i++) {
    const c = d.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = (Math.imul(b, 33) ^ c) | 0;
  }
  return (
    "p:" +
    (a >>> 0).toString(36) +
    (b >>> 0).toString(36) +
    d.length.toString(36)
  );
}
function putImg(k, d, persist) {
  if (!k || !d || IMG.has(k)) return;
  IMG.set(k, d);
  if (persist) imgdb.set(k, d);
  $$('[data-wait="' + k + '"]').forEach((e) => {
    setBg(e, d);
    e.removeAttribute("data-wait");
    const t = e.querySelector(":scope > .txt");
    if (t) t.remove();
  });
}
function wantImg(k) {
  if (imgWait.has(k)) return;
  imgWait.add(k);
  imgdb.get(k).then((d) => {
    if (d) return putImg(k, d);
    needQ.add(k);
    clearTimeout(needT);
    needT = setTimeout(flushNeed, 150);
  });
}
function flushNeed() {
  const ks = Array.from(needQ).filter((k) => !IMG.has(k));
  needQ = new Set();
  if (ks.length && !isHost && hostConn && hostConn.open)
    hostConn.send({ t: "need", ks: ks });
}
// disposition des plateaux : côte à côte (par défaut) ou empilés (adversaires en haut)
let side = store("cmdtable-layout") !== "rows";
function setLayout(on) {
  side = !!on;
  store("cmdtable-layout", side ? null : "rows");
  document.body.classList.toggle("side", side);
  const b = $("#blayout");
  if (b) b.checked = side;
}
let trim = store("cmdtable-trim") === true;
function setTrim(on) {
  trim = !!on;
  store("cmdtable-trim", trim || null);
  document.body.classList.toggle("trim", trim);
  const b = $("#btrim");
  if (b) b.checked = trim;
}
function paintImg(e, ref) {
  if (!ref) return false;
  if (ref.slice(0, 2) !== "p:") {
    setBg(e, ref);
    return true;
  }
  const d = IMG.get(ref);
  if (d) {
    setBg(e, d);
    return true;
  }
  e.dataset.wait = ref;
  wantImg(ref);
  return false;
}
/* ---------- Langue des cartes, commune à l'éditeur et à la table ---------- */
// « mtg-lang » (fr / en), sinon l'ancien réglage de l'éditeur, sinon le navigateur
function appLang() {
  const v = localStorage.getItem("mtg-lang");
  if (v === "fr" || v === "en") return v;
  try {
    const o = JSON.parse(localStorage.getItem("mtg-cmdr-decks"));
    if (o && (o.lang === "fr" || o.lang === "en")) return o.lang;
  } catch (e) {}
  return /^fr/i.test(navigator.language || "") ? "fr" : "en";
}
function frWanted() {
  return appLang() === "fr";
}
function setLang(l) {
  localStorage.setItem("mtg-lang", l);
  syncLang();
}
function syncLang() {
  Core.opts.fr = frWanted();
  const b = $("#blang");
  if (b) b.value = appLang();
  if (typeof render === "function" && S) render();
}
Core.opts.fr = frWanted();
// changé dans l'éditeur (autre onglet) : la table suit
window.addEventListener("storage", (e) => {
  if (e.key === "mtg-lang") syncLang();
});
// Image montrée d'une face (verso si back) : le proxy perso, sinon l'impression
// française pour qui joue en français, sinon l'image Scryfall.
function faceImg(c, back) {
  if (back) return c.oimg2 ? c.img2 : (Core.opts.fr && c.fimg2) || c.img2;
  return c.oimg ? c.img : (Core.opts.fr && c.fimg) || c.img;
}
// carte originale d'un proxy perso (dans la langue choisie), "" sinon
function origImg(c, back) {
  const o = back ? c.oimg2 : c.oimg;
  return o ? (Core.opts.fr && (back ? c.fimg2 : c.fimg)) || o : "";
}
// Invité : envoie à l'hôte une de mes images locales avant de s'en servir (jeton
// créé en cours de partie : l'hôte a pu recharger sa table depuis le chargement du
// deck). Une fois par connexion ; l'hôte n'a rien à envoyer, on lui demande.
const imgShared = new Set();
let imgSharedConn = null;
async function shareImg(k) {
  if (isHost || !/^p:/.test(k || "") || !hostConn) return;
  if (imgSharedConn !== hostConn) {
    imgShared.clear();
    imgSharedConn = hostConn;
  }
  if (imgShared.has(k)) return;
  imgShared.add(k);
  const d = IMG.get(k) || (await imgdb.get(k));
  if (!d) return;
  putImg(k, d);
  if (hostConn && hostConn.open)
    try {
      hostConn.send({ t: "img", k: k, d: d });
    } catch (e) {}
}
function sendImg(k) {
  const d = IMG.get(k);
  if (!d) return;
  const m = { t: "img", k: k, d: d };
  if (isHost) bcast(m);
  else if (hostConn && hostConn.open) hostConn.send(m);
}
function shrink(file) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      // largeur 672, proportions d'origine : une image avec fonds perdus reste
      // reconnaissable (et n'est pas écrasée)
      const c = document.createElement("canvas"),
        w = im.naturalWidth || 672,
        hh = im.naturalHeight || 936;
      c.width = 672;
      c.height = Math.round((672 * hh) / w);
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(im.src);
      res(c.toDataURL("image/jpeg", 0.85));
    };
    im.onerror = rej;
    im.src = URL.createObjectURL(file);
  });
}

/* ---------- Dossiers de proxys de l'éditeur (refs « lib:Dossier/chemin ») ---------- */
const plib = {
  roots: [],
  alias: {},
  parse(r) {
    const s = r.slice(4),
      i = s.indexOf("/");
    return i < 0 ? null : { root: s.slice(0, i), path: s.slice(i + 1) };
  },
  find: (name) => plib.roots.find((r) => r.name === (plib.alias[name] || name)),
  ready: (r) => !!r && (r.handle ? r.perm === "granted" : !!r.files),
  async load() {
    const keep = plib.roots.filter((r) => !r.handle),
      out = [];
    for (const name of (await edb.get("roots")) || []) {
      const old = plib.roots.find((r) => r.name === name && r.handle);
      const handle = old ? old.handle : await edb.get("root:" + name);
      if (!handle) continue;
      let perm = "prompt";
      try {
        perm = await handle.queryPermission({ mode: "read" });
      } catch (e) {}
      out.push({ name: name, handle: handle, perm: perm, files: null });
    }
    plib.roots.forEach((r) => {
      if (r.handle && !out.some((o) => o.name === r.name)) out.push(r);
    });
    plib.roots = out.concat(
      keep.filter((r) => !out.some((o) => o.name === r.name)),
    );
  },
  async authorize(name) {
    const r = plib.find(name);
    if (!r || !r.handle) return false;
    try {
      r.perm = await r.handle.requestPermission({ mode: "read" });
    } catch (e) {}
    return r.perm === "granted";
  },
  add(root, wanted) {
    plib.roots = plib.roots.filter((r) => r.name !== root.name).concat(root);
    if (wanted && wanted !== root.name) plib.alias[wanted] = root.name;
  },
  // Choix d'un dossier ; il est aussi enregistré pour l'éditeur (même base) quand le navigateur le permet.
  async pick(wanted) {
    if (window.showDirectoryPicker) {
      let handle;
      try {
        handle = await window.showDirectoryPicker({
          id: "proxys",
          mode: "read",
        });
      } catch (e) {
        return false;
      }
      plib.add(
        {
          name: handle.name,
          handle: handle,
          perm: "granted",
          files: null,
        },
        wanted,
      );
      await edb.set("root:" + handle.name, handle);
      const names = (await edb.get("roots")) || [];
      if (names.indexOf(handle.name) < 0)
        await edb.set("roots", names.concat(handle.name));
      return true;
    }
    return new Promise((res) => {
      const inp = $("#dirinp");
      inp.onchange = () => {
        const fs = Array.from(inp.files);
        inp.value = "";
        if (!fs.length) return res(false);
        const files = new Map();
        fs.forEach((f) => {
          if (!f.type || f.type.indexOf("image/") === 0)
            files.set(f.webkitRelativePath.split("/").slice(1).join("/"), f);
        });
        plib.add(
          {
            name: fs[0].webkitRelativePath.split("/")[0],
            handle: null,
            perm: "granted",
            files: files,
          },
          wanted,
        );
        res(true);
      };
      inp.click();
    });
  },
  async file(ref) {
    const p = plib.parse(ref),
      r = p && plib.find(p.root);
    if (!plib.ready(r)) return null;
    if (!r.handle) return r.files.get(p.path) || null;
    try {
      const segs = p.path.split("/");
      let d = r.handle;
      for (const s of segs.slice(0, -1)) d = await d.getDirectoryHandle(s);
      return await (await d.getFileHandle(segs[segs.length - 1])).getFile();
    } catch (e) {
      return null;
    }
  },
  async fromFileUrl(u) {
    let segs;
    try {
      segs = decodeURIComponent(u.replace(/^file:\/*/i, "")).split("/");
    } catch (e) {
      return null;
    }
    const low = segs.map((s) => s.toLowerCase());
    for (const r of plib.roots) {
      if (!plib.ready(r)) continue;
      const i = low.lastIndexOf(r.name.toLowerCase());
      if (i < 0) continue;
      const ref = "lib:" + r.name + "/" + segs.slice(i + 1).join("/");
      if (await plib.file(ref)) return ref;
    }
    return null;
  },
};
// État d'une image proxy : none | url | data | file | perm (dossier à réautoriser) | noroot (dossier inconnu) | missing
// nom lisible d'une image proxy : « lib:Proxys/Sekiro/Lame de la Mort.png » → « Lame de la Mort »
function proxyName(ref, res) {
  let s = (res && res.file && res.file.name) || "";
  if (!s && ref && !/^(data|p):/i.test(ref)) {
    s = String(ref).split(/[?#]/)[0].split("/").pop();
    try {
      s = decodeURIComponent(s);
    } catch (e) {}
  }
  return s.replace(/\.[a-z0-9]{2,5}$/i, "").trim();
}
async function resolveCustom(ref) {
  if (!ref) return { st: "none" };
  if (/^data:/.test(ref)) return { st: "data", url: ref };
  if (/^p:/.test(ref)) {
    const d = IMG.get(ref) || (await imgdb.get(ref));
    return d ? { st: "data", url: d, key: ref } : { st: "missing" };
  }
  if (/^https?:/i.test(ref)) return { st: "url", url: ref };
  if (/^file:/i.test(ref)) {
    const r2 = await plib.fromFileUrl(ref);
    if (!r2) return { st: "missing", legacy: true };
    ref = r2;
  }
  if (ref.slice(0, 4) === "lib:") {
    const p = plib.parse(ref);
    if (!p) return { st: "missing" };
    const r = plib.find(p.root);
    if (!r) return { st: "noroot", root: p.root };
    if (!plib.ready(r)) return { st: "perm", root: p.root };
    const f = await plib.file(ref);
    return f ? { st: "file", file: f } : { st: "missing", root: p.root };
  }
  return { st: "missing" };
}
