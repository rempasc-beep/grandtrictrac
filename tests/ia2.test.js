'use strict';
/* Nouvelle IA (js/ia2.js) : exemples d'IA-CONSTRUCTION.md, puis non-régression de chaque partie
   du score, du coup choisi, de la politique rapide et d'une simulation, par rapport à la
   référence (tests/reference/ia2.json). Tenir ou s'en aller et la partie entière : partie.test.js. */
const test = require('node:test');
const assert = require('assert');
const A = require('./aide.js');
const { SCENES_IA2 } = require('./positions.js');

test('pointImportance : un trou, ses points de reste, la bredouille', () => {
  const r = pointImportance(10, 4, false);
  assert.deepStrictEqual([r.trous, r.reste], [1, 2]);
  assert.strictEqual(pointImportance(10, 4, true).trous, 2);
  assert.strictEqual(pointImportance(10, 4, false, false).reste, 0);
  assert.ok(pointImportance(8, 2, false).valeur > pointImportance(0, 2, false).valeur);
});

test('poids des jans avant le coup : on garde le petit jan à un du plein (6-1)', () => {
  const s = SCENES_IA2['petit-jan-a-un-du-plein'];
  const st = A.position(s);
  const mv = ia2ChooseMove(st, s.me, ...s.d, genMoves(st, s.me, ...s.d));
  assert.strictEqual(mv.steps.map(x => `${x.from}>${x.to}`).sort().join(' '), '1>2 1>7');
});

test('soutien d\'une demi-case : six flèches en deçà, sans les cases du jan au plus grand v1', () => {
  const m = new Int8Array(25);
  m[1] = 5; m[3] = 2; m[4] = 1; m[9] = 1;
  /* flèche 9 : dames en 3 à 8 ; la case pile en 3 ne compte pas si le petit jan est le premier */
  assert.strictEqual(ia2SoutienDemi(m, 9, 1), 1);
  assert.strictEqual(ia2SoutienDemi(m, 9, 7), 3);
  /* flèche 5 : talon (3 dames en surnombre), case en 3 exclue, demi-case en 4 */
  assert.strictEqual(ia2SoutienDemi(m, 5, 1), 4);
  const K = Object.assign({}, IA2_K, { N_SOUTIEN_DEMI: 2 });
  /* grand jan : la demi-case en 9 a un soutien de 1 sur 2 */
  assert.strictEqual(ia2ValeurCases(m, 7, K, 1), K.C_DEMI_FAITE / 2);
  assert.strictEqual(ia2ValeurCases(m, 7, Object.assign({}, K, { N_SOUTIEN_DEMI: 0 }), 1), K.C_DEMI_FAITE);
});

test('survie du petit jan, flèche 2 vide : environ 0,07 sur trois jets', () => {
  const st = A.position(SCENES_IA2['survie-fleche-2-vide']);
  assert.strictEqual(ia2SurvieJan(st, 0, 1, 3).toFixed(2), '0.07');
  assert.ok(ia2SurvieJan(st, 0, 1, 2) > ia2SurvieJan(st, 0, 1, 3));
});

test('non-régression de la nouvelle IA (tests/reference/ia2.json)', async t => {
  for (const p of A.lireReference('ia2')) {
    await t.test(p.nom, () => {
      A.memeValeur(A.parJson(A.calculIa2(A.etatDepuisJson(p.etat), p.me, p.d)), p.attendu);
    });
  }
});
