# Consignes pour ce dépôt

## Style des indicateurs de points

Après toute modification du style des indicateurs affichés après un jet (flèches des dames
battues, coin battu, jan de deux tables, Margot, cadres des jans, étiquettes de points,
dames fictives, fantômes des coups de l'ordinateur, liseré vert et ronds bleus de la marque, dés à lancer… :
`hintArrow`, `hintGhost`, `hintFrame`, `hintBadges`, `renderHints`, `trailArrow`, `trailGhost`, `renderTrails`,
`renderMarque`, `drawFichet`, `renderMarkTargets`, `LISERE` et `HINT_PAL` dans `js/ui.js`, `renderAvis` et
`drawAvisBoutons` dans `js/avis.js`), relancer l'aperçu et regarder les images :

    python tools/apercu_indicateurs.py

Les images (une par cas, plus `planche.png`) sont dans `tools/apercu/`. Vérifier
qu'aucun cas n'est cassé et montrer la planche (ou les cas touchés) à l'utilisateur.
Quand un nouveau cas d'indicateur apparaît, lui ajouter une scène dans
`tools/scenes-indicateurs.js`.

## Tests de non-régression

Après toute modification de `js/rules.js`, `js/ai.js` ou `js/ia2.js`, lancer :

    node --test tests/*.test.js

Une optimisation ne doit faire échouer aucun test. L'ordre des coups renvoyés par `genMoves`
compte : les politiques gloutonnes gardent le premier coup en cas d'égalité. Ne refaire la
référence (`node tests/generer-reference.js`) que pour un changement de résultat voulu, après
avoir vérifié les différences signalées, et le dire à l'utilisateur.

`js/ia2-detail.js` décompose le score de la nouvelle IA critère par critère : tout changement de
`ia2ScoreCoup` (ou de ce qu'il appelle) doit y être reporté, `tests/detail.test.js` le vérifie. Ce
fichier ne sert qu'à l'affichage : il n'est pas porté en C++.

## Portage C++

`cpp/src` refait en C++ les règles et les IA, au bit près, pour les matchs rapides. Toute
modification de `js/rules.js`, `js/ai.js`, `js/ia2.js` ou `tools/match.js` doit y être reportée
(calculs en virgule flottante dans le même ordre), puis :

    cmake --build cpp/build --config Release
    ./cpp/build/Release/tests.exe

Quand un résultat change volontairement, refaire d'abord `tests/reference` (voir plus haut), puis
`node cpp/tests/generer-reference.js` (quelques minutes pour les matchs), et le dire à l'utilisateur.
