# Grand Trictrac

Le grand trictrac, ancêtre français du backgammon, à jouer dans le navigateur contre l'ordinateur.

**▶ Jouer : https://rempasc-beep.github.io/grandtrictrac/**

## Le jeu

- Vous jouez Blanc contre l'ordinateur, dont vous choisissez le niveau sur l'écran d'accueil : facile, normal, fort, ou « nouvelle IA » (bêta, en cours de développement) ; le dernier choix est retenu.
- Règles du grand trictrac : jans, battages à vrai et à faux, pleins (petit jan, grand jan, jan de retour), sortie, tenir ou s'en aller. Le jan de rencontre, la pile de misère et Margot la fendue se jouent en option (règles optionnelles de l'écran d'accueil).
- Deux sortes de partie, au choix sur l'écran d'accueil : **en douze trous** (la partie classique) ou **à écrire**, en 4, 6, 8 ou 12 marqués. Dans la partie à écrire, un marqué se termine quand un joueur s'en va alors que l'un des deux a six trous ; il se paie en trous, consolation, petite et grande bredouille (le pavillon montre qui a ses trous d'affilée), avec refaits et primauté. Un résumé s'affiche après chaque marqué, et le bouton de la feuille de score (en haut à droite) donne les comptes : points des marqués, queue des jetons, paiement des marqués, queue des marqués et gain arrondi.
- Les points de chaque jet sont signalés sur le tablier avant de jouer, et la marque se fait avec les fichets et les jetons sur les bandes du tablier.
- **Tutoriel** (case de l'écran d'accueil, cochée à la première visite) : chaque notion nouvelle qui se présente dans la partie (but du jeu selon le type de partie, déplacement des dames, flèches fermées, jans, marque, trous, écoles, partie à écrire…) est expliquée dans une popup ; « J'ai compris » la retire pour de bon, « Revoir plus tard » la garde pour la prochaine fois que la situation se présente. Le bouton « Réinitialiser le tutoriel », sous la case, fait revenir toutes les explications déjà comprises, après confirmation. Les popups et leurs déclencheurs sont décrits dans `TUTORIEL.md`.
- Règle optionnelle des **écoles** : on marque soi-même ses points (jeton et fichet), l'ordinateur relève les erreurs ; dans le mode « joueur et ordinateur », il peut aussi se tromper et on peut le mettre à l'école. Quand le jeu va avancer sans vous (l'ordinateur s'en va, vous vous en allez, la partie se termine), une bulle attend votre OK : vous pouvez encore voir les points réels du jet, et mettre l'ordinateur à l'école s'il vient de marquer. Les règles et les simplifications sont dans l'aide.
- La partie en cours est enregistrée dans le navigateur : en revenant sur le site, elle reprend au début du coup où on l'avait laissée, avec les mêmes dés (recharger la page ne relance pas).
- Le **journal de la partie** (bouton en forme de livre, en haut à droite) inscrit chaque coup une fois joué : dés, points du jet de chaque joueur, dames jouées, marque et trous, départs et, avec les écoles, les erreurs de marque. L'œil d'un coup rouvre son tablier, au moment du jet avec les indicateurs de points, ou après le coup avec les déplacements des dames, jetons et fichets. Le journal est enregistré avec la partie.
- **Signaler un problème** (bouton en forme de drapeau, ou « Signaler ce coup » dans le journal) : un bug ou un coup bizarre de l'ordinateur devient une issue de ce dépôt, avec la position, les dés et les coups de la partie, sans compte ni serveur : un petit script Google (`tools/signalement/`, installation dans son `LISEZMOI.md`) la crée. Le lien de l'issue rouvre le coup sur le tablier, et `node tools/rapport.js` le rejoue avec les règles et les IA actuelles. Le bouton n'apparaît que si l'adresse du script est donnée (`RAPPORT_URL` dans `js/rapport.js`).
- **Voir ce qu'aurait fait l'IA** (case de l'écran d'accueil, au niveau « nouvelle IA » seulement, appliquée aussitôt) : votre coup joué, avant de le valider, le tablier dit si l'IA aurait joué pareil ; sinon, le bouton « Qu'aurait joué l'IA ? » remet les dames avant votre coup et montre le vôtre en flèches pleines, celui de l'IA en flèches pointillées. « Détail » compare les deux scores critère par critère (dames battues, cases et demi-cases faites, coin…), et le « ? » de chaque ligne en explique le calcul. Seul le coup est comparé, pas la décision de tenir ou de s'en aller.
- Les règles complètes et les commandes sont dans l'aide (bouton **?**).
- Interface en français ou en anglais (choix FR / EN sur l'écran d'accueil, retenu ; par défaut, la langue du navigateur ; les robots des moteurs de recherche voient toujours le français). Le titre de l'onglet suit la langue. En anglais, les termes propres au trictrac restent en français.

Le jeu s'installe comme une application (PWA) : à l'ouverture sur téléphone ou tablette (Chrome, Edge… sur Android, Safari sur iPhone et iPad), une fenêtre propose de l'ajouter à l'écran d'accueil ; sur ordinateur, rien ne s'ouvre, mais Chrome et Edge l'installent depuis leur barre d'adresse ; une fois installé, il se joue aussi hors connexion. Les icônes PNG se refont depuis les dessins de `icons/` avec `python tools/icones.py`.

Pour les moteurs de recherche et les réseaux sociaux, `index.html` porte un titre et une description détaillés, l'adresse canonique, les balises Open Graph et Twitter, et une description du jeu en données structurées (schema.org) ; `sitemap.xml` liste la page, à déclarer dans Google Search Console et Bing Webmaster Tools. L'image d'aperçu `icons/partage.png` (1200 × 630) se refait avec `python tools/image_partage.py`.

Seul le tablier s'affiche, la marque se lit sur ses bandes ; le bouton ⛶ passe en plein écran (et en paysage sur téléphone quand le navigateur le permet). À la souris, la touche Espace lance les dés et valide (bouton OK).

## En local

Aucune dépendance ni compilation : ouvrez `index.html` dans un navigateur.

- `js/i18n.js` : textes de l'interface en français et en anglais (l'aide est écrite dans les deux langues dans `index.html`)
- `js/journal.js` : journal de la partie (coups inscrits, liste, visionneuse d'un coup)
- `js/rapport.js` : signaler un problème (rapport d'un coup, envoi, lien qui le rouvre)
- `js/rules.js` : règles (coups possibles, points marqués)
- `js/ai.js` : l'ordinateur
- `js/ia2.js` : nouvelle IA du niveau fort, en construction (jouable dans le jeu au niveau « nouvelle IA », marqué bêta ; `node tools/ia2-exemples.js` en donne des exemples chiffrés, `node tools/match.js 100 nouvelle ancienne:2` la fait jouer contre l'ancienne)
- `js/ia2-detail.js` : détail du score d'un coup de la nouvelle IA, critère par critère (leur somme est exactement son score) ; `js/avis.js` : option « Voir ce qu'aurait fait l'IA »
- `js/ia2-parallele.js`, `js/ia2-worker.js` : dans la page, les calculs de la nouvelle IA sont répartis entre plusieurs web workers (l'écran ne se fige pas) ; sans worker, ils se font dans la page
- `IA-CONSTRUCTION.md` : principe et philosophie de construction de la nouvelle IA ; `IA-AMELIORATIONS.md` : pistes d'amélioration envisagées
- `js/ecoles.js` : écoles (marque à la main, erreurs de l'ordinateur)
- `js/ecrire.js` : partie à écrire (points d'un marqué, paiement de fin de partie)
- `js/tuto.js` : tutoriel (textes des popups en français et en anglais, déclencheurs)
- `js/ui.js` : tablier SVG et déroulement de la partie

## Matchs rapides en C++

`cpp/` porte en C++ les règles et les deux IA (`js/rules.js`, `js/ai.js`, `js/ia2.js`), le calcul des points d'un marqué (`js/ecrire.js`) et `tools/match.js`, sans interface, pour faire jouer les IA entre elles bien plus vite et régler les constantes de `IA2_K`. Les résultats sont ceux du JavaScript au bit près : mêmes coups, mêmes points, mêmes décisions de tenir. Il faut CMake 3.16 ou plus et un compilateur C++17 (Visual Studio 2019 ou plus récent, GCC, Clang) :

    cmake -S cpp -B cpp/build
    cmake --build cpp/build --config Release

Les programmes sont dans `cpp/build/Release/` avec Visual Studio, dans `cpp/build/` sinon.

- `match [parties=100] [joueurA=nouvelle] [joueurB=ancienne:2] [graine=1] [-j threads] [--paires] [--comme-js] [--marques]` : mêmes joueurs et mêmes réglages que `node tools/match.js` (par exemple `match 1000 nouvelle:POIDS_PLEINS=0.5 nouvelle`). Les parties se répartissent sur tous les cœurs, chacune avec son propre hasard, tiré de la graine et de son numéro : le résultat ne dépend pas du nombre de threads. `--paires` donne le même hasard aux parties 2k et 2k+1, couleurs échangées, pour un écart moins dû aux dés ; une ligne de plus donne alors l'écart avec sa marge calculée par paires, plus juste. En C++ seulement, `tenir.X=v` ne change la constante X que pour l'évaluation de tenir ou s'en aller, le coup restant choisi avec les autres constantes (par exemple `nouvelle:PART_AVANT_TROU=1,tenir.PART_AVANT_TROU=0.5`). `--comme-js` rejoue exactement le match de `node tools/match.js` (un seul hasard, un seul thread). `--marques` joue des marqués de partie à écrire au lieu de parties en douze trous, par paires, et compte les points des marqués, les bredouilles et les départs de chacun quand s'en aller lui fait gagner le marqué (par exemple `match 400 nouvelle nouvelle:DECISION_MARQUE=0 --marques`, sans et avec l'ancienne règle).
- `optimiseur [-j 2] [--parties-max 600] [--pas 40] [--confiance 0.95] [--proba-aller 0.3] [--graine 1] [--constantes A,B,…] [--depart A=x,B=y] [--passes 1] [--journal fichier]` : règle les constantes du choix du coup de `IA2_K`, une à une. Tenir ou s'en aller y est remplacé par un tirage (s'en aller avec la probabilité `--proba-aller`), pour des parties rapides. Pour chaque constante, la meilleure version connue joue contre une variante où cette constante est divisée par deux, puis multipliée par deux si la division n'a rien amélioré. La variante n'est adoptée que si elle est nettement meilleure. Chaque test se joue par paires de parties (mêmes dés, couleurs échangées) et mesure l'écart de trous par partie. Il s'arrête dès que l'écart est significatif, ou au plus tard à `--parties-max` parties. Le seuil de Pocock tient compte des regards répétés (un toutes les `--pas` parties) : la confiance vaut pour l'ensemble du test. Chaque résultat est ajouté au journal, adopté ou non. `--depart` permet de reprendre une optimisation interrompue.
- `tests` : vérifie que le C++ calcule exactement ce que calcule le JavaScript, sur les références de `tests/reference` et sur celles de `cpp/tests/reference` (`Math.pow` de V8, constantes, ancienne IA, matchs entiers). Ces dernières se refont avec `node cpp/tests/generer-reference.js`.

Sur un cœur, un coup de la nouvelle IA prend environ 13 fois moins de temps qu'avec node. Toute modification de `js/rules.js`, `js/ai.js`, `js/ia2.js`, `tools/match.js` ou des points d'un marqué (`resultatMarque` de `js/ecrire.js`) doit être reportée dans `cpp/src`, avec les calculs en virgule flottante dans le même ordre (et sans `/fp:fast`, `-ffast-math` ni `/arch:AVX2` avec Visual Studio 2019, qui changeraient les arrondis).

## Aperçu des indicateurs

`python tools/apercu_indicateurs.py` photographie le tablier dans des positions de démonstration (dames battues par un dé, tout d'une, à faux, coin battu, jans de deux tables, de mézéas et de six tables, pleins, sortie, jan qui ne peut, jans optionnels, partie à écrire (fichet au-delà de douze trous, pavillon), et pour les écoles : fantômes des coups de l'ordinateur et du joueur, jeton ou fichet sélectionné, boutons et leur liseré…) et range une image par cas, plus une planche de toutes, dans `tools/apercu/`. On peut ne donner que certaines scènes : `python tools/apercu_indicateurs.py a-faux margot`, et `--lang en` met les étiquettes en anglais. Les scènes sont décrites dans `tools/scenes-indicateurs.js`. Il faut Python avec Pillow et Chrome ou Edge (ou un navigateur indiqué dans la variable `CHROME`).
