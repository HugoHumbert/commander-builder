# CLAUDE.md

Éditeur de decks MTG Commander orienté **proxys / reskins**, en un seul fichier HTML autonome. Le README décrit les fonctionnalités côté utilisateur.

## Structure

- `editeur-deck-commander.html` : toute l'application (CSS + HTML + JS vanilla, sans build ni dépendance). Le script est découpé en sections `/* ===== nom ===== */` : i18n, state, Scryfall, helpers, rendu, aperçu, autocomplétion, filtre, groupes, légalité, import/export, sauvegarde rapide, image du proxy, prompt, init.
- `tests/` : tests de non-régression (Node `node:test` + jsdom). Ils chargent le vrai fichier HTML.
  - `helpers.js` : `openApp({ stored, setup, idb })` ouvre l'app avec un faux Scryfall et un état localStorage initial. `idb` est une `Map` qui sert de faux IndexedDB : passer la même `Map` à deux `openApp` simule un rechargement de la page. Contient aussi `deckState()`, `dropEvent()`, `answerPrompt()`, `pressCtrl()`, ainsi que `fakeDir()` et `fakeFile()` qui simulent les handles de fichiers de Chrome.
  - `fixtures/cards.js` : cartes au format Scryfall utilisées par le faux Scryfall.
- `table-de-jeu-commander.html` : table de jeu multijoueur (voir « Table de jeu » plus bas), elle aussi en un seul fichier. Seule dépendance : PeerJS, chargé depuis un CDN.
  - `tests/table-helpers.js` : `openTable({ hub, editor, idb, local, setup, query })` ouvre la table ; `makeHub()` renvoie un faux `Peer` en mémoire (le même hub passé à plusieurs `openTable` = même table) ; `loadCore()` charge le moteur de règles seul.
  - `tests/table-core.test.js` (règles, sans DOM) et `tests/table-ui.test.js` (plateau, menus, decks de l'éditeur, multijoueur).
- `index.html` : page d'accueil du site GitHub Pages (https://hugohumbert.github.io/commander-builder/), publié automatiquement depuis `main` ; `.nojekyll` désactive le traitement Jekyll. Pousser sur `main` met donc le site en ligne à jour.
- `icon.svg` (favicon des trois pages) et `icon-180.png` (écran d'accueil iOS, rendu depuis le SVG dans Chromium : le régénérer si le SVG change).
- `README.md` : doc utilisateur, en français. À mettre à jour quand une fonctionnalité ou le format JSON change.

## Commandes

```sh
npm install          # une fois : jsdom + prettier
npm test             # toute la batterie (~30 s, éditeur + table de jeu)
node --test tests/proxy-image.test.js   # un seul fichier
npm run format       # prettier sur tout le projet
```

Pour vérifier la syntaxe du script inline sans lancer les tests, `npm test` suffit : une erreur de syntaxe fait échouer tous les tests.

## Conventions du code

- Interface **bilingue** : chaque texte visible passe par `t("clé")`. Toute nouvelle clé doit être ajoutée dans **`T.fr` et `T.en`**. Les textes statiques du HTML sont posés dans `applyStaticI18n()`.
- Les commentaires du code sont en **français**, et rares.
- État : `decks[]`, `activeId`, `lang`. Un deck a la forme `{ id, name, groups[], cards[] }`. Une carte a la forme `{ name, qty, variant, group, cmd, status: todo|wip|done, foil, proxyImg, proxyImg2? }`. `proxyImg2` (facultatif) est le proxy du verso d'une carte double face, choisi dans l'onglet « Verso » de la fenêtre image (`imgSide`, `imgRefs`).
- `proxyImg` peut prendre trois formes :
  - `lib:<dossier>/<chemin relatif>` : fichier d'un dossier de proxys ;
  - `https://…` : image web ;
  - `file:///…` : ancien lien local. Il est converti en `lib:` dès qu'un dossier autorisé contient le fichier (`convertLegacy`).
- Pour afficher une image, toujours passer par `imgUrl(ref)` (asynchrone, renvoie une URL `blob:` pour `lib:`) et `paintImgBtn()`. Ne jamais utiliser `proxyImg` directement comme `src`.
- Dossiers de proxys : objet `lib`, avec une liste commune à tous les decks.
  - Chrome/Edge : handles de dossier dans IndexedDB (clés `roots` et `root:<nom>`) ; un fichier déposé est retrouvé via `getAsFileSystemHandle()` puis `dir.resolve()`.
  - Autres navigateurs : `<input webkitdirectory>`, valable pour la session seulement ; les fichiers sont retrouvés par nom et taille.
  - Un fichier hors des dossiers déclenche `libPending` : la fenêtre 📁 s'ouvre, et l'image est liée dès que le dossier est ajouté.
  - Pour **ajouter un champ de carte**, il faut le gérer à quatre endroits : valeur par défaut dans `addCard`, import JSON **et** texte dans `doImport`, migration des anciens decks dans `init()`. L'export JSON prend la carte entière.
- Après une mutation : `pushUndo()` **avant** de modifier si l'action doit pouvoir s'annuler, puis `saveAll()`, puis `render()` (ou une mise à jour locale de la ligne + `updateStats()`).
- `updateStats()` est le seul endroit qui rafraîchit les valeurs **dérivées** affichées hors de la ligne modifiée : total `X / 100`, répartition des couleurs, légalité, et compteur de chaque groupe (`.gcount`, recalculé à partir de `section._items`). Une mise à jour locale (ex. boutons + / −) doit donc toujours se terminer par `updateStats()`, et **tout nouveau compteur affiché doit y être recalculé** : sinon il ne suit que les rendus complets (bug déjà rencontré avec les compteurs de catégorie).
- Persistance : `window.storage` s'il existe (environnement artefact Claude), sinon `localStorage` (clé `mtg-cmdr-decks`). Les handles de fichier de la sauvegarde rapide sont dans IndexedDB (`mtg-cmdr` / `handles`), un par deck.
- Scryfall :
  - `/cards/collection` **ne trouve pas** les cartes double face par leur nom complet `A // B`. On cherche par la face avant, puis chaque `not_found` est recherché via `/cards/named`.
  - `normName()` (face avant, en minuscules) est la clé du cache `cache[]`.

## Table de jeu

- Deux scripts dans le fichier : `#core` (objet `Core`, règles pures et déterministes : `Core.apply(state, action)`) et `#ui` (réseau, rendu, interactions). Interface en français seulement, sans `t()`.
- **Toute modification de la partie passe par `act({ type, … })`**. L'hôte applique l'action puis la diffuse ; les invités l'envoient à l'hôte et ne l'appliquent qu'à son retour. `Core` ne tire donc jamais d'aléa : l'ordre d'un mélange ou le résultat d'un dé est calculé par l'auteur de l'action et transmis dedans.
- État `S` : `players{}` (`zones` = listes d'ids par zone, `life`, `poison`, `cmd{ idDuCommandant: blessures }`, `ctr{}`, `out`, `online`), `order[]`, `cards{}`, `turn`, `turnNo`, `over`, `log[]`. Le dessus de la bibliothèque est l'indice 0 ; le dessus du cimetière et de l'exil est le dernier élément.
- Images : `card.img` est une URL, ou une clé `p:<empreinte>` pour une image locale. Les données (`IMG`, JPEG en data URL) voyagent à part de l'état, par messages `img` / `need`. Toujours afficher via `paintImg(el, ref)`.
- Lien avec l'éditeur : la table lit `localStorage["mtg-cmdr-decks"]` et la base IndexedDB `mtg-cmdr` / `handles` (clés `roots`, `root:<nom>`) via `plib`. Si ces formats changent dans l'éditeur, adapter `editorDecks()`, `entriesOf()` et `plib`.
- Identité : `pickId(code)` = `sessionStorage["cmdtable-id-<code>"]` (l'onglet, gardée par F5), sinon `cmdtable-ids[code]` si aucun autre onglet ne l'utilise (battement `beat()` toutes les 2,5 s dans `cmdtable-live`, effacé en quittant et à `pagehide`, considéré vivant `LIVE_MS`), sinon nouvelle. Le localStorage étant commun aux onglets, sans ça deux onglets du même navigateur prenaient la même identité.
- Mulligan de Londres : `p.kept === false` tant que le joueur choisit sa main (barre `#mullbar`), `p.mull` compte les mulligans, `Core.mullBottom(p)` = cartes à remettre dessous (premier mulligan gratuit). L'action `keep` est refusée si le nombre de cartes n'est pas exact. `resetPlayer` remet `mull` et `kept` à zéro.
- Premier joueur : `s.first` vaut `null` tant que le tirage est à faire (`newState`, `newGame`, `join` au tour 1 au plus), puis `{ pid, n, ts, by }`. `drawFirst(s, a)` (appelé par `keep`) tire quand tous les joueurs en lice (au moins 2) ont gardé, avec `a.first` choisi par le client (`pickFirst()`), et remet le tour 1. `undefined` (anciennes sauvegardes) : pas de tirage. Annonce `showDraw(f)` dans `#drawfx` (déclenchée par `fx` quand `S.first.ts/by` correspondent à l'action), étiquette `.tag.first` pendant le tour 1.
- Blessures de commandant : `p.cmd[idDuCommandant]`, une pastille `[data-ctile="joueur|commandant"]` par commandant adverse (`opposingCommanders`), modifiable par le joueur blessé ou le propriétaire du commandant (`canEditCmd`). `Core.lethal(S, p)` donne la raison d'une défaite (0 PV, 10 poison, 21 blessures) ; la table l'annonce mais n'élimine personne d'office (action `concede`).
- Combat : `S.combat` (`by`, `step` attack → block → damage, `defs`, `att { créature: joueur }`, `blk { bloqueur: attaquant }`, `ready`, `tapped`, `dealt`), action `combat` avec `op` start / att / blk / ready / dmg / cancel. L'étape avance quand tous les `Core.combatants(S)` sont prêts ; `att` / `blk` remettent `ready` à zéro. `combatPrune()` (après chaque action) retire les cartes qui ont quitté le champ ; `turn` et `newGame` effacent le combat. `c.vig` (mot-clé Vigilance de Scryfall) évite l'engagement. Côté interface : `combatClick()` (pris avant le clic normal dans `clickCard`), `combatMark()` (pastilles `.cbtag`, numéro de l'attaquant), `combatBar()` (barre `#combatbar` au-dessus de la main), `startAttack()`. Flèches : calque SVG `#cbarrows` redessiné à chaque image par `arrowLoop()` / `drawArrows()` tant que dure le combat (réécrit seulement si le tracé change), attaquant → joueur, ou → ses bloqueurs une fois bloqué ; pointes arrêtées au bord de la cible.
- Groupes de cartes identiques : les cartes restent distinctes et partagent `c.grp` (une clé), leur contrôleur et leur position. Il y a deux actions, `group { cids }` (garde celles dont `Core.grpSig` égale celle de la première) et `ungroup { cids }`. `Core.expandGrp()` étend `tap`, `targetsOf` (`counter`, `pt`), `pos` / `posMany` et les `op` att / blk du combat à tout le groupe. `grpPrune()` tourne après chaque action : il sort une carte dont la signature diffère et défait un groupe d'une seule carte ; `clean()` efface `grp`. Côté interface :
  - `boardEl` n'affiche que `Core.grpLead` (la dernière du groupe dans l'ordre de la zone), avec la classe `.grouped` et le badge `.gcount` ;
  - `moveTo` et le glisser emmènent tout le groupe ;
  - le menu passe par `grpItems()`, la touche X par `groupKey()` ;
  - les flèches et numéros de combat passent par `cbLead()`.
- Dos personnalisé : `deck.back` dans l'éditeur (`openBackDlg`, `paintBackBtn`, même fenêtre que l'image d'un proxy avec la cible `{ back }`), exporté en JSON. La table le résout comme un proxy (`prep.back`, `finalOf`) et l'envoie dans l'action `join` (`player.back` : URL ou clé `p:`). `paintBack(e, owner)` l'applique (classe `.cb`, `setBg` donc fonds perdus `.px`) aux cartes cachées de `cardEl`, à l'éventail `.ob` et aux cartes qui volent.
- Presser un joueur : action `hurry { to, i }` (petit mot `Core.HURRY[i % n]`, journal seulement dans le cœur) ; `fx` appelle `showHurry(a)` chez la cible (`#hurryfx`, `body.shake`, son `hurry`). Bouton `[data-hurry]` dans l'en-tête des adversaires, `hurry(pid)` limite à un envoi par `HURRY_MS` et par cible.
- Main d'un adversaire : `ohandEl(p)`, éventail `.ofan` de dos `.ob` (au plus `OHAND_MAX`) dans la pastille `.handchip[data-pile="joueur:hand"]`.
- Curseurs des autres joueurs : hors de l'état et des actions, message réseau éphémère `cur` (`{ t: "cur", z }` vers l'hôte, `{ t: "cur", p, z }` relayé par l'hôte, qui prend l'auteur dans `c.pid`). `z` situe la souris **relativement à un élément** vu par tous (`{ a, v, fx, fy }`, `a` dans `CUR_ATTR` : `data-cid` d'une carte du champ de bataille, `data-pile`, `data-bf`, `data-head`), ou `{ a: "hand", i, n, fx }` au-dessus de sa main (`i` = carte soulevée, jamais son id). `curMove()` (au plus un envoi par `CUR_MS`), `curRecv()` valide avec `curOk()`, `placeCursors()` (appelé à la fin de `paint`) pose les `.rcur` et soulève la carte `.ob.lift` de l'éventail. Option `cmdtable-cursors` dans l'aide (`setCursors`).
- Force / endurance : `card.pt` (et `pt2` pour l'autre face), `card.mod` (bonus permanent `{p, t}`) et `card.eot` (jusqu'à la fin du tour, effacé par l'action `turn`), modifiés par l'action `pt`. `Core.ptOf(c)` calcule la valeur affichée (imprimée + marqueurs + bonus) ; `ptBadge(c)` la dessine et `modsEl(c)` en détaille le calcul dans l'encadré `.pmods` de l'aperçu. `clean()` efface les bonus hors du champ de bataille. Les marqueurs +1/+1 et -1/-1 s'annulent dans l'action `counter`.
- Valeur fixée : `c.fix = { p, t, eot }` (action `fixpt { cids, p, t, eot }` ou `{ cids, reset: true }`), remplace la valeur imprimée dans `ptOf` (qui renvoie `fixed`), marqueurs / bonus / équipements en plus ; effacée par `turn` si `eot`, et par `clean()`. Menu : `bulkItems` → `askFix()` ; pastille `.ptb.fix`.
- Règles de type (`#core`) : `Core.faceTl(c)` (type de la face visible), `Core.isCreature(c)` (vaisseau : `counters.charge >= c.st` ; véhicule : `c.crew`, effacé par `turn`). Champs tirés de Scryfall au chargement (`eqbOf`, `stationOf`, `starTxt` près de `fetchCards`) : `mv` (valeur de mana), `eqb` (« +2/+0 » d'un équipement / aura), `st` (seuil de station), `stx` (phrase qui définit un `*`). `c.base` = valeur choisie pour `*` (action `base`).
- Nom de proxy : `c.vn` (variante de l'éditeur, toujours gardée, alors que `c.label` est vide quand l'image du proxy est perso). `Core.cardName(c)` renvoie `vn` s'il existe (sauf au verso d'une double face), sinon `faceName(c)`. **Tout nom de carte écrit dans le journal passe par `cardName` ou `shown()`**, jamais `c.name` ; l'encadré des attaches de l'aperçu aussi.
- Sons de tour : `turn` (tour d'un autre joueur, et étapes du combat), `myturn` (début de son propre tour).
- Aperçu qui survit au rendu : `paint()` retrouve la carte survolée reconstruite via `elementFromPoint(mouseX, mouseY)`, car `:hover` n'est recalculé qu'au prochain mouvement de la souris (cas d'une action d'un autre joueur).
- Attaches : `c.att` = id de la créature ; action `attach` (`to: null` pour détacher), `stackAtt()` range les attaches derrière leur créature ; `pos` d'une attache la détache, `pos` / `posMany` d'une créature déplace ses attaches ; une créature qui quitte le champ libère ses attaches. `Core.ptOf(c, S)` ajoute les `eqb` attachés (sans `S`, pas d'équipements).
- `counter` et `pt` acceptent `cids: []` (plusieurs cartes, un seul message) ; `bulkItems(ids)` construit le menu correspondant (carte, sélection, `massMenu` de toutes les créatures, proposé par `massItems()` en trois variantes : toutes, jetons, non-jetons). `pickTarget()` : mode « clique sur une carte » (équiper, stationner), annulé par Échap.
- Action `discover` : l'auteur calcule les cartes exilées (`ids`, dessus de la bibliothèque, vérifié par `Core`), la carte trouvée (`hit`), sa destination et l'ordre aléatoire du reste (`rest`).
- Jetons : `TOKEN_Q` élargit la recherche Scryfall (jetons, emblèmes, jetons double face, donjons, « Card » comme The Monarch) ; `tokenOf(d)` garde les deux faces d'un jeton double face. Les jetons du deck viennent de `all_parts` (`partsOf` : `component` « token », ou « combo_piece » de type token / emblem / dungeon / card, cas de The Ring), réunis dans `myTokens` (clé `cmdtable-tokens`) et chargés par id avec `fetchTokens`. Le faux Scryfall des tests sert `TOKENS` (fixtures) pour une recherche commençant par « ( » et pour `/cards/collection` par id.
- Thème visuel : bloc CSS « Thème table de taverne » en fin de `<style>` (il surcharge les règles de base ; police Cinzel pour les titres). Icônes : sprite SVG `#i-<nom>` en tête de `<body>` (dessins originaux), `ico(nom)` crée l'icône ; `decorate()` les pose dans la barre du haut en mettant le libellé dans un `span.lb`, masqué sous 1780 px (l'infobulle reste). Main en éventail via `--fr` / `--fy` posées dans `paint()` ; la carte soulevée (`.lift`) est choisie par `handHover()` d'après les positions au repos (`offsetLeft`), jamais par `:hover`, sinon la carte qui monte échappe à la souris et oscille ; arrivée sur le champ de bataille dans `animate()` (chute + `impact()`) ; `#bturn.mine` pulse quand c'est ton tour. Toute nouvelle animation doit être coupée par `prefers-reduced-motion`.
- Cumul des PV : `trackLife()` (dans `paint`) compare aux PV vus et accumule dans `lifeBuf` pendant `LIFE_BUF_MS` ; affiché après le rendu par `lifeFloats()` : un seul éclat `.lfloat[data-lbuf]` par joueur, enfant de `body`, placé au-dessus de la gemme de PV, gardé d'un rendu à l'autre (`b.el`, repris quand un nouveau cumul démarre). Classe `bump` seulement quand le total change, `fade` avant de disparaître. Il remplace les nombres flottants. Dans le journal, l'action `life` cumule dans la dernière ligne (`log.life` / `log.d`) si c'est le même joueur et le même auteur à moins de `LIFE_MERGE_MS`.
- Foil animé : les `background-position` restent entre 0 % et 100 % (`no-repeat`, aller-retour `alternate`) ; au-delà, le bord du dégradé apparaît.
- Foil : `entriesOf` / `parseDeck` (`*F*`) lisent `foil`, transmis à la carte (`card.foil`) ; classe `.foil` (reflet `::before`) sur la carte et `#preview`, jamais sur une carte face cachée.
- Double face : `img2` / `pt2` / `name2` décrivent le verso (`img2` = proxy du verso `custom2` s'il existe, sinon l'image Scryfall, même quand le recto est un proxy perso) ; `card.side` vaut 1 sur le verso, remis à 0 par `clean()`. `Core.faceName(c)` donne le nom de la face visible (seulement si `img2`, pour ne pas couper les cartes scindées « Fire // Ice »). Action `transform` (touche R) ; `move` accepte `side: 1` pour poser directement le verso.
- Devenir une créature : `c.anim = { cr, eot, pt }` (action `animate { cids, cr, eot, p?, t? }` ou `{ cids, reset: true }`). `Core.isCreature` renvoie `anim.cr` s'il existe, sinon `Core.natCreature(c)` (ligne de type, pilotage, charge). Une force / endurance donnée passe par `c.fix` (`anim.pt` = à effacer avec l'animation). Effacé par `turn` si `eot`, et par `clean()`. Menu : `typeItems(ids)` (carte et sélection), `askAnimate()`.
- Impressions françaises : `frWanted()` (langue de l'éditeur, sinon du navigateur) ; `frenchCards(entries)` après `fetchCards` remplace `img` / `img2` et pose `fn` (nom imprimé). Sources : `cmdtable-fr` (table, avec les absences `{ none, t }` gardées `FR_NONE_MS`), puis `mtg-cmdr-fr` (cache de l'éditeur, en lecture seule), puis une recherche Scryfall `lang:fr (!"A" or !"B"…)` par paquets de 20. Les cartes à proxy perso (`custom`) sont ignorées. `Core.cardName` : `vn`, puis `fn` (face visible), puis `faceName`.
- Dévotion : `c.mc` / `c.mc2` (coût de mana Scryfall du recto / verso, lus dans `fetchCards`), `Core.devotion(S, pid)` → `{ W, U, B, R, G }` (permanents contrôlés, face visible, hybride = chaque couleur) ; affichée par `devEl(p)` dans l'en-tête (`[data-dev]`).
- Zoom du plateau : de `ZMIN` à `ZMAX` (300 %), `zoomStep()` (10 % puis 25 % au-delà de 150 %) ; variable CSS `--bz` (multiplie `--cw` du champ de bataille), `setZoom()`, mémorisée dans `cmdtable-zoom` ; `freeSpot()` resserre sa grille selon `bz`. Loupe : touche Z maintenue, classe `#preview.loupe` + variables `--lx` / `--ly`.
- `el.append(x)` d'une valeur `null` insère le texte « null » : vérifier avant d'ajouter un élément facultatif (`h()` filtre déjà les enfants vides).
- Easter egg « tuyau métallique » : `SOUNDS.pipe` (partiels inharmoniques d'une barre, hauteur et rebonds tirés au hasard), saturé par un waveshaper (`pipeCurve`) et envoyé directement vers `a.destination`, sans le compresseur commun ; activé par la case `#pipe` de l'aide (`setPipe`, clé `cmdtable-pipe`), qui fait aussi jouer le tuyau aux boutons « Écouter les sons » ; `fx()` le joue avant chaque action, au plus une fois par 250 ms.
- Sons : `SOUNDS[nom](contexte, sortie, instant)`, bruit filtré sans fichier audio. `renderSfx(nom)` les rend hors ligne (OfflineAudioContext) pour les écouter ou les mesurer dans un vrai Chromium.
- Rendu : `render()` (différé) reconstruit tout dans `paint()`. Les animations comparent les positions avant / après (`snapshot()` → `animate()`), les effets ponctuels (sons, bannière, secousse de la bibliothèque) partent de `fx(action)`.
- Vérification visuelle : jsdom ne calcule pas la mise en page. Pour un changement de CSS ou de glisser-déposer, piloter un vrai Chromium (puppeteer-core hors dépôt) ; PeerJS et Scryfall réels y fonctionnent.

## Tests

- Chaque bug corrigé reçoit un test `régression : …` qui échoue sur l'ancienne version : l'écrire **avant** le correctif et vérifier qu'il échoue.
- Pour une action de l'interface, vérifier ce que l'utilisateur voit (texte du DOM : ligne, en-tête de groupe, total), pas seulement l'état `active()` : un état juste avec un affichage périmé est un bug.
- `app.run("expr")` évalue dans la page et renvoie une **copie** des objets. Pour modifier l'état, faire la mutation dans l'expression : `app.run('active().cards[0].variant = "x"')`.
- Le faux Scryfall (`fakeScryfall` dans `helpers.js`) doit reproduire les particularités réelles de l'API dont dépend le code, par exemple le piège des cartes double face.
- APIs absentes de jsdom, simulées dans `openApp` ou par test : `showModal`/`close` des `<dialog>`, `DataTransfer` (via `dropEvent`), `showSaveFilePicker`, `showDirectoryPicker`, `showOpenFilePicker`, IndexedDB, presse-papier, `URL.createObjectURL` (qui renvoie `blob:test/<nom du fichier>#n`).
- jsdom rejette les `url(...)` CSS contenant des espaces non encodés, et ne charge jamais les images (`onload` ne se déclenche pas).

## Workflow git

- Avant chaque push : **`npm run format` puis `npm test`**. Les deux doivent passer.
- On commit et on pousse **directement sur `main`**, seulement quand l'utilisateur le demande.
- Messages de commit : en anglais, courts, en minuscules (`add …`, `fix …`), avec un corps en puces si utile.
- Sous Windows PowerShell 5.1, un message de commit contenant des `"` est mal transmis à git (erreur `The empty string is not a valid path`). Écrire le message dans un fichier et utiliser `git commit -F fichier`.
