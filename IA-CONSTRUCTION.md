# Construction de la nouvelle IA

La nouvelle IA du niveau fort est écrite à partir de zéro dans `js/ia2.js`. L'ancienne (`js/ai.js`) reste en place pour comparaison, et c'est encore elle qui joue dans le jeu : la nouvelle n'y sera branchée que lorsqu'elle la battra. Pour l'instant, on ne travaille que sur le niveau fort.

## Principe

On évalue tous les coups possibles, on calcule un score pour chacun, et on joue celui dont le score est le plus haut.

Le score est une somme de parties, construites une à une. Toutes s'expriment dans la même unité : **un trou vaut `VALEUR_TROU` = 12**, c'est-à-dire ses douze points comptés linéairement.

## Philosophie

- **Peu de paramètres au départ.** Chaque partie du score commence par sa forme la plus simple, réglée par quelques constantes. Il est plus facile d'optimiser les premiers paramètres quand ils sont peu nombreux. On ajoute une variable ou une nuance seulement quand les matchs montrent qu'elle manque. Les pistes écartées pour l'instant sont notées dans `IA-AMELIORATIONS.md`.
- **Constantes regroupées.** Toutes les constantes sont dans `IA2_K` et passées en paramètre à chaque fonction. On peut ainsi les optimiser par des matchs sans toucher au code.
- **La marque compte l'acquis, la position compte l'avenir.** Les points et les trous valent ce qu'ils sont déjà. Ce qu'ils rapporteront plus tard (jans à remplir, coin, dames prêtes à battre) relève des parties « position » du score. On ne compte pas deux fois les mêmes points futurs. Sinon, un trou presque sûr paraîtrait peu valoir, et l'IA pourrait préférer garnir un jan plutôt que faire un trou tout de suite.
- **Calcul exact quand il est abordable.** Les points d'un jet sont calculés avec les vrais coups légaux (jan qui ne peut, pleins, sortie), pas par approximation : environ 6 ms par coup.
- **Juger par des matchs.** Toute modification se vérifie contre l'ancienne IA (`tools/match.js`), avec assez de parties pour que l'écart dépasse la marge d'erreur affichée.

## Partie 1 : points au jet de l'adversaire

Pour chacun des 21 jets que l'adversaire peut faire après notre coup, on calcule deux choses : les points qu'il marquerait, et ceux que nous marquerions sur ce même jet (à faux, jan qui ne peut, contre-jans, Margot). Ces points se transforment en importance :

1. **Ordre de la marque, comme au jeu.** Le jeteur marque d'abord. S'il fait un trou et s'en va, les points de l'autre à ce jet sont perdus. Sinon, l'autre marque ensuite, et lui ne peut pas s'en aller.
2. **`pointImportance(avant, gagnés, bredouille, tient)`.** En deçà de 12 points, la valeur des points est
   `V(p) = VALEUR_TROU × PART_AVANT_TROU × (p/12)^COURBURE`.
   - Chaque trou vaut `VALEUR_TROU`, le double en bredouille. Plusieurs trous d'un coup : les suivants sont en bredouille, comme dans `addPoints`.
   - Les points de reste valent `V(reste)`, et 0 si celui qui a fait le trou s'en va.
3. **Bonus de bredouille.**
   - En premier (`BONUS_BREDOUILLE_PREMIER`) : marquer depuis 0 quand l'adversaire n'a pas de points. Les points de reste d'un trou comptent aussi ainsi.
   - En second (`BONUS_BREDOUILLE_SECOND`) : marquer depuis 0 quand l'adversaire a des points en bredouille.
   - Débredouiller (`BONUS_DEBREDOUILLE`) : on a des points sans bredouille, et on ôte la sienne à l'adversaire.
4. **Points effacés.** Quand l'un fait un trou, l'autre perd `V(ses points)`.
5. **Agrégation.** Pour chaque jet : (importance pour nous − importance pour lui) × probabilité du jet. Le score de cette partie est la somme sur les 21 jets.

Hypothèse provisoire : le joueur qui fait un trou est supposé tenir. Il faudra estimer s'il s'en irait, ce qui dépend de la position.

| Constante | Valeur |
|---|---|
| `VALEUR_TROU` | 12 |
| `PART_AVANT_TROU` | 0,5 |
| `COURBURE` | 2 |
| `BONUS_BREDOUILLE_PREMIER` | 1 |
| `BONUS_BREDOUILLE_SECOND` | 2,5 |
| `BONUS_DEBREDOUILLE` | 1,5 |

## Partie 2 : pleins

Score de cette partie : l'acquis du coup lui-même, plus l'espérance de v2 sur nos 21 jets suivants depuis la position après notre coup. Ce jet suit en réalité celui de l'adversaire, dont la position est supposée figée.

