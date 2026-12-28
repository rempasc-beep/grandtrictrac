'use strict';
/* Refait la référence des tests de non-régression (tests/reference/*.json).
   node tests/generer-reference.js
   À lancer seulement quand un changement de résultat est voulu (nouvelle règle, nouvelle
   constante de l'IA…), après avoir vérifié que les différences signalées par les tests sont
   bien celles attendues. Une optimisation ne doit pas changer la référence. */
const A = require('./aide.js');
const { SCENES_REGLES, SCENES_TENIR, SCENES_MARQUE, SCENES_IA2 } = require('./positions.js');
const P = require('./parametres.js');

const t0 = Date.now();
const temps = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;

/* Positions : les scènes écrites à la main, puis des positions tirées de parties. */
const aLaMain = (scenes, prefixe) => Object.entries(scenes).map(([nom, s]) => ({ nom: prefixe + nom, st: A.position(s), me: s.me, d: s.d }));
const tirees = (n, graine, prefixe) => A.positionsDeParties(n, graine).map((p, i) => ({ nom: `${prefixe}${i + 1}`, ...p }));

const regles = [...aLaMain(SCENES_REGLES, ''), ...aLaMain(SCENES_IA2, 'ia2:'), ...tirees(P.POSITIONS_REGLES, P.GRAINE_REGLES, 'partie:')]
  .map(({ nom, st, me, d }) => ({ nom, etat: A.etatVersJson(st), me, d, attendu: A.calculRegles(st, me, d) }));
A.ecrireReference('regles', regles);
console.log(`regles : ${regles.length} positions (${temps()})`);

const ia2 = [...aLaMain(SCENES_IA2, ''), ...tirees(P.POSITIONS_IA2, P.GRAINE_IA2, 'partie:')]
  .map(({ nom, st, me, d }) => ({ nom, etat: A.etatVersJson(st), me, d, attendu: A.calculIa2(st, me, d) }));
A.ecrireReference('ia2', ia2);
console.log(`ia2 : ${ia2.length} positions (${temps()})`);

const tenir = aLaMain(SCENES_TENIR, '')
  .map(({ nom, st, me, d }) => ({ nom, etat: A.etatVersJson(st), me, d, attendu: A.calculTenir(st, me, d) }));
A.ecrireReference('tenir', tenir);
console.log(`tenir : ${tenir.length} décisions (${temps()})`);

const marque = Object.entries(SCENES_MARQUE).map(([nom, s]) => {
  const st = A.position(s);
  st.trous = s.trous.slice();
  return { nom, etat: A.etatVersJson(st), me: s.me, d: s.d, affilee: s.affilee, refaits: s.refaits, attendu: A.calculMarque(st, s.me, s.d, s.affilee, s.refaits) };
});
A.ecrireReference('marque', marque);
console.log(`marque : ${marque.length} décisions (${temps()})`);

A.ecrireReference('partie', { graine: P.GRAINE_PARTIE, demiTours: P.DEMI_TOURS_PARTIE, trace: A.calculPartie(P.GRAINE_PARTIE, P.DEMI_TOURS_PARTIE) });
console.log(`partie : ${P.DEMI_TOURS_PARTIE} demi-tours au plus (${temps()})`);
