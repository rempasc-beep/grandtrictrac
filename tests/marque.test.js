'use strict';
/* Partie à écrire : la nouvelle IA (js/ia2.js) tient ou s'en va quand s'en aller lui fait gagner le
   marqué. Prudence croissante avec la bredouille, puis non-régression (tests/reference/marque.json). */
const test = require('node:test');
const assert = require('assert');
const A = require('./aide.js');

/* Marqué où Blanc (0) mène, après son trou. */
function marque(trous, affilee) {
  const st = newState();
  st.ecrire = true; st.trous = trous; st.affilee = affilee;
  return st;
}

test('s\'en aller gagne le marqué : à partir de six trous, et seulement en menant', () => {
  for (const [trous, gagne] of [[[5, 0], false], [[6, 5], true], [[6, 6], false], [[6, 8], false], [[13, 2], true]]) {
    assert.strictEqual(ia2MarqueGagne(marque(trous, [false, false]), 0), gagne, trous.join('-'));
  }
});

test('valeur du marqué : ses points et son prix, perdus en négatif, zéro pour un refait', () => {
  const st = marque([8, 3], [true, false]);
  assert.strictEqual(ia2ValeurMarque(st, 0, 0), (8 + 2) * 2 - 3 + IA2_K.PRIX_MARQUE);
  assert.strictEqual(ia2ValeurMarque(st, 1, 0), -ia2ValeurMarque(st, 0, 0));
  assert.strictEqual(ia2ValeurMarque(marque([7, 7], [false, false]), 0, 0), 0);
});

test('prudence : il faut espérer plus pour tenir en petite bredouille, et plus encore en grande', () => {
  const cas = [marque([9, 3], [false, false]), marque([9, 3], [true, false]), marque([12, 3], [true, false])];
  const r = cas.map(st => ia2ChoixMarque(st, 0, 0, 0));
  assert.deepStrictEqual(r.map(x => x.bred), [0, 1, 2]);
  assert.ok(0 < r[0].marge && r[0].marge < r[1].marge && r[1].marge < r[2].marge);
  /* un même espoir de gain : tenir sans bredouille, s'en aller en bredouille */
  const espoir = (r[0].marge + r[1].marge) / 2;
  assert.deepStrictEqual(cas.map((st, i) => ia2ChoixMarque(st, 0, 0, r[i].vAller + espoir).choix), ['tenir', 'aller', 'aller']);
});

test('non-régression du marqué gagné (tests/reference/marque.json)', async t => {
  for (const p of A.lireReference('marque')) {
    await t.test(p.nom, () => {
      A.memeValeur(A.parJson(A.calculMarque(A.etatDepuisJson(p.etat), p.me, p.d, p.affilee, p.refaits)), p.attendu);
    });
  }
});