1. **Poids d'un jan, v1 = valeur du rang × survie.**
   - Le rang se lit parmi le petit jan, le grand jan puis le jan de retour, ceux qui ne sont pas pleins et restent faisables. Le premier vaut `VALEUR_RANG_1`, le second `VALEUR_RANG_2`, le troisième zéro.
   - Quand le petit jan n'est plus faisable, le grand jan passe premier et le jan de retour second. Quand le grand jan ne l'est plus non plus, le jan de retour est seul et premier.
   - La survie est décrite plus bas.
2. **v2 d'un jet.** On prend le plus grand des `C_CASE × v1` (le jet permet de faire une case dans le jan) et `C_DEMI × v1` (une demi-case), sur tous les coups légaux du jet et tous les jans. Les possibilités ne s'additionnent pas.
   - Case et demi-case se comptent en net (`ia2CaseFaite`). Une case, c'est une flèche de plus à deux dames ou plus. Une demi-case, c'est une flèche garnie de plus, sans case perdue.
   - La case qui remplit le jan compte comme une case. Les points du plein relèveront de la partie « notre jet suivant ».
3. **Acquis du coup.** Pour chaque jan, `v1 × (valeur de ses cases après le coup − avant)`. Chaque flèche à deux dames ou plus vaut `C_CASE_FAITE`, chaque flèche à une dame `C_DEMI_FAITE`.
   - Les cases faites par un même coup s'additionnent, puisqu'elles sont toutes faites.
   - Une case défaite se retranche. Compléter une demi-case rapporte `C_CASE_FAITE − C_DEMI_FAITE`.
   - v1 est celui de la position après le coup : un coup qui fait une case mais condamne le jan n'y gagne presque rien. La case qui remplit le jan ne compte pas ici, car le jan plein sort du rang.
   - Sans ce terme, une case faite maintenant ôterait une occasion au jet suivant, et l'IA pourrait préférer garder une demi-case.
   - Le risque qu'une demi-case soit battue est déjà compté dans la partie 1.
4. **Coin de repos.**
   - Le coup qui le prend, de lui-même ou par puissance, reçoit `BONUS_COIN`, en plus de la case qu'il fait dans le grand jan.
   - Au jet suivant, s'il est vide, la valeur d'un coup qui le prend est augmentée de `BONUS_COIN_PROCHAIN`. Ce bonus s'ajoute à la valeur du coup (sa meilleure case ou demi-case) avant qu'on prenne le maximum sur les coups du jet.

| Constante | Valeur |
|---|---|
| `POIDS_PLEINS` | 3 |
| `N_SURVIE` | 3 |
| `VALEUR_RANG_1` | 1 |
| `VALEUR_RANG_2` | 0,25 |
| `C_CASE` | 2 |
| `C_DEMI` | 0,5 |
| `C_CASE_FAITE` | 3 |
| `C_DEMI_FAITE` | 0,75 |
| `BONUS_COIN` | 4 |
| `BONUS_COIN_PROCHAIN` | 2,5 |

### Survie d'un jan (`ia2SurvieJan`)

Probabilité que le jan soit plein, ou encore faisable (`canStillFill`), après quelques-uns de nos jets. On la calcule d'abord sur `N_SURVIE − 1` = 2 jets, puis sur `N_SURVIE` = 3 seulement si elle y est déjà sous 1 (`ia2Survie`). Elle vaut 1 en début de relevée, et baisse quand le jan va devoir être rompu : on doit jouer ses dés, et les dames en trop sont vite bloquées (jan de retour fermé tant que l'adversaire peut remplir ses jans, coin à prendre à deux dames). Elle sert à abandonner à temps un jan qui n'a presque plus de chance au profit du suivant.

- **Nos dés seuls** : la position de l'adversaire reste figée.
- **L'adversaire et la faisabilité.** La faisabilité ignore l'adversaire : `canStillFill` ne compte que nos dames. Une dame adverse sur une flèche de notre jan de retour, par exemple à son talon, ne rend donc pas le jan infaisable. Les coups simulés gardent en revanche sa position réelle. Ses jans fermés et ses flèches tenues contraignent nos dames, et c'est ce qui fait baisser la survie quand nos dames en trop n'ont plus de place. Sans l'adversaire, l'exemple ci-dessous aurait une survie de 1.
- **Jan de retour.** Tant que l'adversaire peut remplir son petit jan, notre jan de retour est fermé : sa survie reste proche de 1, et ni case ni demi-case n'y est possible. Pour la politique gloutonne, le jan d'avant est celui des flèches 13 à 18.
- **Politique gloutonne** (`ia2CoupSurvie`), au lieu d'essayer tous les coups à chaque jet. Le coup gardé est le premier selon, dans l'ordre :
  1. le plein est fait ;
  2. le jan reste faisable ;
  3. places manquantes comblées (deux par flèche), comptées en net, puis les plus proches du talon d'abord ;
  4. flèches vides du jan d'avant garnies, à six au plus d'une flèche du jan à garnir ;
  5. surcases sur des flèches du jan qui n'en ont pas ;
  6. marge de `canStillFill` : les dames sources gardées le plus en arrière.
