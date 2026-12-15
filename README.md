# Commander Builder

Un éditeur de decks **Magic: The Gathering — Commander** léger, autonome et bilingue (FR/EN), pensé notamment pour les projets de **decks à reskin / proxys** : chaque carte peut recevoir un _nom de variante_ et un _statut de proxy_.

Aucune installation, aucun build, aucun serveur : de simples pages HTML. Ouvre `editeur-deck-commander.html` dans un navigateur (en gardant les dossiers `editor/` et `table/` à côté) et c'est parti.

---

## ✨ Fonctionnalités

- **Multi-decks** : créer, renommer, dupliquer, supprimer des decks. Sélecteur de deck actif.
- **Recherche de cartes** via l'API [Scryfall](https://scryfall.com/) avec **autocomplétion FR + EN** (tape « contresort » → trouve _Counterspell_).
- **Symboles de mana visuels** (vrais SVG Scryfall) et **aperçu de la vraie carte au survol** (tap sur mobile).
- **Nom de variante éditable** par carte (ex. `Judith, the Scourge Diva` → « Dame Papillon »).
- **Statut de proxy** par carte : pastille cliquable **gris (à faire) → jaune (en cours) → vert (fait)**.
- **Image du proxy** par carte : bouton 🖼, ou **glisser-déposer** une image directement sur la ligne de la carte. Les images de ton ordinateur sont lues dans tes **dossiers de proxys 📁**, sans être envoyées nulle part (voir plus bas). On peut aussi coller un lien web. Miniature + aperçu au survol.
- **Plusieurs images pour une même carte** (ex. des marais aux illustrations différentes) : sur une ligne d'au moins 2 copies, le bouton ⧉ à droite de la variante passe une copie sur une **nouvelle ligne** du même nom, juste en dessous, avec sa propre variante, sa propre image de proxy et son propre statut. Les + / − de chaque ligne répartissent ensuite les copies. La légalité compte toutes les lignes d'une carte ensemble, et la table charge chaque ligne avec son image.
- **Dos des cartes** du deck : bouton à côté de 📁 dans la barre du deck, même fenêtre que l'image d'un proxy (fichier d'un dossier de proxys ou lien web). Sur la table de jeu, ce dos s'affiche sur ta pioche, tes cartes face cachée et ta main vue par les adversaires.
- **Jetons perso** du deck : bouton 🪙 à côté du dos des cartes. Chaque jeton a un nom, un type (ex. « Créature — Loup »), une force / endurance et une image choisie comme celle d'un proxy (fichier d'un dossier de proxys, lien, ou glisser-déposer). À la table, ils apparaissent en premier dans « Créer un jeton » ; sans image, le jeton s'affiche en carte texte. Un jeton peut être **recto verso** (ex. le proxy de _L'Anneau vous tente_) : nomme-le « L'Anneau // L'Anneau vous tente » et donne une image à chaque face (onglets Recto / Verso de la fenêtre d'image) ; à la table, il se transforme comme une carte double face. Ils suivent le deck : copie, export et import JSON.
- **Commandant** : désigne une carte comme commandant (couronne ♛) ; groupe dédié en tête de liste.
- **Compagnon** : le bouton ◈ apparaît sur les cartes qui ont la capacité Compagnon ; un seul par deck, hors des 100 cartes (groupe « Compagnon », section `Companion` de l'export texte, catégorie `[Companion]` d'Archidekt). À la table, il commence dans la zone de commandement ; clic droit → « Payer {3} : mettre le compagnon en main ».
- **Groupement** par **Type**, **Coût** (avec une catégorie _Coût X_ à part), **Couleur**, ou **Custom**.
- **Groupes personnalisés** : créer / renommer / réordonner / supprimer des groupes, et y **déplacer les cartes** en **glisser-déposer** (ou via un menu par carte).
- **Groupes repliables** (clic sur l'en-tête) + bouton _tout replier / déplier_.
- **Filtre** de recherche dans la liste du deck.
- **Contrôle de légalité Commander** : total ≠ 100, commandant manquant, **doublons** (avec exceptions : terrains de base, cartes « any number », et « up to N » comme les _Nazgûl_ jusqu'à 9), et **cartes hors identité de couleur** du commandant.
- **Répartition des couleurs** en direct + compteur `X / 100`.
- **Langue FR / EN** (par défaut FR) qui pilote : le texte de l'interface, l'**aperçu de la carte**, et la langue affichée dans l'autocomplétion (la recherche reste bilingue dans les deux cas). En FR, les noms des cartes se traduisent en arrière-plan : un nom pas encore traduit est grisé avec un reflet qui le traverse, et « Traduction 23 / 89 » à côté du choix de langue montre où en est le deck. Une carte ajoutée passe devant les autres, et son nom français s'affiche tout de suite quand l'autocomplétion le connaît. Ce réglage est **commun à l'éditeur et à la table** : le changer d'un côté le change de l'autre (aussi dans un onglet déjà ouvert).
- **Sauvegarde automatique** locale (aucune donnée envoyée à un serveur tiers hormis les requêtes à Scryfall).

---

## 🚀 Utilisation

1. Télécharge `editeur-deck-commander.html`.
2. **Ouvre-le dans ton navigateur** (double-clic).

> ⚠️ **Important** : les visuels, symboles de mana, la recherche et l'autocomplétion nécessitent un accès réseau à Scryfall. Ouvre bien le fichier dans un vrai navigateur (certains aperçus intégrés bloquent les requêtes externes). L'outil affiche un message si Scryfall est injoignable.

### Ajouter des cartes

Tape un nom (FR ou EN) dans le champ de recherche, choisis dans l'autocomplétion (flèches ↑/↓ + Entrée, ou clic).

### Groupes personnalisés

Passe le groupement sur **Custom** → une barre apparaît avec **☷ Gérer les groupes**. Crée tes groupes, puis **glisse-dépose** les cartes entre eux (ou utilise le petit menu déroulant de chaque carte). Le commandant suit son groupe s'il en a un assigné.

---

## 📥 Import / 📤 Export

**Import** (bouton ↑) — colle un texte ou téléverse un fichier, choisis la destination, puis **Importer**. **« Nouveau deck »** (choix par défaut) crée un deck, **« Ajouter au deck courant »** ajoute les cartes au deck ouvert (une carte déjà présente n'est pas doublée : elle prend la plus grande des deux quantités), **« Remplacer le deck courant »** remplace sa liste par celle de l'import (pratique pour reprendre un deck retravaillé sur Archidekt : les cartes absentes de la liste sont retirées et nommées). Dans les deux cas, une carte déjà présente garde sa variante, son proxy et son statut, et Ctrl+Z annule l'import. Une liste sans section Commander (ou sans marque foil) ne retire pas le commandant (ni le foil) du deck. Formats reconnus :

- **Texte** : `1 Nom de carte` par ligne (sections `Commander` / `Deck` optionnelles).
- **Format Archidekt** : `1x Nom (SET) 123 [Catégorie]` — les catégories, marqueurs `^Have^` et `*Foil*` sont gérés, et la catégorie `[Commander]` désigne le commandant.
- **Édition choisie** : quand la liste donne l'édition et le numéro de collection (« 1x Lightning Bolt (2X2) 117 », formats Archidekt, Moxfield, Arena), c'est cette impression qui est affichée, dans l'éditeur comme à la table, et elle est gardée à l'export. En français : la version française de cette édition si elle existe, sinon son image anglaise (le nom reste traduit). Une édition ou un numéro qui désigne une autre carte est ignoré.
- **MTGA** : `1 Nom (SET) 123`.
- **JSON** : format natif de l'outil (voir ci-dessous).

**Export** (bouton ↓) — au choix :

- **Texte** (`1 Nom`, universel ; les lignes d'une même carte n'en font qu'une).
- **Texte + variantes** (`1 Nom  //  Variante` ; une ligne par variante, réimportée telle quelle).
- **Archidekt** (`1x Nom (SET) 123 [Catégorie]`). Archidekt ne connaît pas les proxys : les lignes d'une même carte qui ne diffèrent que par l'image ou la variante sont regroupées (« 12x Swamp ») ; une ligne d'une **autre édition** reste à part (Archidekt sait garder plusieurs éditions d'une même carte).
- **JSON** (conserve **tout** : noms de variantes, groupes et ordre des groupes, statut de proxy, commandant).

Copie dans le presse-papier ou enregistre un fichier `.txt` / `.json`.

### 💾 Sauvegarde rapide

Le bouton **💾** (ou **Ctrl+S**) réécrit directement le fichier du dernier export du deck, sans redemander où l'enregistrer. La première fois, il demande où créer le fichier (JSON par défaut). Un export via _Enregistrer sous…_ devient le nouveau fichier de sauvegarde rapide du deck, dans son format. Une pastille verte sur 💾 indique qu'un fichier est lié. Ce lien est retenu par deck, même après un rechargement de la page.

> Nécessite **Chrome** ou **Edge** (API d'accès aux fichiers). Sur les autres navigateurs, la sauvegarde rapide se contente de télécharger le fichier.

### Format JSON

```json
{
  "name": "Mon deck",
  "groups": ["Rampe", "Removal", "Wincons"],
  "back": "lib:Proxys/Marchesa/dos.png",
  "cards": [
    {
      "name": "Marchesa, the Black Rose",
      "qty": 1,
      "variant": "Genichiro",
      "group": "",
      "cmd": true,
      "status": "done",
      "proxyImg": "lib:Proxys/Marchesa/genichiro.png"
    },
    {
      "name": "Sol Ring",
      "qty": 1,
      "variant": "",
      "group": "Rampe",
      "cmd": false,
      "status": "wip"
    }
  ]
}
```

Le deck peut aussi avoir `back` (dos des cartes) et `tokens` : jetons perso `{ name, tl, pt, img }` (type, force / endurance, image au même format que `proxyImg`).

Champs par carte : `name` (nom anglais canonique), `qty`, `variant` (nom de reskin), `group` (groupe custom), `cmd` (commandant), `status` (`todo` / `wip` / `done`), `foil`, `proxyImg` (image du proxy : `lib:<dossier>/<chemin>` pour un fichier d'un dossier de proxys, sinon une URL `https://…`, ou un ancien lien `file:///…`), et pour une carte double face `proxyImg2` (image du verso, même format). Au niveau du deck, `back` (facultatif) est l'image du dos des cartes, au même format que `proxyImg`.

---

## 📁 Dossiers de proxys (images locales)

Les images de tes proxys restent **sur ton ordinateur** : la page les lit directement dans les dossiers que tu autorises, rien n'est envoyé sur un serveur. Ça fonctionne aussi quand l'outil est hébergé en ligne.

- Bouton **📁** : ajoute un ou plusieurs dossiers. Les **sous-dossiers sont inclus** : autoriser `Proxys` couvre `Proxys/Rakdos/…`, `Proxys/Communs/…`, etc. La liste est commune à tous les decks.
- Glisse une image depuis l'explorateur sur la ligne d'une carte : le dossier et le chemin exact sont retrouvés automatiquement. Si l'image n'est dans aucun dossier autorisé, la page propose d'en ajouter un, puis la lie toute seule.
- Une image est enregistrée sous la forme _dossier + chemin_ (`lib:Proxys/Rakdos/Judith.png`), pas sous la forme d'un chemin absolu. Si tu déplaces le dossier ou changes d'ordinateur, il suffit de ré-autoriser un dossier du même nom.
- Après un rechargement, Chrome redemande une confirmation : la pastille dorée sur 📁 le signale, et un clic sur **Autoriser** suffit pour tout le dossier.
- Les anciens liens `file:///…` sont convertis automatiquement dès qu'un dossier autorisé contient le fichier.

> **Chrome / Edge** retiennent l'accès aux dossiers. Sur **Firefox**, il faut resélectionner les dossiers à chaque session, et les images y sont retrouvées par nom et taille de fichier.

---

## 🎲 Table de jeu multijoueur

`table-de-jeu-commander.html` est une table de jeu en ligne pour jouer tes decks **avec leurs images de proxy**, à la manière de playgroup.gg : chacun voit le plateau de tout le monde, et personne n'applique les règles à ta place (comme autour d'une vraie table).

**En ligne** : [hugohumbert.github.io/commander-builder](https://hugohumbert.github.io/commander-builder/) (éditeur et table sur le même site, publiés depuis `main` par GitHub Pages).

**Lancer une partie**

1. Dans l'éditeur, clique sur **▶** : la table s'ouvre sur le deck actif. Tu peux aussi ouvrir `table-de-jeu-commander.html` directement.
2. **Créer une table**, puis clique sur le code (en haut à gauche) pour le copier et l'envoyer aux autres joueurs.
3. Les autres ouvrent la même page, saisissent le code, cliquent sur **Rejoindre** et chargent leur deck.

La connexion est directe entre les joueurs (pair-à-pair, via PeerJS) : il n'y a pas de serveur de jeu. Celui qui crée la table doit rester connecté ; s'il recharge la page, il peut **reprendre sa table** avec le même code. Chaque joueur a besoin de la page : le plus simple est de l'héberger (GitHub Pages par exemple), sinon chacun ouvre sa copie du fichier.

Si un joueur reste sur « Connexion impossible pour l'instant », son réseau et celui de l'hôte ne parviennent pas à se joindre directement (4G, VPN, wifi d'entreprise ou d'école, certaines box) : la table réessaie toute seule, mais il vaut mieux changer de réseau, couper le VPN, ou faire héberger la table par un joueur sur une connexion domestique classique.

**Decks et images de proxy**

- La fenêtre **Charger un deck** montre **une seule liste** : les **decks de l'éditeur** (même navigateur, les deux pages ouvertes depuis le même dossier ou le même site), puis les decks **importés** à la table (export JSON ou liste texte), avec leur nombre de cartes et de proxys. Les decks de l'éditeur sont **toujours dans leur dernière version** : l'éditeur enregistre chaque modification dans le navigateur, sans qu'il faille cliquer sur Enregistrer (ce bouton-là écrit un fichier), et la liste suit même un éditeur ouvert dans un autre onglet. Un deck importé se retire de la liste avec **×**.
- Les **images de proxy** du deck sont reprises : liens web tels quels, et fichiers des **dossiers de proxys 📁** de l'éditeur. Si Chrome redemande l'accès à un dossier, un bouton **Réautoriser le dossier** apparaît ; si le dossier est inconnu de ce navigateur, **Choisir le dossier** l'ajoute (il est alors aussi connu de l'éditeur).
- Une image locale est réduite puis **envoyée aux autres joueurs** de la table, pour qu'ils voient tes proxys. Une carte sans proxy affiche l'image Scryfall, avec le nom de variante en étiquette. **Chaque joueur voit les cartes dans sa langue** (réglage « Langue des cartes » de la table, le même que celui de l'éditeur ; à défaut, la langue du navigateur) : en français, l'**impression française** de chaque carte qui en a une et son nom français, y compris dans le journal ; en anglais, l'image et le nom anglais. Le nom de variante reste prioritaire, et un proxy perso reste montré tel quel. Les impressions déjà trouvées par l'éditeur sont réutilisées, les autres sont cherchées sur Scryfall en une seule recherche groupée, puis mémorisées.

**Le plateau**

- Chaque joueur a son **champ de bataille** et ses piles : **zone de commandement**, **bibliothèque** (face cachée), **cimetière** et **exil**. Ta **main** est en bas.
- **Glisser-déposer** entre toutes les zones (et vers le champ de bataille d'un adversaire pour lui donner le contrôle). Une carte lâchée sur ta bibliothèque va sur le dessus ; avec **Maj** enfoncée en la lâchant, un menu propose le dessus, le dessous ou de la mélanger dedans. Les terrains joués se rangent en bas, le reste en haut.
- **Clic** sur un permanent : engager / dégager. **Clic** sur la bibliothèque : piocher. **Clic** sur une carte en main : la jouer (glisser-déposer pour choisir où la poser).
- **Clic droit** partout : carte (marqueurs, dont les plus courants en un clic : charge, histoire, temps, bouclier, étourdissement, quête, huile, défense ; face cachée, transformer, copie en jeton, déplacements, donner le contrôle… ; les familles d'actions, comme Marqueurs, Force / endurance, Type et copie ou Commandant, sont rangées dans des sous-menus qui s'ouvrent au survol ou d'un clic, pour garder un menu court), bibliothèque (piocher X, mélanger, **chercher une carte / un terrain / un terrain de base**, regarder ou révéler le dessus : sous-menus de 1 à 5 cartes, ou X cartes, meuler, exiler), cimetière et exil, main (aussi depuis le clic droit d'une carte de la main, utile quand la main est pleine : révéler, défausser au hasard ou défausser toute la main), joueur, champ de bataille (jetons via Scryfall).
- **Fenêtre de cartes** (bibliothèque, X cartes du dessus, cimetière, exil) : clique sur des cartes pour les sélectionner, puis la barre du haut agit sur toute la sélection (main, champ, cimetière, exil, dessus, dessous, révéler). Dans « X cartes du dessus », une carte traitée quitte la fenêtre, qui se ferme quand il n'en reste plus.
- **Cartes révélées** : elles s'affichent en grand chez tous les joueurs, y compris chez celui qui les révèle, sous leur nom de proxy. Quand tu révèles la carte ou les X cartes du dessus de ta bibliothèque, tu les as directement dans la fenêtre de cartes, pour les ranger comme quand tu les regardes.
- **Dés et pile ou face** (bouton 🎲) : le lancer s'affiche au centre de l'écran chez tous les joueurs, lanceur compris. Les valeurs défilent puis s'arrêtent sur le résultat, avec un « Critique ! » ou un « Échec critique… » sur un dé 20. Le résultat est aussi noté dans le journal. « Tirer au sort qui commence » utilise la même annonce que le tirage du début de partie.
- **Soundboard** (bouton 🔊 Sons) : ajoute tes petits sons (fichiers audio de quelques secondes, 500 Ko au plus), puis clique sur l'un d'eux pour le faire entendre à toute la table ; une bulle « 🔊 Alice : son » s'affiche chez tout le monde. Tes sons restent dans ton navigateur, d'une partie à l'autre ; ✎ les renomme, ✕ les retire. Un son est coupé au bout de 8 secondes, et chaque joueur ne peut en lancer qu'un toutes les 0,7 seconde. Réglages → « Soundboard des autres joueurs » pour ne plus les entendre. Le panneau a son propre curseur de volume, qui s'ajoute au **volume général** des Réglages (sons de la table et soundboard).
- **Règles** (bouton ⚖ Règles) : les règles complètes de Magic (Comprehensive Rules, en anglais, version du 6 novembre 2026, tenue à jour automatiquement : chaque lundi, une tâche GitHub vérifie la page des règles de Wizards et pousse la nouvelle version quand il y en a une), avec sommaire par chapitre, glossaire et recherche (un numéro comme « 702.19c » y mène directement ; quelques mots français courants, comme « piétinement » ou « contact mortel », sont traduits pour la recherche). Chaque numéro de règle cité est un lien.
- **Assistant de règles** (onglet ouvert par défaut du panneau Règles) : pose une question en français (Entrée pour envoyer, Maj + Entrée pour aller à la ligne), cite les cartes de la partie avec **@** (autocomplétion sur le vrai nom ou le nom du proxy ; un nom de proxy tapé après @ est remplacé par le vrai nom), et l'assistant répond avec les références des règles en liens (une référence qu'il n'a pas pu vérifier est signalée). Un clic sur une règle l'affiche dans une fenêtre par-dessus la conversation, avec les règles voisines ; « Règles complètes » l'ouvre dans le panneau des règles. Il fonctionne quand un joueur de la table partage son assistant : Réglages ⚙ → « Partager mon assistant avec la table » ; tous les joueurs peuvent alors lui poser des questions. C’est une seule conversation pour toute la table : chacun voit les questions et les réponses, et peut relancer (« et si elle avait le vol ? ») sans tout répéter, l’assistant tenant compte des derniers échanges ; un joueur qui arrive ou recharge sa page retrouve le fil. Deux moteurs au choix :
  - **Claude** (le plus fiable) : colle ta clé d'API Anthropic (console.anthropic.com) et choisis le modèle : Sonnet 5.5 par défaut (environ 4 centimes la question), Opus 5.5 le plus sûr (environ 10), Haiku 5.5 (moins d'un centime, mais il se trompe plus souvent sur les interactions compliquées). Sous une réponse de Sonnet ou de Haiku, « Redemander à Opus » repose la question à Opus pour un second avis, sans changer le réglage. La clé reste dans ton navigateur, les autres joueurs ne la voient jamais, mais chaque question est facturée sur ton compte. Avec « Recherche web » (activée par défaut, environ 1 centime par recherche, 3 au plus par question), Claude cherche aussi les réponses déjà données par des arbitres ; ses sources s'affichent sous la réponse.
  - **Ollama** (gratuit, sur ton ordinateur) : choisis le modèle installé. Il faut autoriser le site dans Ollama : variable d'environnement `OLLAMA_ORIGINS` contenant `https://hugohumbert.github.io` (plusieurs origines séparées par des virgules), puis redémarrer Ollama. Une table ouverte depuis un fichier local (`file://`) n'y a pas accès. Le texte Oracle et les rulings des cartes citées sont lus sur Scryfall. Un petit modèle se trompe parfois sur les interactions compliquées : vérifie les règles citées.
- **Presser un adversaire** : le sablier rouge dans l'en-tête de son plateau lui envoie un buzzer désagréable, fait trembler sa table et lui affiche un petit mot passif-agressif tiré au hasard (noté aussi dans le journal). On ne peut presser le même joueur qu'une fois toutes les 10 secondes.
- **Sélection au lasso** sur le champ de bataille pour déplacer ou engager plusieurs cartes.
- **Survol** d'une carte : aperçu agrandi juste à côté d'elle. **Maintenir Z** : loupe sur la partie de la carte sous la souris, pour lire les petits textes. **Maintenir Alt** sur un proxy à image perso : l'aperçu montre la carte originale (image Scryfall et vrai nom, dans ta langue), chez tous les joueurs.
- **Ambiance** : table de taverne (bois, cuir, liserés dorés), icônes sur les boutons, main en éventail dont la carte survolée se soulève, cartes qui s'écrasent sur le champ de bataille avec une onde, dégâts qui éclatent, bannière de tour, bouton « Tour suivant » qui pulse quand c'est à toi. Les animations se coupent si ton système demande de réduire les mouvements.
- **Jetons** (bouton Jeton) : en haut, les **jetons et emblèmes de ton deck**, trouvés automatiquement grâce aux liens de Scryfall (ex. **The Ring** pour Call of the Ring ou Aragorn, Orc Army pour Orcish Bowmasters). La recherche couvre aussi les emblèmes, les jetons double face (The Ring ↔ The Ring Tempts You, Incubator // Phyrexian, Day // Night : touche R pour les retourner), les donjons et cartes d'aide (The Monarch, Undercity // The Initiative). En français, les noms des jetons sont traduits (« Guerrier elfe », « Trésor », « Le monarque »…) dans la fenêtre, le journal et l'aperçu, et la recherche accepte le nom français ; l'image reste anglaise, Scryfall n'ayant aucun jeton imprimé en français.
- **Équipements et auras** : glisse un équipement (ou une aura) sur une créature, ou clic droit → « Équiper une créature… » puis clic sur la créature. Il se range derrière elle, la suit quand elle bouge, et son bonus fixe (« Equipped creature gets +2/+0 ») s'ajoute à la force / endurance. L'éloigner, ou la mort de la créature, le détache.
- **Vaisseaux et véhicules** : un vaisseau n'est une créature qu'à partir de son seuil de marqueurs charge (pastille grisée avant) ; clic droit → « Stationner avec une créature… » engage la créature choisie et ajoute sa force en marqueurs charge. Un véhicule devient créature quand on le pilote (clic droit), jusqu'à la fin du tour.
- **Force / endurance \*** : clic droit → « Valeur de \* » pour fixer la valeur (la phrase de la carte qui l'explique est rappelée) ; marqueurs et bonus s'y ajoutent.
- **Toutes les créatures d'un coup** : clic droit sur le champ de bataille → « Mes créatures » ou « Créatures de la table », pour toutes les créatures, seulement les jetons, ou seulement les créatures non-jetons (marqueurs, bonus temporaires ou permanents, force / endurance fixée). Le menu d'une sélection fait de même pour les cartes sélectionnées.
- **Découvrir X** : menu de la bibliothèque. Les cartes exilées jusqu'à un non-terrain de valeur de mana ≤ X sont montrées ; on lance la carte trouvée ou on la met en main, le reste part dessous dans un ordre aléatoire.
- **Points de vie** : les PV perdus ou gagnés d'affilée sont cumulés dans un éclat au-dessus du total (« -7 »), qui se met à jour et disparaît après quelques secondes sans changement ; le journal n'en garde qu'une ligne.
- **Foil** : les cartes cochées foil dans l'éditeur (ou marquées `*F*` dans une liste Archidekt) ont un reflet irisé sur la table.
- **Cartes double face** : **R** (ou clic droit → Transformer) fait passer la carte survolée sur son autre face ; le journal, la force / endurance et l'aperçu suivent la face visible. Depuis la main, clic droit → « Jouer l'autre face » pour poser directement le verso (cartes modales comme les Pathway). Dans l'éditeur, la fenêtre 🖼 d'une carte double face a deux onglets **Recto / Verso** pour donner une image de proxy à chaque face ; sans image de verso, la table montre le verso Scryfall. Une carte qui quitte le champ de bataille revient sur sa face avant.
- **Force / endurance** : pastille en bas à droite de chaque créature, à jour des marqueurs et des bonus (blanche avec les valeurs imprimées, dorée dès qu'elles sont modifiées ; l'aperçu détaille les bonus et malus). Les marqueurs +1/+1 et -1/-1 s'annulent. Clic droit : +1/+1 ou -1/-1, jusqu'à la fin du tour ou permanent, ou bonus personnalisé (une case force, une case endurance), et retrait des bonus. Les bonus « jusqu'à la fin du tour » disparaissent au tour suivant. « Fixer la force / endurance… » donne une valeur absolue (ex. « devient une 0/1 »), permanente ou jusqu'à la fin du tour : elle remplace la valeur imprimée, et les marqueurs, bonus et équipements s'y ajoutent, comme dans les règles (CR 613.4). « Rendre la force / endurance imprimée » l'annule. Au survol, un encadré « Modificateurs » à côté de l'aperçu détaille tout : valeur imprimée, chaque marqueur, bonus permanents et temporaires, contrôle pris, et le total.
- **Zoom** (− 100 % + en haut, ou Ctrl + molette hors des plateaux) : zoom commun à tous les plateaux, de 40 % (cartes plus petites pour faire de la place) à 300 % (par pas de 10 %, puis de 25 % au-delà de 150 %), réglage propre à chaque joueur et mémorisé. **Ctrl + molette sur un plateau** (ou « Agrandir / Réduire les cartes de ce plateau » dans le menu ⋯ du joueur) zoome ce plateau seul, en plus du zoom commun : une pastille « 🔍 140 % » l'indique dans son en-tête, et un clic dessus le remet au zoom commun. Un clic sur « 100 % » remet **tout le monde** au même niveau.
- **Devenir une créature** : clic droit sur un artefact, un enchantement, un terrain… → « Devenir une créature… » (permanent ou jusqu'à la fin du tour), avec la force / endurance voulue (laisser vide pour garder celle imprimée, ex. un véhicule). Il peut alors attaquer, bloquer et recevoir des bonus. « Ne plus être une créature » le rend normal. À l'inverse, une créature peut cesser d'en être une (ex. un dieu de Theros sous sa dévotion), puis « Redevenir une créature ». Marche aussi sur une sélection.
- **Dévotion** : l'en-tête de chaque joueur affiche sa dévotion à chaque couleur (une pastille par couleur, seulement celles qui comptent) : le nombre de symboles de mana de cette couleur dans les coûts des permanents qu'il contrôle. Un symbole hybride compte pour ses deux couleurs, un symbole phyrexian pour sa couleur ; une carte face cachée ne compte pas, une carte transformée compte avec le coût de sa face visible.
- **Ranger mes cartes** (bouton à quatre cartes dans l'en-tête de ton plateau, ou touche **O**) : range directement selon le dernier mode choisi (par défaut : garder ta disposition). La petite flèche ▾ du bouton (ou le clic droit sur ton champ de bataille) change de mode et range aussitôt ; le mode est mémorisé. Deux modes : **Par type** : les créatures en haut, puis les autres permanents (planeswalkers, artefacts, enchantements…), les terrains en bas ; dans chaque type, les cartes gardent leur ordre de gauche à droite. **Garder ma disposition** : tes rangées et leur ordre restent, mais alignées et régulièrement espacées. Dans les deux cas, les équipements et auras restent attachés à leur créature, les groupes restent groupés, et tout tient dans le plateau (les cartes se resserrent s'il en faut). Ensuite, **une carte qui arrive en jeu se pose à la suite des cartes du même type** (une créature au bout de la rangée des créatures, un terrain au bout des terrains…), là où tu les as rangées, sans recouvrir une autre carte : plus besoin de la replacer.
- **Piles posées à la main** : des cartes posées les unes sur les autres (recouvertes aux trois cinquièmes au moins, ex. des terrains de base) restent une pile au rangement, redressée en pile régulière : la dernière posée devant, les autres dépassent d'un cran vers le haut.
- **Réglages** (bouton ⚙ en haut à droite, à l'écart des boutons de jeu) : un panneau qui regroupe la disposition des plateaux, les proxys découpés, les curseurs des autres joueurs, le journal, les sons (avec « Écouter » pour chacun) et le mode tuyau métallique. Chaque réglage est propre à chaque joueur et mémorisé.
- **Proxys découpés** (réglages) : les images proxy préparées pour l'impression ont des fonds perdus (63 × 88 mm + 3 mm par côté). Ce réglage les rogne pour montrer la carte telle qu'elle sera une fois découpée ; il s'applique aussi au dos personnalisé d'un deck. Les images Scryfall ne sont pas touchées. Le réglage est propre à chaque joueur et mémorisé.
- **Disposition** (réglages) : les plateaux sont côte à côte par défaut (adversaires à gauche, ton plateau à droite), ce qui donne des plateaux plus hauts à deux joueurs. À partir de 3 joueurs, la disposition côte à côte donne **un plateau de même taille par joueur** : à 3, ton plateau sur toute la hauteur à gauche et les deux autres l'un au-dessus de l'autre à droite (le joueur suivant en haut), puis une grille de 2 rangées (2 × 2 à 4 joueurs, 3 × 2 à 6). Les plateaux suivent l'ordre des tours dans le sens horaire : ton plateau en bas à gauche, le joueur suivant en haut à gauche, puis la rangée du haut vers la droite et celle du bas en revenant vers toi. Dans les autres dispositions, les adversaires sont aussi rangés dans l'ordre des tours, à partir de celui qui joue après toi. Dans cette grille, les terrains sont **plus petits** que le reste des permanents, à leur place sur le champ de bataille (un terrain devenu créature, face cachée ou portant une aura garde sa taille normale). Les plateaux peuvent aussi être l'un au-dessus de l'autre. Le réglage est mémorisé.
- **Mode Étoile** (5 joueurs exactement) : case « Mode Étoile » dans les réglages ⚙, section « Partie ». Chacun affronte les deux joueurs qui ne sont pas ses voisins (étiquettes « ⚔ ennemi » et « voisin », et « ★ ennemis : … » sur ton plateau) et gagne quand ses deux ennemis sont éliminés : la partie se termine alors toute seule. En disposition côte à côte, les plateaux forment un pentagone vu de ta place : toi en bas au centre, tes voisins de chaque côté, tes deux ennemis en haut. Le mode reste actif d'une partie à l'autre et se coupe si un joueur arrive ou quitte la table.
- **Mélanger l'ordre des joueurs** : réglages ⚙, section « Partie » (confirmation si une partie est en cours), ou « 🔀 Nouvelle partie, ordre mélangé » en fin de partie. L'ordre des tours et la place des plateaux sont tirés au sort ; en mode Étoile, les voisins et les ennemis changent aussi.
- **Copies** : clic droit sur une carte → « Créer une copie (jeton) » pour une copie jeton. Pour un clone qui est une vraie carte (Clone, Image fantasmatique, Spark Double…), clic droit sur ta carte → **« Devenir une copie de… »**, puis clic sur le permanent à copier (chez toi ou chez un adversaire). Ta carte prend son image, son nom, son type, sa force / endurance et son coût (la face visible pour une carte double face, et ce qu'elle copie déjà si c'est elle-même une copie), mais garde ses marqueurs, ses bonus, son état engagé et ses équipements. Une pastille bleue « copie » la signale, l'aperçu indique la carte d'origine, et elle redevient elle-même en quittant le champ de bataille ou par « Redevenir … ». Pour une copie avec une autre force / endurance (Quicksilver Gargantuan), combine avec « Fixer la force / endurance ».
- **Début de tour automatique** (réglages ⚙) : quand ton tour commence par « Tour suivant », tes permanents se dégagent sans clic (« Dégager au début de mon tour », activé par défaut ; décoche-le pour les cartes qui empêchent de dégager). « Piocher au début de mon tour » fait aussi piocher une carte ; il est désactivé par défaut, car il peut se passer des choses pendant l'entretien. Rien d'automatique pendant le choix de la main de départ, ni quand un joueur donne le tour à la main (« C'est son tour », souvent pour corriger un oubli).
- **Terrain du tour** : l'en-tête du joueur actif indique « ⛰ terrain à jouer » tant qu'il n'a pas joué de terrain depuis sa main ce tour-ci, puis « ⛰ terrain joué » en vert (ou « 2 terrains joués »…). Un terrain posé face cachée ou venu d'une autre zone (bibliothèque, cimetière) ne compte pas. Le compteur repart à zéro à chaque tour.
- **Rangement automatique** : une carte jouée (clic, menu, ou glissée depuis une autre zone sur ton champ de bataille) se range d'office, les terrains en bas, le reste en haut ; une carte double face « sort // terrain » se range selon la face jouée. Maj enfoncée en lâchant pose la carte à l'endroit exact.
- **Fouiller une zone** (bibliothèque, cimetière, exil) : le filtre cherche dans le nom de la carte, le nom du fichier proxy et le type, sans tenir compte des accents. Les filtres de type se cumulent (Terrains + Artefacts, par exemple). Un second clic enlève un filtre, et « Tout » les enlève tous.
- **⌂** en haut à gauche (ou « ← Accueil ») : retour à la page d'accueil du site **sans quitter la partie**, qui est mise en pause. Si tu es l'hôte, la table est gardée (24 h) : les autres voient « Table en pause » et se reconnectent tout seuls quand tu reviens et cliques sur **Reprendre ma table**. Si tu es invité, ton plateau reste à table (hors ligne) et **Revenir à la table …** te remet à ta place.
- **Main de départ et mulligan de Londres** (règle 103.5) : au début de la partie, une barre **Garder / Mulligan** apparaît au-dessus de ta main. Chaque mulligan remélange ta main et te fait repiocher **7 cartes**. Quand tu gardes, tu choisis autant de cartes à mettre **sous ta bibliothèque** que de mulligans pris, **le premier étant gratuit** (règle 103.5c du multijoueur, que le comité Commander conseille aussi en duel).
- **Premier joueur tiré au sort** (règle 103.1) : quand tous les joueurs ont gardé leur main, la table tire au sort celui qui commence. Une annonce fait défiler les noms chez tout le monde puis s'arrête sur l'élu (« Tu commences ! » pour lui), le journal note le résultat, et une étiquette « 🎲 tiré au sort » reste sur son plateau pendant le premier tour. Le tirage est refait à chaque nouvelle partie, et aussi si un joueur arrive pendant le premier tour. Il faut au moins deux joueurs.
- **Blessures de commandant** : sur chaque joueur, une pastille par commandant adverse (partenaires compris) affiche les blessures reçues de lui. **Clic** : +1, **clic droit** : −1, **Maj** : ×5 ; le joueur blessé et le propriétaire du commandant peuvent tenir le compte. Chaque blessure retire aussi 1 point de vie. Le détail est dans la fenêtre ⚔, et le clic droit sur ton commandant permet aussi d'infliger des blessures. La **taxe de commandant** s'affiche sur la zone de commandement.
- **Attaque en quelques clics** (bouton ⚔ « Attaquer » ou touche **A**) : choisis le ou les joueurs attaqués (directement s'il n'y a qu'un adversaire), puis clique sur tes créatures pour les faire attaquer (avec plusieurs cibles, choisis d'abord le joueur dans la barre de combat ; « Toutes » envoie toutes tes créatures dégagées). Chaque défenseur clique ensuite sa créature puis l'attaquant qu'elle bloque (un seul clic s'il n'y a qu'un attaquant). Des flèches relient chaque attaquant au joueur qu'il attaque, dans la couleur de ce joueur (contour de la carte et en-tête du joueur attaqué compris) ; une fois l'attaquant bloqué, sa flèche va vers son ou ses bloqueurs. Les attaquants sont aussi numérotés, et chaque bloqueur porte le numéro de celui qu'il bloque. À chaque étape (attaquants, bloqueurs, blessures), tous les joueurs concernés cliquent « Prêt » pour passer à la suite, ce qui leur laisse le temps de répondre ; modifier les attaquants ou les bloqueurs annule les « Prêt » déjà donnés. Les attaquants s'engagent au moment de la validation, sauf ceux qui ont la vigilance. À l'étape des blessures, l'attaquant n'a qu'un bouton : « Infliger les blessures et terminer » retire les PV des attaquants non bloqués, compte les blessures de commandant et termine le combat (un petit « sans blessures » termine sans toucher aux PV ; les défenseurs n'ont rien à valider) (initiative, piétinement, lien de vie et blessures entre créatures restent à faire à la main). Pendant les étapes attaquants et bloqueurs, une pastille rouge **−X** à côté des PV du joueur attaqué indique ce qu'il perd s'il ne bloque rien (☠ si c'est mortel, 21 blessures de commandant comprises) ; sa barre de combat détaille aussi « Sans blocage : −X PV (40 → 28) », ce qui reste avec les blocages choisis, et les blessures de commandant. L'attaquant peut annuler l'attaque à tout moment avant les blessures : les créatures engagées par l'attaque se dégagent. Passer le tour clôt le combat.
- **Cartes identiques groupées** : plusieurs cartes identiques (par exemple 10 jetons Gobelin) peuvent n'occuper qu'une place sur la table, avec leur nombre (« ×10 »). Pour les grouper, fais clic droit → « Grouper les cartes identiques » ou appuie sur la touche **X**. Le formulaire de jeton les crée directement groupés quand la quantité dépasse 1 (case « groupés »). Un groupe agit d'un bloc : l'engager, lui mettre un marqueur ou un bonus, le déplacer, l'envoyer au cimetière ou en combat touche toutes ses cartes. Pour en sortir une seule, fais clic droit → « Sortir une carte du groupe » ou **X** sur la pile ; « Sortir plusieurs cartes… » en sort un nombre choisi, et « Dégrouper tout » (ou **Maj + X**) défait la pile. Une carte qui ne ressemble plus aux autres, par exemple retournée face cachée, quitte son groupe d'elle-même.
- **Grouper des cartes différentes** : sélectionne-les, puis clic droit sur l'une d'elles → « Grouper toute la sélection (cartes différentes) ». Elles forment une pile, la carte du clic droit au-dessus et les autres en éventail derrière (le nom de chacune reste visible, le survol montre l'aperçu). La pile agit d'un bloc comme un groupe de cartes identiques, et ne se défait jamais d'elle-même : clic droit sur une carte → « Sortir cette carte du groupe » (ou **X**), ou « Dégrouper tout » (**Maj + X**).
- **Défaite** : un joueur à 0 point de vie, à 10 marqueurs poison, à **21 blessures d'un même commandant** ou qui pioche dans une bibliothèque vide (remettre une carte dans la bibliothèque corrige une pioche ratée) est annoncé à toute la table et marqué ☠ ; il peut alors se déclarer éliminé (le tour suivant le saute).
- Points de vie, poison, compteurs libres (énergie, expérience…), tours, dés, pile ou face, journal et discussion.
- **Journal** : un clic sur son titre le masque ; un petit onglet « Journal » dépasse alors à droite de l'écran pour le rouvrir. Le choix est mémorisé (masqué par défaut sur un écran étroit).
- **Main des adversaires** : chaque adversaire montre sa main en éventail de dos de cartes, avec leur nombre.
- **Curseurs des autres joueurs** : tu vois en temps réel la souris de chaque joueur, à son nom et à sa couleur, posée sur la même carte ou la même zone que chez lui, même si ta table est disposée autrement. Quand un joueur survole une carte de sa main, elle se soulève dans son éventail chez les autres (sans dévoiler laquelle). On peut masquer les curseurs dans les réglages ⚙.
- **Finir la partie** désigne le vainqueur chez tous les joueurs, qui peuvent relancer une partie avec les mêmes decks. La même fenêtre propose **Déclarer forfait** : tu es éliminé, et la partie continue pour les autres (y compris quand c'est l'hôte qui abandonne, puisque sa page continue de faire tourner la table). On peut aussi concéder, ou revenir dans la partie, depuis le menu « ··· » de son plateau. **Quitter** est le départ définitif : il retire ton plateau de la table (et, pour l'hôte, ferme la table pour tout le monde) ; un joueur déconnecté est compté « hors ligne ».
- Animations des cartes et **sons de cartes** (pioche, carte posée, engagée, retournée, mélange à l'américaine, dé) synthétisés dans la page, sans fichier ; case « Sons » des réglages ⚙ pour les couper, avec un bouton pour écouter chacun. Easter egg, dans les mêmes réglages : le **mode tuyau métallique** 🔩 fait retentir un énorme « CLANG » saturé, jamais tout à fait le même, à chaque action de la table (pour toi seulement) ; case cochée, les boutons « Écouter » jouent aussi le tuyau. Le bouton **?** liste les raccourcis clavier (D piocher, U dégager tout, S mélanger, N tour suivant, T engager, G / E / H / B déplacer la carte survolée…).

> Les informations cachées (mains, bibliothèques) ne sont pas affichées aux autres joueurs, mais la table repose sur la confiance : c'est un outil pour jouer entre amis.

---

## 🛠️ Technique

- **Vanilla JS** (aucune dépendance, aucun build) : chaque page charge sa feuille de style et ses scripts depuis son dossier.
- **API Scryfall** : `/cards/collection`, `/cards/named`, `/cards/search`, `/cards/autocomplete`, symboles SVG et images (dont version française des cartes quand disponible).
- Persistance locale via le stockage du navigateur (clé `mtg-cmdr-decks`). Aucune donnée personnelle collectée.

### Structure du dépôt

```txt
editeur-deck-commander.html   # l'éditeur de decks
editor/                       # styles et scripts de l'éditeur
index.html                    # page d'accueil (GitHub Pages)
table-de-jeu-commander.html   # la table de jeu multijoueur (PeerJS chargé depuis un CDN)
table/                        # styles, moteur de règles (core.js), règles complètes (rules.js, rules/) et interface (ui/) de la table
exemple-import.txt            # exemple d'import au format texte
exemple-import.json           # exemple d'import au format JSON (avec variantes)
tests/                        # tests de non-régression (Node + jsdom, hors ligne)
README.md
```

### Tests

```sh
npm install   # une fois
npm test
```

Les tests chargent les vraies pages (avec leurs styles et scripts) dans jsdom. Les réponses de Scryfall y sont simulées par des données de test, donc aucun accès réseau n'est nécessaire. Ils couvrent l'import et l'export, la légalité, la sauvegarde et le rechargement, l'édition du deck, les images de proxy et la sauvegarde rapide, ainsi que la table de jeu (règles, plateau, menus, multijoueur avec un réseau simulé).

---

## 🙏 Crédits

- Données et images de cartes : **[Scryfall](https://scryfall.com/)** (voir leur [politique d'utilisation de l'API](https://scryfall.com/docs/api)).
- _Magic: The Gathering_ est une marque de Wizards of the Coast. Ce projet est un outil non officiel, sans affiliation.

## 📄 Licence

À définir (ex. MIT). Ajoute un fichier `LICENSE` selon ton choix.

- **Planeswalkers** : un planeswalker arrive sur le champ de bataille avec sa loyauté imprimée en marqueurs (écusson sur la carte), y compris une face planeswalker après transformation. Touches **+** / **−** sur le planeswalker survolé : loyauté +1 / −1 ; clic droit → « Loyauté : activer une capacité… » pour un coût comme −3. Clic sur l'écusson : +1, clic droit : −1.
