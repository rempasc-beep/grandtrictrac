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

## Parties à venir

- Notre propre jet suivant.
- La position : jans, coin, sortie…
- La décision de tenir ou de s'en aller.
- L'optimisation des constantes par des matchs.

## Outils

- `node tools/ia2-exemples.js` : exemples chiffrés de `pointImportance` et du bilan d'un jet.
- `node tools/match.js [parties] [joueurA] [joueurB] [graine]` : matchs sans interface, par exemple `node tools/match.js 100 nouvelle ancienne:2`.
- `node tools/course-trou.js` : modèle de course au prochain trou (voir `IA-AMELIORATIONS.md`).
