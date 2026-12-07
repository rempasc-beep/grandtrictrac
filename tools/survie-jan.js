'use strict';
/* Survie des jans (js/ia2.js, ia2SurvieJan) : exemple et chronométrage.
   node tools/survie-jan.js [décisions=40] [graine=1]
   Les décisions sont tirées de parties de l'ancienne IA (niveau 1) ; pour chacune, on calcule la
   survie du petit et du grand jan après chaque coup candidat, comme le fera le score. */
Object.assign(globalThis, require('../js/rules.js'));
Object.assign(globalThis, require('../js/ai.js'));
const { ia2SurvieJan, ia2Survie } = require('../js/ia2.js');

const [N = 40, SEED = 1] = process.argv.slice(2).map(Number);
let seed = SEED;
Math.random = () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const de = () => 1 + Math.floor(Math.random() * 6);

/* n = 2, n = 3, puis « adaptée » : 2 jets, et 3 seulement si la survie y est déjà sous 1 (ia2Survie). */

/* Exemple : 4 dames au talon, flèche 2 vide, 3 à 6 garnies, 3 dames dans le grand jan. */
const ex = newState();
ex.b[0].fill(0);
Object.entries({ 1: 4, 3: 2, 4: 2, 5: 2, 6: 2, 7: 1, 8: 1, 9: 1 }).forEach(([p, n]) => { ex.b[0][p] = n; });
console.log('Exemple (petit jan, flèche 2 vide, 4 dames au talon) : survie n=1..3 =',
  [1, 2, 3].map(n => ia2SurvieJan(ex, 0, 1, n).toFixed(2)).join(' / '));

/* Décisions tirées de parties */
const decisions = [];
while (decisions.length < N) {
  const st = newState();
  let me = 0;
  for (let t = 0; t < 80 && decisions.length < N; t++) {
    const d1 = de(), d2 = de();
    const moves = genMoves(st, me, d1, d2);
    if (me === 0 && moves.length && Math.random() < 0.2) decisions.push({ st: cloneState(st), moves: dedupeMoves(moves) });
    if (moves.length) { const mv = aiChooseMove(st, me, d1, d2, moves, 1); st.b[me] = Int8Array.from(mv.final); st.off[me] = mv.off; }
    if (st.off[me] === 15) break;
    me = 1 - me;
  }
}

for (const n of [2, 3, 'adaptée']) {
  const temps = [];
  let cand = 0;
  for (const { st, moves } of decisions) {
    const t0 = process.hrtime.bigint();
    const memo = new Map();
    for (const mv of moves) {
      const after = applyMoveSim(st, 0, mv);
      for (const lo of [1, 7]) n === 'adaptée' ? ia2Survie(after, 0, lo, undefined, memo) : ia2SurvieJan(after, 0, lo, n, memo);
    }
    temps.push(Number(process.hrtime.bigint() - t0) / 1e6);
    cand += moves.length;
  }
  temps.sort((a, b) => a - b);
  const moy = temps.reduce((a, b) => a + b, 0) / temps.length;
  console.log(`n = ${n} : ${decisions.length} décisions, ${(cand / decisions.length).toFixed(1)} coups candidats en moyenne ;` +
    ` temps par décision : moyen ${moy.toFixed(0)} ms, médian ${temps[temps.length >> 1].toFixed(0)} ms,` +
    ` 90 % ${temps[Math.floor(temps.length * 0.9)].toFixed(0)} ms, pire ${temps[temps.length - 1].toFixed(0)} ms`);
}
