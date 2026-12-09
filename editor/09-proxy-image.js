// Éditeur de decks : image du proxy (dossiers de proxys, fenêtre image, dos personnalisé).
// Script classique chargé par editeur-deck-commander.html, dans l'ordre des balises <script> :
// les fichiers partagent la portée globale (fonctions, const, let).
"use strict";
/* ================= image du proxy ================= */
// Champ proxyImg d'une carte :
//  - "https://…"               image web
//  - "file:///…"               ancien lien local (ne s'affiche que si le .html est ouvert depuis le disque)
//  - "lib:Dossier/sous/x.png"  fichier d'un dossier de proxys autorisé (voir lib)
const isLibRef = (r) => typeof r === "string" && r.startsWith("lib:");
function parseLibRef(r) {
  const s = r.slice(4),
    i = s.indexOf("/");
  return i < 0 ? null : { root: s.slice(0, i), path: s.slice(i + 1) };
}
// chemin Windows / Unix -> URL file:///
function toImgUrl(v) {
  v = v.trim().replace(/^"(.*)"$/, "$1");
  if (/^[a-z]:[\\/]/i.test(v))
    return "file:///" + encodeURI(v.replace(/\\/g, "/")).replace(/#/g, "%23");
  if (v.startsWith("/") && !v.startsWith("//"))
    return "file://" + encodeURI(v).replace(/#/g, "%23");
  return v;
}

/* ---- dossiers de proxys ---- */
// Chrome / Edge : handles de dossier (File System Access API) gardés dans
// IndexedDB ; la page lit les images sur le disque, rien n'est envoyé.
// Autres navigateurs : <input webkitdirectory>, à resélectionner à chaque session.
// Liste commune à tous les decks ; une image y est repérée par le nom du
// dossier + son chemin relatif, ce qui reste valable si le dossier bouge.
const canDirHandle = !!window.showDirectoryPicker;
const lib = {
  // { name, handle, perm: "granted" | "prompt" | "denied", files: Map(chemin -> File) | null }
  roots: [],
  urls: new Map(), // ref -> blob URL
  find: (name) => lib.roots.find((r) => r.name === name),
  ready: (r) => !!r && (r.handle ? r.perm === "granted" : !!r.files),
  needsAuth: () => lib.roots.filter((r) => !lib.ready(r)),
  async load() {
    lib.roots = [];
    for (const name of (await handles.get("roots")) || []) {
      const handle = canDirHandle ? await handles.get("root:" + name) : null;
      let perm = "prompt";
      try {
        if (handle) perm = await handle.queryPermission({ mode: "read" });
      } catch (e) {}
      lib.roots.push({ name, handle, perm, files: null });
    }
  },
  async save(root) {
    if (root && root.handle)
      await handles.set("root:" + root.name, root.handle);
    await handles.set(
      "roots",
      lib.roots.map((r) => r.name),
    );
  },
  // ajoute (ou remplace, même nom) un dossier ; renvoie l'ancien s'il y en avait un
  async add(root) {
    const old = lib.find(root.name);
    if (old) lib.roots[lib.roots.indexOf(old)] = root;
    else lib.roots.push(root);
    lib.forget(root.name);
    await lib.save(root);
    return old;
  },
  async remove(name) {
    lib.roots = lib.roots.filter((r) => r.name !== name);
    lib.forget(name);
    await handles.set("root:" + name, null);
    await lib.save();
  },
  forget(name) {
    for (const k of [...lib.urls.keys()])
      if (k.startsWith("lib:" + name + "/")) lib.urls.delete(k);
  },
  async authorize(r) {
    try {
      r.perm = await r.handle.requestPermission({ mode: "read" });
    } catch (e) {}
    lib.forget(r.name);
    return r.perm === "granted";
  },
  // File désigné par une ref, ou null
  async file(ref) {
    const p = parseLibRef(ref),
      r = p && lib.find(p.root);
    if (!lib.ready(r)) return null;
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
  async url(ref) {
    if (lib.urls.has(ref)) return lib.urls.get(ref);
    const f = await lib.file(ref);
    if (!f) return null;
    const u = URL.createObjectURL(f);
    lib.urls.set(ref, u);
    return u;
  },
  // pourquoi une ref ne s'affiche pas : "noroot" | "perm" | "notfound"
  why(ref) {
    const p = parseLibRef(ref),
      r = p && lib.find(p.root);
    return !r ? "noroot" : !lib.ready(r) ? "perm" : "notfound";
  },
  // retrouve un fichier (handle déposé / choisi, ou File) dans les dossiers -> ref
  async locate(src) {
    if (src.kind === "file" && typeof src.getFile === "function") {
      for (const r of lib.roots) {
        if (!r.handle || r.perm !== "granted") continue;
        try {
          const p = await r.handle.resolve(src);
          if (p && p.length) return "lib:" + r.name + "/" + p.join("/");
        } catch (e) {}
      }
      return null;
    }
    // File seul (repli) : même nom et même taille dans un dossier sélectionné
    for (const r of lib.roots)
      if (r.files)
        for (const [p, f] of r.files)
          if (f.name === src.name && f.size === src.size)
            return "lib:" + r.name + "/" + p;
    return null;
  },
  // ancien lien file:/// -> ref, si un dossier accessible contient le fichier
  async fromFileUrl(u) {
    let segs;
    try {
      segs = decodeURIComponent(u.replace(/^file:\/*/i, "")).split("/");
    } catch (e) {
      return null;
    }
    const low = segs.map((s) => s.toLowerCase());
    for (const r of lib.roots) {
      if (!lib.ready(r)) continue;
      const i = low.lastIndexOf(r.name.toLowerCase());
      if (i < 0) continue;
      const ref = "lib:" + r.name + "/" + segs.slice(i + 1).join("/");
      if (await lib.file(ref)) return ref;
    }
    return null;
  },
};
// URL affichable d'une ref (null si inaccessible)
const imgUrl = async (ref) =>
  !ref ? null : isLibRef(ref) ? lib.url(ref) : ref;
function libWhyText(ref) {
  const root = (parseLibRef(ref) || { root: "?" }).root,
    w = lib.why(ref);
  return t(
    w === "noroot" ? "imgNoRoot" : w === "perm" ? "imgNeedPerm" : "imgNotInLib",
  )(root);
}
async function paintImgBtn(btn, ref) {
  btn.dataset.ref = ref || "";
  btn.classList.toggle("on", !!ref);
  btn.classList.remove("miss");
  btn.title = t("imgTip");
  btn.style.backgroundImage = "";
  if (!ref) return;
  const u = await imgUrl(ref);
  if (btn.dataset.ref !== ref) return; // repeint entre-temps
  if (u)
    btn.style.backgroundImage = `url("${u.replace(/["\s()]/g, encodeURIComponent)}")`;
  else {
    btn.classList.add("miss");
    btn.title = libWhyText(ref);
  }
}
// les liens file:/// contenus dans un dossier accessible deviennent des refs lib
async function convertLegacy() {
  let n = 0;
  for (const d of decks)
    for (const c of d.cards)
      if (/^file:/i.test(c.proxyImg || "")) {
        const ref = await lib.fromFileUrl(c.proxyImg);
        if (ref) {
          c.proxyImg = ref;
          n++;
        }
      }
  if (n) {
    saveAll();
    toast(t("libConverted")(n));
  }
}

/* ---- fenêtre des dossiers ---- */
const libDlg = $("#libDlg"),
  libDirInp = $("#libDirInp");
let libPending = null; // { src, apply } : image à relier dès qu'un dossier la contient
function paintLibBtn() {
  const n = lib.needsAuth().length,
    b = $("#libBtn");
  b.classList.toggle("warn", n > 0);
  b.title = n ? t("ttLibWarn")(n) : t("ttLib");
}
function renderLib() {
  const note = $("#libNote");
  note.textContent = libPending ? t("libPending")(libPending.src.name) : "";
  note.style.display = libPending ? "" : "none";
  const box = $("#libList");
  box.innerHTML = lib.roots.length
    ? ""
    : `<div class="libempty">${esc(t("libEmpty"))}</div>`;
  for (const r of lib.roots) {
    const ok = lib.ready(r);
    const row = document.createElement("div");
    row.className = "librow";
    row.innerHTML = `<span class="lname">📁 ${esc(r.name)}</span><span class="lst ${ok ? "ok" : "warn"}">${esc(t(ok ? "libOk" : r.handle ? "libPerm" : "libReselect"))}</span>${ok ? "" : `<button class="btn lauth">${esc(t("libAuth"))}</button>`}<button class="rm" title="${esc(t("libRemove"))}">✕</button>`;
    const a = row.querySelector(".lauth");
    if (a)
      a.onclick = async () => {
        if (!r.handle) return libDirInp.click();
        await lib.authorize(r);
        await afterLibChange();
      };
    row.querySelector(".rm").onclick = async () => {
      await lib.remove(r.name);
      await afterLibChange();
    };
    box.appendChild(row);
  }
  $("#libHelp").textContent =
    t("libHelp") + (canDirHandle ? "" : " " + t("libHelpFallback"));
  paintLibBtn();
}
function openLibDlg() {
  renderLib();
  if (!libDlg.open) libDlg.showModal();
}
async function afterLibChange(msg) {
  await convertLegacy();
  if (libPending) {
    const ref = await lib.locate(libPending.src);
    if (ref) {
      const p = libPending;
      libPending = null;
      p.apply(ref);
      libDlg.close();
    }
  }
  if (msg) toast(msg);
  renderLib();
  render();
  if (imgDlg.open) paintImgPrev();
}
async function addLibRoot() {
  if (!canDirHandle) return libDirInp.click();
  let handle;
  try {
    handle = await showDirectoryPicker({ id: "proxys", mode: "read" });
  } catch (e) {
    return; // annulé
  }
  let perm = "granted";
  try {
    perm = await handle.queryPermission({ mode: "read" });
  } catch (e) {}
  const old = await lib.add({
    name: handle.name,
    handle,
    perm,
    files: null,
  });
  await afterLibChange(old ? t("libReplaced")(handle.name) : null);
}
libDirInp.onchange = async () => {
  const fs = [...libDirInp.files];
  libDirInp.value = "";
  if (!fs.length) return;
  const name = fs[0].webkitRelativePath.split("/")[0];
  const files = new Map();
  for (const f of fs)
    if (!f.type || f.type.startsWith("image/"))
      files.set(f.webkitRelativePath.split("/").slice(1).join("/"), f);
  const old = await lib.add({
    name,
    handle: null,
    perm: "granted",
    files,
  });
  await afterLibChange(old && lib.ready(old) ? t("libReplaced")(name) : null);
};
$("#libBtn").onclick = openLibDlg;
$("#libAdd").onclick = addLibRoot;
$("#libClose").onclick = () => {
  libPending = null;
  libDlg.close();
};

/* ---- glisser-déposer / choix d'un fichier ---- */
const isImgDrag = (e) =>
  !dragItem &&
  [...e.dataTransfer.types].some((x) => x === "Files" || x === "text/uri-list");
// à appeler pendant l'événement drop : le DataTransfer est vidé ensuite
function takeDrop(dt) {
  const it0 = dt.items && dt.items[0];
  const uri = (dt.getData("text/uri-list") || "")
    .split(/\r?\n/)
    .find((l) => l && !l.startsWith("#"));
  return {
    file: (dt.files && dt.files[0]) || null,
    handle:
      it0 && it0.kind === "file" && it0.getAsFileSystemHandle
        ? it0.getAsFileSystemHandle().catch(() => null)
        : null,
    uri: uri ? uri.trim() : "",
  };
}
// relie une image déposée / choisie ; apply(ref) reçoit la référence
async function linkImage(d, apply) {
  if (d.file && d.file.type && !d.file.type.startsWith("image/"))
    return toast(t("imgNotImg"));
  if (/^https?:/i.test(d.uri)) return apply(d.uri);
  const h = d.handle ? await d.handle : null;
  const src = h && h.kind === "file" ? h : d.file;
  let ref = src ? await lib.locate(src) : null;
  if (!ref && /^file:/i.test(d.uri)) ref = await lib.fromFileUrl(d.uri);
  if (ref) return apply(ref);
  if (src) {
    // fichier hors des dossiers accessibles : on demande d'en ajouter un
    libPending = { src, apply };
    return openLibDlg();
  }
  if (d.uri) apply(d.uri);
}
function dropZone(el, onDrop) {
  el.addEventListener("dragover", (e) => {
    if (!isImgDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
    el.classList.add("imgdrop");
  });
  el.addEventListener("dragleave", (e) => {
    if (!el.contains(e.relatedTarget)) el.classList.remove("imgdrop");
  });
  el.addEventListener("drop", (e) => {
    el.classList.remove("imgdrop");
    if (!isImgDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    onDrop(takeDrop(e.dataTransfer));
  });
}
// évite que le navigateur ouvre l'image lâchée hors d'une zone
for (const ev of ["dragover", "drop"])
  addEventListener(ev, (e) => {
    if ([...e.dataTransfer.types].includes("Files")) e.preventDefault();
  });

/* ---- fenêtre image du proxy ---- */
const imgDlg = $("#imgDlg"),
  imgInp = $("#imgInp"),
  imgPrevBox = $("#imgPrev"),
  imgStatus = $("#imgStatus"),
  imgFile = $("#imgFile");
let imgTarget = null,
  imgRef = "", // référence en cours d'édition
  imgPaintId = 0;
function setImgStatus(cls, txt) {
  imgStatus.className = "istatus" + (cls ? " " + cls : "");
  imgStatus.textContent = txt || "";
}
const fileLabel = (u) => {
  try {
    return decodeURIComponent(u.split(/[\\/]/).pop().split("?")[0]) || u;
  } catch (_) {
    return u;
  }
};
function paintImgLib() {
  const n = lib.needsAuth().length,
    none = !lib.roots.length;
  $("#imgLibTxt").textContent = none
    ? t("imgLibNone")
    : n
      ? t("imgLibWarn")(n)
      : "📁 " + lib.roots.map((r) => r.name).join(", ");
  $("#imgLib").classList.toggle("need", none || n > 0);
  $("#imgLibBtn").textContent = t(
    none ? "imgLibAdd" : n ? "libAuth" : "imgLibManage",
  );
}
async function paintImgPrev() {
  const id = ++imgPaintId,
    ref = imgRef;
  $("#imgRemove").style.visibility =
    imgTarget && imgRefs[imgSide] ? "visible" : "hidden";
  paintImgLib();
  imgPrevBox.innerHTML = "";
  imgPrevBox.classList.toggle("has", !!ref);
  const broken = () =>
    (imgPrevBox.innerHTML = `<div><div class="ico">⚠</div><div class="sm">${esc(t("imgDropSm"))}</div></div>`);
  if (!ref) {
    imgPrevBox.innerHTML = `<div><div class="ico">🖼</div><div class="big">${esc(t("imgDropBig"))}</div><div class="sm">${esc(t("imgDropSm"))}</div></div>`;
    setImgStatus("", "");
    return;
  }
  setImgStatus("", "…");
  const u = await imgUrl(ref);
  if (id !== imgPaintId) return;
  if (!u) {
    broken();
    setImgStatus("err", libWhyText(ref));
    return;
  }
  const im = document.createElement("img");
  im.alt = "";
  im.onerror = () => {
    if (id !== imgPaintId) return;
    broken();
    setImgStatus("err", isLibRef(ref) ? libWhyText(ref) : t("imgErr"));
  };
  im.src = u;
  const ovl = document.createElement("div");
  ovl.className = "ovl";
  ovl.textContent = t("imgReplace");
  imgPrevBox.append(im, ovl);
  if (isLibRef(ref)) {
    // le fichier a été lu : il existe
    const p = parseLibRef(ref);
    setImgStatus("ok", t("imgInLib")(p.root, p.path));
  } else
    im.onload = () =>
      id === imgPaintId && setImgStatus("ok", "✓ " + fileLabel(u));
}
const dlgApply = (ref) => {
  imgRef = ref;
  imgInp.value = isLibRef(ref) ? "" : ref;
  paintImgPrev();
};
// Carte double face : un proxy pour le recto (proxyImg) et un pour le verso (proxyImg2).
let imgSide = 0,
  imgRefs = ["", ""];
function isDfc(it) {
  if (it.back !== undefined) return false;
  if (it.tok) return true; // un jeton peut avoir un verso (ex. L'Anneau vous tente)
  const c = cardOf(it.name);
  return !!(c && c.card_faces && !c.image_uris) || !!it.proxyImg2;
}
function faceNames(it) {
  if (it.tok) {
    const n = it.tok.name.split(" // ");
    return [n[0] || "", n[1] || ""];
  }
  const c = cardOf(it.name),
    f = (c && c.card_faces) || [];
  return [
    (f[0] && f[0].name) || it.name.split(" // ")[0],
    (f[1] && f[1].name) || it.name.split(" // ")[1] || "",
  ];
}
function paintSides() {
  const box = $("#imgSides"),
    on = !!imgTarget && isDfc(imgTarget);
  box.hidden = !on;
  if (!on) return;
  const n = faceNames(imgTarget);
  box.querySelectorAll("button").forEach((b) => {
    const k = +b.dataset.side;
    b.classList.toggle("on", k === imgSide);
    b.classList.toggle("has", !!imgRefs[k]);
    b.textContent =
      (k ? t("imgBack") : t("imgFront")) + (n[k] ? " · " + n[k] : "");
  });
}
// le champ lien prime ; vide, on garde l'éventuel fichier d'un dossier
function dlgValue() {
  return imgInp.value.trim()
    ? toImgUrl(imgInp.value)
    : isLibRef(imgRef)
      ? imgRef
      : "";
}
function showSide(k) {
  imgRefs[imgSide] = dlgValue();
  imgSide = k;
  imgRef = imgRefs[k];
  imgInp.value = isLibRef(imgRef) ? "" : imgRef;
  paintSides();
  paintImgPrev();
}
$("#imgSides").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) showSide(+b.dataset.side);
};
// dos des cartes du deck : même fenêtre, cible { back }
function openBackDlg() {
  imgTarget = { back: active().back || "" };
  imgSide = 0;
  imgRefs = [imgTarget.back, ""];
  $("#imgTitle").textContent = t("backTitle");
  $("#imgCard").innerHTML = `<span class="icard">${esc(active().name)}</span>`;
  imgRef = imgRefs[0];
  imgInp.value = isLibRef(imgRef) ? "" : imgRef;
  paintSides();
  paintImgPrev();
  imgDlg.showModal();
  setTimeout(() => imgPrevBox.focus(), 30);
}
async function paintBackBtn() {
  const b = $("#backBtn");
  if (!b) return;
  const ref = active().back || "",
    bk = b.querySelector(".bk");
  b.dataset.ref = ref;
  b.classList.toggle("on", !!ref);
  b.classList.remove("miss");
  b.title = t("ttBack");
  bk.style.backgroundImage = "";
  if (!ref) return;
  const u = await imgUrl(ref);
  if (b.dataset.ref !== ref) return;
  if (u)
    bk.style.backgroundImage = `url("${u.replace(/["\s()]/g, encodeURIComponent)}")`;
  else {
    b.classList.add("miss");
    b.title = t("ttBack") + " — " + libWhyText(ref);
  }
}
$("#backBtn").onclick = openBackDlg;
// image d'un jeton perso : même fenêtre, cible { tok }
function openTokImg(tk) {
  imgTarget = { tok: tk };
  imgSide = 0;
  imgRefs = [tk.img || "", tk.img2 || ""];
  $("#imgTitle").textContent = t("tokImgTitle");
  $("#imgCard").innerHTML =
    `<span class="icard">${esc(tk.name || t("tokName"))}</span>`;
  imgRef = imgRefs[0];
  imgInp.value = isLibRef(imgRef) ? "" : imgRef;
  paintSides();
  paintImgPrev();
  imgDlg.showModal();
  setTimeout(() => imgPrevBox.focus(), 30);
}
function openImgDlg(it, side) {
  imgTarget = it;
  $("#imgTitle").textContent = t("imgTitle");
  imgSide = side && isDfc(it) ? 1 : 0;
  imgRefs = [it.proxyImg || "", it.proxyImg2 || ""];
  const base = displayName(it),
    vari = (it.variant || "").trim();
  $("#imgCard").innerHTML = vari
    ? `<span class="icard">${esc(vari)}</span> <span class="ibase">↔ ${esc(base)}</span>`
    : `<span class="icard">${esc(base)}</span>`;
  imgRef = imgRefs[imgSide];
  imgInp.value = isLibRef(imgRef) ? "" : imgRef;
  paintSides();
  paintImgPrev();
  imgDlg.showModal();
  setTimeout(() => imgPrevBox.focus(), 30);
}
function commitImg(v) {
  if (!imgTarget) return;
  imgDlg.close();
  imgRefs[imgSide] = v;
  const it = imgTarget;
  if (it.tok) {
    const tk = it.tok;
    if (imgRefs[0] === (tk.img || "") && imgRefs[1] === (tk.img2 || "")) return;
    pushUndo();
    tk.img = imgRefs[0];
    if (imgRefs[1]) tk.img2 = imgRefs[1];
    else delete tk.img2;
    saveAll();
    renderTokens();
    return;
  }
  if (it.back !== undefined) {
    const d = active();
    if (v === (d.back || "")) return;
    pushUndo();
    if (v) d.back = v;
    else delete d.back;
    saveAll();
    paintBackBtn();
    return;
  }
  if (imgRefs[0] === (it.proxyImg || "") && imgRefs[1] === (it.proxyImg2 || ""))
    return;
  pushUndo();
  it.proxyImg = imgRefs[0];
  if (imgRefs[1]) it.proxyImg2 = imgRefs[1];
  else delete it.proxyImg2;
  saveAll();
  render();
}
async function pickImage() {
  if (!window.showOpenFilePicker) return imgFile.click();
  const start = lib.roots.find((r) => r.handle && r.perm === "granted");
  let h;
  try {
    [h] = await showOpenFilePicker({
      types: [
        {
          description: "Images",
          accept: {
            "image/*": [".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"],
          },
        },
      ],
      ...(start ? { startIn: start.handle } : {}),
    });
  } catch (e) {
    return; // annulé
  }
  linkImage({ file: null, handle: Promise.resolve(h), uri: "" }, dlgApply);
}
let imgTimer;
imgInp.addEventListener("input", () => {
  imgRef = toImgUrl(imgInp.value);
  clearTimeout(imgTimer);
  imgTimer = setTimeout(paintImgPrev, 250);
});
imgInp.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("#imgOk").click();
  }
});
imgPrevBox.onclick = pickImage;
imgPrevBox.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    pickImage();
  }
});
imgFile.onchange = () => {
  const f = imgFile.files[0];
  imgFile.value = "";
  if (f) linkImage({ file: f, handle: null, uri: "" }, dlgApply);
};
dropZone(imgPrevBox, (d) => linkImage(d, dlgApply));
$("#imgLibBtn").onclick = openLibDlg;
$("#imgOk").onclick = () => commitImg(dlgValue());
$("#imgRemove").onclick = () => commitImg("");
$("#imgCancel").onclick = () => imgDlg.close();
