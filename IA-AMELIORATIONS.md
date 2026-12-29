# Pistes d'amélioration de la nouvelle IA

Pistes envisagées et laissées de côté pour l'instant, afin de garder peu de paramètres à optimiser (voir `IA-CONSTRUCTION.md`). À reprendre si les matchs montrent qu'elles manquent.

## 1. Ce que dit le modèle de course au trou

`tools/course-trou.js` mesure la répartition des points par jet sur 150 parties de l'ancienne IA contre elle-même : niveau normal, partie en douze trous, sans jans optionnels, 19 632 jets.

| Couple (jeteur, autre) | (0, 0) | (4, 0) | (2, 0) | (0, 4) | (6, 0) | (0, 2) | (8, 0) |
|---|---|---|---|---|---|---|---|
| Fréquence | 71,3 % | 11,3 % | 3,4 % | 2,9 % | 2,5 % | 2,0 % | 1,6 % |

En moyenne, le jeteur marque 1,0 point par jet et l'autre 0,4.

Le script en déduit, en supposant les jets indépendants, la probabilité de marquer le prochain trou selon les points de chacun. Voici le gain de 2 points, exprimé en probabilité du prochain trou :

| Passage | adv. à 0 | adv. à 6 | adv. à 10 |
|---|---|---|---|
| 0 → 2 | 0,07 | 0,06 | 0,04 |
| 6 → 8 | 0,11 | 0,17 | 0,17 |
| 8 → 10 | 0,04 | 0,06 | 0,06 |
| 10 → 12 | 0,11 | 0,28 | 0,50 |

À retenir :
- **La valeur des points dépend beaucoup de ceux de l'adversaire.** Quand il est loin, elle est presque linéaire. Quand il est proche, passer 12 avant lui pèse lourd.
- **Les points viennent surtout par 4.** À 8 comme à 10, un seul jet qui marque suffit pour faire le trou : passer de 8 à 10 apporte donc peu.

Limites : la répartition reflète le style de l'ancienne IA et mélange toutes les phases de la relevée.

## 2. Tenir compte des points de l'adversaire dans `pointImportance`

Variante la plus simple, qui garde le grand saut au trou : mes points sont plus fragiles quand l'adversaire approche de 12. (Écrit quand `PART_AVANT_TROU` valait 0,5, valeur des chiffres ci-dessous. Elle vaut 1 depuis, et il n'y a plus de saut au trou.)

`V(p, q) = VALEUR_TROU × PART_AVANT_TROU × (p/12)^COURBURE × (1 − MENACE × (q/12)^COURBURE_MENACE)`

Elle ajoute deux constantes, par exemple `MENACE` = 0,5 et `COURBURE_MENACE` = 2. Avec q = 0, on retrouve la fonction actuelle. Importance de 2 points selon les points q de l'adversaire :

| | q = 0 | q = 4 | q = 8 | q = 10 |
|---|---|---|---|---|
| 0 → 2 | 0,17 | 0,16 | 0,13 | 0,11 |
| 8 → 10 | 1,50 | 1,42 | 1,17 | 0,98 |
| 10 → trou (ses points effacés compris) | 7,83 | 8,50 | 10,50 | 12,00 |

## 3. Formule de course (écartée)

La probabilité de faire le prochain trou s'approche bien par une formule à deux constantes, δ ≈ 4 (« points d'un jet ») et k ≈ 2 (« netteté ») :

`P(p, q) = (12 − q + δ)^k / [ (12 − p + δ)^k + (12 − q + δ)^k ]`

La valeur de la marque serait alors `J(p, q) = VALEUR_TROU × (2P − 1)`.

**Pourquoi elle est écartée :** elle compte déjà les points futurs, que les parties « position » du score compteront aussi. Le trou immédiat paraîtrait alors peu valoir quand l'adversaire a peu de points (3 sur 12 à 10 points contre 0), et l'IA pourrait préférer garnir un jan plutôt que faire un trou tout de suite. Elle ne reproduit pas non plus l'effet des points par 4.

## 4. Table de valeur calculée par le modèle de course (écartée)

