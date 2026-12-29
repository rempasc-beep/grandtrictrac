# Construction de la nouvelle IA

La nouvelle IA du niveau fort est écrite à partir de zéro dans `js/ia2.js`. L'ancienne (`js/ai.js`) reste en place pour comparaison, et c'est encore elle qui joue aux niveaux facile, normal et fort. La nouvelle se joue à part, au niveau « nouvelle IA » marqué bêta (`LEVEL_IA2` dans `js/ui.js`) ; elle remplacera le niveau fort lorsqu'elle le battra. Dans la page, ses calculs sont répartis entre des web workers (`js/ia2-parallele.js`, `js/ia2-worker.js`) : les coups à évaluer, puis les 21 jets des simulations de « tenir », avec le même résultat qu'en un seul calcul. C'est pourquoi chaque jet de ces simulations a son propre hasard (`ia2TenirJet`). Pour l'instant, on ne travaille que sur le niveau fort.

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
| `PART_AVANT_TROU` | 1 (0,5 avant le réglage par l'optimiseur, voir plus bas) |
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
   - Rang et survie se calculent dans la position **avant le coup** : les poids sont les mêmes pour tous les coups candidats (voir « Poids des jans calculés avant le coup » plus bas).
2. **v2 d'un jet.** On prend le plus grand des `C_CASE × v1` (le jet permet de faire une case dans le jan) et `C_DEMI × v1` (une demi-case), sur tous les coups légaux du jet et tous les jans. Les possibilités ne s'additionnent pas.
   - Case et demi-case se comptent en net (`ia2CaseFaite`). Une case, c'est une flèche de plus à deux dames ou plus. Une demi-case, c'est une flèche garnie de plus, sans case perdue.
   - La case qui remplit le jan compte comme une case. Les points du plein relèveront de la partie « notre jet suivant ».
3. **Acquis du coup.** Pour chaque jan, `v1 × (valeur de ses cases après le coup − avant)`. Chaque flèche à deux dames ou plus vaut `C_CASE_FAITE`, chaque flèche à une dame `C_DEMI_FAITE`.
   - Les cases faites par un même coup s'additionnent, puisqu'elles sont toutes faites.
   - Une case défaite se retranche. Compléter une demi-case rapporte `C_CASE_FAITE − C_DEMI_FAITE`.
   - v1 est celui de la position avant le coup. Un coup qui condamne un jan n'en fait pas monter un autre de rang.
   - **Jan condamné** (ni plein, ni encore faisable après le coup) : il ne compte plus, ni ses cases défaites, quel que soit leur nombre, ni ses cases à venir. Tous les coups qui le condamnent se valent donc pour ce jan (voir « Jan condamné par le coup » plus bas).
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
- **Calcul** : mémoïsation sur la position. La survie ne se calcule qu'une fois par décision, dans la position avant le coup. Au dernier jet, il suffit de savoir si un coup garde le jan faisable ; et si la marge la plus faible de `canStillFill` vaut au moins 2, tout coup le garde (chaque dé fait passer au plus une dame au-delà d'une flèche, et un doublet ne se joue que deux fois).
- **Coût de la survie seule** (`node tools/survie-jan.js`, petit et grand jan pour tous les coups candidats d'une décision) : avec n = 3, environ 180 ms en moyenne par décision, 520 ms pour 90 % des décisions, 1,3 s au pire ; avec n = 2, 10 ms en moyenne et 60 ms au pire ; avec 2 puis 3 si besoin, 1 ms en médiane, 120 ms en moyenne, 1,2 s au pire.

### Essai abandonné : potentiel de remplissage

Une seconde estimation des occasions que mesure le jet suivant (cases du jan, prise du coin), sans jouer de coup et sans se limiter à un jet, a été essayée puis retirée.
- **Calcul :** dans la position après le coup, et pour le seul jan principal (le plus grand v1).
  - **Cibles :** ses flèches vides ou à une dame, que l'adversaire ne ferme pas.
  - **Sources :** les flèches qui peuvent donner une dame sans rien défaire. Dans le jan d'avant, toute flèche garnie, mais à trois dames s'il est plein. Dans le jan lui-même, toute flèche à trois dames ou plus.
  - **Valeur d'une source :** si elle atteint k cibles d'un seul dé, 1 + r + … + r^(k−1), avec r = 0,5. On comptait par source : une variante par cible (valeur décroissante du nombre de sources qui l'atteignent) avait été écartée.
  - **Coin de repos vide :** ses sources sont les flèches 6 à 11, avec les règles du grand jan. Il ne comptait qu'avec deux sources au moins, chacune valant 1. Il était aussi une cible du grand jan quand celui-ci était le jan principal.
  - **Unité :** `C_CASE` × v1 × (sources du jan) + `BONUS_COIN_PROCHAIN` × (sources du coin).
- **Mélange :** le jet suivant (cases et bonus du coin au jet suivant) recevait le poids 1 − a, le potentiel le poids a × 0,2. Le facteur 0,2 égalisait les écarts types entre coups d'une même décision : 0,30 pour le jet suivant, 1,48 pour le potentiel brut, sur environ 1 770 décisions tirées de parties (graines 5 et 9).
- **Les deux termes disaient peu la même chose :** leur corrélation entre coups d'une même décision n'était que de 0,35, et seuls, ils préféraient le même coup dans 27 % des décisions où les deux variaient. Le coup choisi changeait dans 8 % des décisions à a = 0,25, et 28 % à a = 1.

Chaque version a joué 1 000 parties par paires contre la version sans potentiel, graine 1001 (`match 1000 … nouvelle 1001 --paires`) :

| a (part du potentiel) | Écart de trous par partie | Parties gagnées | Temps par coup |
|---|---|---|---|
| 0,25 | +0,03 ± 0,44 | 50,4 % | inchangé |
| 0,5 | −0,24 ± 0,44 | 48,6 % | inchangé |
| 0,75 | −0,57 ± 0,43 | 45,5 % | inchangé |
| 1 | −1,24 ± 0,47 | 42,9 % | 3,0 ms contre 4,5 ms |

- **Plus le potentiel pèse, plus on perd.** La baisse est régulière : seul, il coûte plus d'un trou par partie. À 0,25, il ne change rien de mesurable.
- **Seul, il rendait l'IA plus rapide d'un tiers**, le jet suivant n'étant plus calculé, mais ce gain ne compense pas la perte.
- **Le code a été retiré.**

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

### Réglage des constantes du choix du coup par l'optimiseur

Ces matchs de 60 parties ne voyaient que des écarts de deux trous par partie. Les constantes du choix du coup ont ensuite été reprises une à une par l'optimiseur (`cpp/build/Release/optimiseur`, voir le README) :
- **Méthode :** chaque constante a été divisée par deux, puis multipliée par deux si la division n'améliorait rien. Chaque variante jouait contre la meilleure version connue, par paires de parties, jusqu'à 600 parties. Tenir ou s'en aller y était remplacé par un départ tiré au hasard (probabilité 0,3).
- **Journal :** tous les résultats sont dans `cpp/optimiseur-journal.txt`.

Sur les 15 constantes, une seule variante a gagné : `PART_AVANT_TROU` = 1 au lieu de 0,5. Plusieurs autres perdent dans un sens et ne changent rien dans l'autre : `VALEUR_TROU`, `POIDS_PLEINS`, `VALEUR_RANG_1`, `C_CASE`, `C_CASE_FAITE`, `BONUS_BREDOUILLE_SECOND`. Elles sont sans doute près de leur meilleur réglage. Les bonus de bredouille et de coin, `COURBURE`, `C_DEMI` et `C_DEMI_FAITE` ne changent presque rien, même divisés ou doublés.

`PART_AVANT_TROU` a été vérifiée ensuite avec la vraie décision de tenir, par des matchs de 4 000 parties par paires (`match --paires`) sur des dés neufs :

| Match | Écart de trous par partie | Parties gagnées |
|---|---|---|
| 1 contre 0,5 | +0,45 ± 0,21 | 52,9 % |
| 0,75 contre 1 | −0,16 ± 0,19 | 49,8 % |
| 1, mais 0,5 pour la seule évaluation de tenir, contre 1 partout | +0,02 ± 0,02 | 50,1 % |

- **Les points comptent pour leur pleine valeur.** À 11,99 points, on vaut déjà un trou : il n'y a plus de saut au passage du trou. Les points accumulés, ceux de l'adversaire et ceux qu'un trou adverse effacerait pèsent deux fois plus qu'avec 0,5 face aux pleins et aux bonus.
- **1 est aussi une borne.** Au-delà, 11,99 points vaudraient plus qu'un trou, et faire un trou simple deviendrait une perte.
- **Le gain vient du choix des coups.** La décision de tenir n'y est presque pas sensible : `V_DEPART`, remesuré avec 1, vaut 1,13 contre 1,15 avec 0,5, et on garde 1,3.
- **Le premier test était gonflé.** L'optimiseur avait mesuré +0,94 pour 1 contre 0,5, mais c'était la variante la plus favorable parmi 30 tests. Rejoué sur des dés neufs, le même test donne +0,50.

### Poids des jans calculés avant le coup

Les poids v1 (rang × survie) se calculaient d'abord dans la position après le coup. Un coup qui rendait le premier jan infaisable faisait alors monter le suivant au premier rang, et son poids était multiplié par 4 (de `VALEUR_RANG_2` à `VALEUR_RANG_1`). La perte du jan abandonné, elle, ne coûtait rien : son poids tombait à zéro, et la case défaite ne se retranchait pas.

Exemple, tiré d'une partie : 5 dames au talon, flèche 2 vide, flèches 3 à 6 à 2, 2, 3 et 2 dames, une dame en 7 ; jet 6-1. L'IA jouait 1→7, 3→4 (11,0), qui tue le petit jan pour mettre le grand jan au premier rang, plutôt que 1→7, 1→2 (4,9), qui laisse le petit jan à un 1 du plein. Baisser l'écart entre les rangs ne suffisait pas : avec `VALEUR_RANG_2` = 1, elle jouait 3→9, 6→7.

Trois manières ont été comparées par des matchs de la nouvelle IA contre elle-même : 80 parties, en 4 matchs de 20 (graines 11 à 14).

| Rang | Survie | Parties gagnées contre « tout après » | Écart de trous par partie | Temps par coup |
|---|---|---|---|---|
| après le coup | après le coup | — | — | 220 ms |
| avant le coup | après le coup | 55 % | +0,7 ± 1,6 | 240 ms |
| **avant le coup** | **avant le coup** | 55 % | +0,4 ± 1,5 | **32 ms** |

Les trois se valent dans la marge d'erreur. On garde rang et survie avant le coup : le coup de l'exemple est corrigé (1→7, 1→2), et la survie, calculée une fois par décision au lieu d'une fois par coup candidat, rend l'IA sept fois plus rapide. La crainte était qu'avec une survie calculée avant le coup, l'IA ne voie plus qu'un coup met un jan en danger ; les matchs ne le montrent pas : les cases défaites et celles qui ne sont plus faisables aux jets suivants suffisent à le pénaliser. (Depuis, un jan condamné ne compte plus du tout, voir ci-dessous.)

### Jan condamné par le coup

Un coup qui rendait un jan infaisable gardait d'abord le poids de ce jan : on retranchait les cases défaites, et le jet suivant comptait encore des cases dans un jan devenu impossible.

Exemple, tiré d'une partie : flèches 1 à 6 à 3, 2, 2, 2, 1 et 2 dames, deux dames en 7 et une en 9 ; jet 3-3. L'IA jouait 5→11 (3,3), qui condamne le petit jan. Contre 3→6, 6→9 (2,9), qui le condamne aussi, elle y voyait un avantage de 1,8 parce qu'il défaisait moins de cases. Désormais, un jan condamné ne compte plus : les deux coups se valent pour le petit jan. C'est le but de la règle ; que l'IA garde ou non le petit jan dans cette position n'en est pas un.

**L'abandon reste dissuadé sans pénalité.** Seul un coup qui garde le jan faisable profite des cases qu'il y fait et de celles du jet suivant, multipliées par v1. Sur 136 décisions où l'IA pouvait garder ou condamner le premier jan à remplir (positions de parties, graine 5), nombre de fois où elle le condamne :

| v1 du jan | Décisions | Ancien calcul | Sans pénalité | Pénalité 3 |
|---|---|---|---|---|
| 0,8 ou plus | 19 | 1 | 0 | 0 |
| 0,5 à 0,8 | 46 | 4 | 5 | 1 |
| 0,2 à 0,5 | 50 | 11 | 13 | 6 |
| moins de 0,2 | 21 | 18 | 18 | 15 |

Limite : défaire une case en gardant le jan faisable coûte des points, alors que le condamner n'en retranche pas.

**Pénalité essayée puis retirée.** Le coup coûtait en plus `C_JAN_PERDU × v1`. Matchs par paires contre l'ancien calcul, `DECISION_TENIR=0` des deux côtés sauf dans la dernière colonne (écart de trous par partie) :

| `C_JAN_PERDU` | 2 000 parties, graine 1001 | 6 000 parties, graine 50001 | 1 600 parties, graine 90001, vraie décision de tenir |
|---|---|---|---|
| **0** | +0,02 ± 0,25 | −0,15 ± 0,16 | |
| 3 | −0,06 ± 0,25 | −0,09 ± 0,15 | −0,11 ± 0,34 |
| 6 | −0,01 ± 0,25 | −0,25 ± 0,15 | −0,45 ± 0,33 |
| 9 | −0,15 ± 0,25 | | |
| 12 | −0,16 ± 0,25 | | |
| 18 | −0,34 ± 0,26 | | |
| 30 | −0,45 ± 0,26 | | |

- **0 contre 3 directement** (6 000 parties, graine 70001) : +0,15 ± 0,15 pour 0. La pénalité n'apporte rien, et la règle est plus simple sans elle.
- **Aucune version ne bat l'ancien calcul.** Sans pénalité, l'écart avec lui reste dans la marge d'erreur, peut-être un peu en dessous. On garde la règle pour sa cohérence, pas pour un gain de force.

## Partie 3 : tenir ou s'en aller

La décision se prend après un trou marqué sur notre propre jet. Nous avons alors marqué nos points du jet, mais l'adversaire n'a pas encore marqué les siens, et nous n'avons pas encore joué (`ia2DecisionTrou`).

- **S'en aller :** les points repartent à 0–0, sans bredouille. On commence une relevée neuve, et nous jetons en premier. Les points de l'adversaire à ce jet (à faux, jan qui ne peut, contre-jans) sont perdus.
- **Tenir :** nous gardons nos points de reste, en bredouille. L'adversaire marque ses points du jet depuis 0, ce qui nous ôte la bredouille. Nous jouons le coup que choisit `ia2ChooseMove`, puis c'est à lui de jeter.

On tient si `V_tenir − V_DEPART > SEUIL_TENIR`. Les deux valeurs sont dans l'unité du score : un trou vaut 12.

### Les facteurs pris en compte

1. **La marque immédiate :**
   - nos points de reste ;
   - les points que l'adversaire ne marque à ce jet que si l'on tient ;
   - sa chance de faire un trou à son prochain jet, qui effacerait notre reste.
2. **Les pleins tenus, des deux côtés :** un plein gardé rapporte 4 ou 6 points de conservation par jet. Ces points refont-ils un trou avant que le plein casse ?
3. **Le passage au retour.** Une fois notre grand jan plein ou passé, nos flèches 13 à 18 restent fermées tant que l'adversaire peut remplir son grand jan, et nos flèches 19 à 24 tant qu'il peut remplir son petit jan (`blockedFn`). C'est le plus fréquent quand nous avons de l'avance. Nos dames s'entassent, le plein casse, et chaque dé que nous ne pouvons pas jouer lui donne 2 points de jan qui ne peut. Pendant ce temps, il remplit ses pleins : c'est l'enfilade.

### Pourquoi une simulation

Ces facteurs ne sont pas indépendants. Sa barrière s'ouvre à mesure qu'il avance, ses pleins se nourrissent de nos jan qui ne peut, et c'est justement notre avance qui nous bloque. On les estime donc ensemble, par une **simulation des deux joueurs jusqu'à la fin de la relevée** (`ia2Simuler`) :

- elle part de la position après notre coup, l'adversaire jetant le premier ;
- pour chacun de ses 21 premiers jets, on lance `M_TENIR` simulations, si bien que son trou immédiat est compté exactement en espérance ;
- les points se marquent comme au jeu (`rollEvents`, `addPoints`), le jeteur d'abord ;
- dans la simulation, un joueur qui fait un trou tient toujours ;
- valeur finale = 12 × (nos trous − ses trous) + V(nos points) − V(ses points).

La fin de la relevée est l'horizon naturel : après la première sortie, les deux branches de la décision se rejoignent, à leurs points près. Un horizon court se trompe nettement. Dans la scène A ci-dessous, Δ vaut +47 sur 8 tours, quand le coin battu et le plein conservé rapportent encore, puis −58 sur 24 tours, quand l'enfilade est venue.

L'objection faite aux modèles de course (`IA-AMELIORATIONS.md`, §3 et §4) ne vaut pas ici. Ils comptaient l'avenir dans le choix du coup, ce qui faussait ce choix. La décision de tenir porte justement sur l'avenir, et elle se prend à part du choix du coup.

`V_DEPART` est la valeur d'une relevée neuve pour celui qui jette le premier, mesurée avec le même moteur (`node tools/tenir-exemples.js depart`, 50 000 simulations) : environ 1,3 ± 0,3. Il faut la remesurer quand la politique change.

### Politique rapide (`ia2PolitiqueRapide`)

Les deux joueurs jouent la même politique. Sortir, faire ses pleins et les garder sont imposés par la règle (`genMoves`). Parmi les coups légaux, on garde le premier selon, dans l'ordre :

1. le premier jan à remplir (petit, grand, puis retour) est plein, ou reste faisable (`ia2CleSurvie`) ;
2. ses places comblées, moins l'exposition divisée par `POINTS_PAR_PLACE`. L'exposition est la somme du danger (`ia2Danger`) des flèches où le coup laisse une dame seule. Le danger d'une flèche est l'espérance des points que l'adversaire marquerait en y battant une dame seule à son prochain jet, calculé à la demande, seulement sur les flèches où un coup du demi-tour laisse une dame seule (`ia2DangerFleche`) ;
3. la suite de la clé de survie ;
4. le temps de jeu (`ia2Temps`) : la somme, sur nos dames libres, des flèches qu'elles peuvent encore parcourir sans s'arrêter sur une flèche fermée (`ia2Portee`). On le garde le plus grand tant qu'il reste un plein à garder ou un jan à remplir, et le plus petit ensuite, pour avancer vers la sortie.

Sans l'exposition, les dames simulées laissaient trop de demi-cases à battre. Avec `POINTS_PAR_PLACE` = 4, la politique ressemble à l'ancienne IA (niveau 1) jouant contre elle-même :

| | Points du jeteur par jet | Points de l'autre par jet | Jets par relevée |
|---|---|---|---|
| Ancienne IA, niveau 1 | 0,96 | 0,33 | 107 |
| Politique rapide | 1,04 | 0,17 | 111 |

### Coût et précision

- Une simulation jusqu'à la fin de la relevée coûte environ 3 ms (0,016 ms par demi-tour simulé, politique comprise).
- Une décision, soit 21 × 20 simulations plus le choix du coup, prend environ 0,75 s en moyenne et 1,4 s au pire. Elle ne se présente qu'une dizaine de fois par partie.
- Une relevée vaut, d'une simulation à l'autre, environ ± 70 (écart type), soit 6 trous. `V_tenir` est donc estimé à environ ± 3,4, un quart de trou : les décisions serrées restent bruitées.

### Scènes types (`node tools/tenir-exemples.js`)

| Scène | Δ | Nouvelle | Ancienne règle |
|---|---|---|---|
| A. Grand jan plein, petit jan passé, 97 flèches d'avance, ses jans fermés | −85 | s'en aller | tenir |
| A2. Même position, doublet de 6, 8 points de reste | −105 | s'en aller | tenir |
| B. Petit jan plein en début de relevée, trois dames de réserve au talon | +17 | tenir | tenir |
| C. Son petit jan est plein, le nôtre est loin | +3 | tenir | s'en aller |
| D. Jan de retour plein, l'adversaire loin derrière | +4 | tenir | tenir |
| E. Grand jan plein, adversaire au même stade | −3 | s'en aller | tenir |

Dans la scène A, la simulation donne, jusqu'à la fin de la relevée : pour lui, 44 points de jan qui ne peut et 50 de pleins ; pour nous, 19 de pleins. Sa barrière du grand jan ne s'ouvre qu'après 21,5 de ses jets en moyenne.

Sur 40 décisions tirées de parties de l'ancienne IA, la nouvelle décision s'en va 14 fois et l'ancienne règle 5 fois. Elles ne s'accordent que sur 27 décisions. Sur les 13 désaccords, la nouvelle s'en va 11 fois : 8 fois en milieu de relevée, avec 13 à 36 flèches d'avance et un grand jan adverse encore faisable pendant 3 à 12 de ses jets ; 3 fois en fin de relevée, quand il ne reste à l'adversaire que 6 à 11 jets en moyenne. Elle tient 2 fois en début de relevée, quand le grand jan adverse reste faisable pendant 13 à 16 de ses jets.

### Matchs

Pour isoler l'effet de la décision, on a fait jouer la nouvelle IA contre elle-même : 80 parties, en 4 matchs de 20 (graines 11 à 14), `node tools/match.js 20 nouvelle nouvelle:DECISION_TENIR=0 11`. Contre l'ancienne IA au niveau 2, on a joué 60 parties, en 4 matchs de 15 (graines 21 à 24).

| Match | Parties gagnées | Écart de trous par partie | Départs |
|---|---|---|---|
| Nouvelle décision contre ancienne règle (même IA) | 66 % ± 11 | +1,9 ± 1,6 | 36 % des décisions, contre 18 % |
| Nouvelle IA contre ancienne IA, niveau 2 | 67 % ± 13 | +3,0 ± 2,0 | 24 % des décisions |
| Ancienne IA, niveau 2, avec la nouvelle décision contre elle-même avec sa règle (`ancienne:2+tenir`) | 56 % ± 11 | +1,9 ± 1,8 | 35 % des décisions, contre 17 % |

La nouvelle décision gagne nettement, au-delà de la marge d'erreur. Elle s'en va deux fois plus souvent que l'ancienne règle. Contre l'ancienne IA, l'écart passe de +2,0 ± 2,0 (partie 2, tableau plus haut) à +3,0 ± 2,0. Une décision prend environ 0,85 s.

**Lire les écarts de trous plutôt que les pourcentages.**
- **Les gains de trous s'additionnent à peu près.** La nouvelle décision rapporte le même écart de trous aux deux IA, +1,9. Ajoutée aux +2,0 du choix des coups, elle devrait donner environ +3,9 contre l'ancienne IA. On mesure +3,0 ± 2,0, ce qui est compatible.
- **Les pourcentages de parties gagnées, eux, ne s'additionnent pas.** L'écart de trous d'une partie varie d'environ ± 7,5 (écart type). Un avantage de +2 trous fait donc gagner environ 60 % des parties, +3 environ 65 %, et +4 seulement environ 70 %.
- **Ils sont aussi plus bruités.** Les 66 % du match de la nouvelle IA contre elle-même étaient sans doute favorables : avec le même écart de +1,9 trou, l'ancienne IA n'en gagne que 56 %.

| Constante | Valeur |
|---|---|
| `H_TENIR` (tours au plus de chaque joueur) | 60 |
| `M_TENIR` (simulations par premier jet adverse) | 20 |
| `V_DEPART` | 1,3 |
| `SEUIL_TENIR` | 0 |
| `POINTS_PAR_PLACE` | 4 |
| `DECISION_TENIR` (0 : ancienne règle, pour comparer) | 1 |

### Partie à écrire : s'en aller en gagnant le marqué

Dès que nous avons six trous et plus de trous que l'adversaire, s'en aller termine le marqué et le gagne (`ia2MarqueGagne`). La décision se prend alors en points de marqué (`ia2DecisionMarque`), et non plus en trous :

- **S'en aller :** les points du marqué tel qu'il est (`resultatMarque` de `js/ecrire.js` : consolation, bredouille simple, doublée ou quadruplée), plus `PRIX_MARQUE`, ce que rapporte un marqué gagné en plus de ses points.
- **Tenir :** la valeur moyenne du marqué, simulé jusqu'à sa fin (`ia2SimulerMarque`). La politique rapide joue pour les deux joueurs, et le premier qui fait un trou sur son jet et gagnerait ainsi le marqué s'en va. Un seul trou de l'adversaire peut nous ôter la bredouille : le risque compté grandit donc de lui-même avec elle.

On ne tient que si `V_tenir − V_aller` dépasse une marge de prudence : une part des points en main (`PRUDENCE_…`), plus grande en bredouille. En points, elle est encore plus forte en grande bredouille qu'en petite, puisque les points y sont quadruplés au lieu de doublés.

Avant six trous, `ia2DecisionTrou` décide comme en douze trous. Mené ou à égalité, c'est `aiTrouDecisionEcrire` (`js/ai.js`). Les autres niveaux ne changent pas.

Trois scènes types, à 8 trous à 3 (13 à 3 en grande bredouille) après le trou marqué :

| Scène | Sans bredouille | Petite bredouille | Grande bredouille |
|---|---|---|---|
| B. Petit jan plein en début de relevée | tenir (18,8 contre 17) | s'en aller (30,3 contre 27, marge 5,1) | s'en aller (72,5 contre 67, marge 22,8) |
| C. Son petit jan est plein, le nôtre est loin | s'en aller (14,3 contre 17) | s'en aller (16,3 contre 27) | s'en aller (29,0 contre 67) |
| D. Jan de retour plein | s'en aller (16,1 contre 17) | s'en aller (23,9 contre 27) | s'en aller (56,1 contre 67) |

Matchs de la nouvelle IA contre elle-même avec l'ancienne règle (`match 700 nouvelle nouvelle:DECISION_MARQUE=0 5 --marques`), départs quand s'en aller gagne le marqué :

| | Sans bredouille | Petite | Grande | Marqués gagnés | Écart de points par marqué |
|---|---|---|---|---|---|
| Ancienne règle | 17 % | 25 % | 100 % | 39 % | |
| Nouvelle décision, avec `PRUDENCE_PETITE` = 0,4 | 67 % | 88 % | 100 % | 62 % | +0,3 ± 0,8 |
| Avec `PRUDENCE_PETITE` = 0,2 | 67 % | 73 % | 100 % | 61 % | +0,5 ± 0,8 |
| Sans marge de prudence | 55 % | 46 % | 79 % | 61 % | +1,5 ± 0,7 |

La prudence fait partir plus souvent, et d'autant plus qu'on a la bredouille. Matchs directs (1 000 marqués, graine 21) :

- `PRUDENCE_PETITE` = 0,2 contre aucune marge : 50,8 % des marqués gagnés, −0,3 ± 0,4 point par marqué. Le coût n'est pas mesurable à cette précision.
- `PRUDENCE_PETITE` = 0,4 contre 0,2 : 87 % de départs en petite bredouille contre 64 %, 50,1 % des marqués gagnés, −0,5 ± 0,3 point par marqué. Le coût est petit mais net : on renonce plus souvent à la grande bredouille (17 contre 31). On garde 0,3, un compromis entre le style de jeu voulu (s'en aller de plus en plus facilement avec la bredouille) et la force ; cette valeur n'a pas été mesurée elle-même.

| Constante | Valeur |
|---|---|
| `DECISION_MARQUE` (0 : ancienne règle, pour comparer) | 1 |
| `PRIX_MARQUE` | 10 |
| `PRUDENCE_SIMPLE` | 0,1 |
| `PRUDENCE_PETITE` | 0,3 |
| `PRUDENCE_GRANDE` | 0,4 |

## Parties à venir

- Notre propre jet suivant.
- La position : jans, coin, sortie…
- L'optimisation des constantes par des matchs.

## Outils

- `node tools/ia2-exemples.js` : exemples chiffrés de `pointImportance` et du bilan d'un jet.
- `node tools/match.js [parties] [joueurA] [joueurB] [graine]` : matchs sans interface, par exemple `node tools/match.js 100 nouvelle ancienne:2`.
- `cpp/build/Release/optimiseur` : réglage des constantes du choix du coup, une à une, par des matchs en C++ (voir le README). Tenir ou s'en aller y est remplacé par un tirage. Le journal des résultats est complété à chaque test.
- `node tools/survie-jan.js [décisions] [graine]` : exemple et chronométrage de la survie des jans.
- `node tools/course-trou.js` : modèle de course au prochain trou (voir `IA-AMELIORATIONS.md`).
- `node --test tests/*.test.js` : tests de non-régression des règles et de la nouvelle IA (environ 30 s). Ils comparent les coups légaux, les événements du jet, chaque partie du score, la survie, la politique rapide, des simulations, les décisions de tenir (y compris en gagnant un marqué) et une partie entière à une référence enregistrée (`tests/reference`). Une optimisation ne doit rien y changer. La référence se refait avec `node tests/generer-reference.js`, seulement pour un changement de résultat voulu et vérifié.
- `node tools/tenir-exemples.js [décisions] [graine]` : tenir ou s'en aller, avec le détail par facteur, sur les scènes types et sur des décisions tirées de parties ; `node tools/tenir-exemples.js depart` mesure `V_DEPART`.
