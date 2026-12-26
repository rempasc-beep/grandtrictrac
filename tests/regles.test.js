'use strict';
/* Règles (js/rules.js) : événements marqués au jet sur des cas connus, puis non-régression des
   coups légaux et des événements sur les positions de la référence. */
const test = require('node:test');
const assert = require('assert');
const A = require('./aide.js');
const { SCENES_REGLES } = require('./positions.js');

/* Événements attendus : genre:bénéficiaire:points (×n manières pour les pleins et le jan qui ne peut). */
const ATTENDU = {
  'battre-simple': 'battre:0:2 battre:0:2',
  'tout-d-une-vide': 'battre:0:2',
  'tout-d-une-propre': 'battre:0:2 battre:0:2',
  'petit-jan': 'battre:0:4',
  'son-petit-jan': 'battre:0:4 battre:0:4',
  'a-faux': 'faux:1:4',
  'a-faux-doublet': 'faux:1:4',
  'vert-tout-d-une': 'battre:1:2',
  'vert-a-faux': 'faux:0:4',
  'coin-battu': 'coin:0:4',
  'coin-par-puissance': '',
  'deux-tables': 'deuxtables:0:4',
  'contre-deux-tables': 'contre-deuxtables:1:4',
  'mezeas': 'mezeas:0:4',
  'contre-mezeas': 'contre-mezeas:1:4',
  'six-tables': 'six:0:4',
  'plein-petit-jan': 'plein:0:8x2',
  'plein-grand-jan': 'plein:0:4',
  'plein-conserve': 'conserve:0:4',
  'plein-retour': 'plein:0:4',
  'sortie': 'sortie:0:4',
  'jan-qui-ne-peut': 'nepeut:1:4x2',
  'sonnez-ne-peut': 'nepeut:1:4x2',
  'rencontre': 'rencontre:1:4',
  'pile-de-misere': 'pile:0:4',
  'pile-conservee': 'pile-conserve:0:4 nepeut:1:4x2',
  'margot': 'margot:1:2 margot:1:2 margot:1:2',
};
const texteEvenements = ev => ev.map(e => `${e.kind}:${e.who}:${e.pts}${e.n > 1 ? 'x' + e.n : ''}`).join(' ');

test('événements au jet, cas connus', async t => {
  for (const [nom, s] of Object.entries(SCENES_REGLES)) {
    await t.test(nom, () => {
      const st = A.position(s), [d1, d2] = s.d;
      const moves = genMoves(st, s.me, d1, d2);
      assert.strictEqual(texteEvenements(rollEvents(st, s.me, d1, d2, moves)), ATTENDU[nom]);
    });
  }
});

test('jan de six tables : la position compte, pas seulement les dés', () => {
  const six = (b0, d, lances, b1 = {}) =>
    rollEvents(A.position({ b0, b1, lances: [lances, []] }), 0, ...d, null).some(e => e.kind === 'six');
  assert.ok(six({ 1: 11, 2: 1, 3: 1, 4: 1, 5: 1 }, [5, 6], [1, 2, 3, 4]));
  /* dés 1 à 6, mais la dame abattue en 2 est passée en 8 */
  assert.ok(!six({ 1: 11, 3: 1, 4: 1, 5: 1, 8: 1 }, [5, 6], [1, 2, 3, 4]));
  /* dés 1 à 6, mais 1-2 joué tout d'une : trois dames seulement après deux jets */
  assert.ok(!six({ 1: 12, 4: 1, 5: 1, 6: 1 }, [5, 6], [1, 2, 3, 4]));
  /* seulement au troisième jet */
  assert.ok(!six({ 1: 11, 2: 1, 3: 1, 4: 1, 5: 1 }, [5, 6], [1, 2]));
  /* flèche à garnir tenue par l'adversaire (sa flèche 18 = notre 7) */
  assert.ok(!six({ 1: 11, 2: 1, 3: 1, 4: 1, 5: 1 }, [5, 6], [1, 2, 3, 4], { 18: 2 }));
});

test('prise du coin par puissance, seulement quand la prise naturelle est impossible', () => {
  const s = SCENES_REGLES['coin-par-puissance'];
  const moves = genMoves(A.position(s), s.me, ...s.d);
  const p = moves.filter(mv => mv.puissance);
  assert.strictEqual(p.length, 1);
  assert.strictEqual(p[0].final[COIN], 2);
  /* avec une dame en 6, 6→12 et 7→12 prennent le coin naturellement : pas de puissance */
  const naturel = genMoves(A.position({ b0: { 6: 1, 7: 1 } }), 0, 6, 5);
  assert.ok(naturel.some(mv => mv.final[COIN] === 2 && !mv.puissance));
  assert.ok(!naturel.some(mv => mv.puissance));
});

test('un seul dé jouable : le coin qu\'une dame ne peut ni quitter ni prendre seule n\'annule pas l\'autre dé', () => {
  /* 3-2 : le coin ne peut se quitter (le 2 mène en 14, tenue ; le 3 seul y laisserait une dame),
     mais le 2 se joue 22→24 */
  const quitter = { b0: { 12: 2, 22: 2, 23: 5, 24: 6 }, b1: { 1: 0, 11: 2, 15: 1, 18: 1, 19: 1, 20: 2, 21: 3, 22: 2, 23: 2, 24: 1 } };
  /* 3-2 : le 2 se joue 22→24, le 3 mènerait une dame seule de 9 au coin vide */
  const prendre = { b0: { 9: 1, 22: 2, 23: 6, 24: 6 }, b1: { 11: 2, 14: 13 } };
  for (const [pos, d] of [[quitter, [2, 3]], [quitter, [3, 2]], [prendre, [2, 3]]]) {
    const st = A.position(pos), moves = genMoves(st, 0, ...d);
    assert.deepStrictEqual(moves.map(mv => mv.steps), [[{ from: 22, to: 24, die: 2 }]]);
    assert.strictEqual(texteEvenements(rollEvents(st, 0, ...d, moves).filter(e => e.kind === 'nepeut')), 'nepeut:1:2');
  }
});

test('dames : 15 par camp après chaque coup légal', () => {
  for (const p of A.lireReference('regles')) {
    const st = A.etatDepuisJson(p.etat);
    for (const mv of genMoves(st, p.me, ...p.d)) {
      assert.strictEqual(mv.final.reduce((a, b) => a + b, 0) + mv.off, 15, p.nom);
    }
  }
});

test('non-régression des règles (tests/reference/regles.json)', async t => {
  for (const p of A.lireReference('regles')) {
    await t.test(p.nom, () => {
      A.memeValeur(A.parJson(A.calculRegles(A.etatDepuisJson(p.etat), p.me, p.d)), p.attendu);
    });
  }
});