Plutôt qu'une formule, on peut calculer une table W(mes points, ses points, qui a la bredouille, qui jette), d'environ 200 cases :
- chaque case vaut l'espérance des trous marqués moins ceux de l'adversaire, un trou en bredouille comptant double ;
- chaque case s'écrit comme la moyenne, sur la répartition des points par jet, des trous marqués à ce jet et de la case suivante ;
- on la résout par itération, et on mesure tout par rapport à la situation de départ (0, 0) pour les points de reste ;
- l'importance d'un jet devient 12 × (W après − W avant) ;
- les bonus de bredouille et les points effacés en découlent sans constante, et l'équation peut aussi choisir entre tenir et s'en aller.

**Pourquoi elle est écartée :** elle a le même défaut que la formule de course (elle compte l'avenir) et repose entièrement sur la répartition mesurée.

Raffinements possibles de cette répartition :
- la remesurer avec la nouvelle IA ;
- en faire plusieurs selon la phase de la relevée ;
- l'estimer à partir de la position elle-même.

## 5. Bredouille

- Les trois bonus sont liés : en second ≈ en premier + débredouiller. On pourrait n'en garder que deux.
- La valeur de la bredouille devrait croître avec les points : une bredouille à 10 points est presque un trou double, alors qu'à 2 points elle reste fragile. Le bonus pour débredouiller devrait de même croître avec les points de l'adversaire.

## 6. Tenir ou s'en aller

- **Dans la partie 1 :** le joueur qui fait un trou au jet de l'adversaire y est supposé tenir, et ses points de reste comptent toujours. La décision de la partie 3 est trop chère pour chaque coup candidat × 21 jets. Une version bon marché pourrait s'appuyer sur les indicateurs de `tools/tenir-exemples.js` : l'avance, les jets avant l'ouverture des jans adverses, le temps de jeu.
- **Référence lente :** sur les scènes types, jouer les deux choix jusqu'à la fin de la relevée avec la vraie nouvelle IA, des centaines de fois. On mesurerait ainsi le biais de la politique rapide, comme pour la survie gloutonne.
- **Bruit :** `V_tenir` est estimé à environ ± 3,4. On pourrait doubler `M_TENIR` pour les seules décisions serrées (|Δ| < 6, par exemple).
- **Départs dans la simulation :** un joueur simulé qui fait un trou y tient toujours. S'en aller lui permettrait d'échapper à une enfilade, ce qui la rend moins grave qu'estimé.
- **Fin de partie et partie à écrire :** à 11 trous, un trou de plus vaut la partie. Dans la partie à écrire, `ia2DecisionMarque` décide quand s'en aller gagne le marqué ; quand on est mené ou à égalité, c'est encore `aiTrouDecisionEcrire`, et la même simulation pourrait la remplacer. Avant six trous, `ia2DecisionTrou` ne tient pas compte des trous d'affilée à protéger.

## 7. Autres nuances

- **Qui jette ensuite :** après le jet de l'adversaire, c'est à nous de jouer, ce qui est un léger avantage. On pourrait l'ajouter avec une constante.
- **Fin de partie :** à 11 trous, un trou de plus vaut la partie, et la valeur d'un trou devrait en tenir compte.
- **Partie à écrire :** les trous ne s'y paient pas de la même façon (marqués, consolation, petite et grande bredouille, refaits). Seule la décision de s'en aller en gagnant le marqué en tient compte, pas le choix des coups.
- **Garde-fou `PRIME_TROU` :** si les matchs montrent que l'IA sacrifie des trous immédiats pour de la position, on ajoutera une prime au trou acquis. Elle traduirait ce que la marque ne voit pas : un trou ne se perd plus, et sur son propre jet il donne le droit de s'en aller.

## 8. Pleins (partie 2)

- **Marche du rang :** quand le petit jan devient impossible, le grand jan passe de la petite valeur de rang à la grosse. Un coup qui gâche un petit jan peu probable pourrait ainsi faire monter le score. Variante continue : poids(grand) = G × (1 − survie du petit) + g × survie du petit.
- **Quitter le coin :** seule la prise du coin rapporte un bonus ; le quitter ne coûte rien de plus que la case perdue dans le grand jan. Si les matchs montrent que l'IA le quitte trop tôt, on comptera la tenue du coin plutôt que sa prise.
- **Jan de retour :** sa faisabilité ignore l'adversaire. Une de ses dames qui resterait longtemps sur une flèche de notre jan de retour (son talon, par exemple) rendrait le plein impossible sans que la survie le voie. À revoir si les matchs le montrent.
- **Sortie :** aucun terme ne guide la sortie des dames ; une fois les dames rentrées dans le jan de retour, seule la partie 1 joue.
