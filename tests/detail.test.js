'use strict';
/* Détail du score de la nouvelle IA (js/ia2-detail.js) : la somme des critères est le score qui a
   choisi le coup (ia2ScoreCoup), sur les positions de la référence ; signes et comparaison de deux coups. */
const test = require('node:test');
const assert = require('assert');
const A = require('./aide.js');
const { ia2DetailCoup, ia2ComparerCoups } = require('../js/ia2-detail.js');

const proche = (a, b, msg) => assert.ok(a === b || Math.abs(a - b) < 1e-9, `${msg} : ${a} au lieu de ${b}`);

test('la somme des critères est le score du coup (positions de tests/reference/ia2.json)', () => {
  let n = 0;
  for (const p of A.lireReference('ia2')) {
    /* points des deux joueurs variés : trous, points effacés et bredouilles entrent dans le bilan */
    for (const [points, bredouille] of [[null, null], [[10, 8], [false, true]], [[8, 10], [true, false]]]) {
      const st = A.etatDepuisJson(p.etat);
      if (points) { st.points = points.slice(); st.bredouille = bredouille.slice(); }
      const v1 = ia2PoidsJans(st, p.me);
      for (const mv of dedupeMoves(genMoves(st, p.me, ...p.d)).slice(0, 12)) {
        proche(ia2DetailCoup(st, p.me, mv, IA2_K, v1).total, ia2ScoreCoup(st, p.me, mv, IA2_K, v1), p.nom);
        n++;
      }
    }
  }
  assert.ok(n > 500, `${n} coups seulement`);
});

test('dame découverte sous le feu : les battues coûtent, l\'écart est la somme des lignes', () => {
  const st = A.position({ b0: { 1: 13, 6: 2 }, b1: { 1: 9, 10: 2, 12: 4 } });
  const moves = dedupeMoves(genMoves(st, 0, 4, 1));
  const ia = ia2ChooseMove(st, 0, 4, 1, moves);
  for (const mv of moves) {
    const c = ia2ComparerCoups(st, 0, mv, ia);
    assert.ok(c.ecart >= -1e-9);
    proche(c.lignes.reduce((s, l) => s + l.ecart, 0), c.ecart, 'écart');
    for (const l of c.lignes) if (l.cle === 'lui:battre') for (const x of [l.a, l.b]) if (x.n36) {
      assert.ok(x.v < 0 && x.n36 <= 36 && x.pts >= 2);
    }
  }
});

test('sortir la dernière dame : score infini, écart sans calcul', () => {
  const st = A.position({ b0: { 23: 1 }, b1: { 23: 15 }, off: [14, 0] });
  const mv = genMoves(st, 0, 3, 2).find(x => x.off === 15);
  assert.strictEqual(ia2DetailCoup(st, 0, mv).total, Infinity);
});
