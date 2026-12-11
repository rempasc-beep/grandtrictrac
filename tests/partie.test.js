'use strict';
/* Nouvelle IA (js/ia2.js), le plus long : tenir ou s'en aller (simulations jusqu'à la fin de la
   relevée) sur les scènes types, et une partie entière de la nouvelle IA contre l'ancienne,
   comparées à la référence (tests/reference/tenir.json et partie.json). */
const test = require('node:test');
const assert = require('assert');
const A = require('./aide.js');
const { SCENES_TENIR } = require('./positions.js');

test('tenir ou s\'en aller, scènes types nettes', async t => {
  for (const [nom, choix] of [['A', 'aller'], ['A2', 'aller'], ['B', 'tenir']]) {
    await t.test(nom, () => {
      const s = SCENES_TENIR[nom];
      assert.strictEqual(A.calculTenir(A.position(s), s.me, s.d).choix, choix);
    });
  }
});

test('non-régression de tenir ou s\'en aller (tests/reference/tenir.json)', async t => {
  for (const p of A.lireReference('tenir')) {
    await t.test(p.nom, () => {
      A.memeValeur(A.parJson(A.calculTenir(A.etatDepuisJson(p.etat), p.me, p.d)), p.attendu);
    });
  }
});

test('non-régression d\'une partie, nouvelle IA contre ancienne (tests/reference/partie.json)', () => {
  const { graine, demiTours, trace } = A.lireReference('partie');
  A.memeValeur(A.calculPartie(graine, demiTours), trace, 'trace');
});
