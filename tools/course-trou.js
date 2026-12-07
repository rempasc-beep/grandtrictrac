'use strict';
/* Modèle de course au prochain trou (voir IA-AMELIORATIONS.md) : mesure, sur des parties de
   l'ancienne IA contre elle-même (niveau normal), la répartition des points par jet
   (points du jeteur, points de l'autre), puis calcule la probabilité de marquer le prochain trou
   selon les points des deux joueurs, en supposant les jets indépendants (sans bredouille ni départ).
   node tools/course-trou.js */
Object.assign(globalThis, require('../js/rules.js'));
Object.assign(globalThis, require('../js/ai.js'));
let seed = 7;
Math.random = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const de = () => 1 + Math.floor(Math.random() * 6);
const H = new Map(); let nj = 0;
for (let g = 0; g < 150; g++) {
  const st = newState(); let me = 0, tours = 0;
  while (!gameOver(st) && tours++ < 2000) {
    const d1 = de(), d2 = de(), opp = 1 - me;
    const moves = genMoves(st, me, d1, d2), ev = rollEvents(st, me, d1, d2, moves);
    noteLance(st, me, d1, d2);
    const gg = [0, 0]; for (const e of ev) gg[e.who] += e.pts;
    const k = gg[me] + ',' + gg[opp]; H.set(k, (H.get(k) || 0) + 1); nj++;
    applyEvents(st, ev.filter(e => e.who === me));
    if (st.trouPending[me]) { st.trouPending[me] = 0; if (aiTrouDecision(st, me, true) === 'aller') { st.points = [0, 0]; st.bredouille = [false, false]; resetRelevee(st); continue; } }
    applyEvents(st, ev.filter(e => e.who !== me)); st.trouPending[opp] = 0;
    if (moves.length) { const mv = aiChooseMove(st, me, d1, d2, moves, 1); st.b[me] = Int8Array.from(mv.final); st.off[me] = mv.off; }
    if (st.off[me] === 15) { resetRelevee(st); continue; }
    me = opp;
  }
}
const dist = [...H].map(([k, n]) => [...k.split(',').map(Number), n / nj]).sort((a, b) => b[2] - a[2]);
let mR = 0, mO = 0; for (const [a, b, p] of dist) { mR += a * p; mO += b * p; }
console.log('jets', nj, 'moyenne jeteur', mR.toFixed(2), 'autre', mO.toFixed(2), 'P(rien)', (H.get('0,0') / nj).toFixed(2));
console.log(dist.slice(0, 12).map(([a, b, p]) => `${a}/${b}:${(100 * p).toFixed(1)}%`).join('  '));
/* P[t][p][q] : probabilité que A marque le prochain trou ; A a p, B a q ; t=0 A jette, t=1 B jette */
const P = [[], []];
for (const t of [0, 1]) for (let p = 0; p < 12; p++) { P[t][p] = []; for (let q = 0; q < 12; q++) P[t][p][q] = 0.5; }
for (let it = 0; it < 400; it++) for (const t of [0, 1]) for (let p = 0; p < 12; p += 2) for (let q = 0; q < 12; q += 2) {
  let s = 0;
  for (const [gr, go, pr] of dist) {
    const [ga, gb] = t === 0 ? [gr, go] : [go, gr];
    const first = t === 0 ? 'A' : 'B';
    const pa = p + ga, qb = q + gb;
    let v;
    if (first === 'A') v = pa >= 12 ? 1 : qb >= 12 ? 0 : P[1][pa][qb];
    else v = qb >= 12 ? 0 : pa >= 12 ? 1 : P[0][pa][qb];
    s += pr * v;
  }
  P[t][p][q] = s;
}
/* valeur moyenne sur qui jette */
const W = (p, q) => p >= 12 ? 1 : (P[0][p][q] + P[1][p][q]) / 2;
console.log('\nP(A marque le prochain trou), moyenne sur qui jette ; lignes p (A), colonnes q (B)');
console.log('     ' + [0, 2, 4, 6, 8, 10].map(q => ('q=' + q).padStart(6)).join(''));
for (let p = 0; p < 12; p += 2) console.log(('p=' + p).padEnd(5) + [0, 2, 4, 6, 8, 10].map(q => W(p, q).toFixed(2).padStart(6)).join(''));
console.log('\nGain de 2 points pour A (en probabilité du prochain trou) :');
console.log('     ' + [0, 2, 4, 6, 8, 10].map(q => ('q=' + q).padStart(6)).join(''));
for (let p = 0; p < 12; p += 2) console.log((p + '→' + (p + 2)).padEnd(5) + [0, 2, 4, 6, 8, 10].map(q => (W(p + 2, q) - W(p, q)).toFixed(2).padStart(6)).join(''));
