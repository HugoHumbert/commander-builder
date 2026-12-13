// Met à jour les règles complètes de la table : node table/rules/build.js MagicCompRules.txt
// Le fichier texte se télécharge sur https://magic.wizards.com/en/rules (lien « TXT »).
// Il devient table/rules/cr.js (CR_RAW), chargé à la demande par la table : un script
// classique, car une page ouverte en file:// ne peut pas lire un fichier par fetch.
const fs = require("node:fs");
const path = require("node:path");
const Rules = require("../rules.js");

const src = process.argv[2];
if (!src) {
  console.error("usage : node table/rules/build.js MagicCompRules.txt");
  process.exit(1);
}
const raw = fs
  .readFileSync(src, "utf8")
  .replace(/^\uFEFF/, "")
  .replace(/\r\n/g, "\n");
const db = Rules.parse(raw);
if (db.rules.length < 1000 || db.glossary.length < 200)
  throw new Error(
    "fichier inattendu : " +
      db.rules.length +
      " règles, " +
      db.glossary.length +
      " entrées de glossaire",
  );
const out =
  "// Règles complètes de Magic: The Gathering (Wizards of the Coast), en vigueur au " +
  db.date +
  ".\n// Généré par table/rules/build.js depuis le fichier texte officiel : ne pas modifier à la main.\n" +
  "var CR_RAW = " +
  JSON.stringify(raw) +
  ";\n";
fs.writeFileSync(path.join(__dirname, "cr.js"), out);
console.log(
  db.date +
    " : " +
    db.rules.length +
    " règles, " +
    db.glossary.length +
    " entrées de glossaire",
);
