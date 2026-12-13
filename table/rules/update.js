// Met à jour table/rules/cr.js si Wizards a publié de nouvelles règles complètes :
// node table/rules/update.js
// Lit la page https://magic.wizards.com/en/rules, télécharge le fichier « TXT » qu'elle
// propose et, s'il diffère de la version embarquée, le passe à build.js. Lancé chaque
// semaine par .github/workflows/rules.yml, qui teste et commite le résultat.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const PAGE = "https://magic.wizards.com/en/rules";

// lien du fichier texte des règles complètes dans la page de Wizards
function findTxtUrl(html) {
  const m = String(html).match(
    /href="(https:\/\/media\.wizards\.com\/[^"]*MagicCompRules[^"]*\.txt)"/i,
  );
  return m ? encodeURI(decodeURI(m[1])) : null;
}

// texte des règles embarqué dans cr.js (null si absent)
function currentRaw(file) {
  if (!fs.existsSync(file)) return null;
  const sandbox = {};
  new Function("self", fs.readFileSync(file, "utf8") + "\nself.raw = CR_RAW;")(
    sandbox,
  );
  return sandbox.raw;
}

async function main() {
  const page = await fetch(PAGE);
  if (!page.ok) throw new Error(PAGE + " : HTTP " + page.status);
  const url = findTxtUrl(await page.text());
  if (!url) throw new Error("lien TXT introuvable sur " + PAGE);
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + " : HTTP " + r.status);
  const raw = (await r.text()).replace(/^﻿/, "").replace(/\r\n/g, "\n");
  if (raw === currentRaw(path.join(__dirname, "cr.js"))) {
    console.log("règles déjà à jour (" + url + ")");
    return;
  }
  const tmp = path.join(os.tmpdir(), "MagicCompRules.txt");
  fs.writeFileSync(tmp, raw);
  execFileSync(process.execPath, [path.join(__dirname, "build.js"), tmp], {
    stdio: "inherit",
  });
}

if (require.main === module)
  main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });

module.exports = { findTxtUrl, currentRaw };