- **Précision** : sur 23 positions tirées de parties, l'écart moyen avec la politique optimale (tous les coups essayés) est de 0,02, et le pire de 0,08. Compter les places en net plutôt que « flèches vides, puis demi-cases » réduit l'écart (0,033 et 0,18 sinon). Exemple : 4 dames au talon, flèche 2 vide, flèches 3 à 6 garnies, 3 dames dans le grand jan : survie 0,07 (0,08 avec la politique optimale).
- **Calcul** : mémoïsation sur la position, à partager entre les coups candidats d'une décision. Au dernier jet, il suffit de savoir si un coup garde le jan faisable ; et si la marge la plus faible de `canStillFill` vaut au moins 2, tout coup le garde (chaque dé fait passer au plus une dame au-delà d'une flèche, et un doublet ne se joue que deux fois).
- **Coût de la survie seule** (`node tools/survie-jan.js`, petit et grand jan pour tous les coups candidats d'une décision) : avec n = 3, environ 180 ms en moyenne par décision, 520 ms pour 90 % des décisions, 1,3 s au pire ; avec n = 2, 10 ms en moyenne et 60 ms au pire ; avec 2 puis 3 si besoin, 1 ms en médiane, 120 ms en moyenne, 1,2 s au pire.

### Poids de la partie 2

`POIDS_PLEINS` multiplie la partie 2 dans le score d'un coup. Il a été réglé par des matchs de 60 parties contre l'ancienne IA au niveau 2 (`node tools/match.js 60 nouvelle:POIDS_PLEINS=… ancienne:2 11`) :

| `POIDS_PLEINS` | Parties gagnées | Écart de trous par partie |
|---|---|---|
| 0 (partie 1 seule) | 3 % | −9,1 ± 1,1 |
| 0,5 | 40 % | −1,7 ± 2,0 |
| 1 | 50 % | +0,5 ± 2,1 |
| 2 | 62 % | +2,3 ± 1,9 |
| 3 | 58 % | +2,0 ± 2,0 |
| 4 | 62 % | +2,5 ± 1,8 |
| 6 | 55 % | +0,7 ± 1,8 |
| 8 | 60 % | +1,7 ± 1,9 |
| 16 | 62 % | +1,5 ± 1,8 |
| 32 | 53 % | +1,0 ± 1,8 |
| 64 | 58 % | +0,8 ± 1,8 |
| 128 | 48 % | −0,2 ± 1,7 |

Le score monte jusqu'à 2, reste sur un plateau de 2 à 4, puis ne baisse que lentement : environ un trou par partie de moins à 32 ou 64, et l'égalité avec l'ancienne IA à 128, où la partie 1 ne sert presque plus qu'à départager les coups. Les écarts voisins sont dans la marge d'erreur. On garde 3, au milieu du plateau. Avec ce réglage, la nouvelle IA bat l'ancienne au niveau 2. Il faut environ 190 ms par coup.

### Forme de la partie 1, avec `POIDS_PLEINS` = 3

Pour savoir si la partie 1 sous-estime les points loin du trou, on a fait varier sa forme (60 parties contre l'ancienne IA au niveau 2) :

| `COURBURE` | `PART_AVANT_TROU` | Parties gagnées | Écart de trous par partie |
|---|---|---|---|
| 2 (actuel) | 0,5 | 58 % | +2,0 ± 2,0 |
| 1 | 0,5 | 58 % | +0,9 ± 1,9 |
| 1,5 | 0,5 | 57 % | +1,2 ± 1,8 |
| 1 | 0,75 | 62 % | +1,7 ± 1,8 |
| 1,5 | 0,75 | 65 % | +2,0 ± 2,0 |

Aucune forme ne fait mieux que l'actuelle, dans la marge d'erreur : rien ne montre que la partie 1 est mal réglée. Le faible poids de la partie 1 par rapport à la partie 2 vient surtout de ce que les constantes de la partie 2 ont été choisies sans unité.

## Parties à venir

- Notre propre jet suivant.
- La position : jans, coin, sortie…
- La décision de tenir ou de s'en aller.
- L'optimisation des constantes par des matchs.

## Outils

- `node tools/ia2-exemples.js` : exemples chiffrés de `pointImportance` et du bilan d'un jet.
- `node tools/match.js [parties] [joueurA] [joueurB] [graine]` : matchs sans interface, par exemple `node tools/match.js 100 nouvelle ancienne:2`.
- `node tools/survie-jan.js [décisions] [graine]` : exemple et chronométrage de la survie des jans.
- `node tools/course-trou.js` : modèle de course au prochain trou (voir `IA-AMELIORATIONS.md`).
