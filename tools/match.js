'use strict';
/* Matchs sans interface entre IA, pour comparer l'ancienne (js/ai.js) et la nouvelle (js/ia2.js).
   node tools/match.js [parties=100] [joueurA=nouvelle] [joueurB=ancienne:2] [graine=1]
   Joueurs : « ancienne:0 », « ancienne:1 », « ancienne:2 » (niveaux de js/ai.js), « nouvelle ».
   La nouvelle peut changer des constantes de IA2_K : « nouvelle:POIDS_PLEINS=0.5,COEF_JET_SUIVANT=0.5 ».
   Partie en douze trous, sans jans optionnels, chaque IA jouant tour à tour Blanc et Vert.
   Tenir ou s'en aller : l'ancienne IA garde sa règle (aiTrouDecision) ; la nouvelle prend la sienne
   (ia2DecisionTrou), ou l'ancienne règle avec « nouvelle:DECISION_TENIR=0 ». « ancienne:2+tenir » :
   l'ancienne IA avec la décision de la nouvelle. */
Object.assign(globalThis, require('../js/rules.js'));
Object.assign(globalThis, require('../js/ai.js'));
Object.assign(globalThis, require('../js/ia2.js'));

const [N = 100, A = 'nouvelle', B = 'ancienne:2', SEED = 1] = process.argv.slice(2);
let seed = +SEED;
/* hasard reproductible (mulberry32) ; remplace Math.random (bruit du niveau facile compris) */
Math.random = () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const de = () => 1 + Math.floor(Math.random() * 6);

function joueur(nom) {
  if (nom.startsWith('nouvelle')) {
    const K = Object.assign({}, IA2_K);
    for (const kv of (nom.split(':')[1] || '').split(',').filter(Boolean)) {
      const [k, v] = kv.split('=');
      if (!(k in IA2_K)) throw new Error(`constante inconnue : ${k}`);
      K[k] = +v;
    }
    return {
      coup: (st, me, d1, d2, moves) => ia2ChooseMove(st, me, d1, d2, moves, K),
      trou: (st, me, d1, d2, moves, ev) => K.DECISION_TENIR ? ia2DecisionTrou(st, me, d1, d2, moves, ev, K).choix : aiTrouDecision(st, me, true),
    };
  }
  const lvl = +nom.split(':')[1].split('+')[0];
  const tenir = nom.endsWith('+tenir');
  return {
    coup: (st, me, d1, d2, moves) => aiChooseMove(st, me, d1, d2, moves, lvl),
    trou: (st, me, d1, d2, moves, ev) => tenir ? ia2DecisionTrou(st, me, d1, d2, moves, ev).choix : aiTrouDecision(st, me, true),
  };
}

/* Une partie ; joueurs[c] joue la couleur c. Renvoie les trous [Blanc, Vert] et des statistiques. */
function partie(joueurs, temps) {
  const st = newState();
  let me = de() > de() ? WHITE : BLACK, tours = 0;
  while (!gameOver(st) && tours < 2000) {
    tours++;
    const d1 = de(), d2 = de(), opp = 1 - me;
    const moves = genMoves(st, me, d1, d2);
    const ev = rollEvents(st, me, d1, d2, moves);
    noteLance(st, me, d1, d2);
    applyEvents(st, ev.filter(e => e.who === me));
    if (gameOver(st)) break;
    if (st.trouPending[me]) {
      st.trouPending[me] = 0;
      const t0 = process.hrtime.bigint();
      const choix = joueurs[me].trou(st, me, d1, d2, moves, ev);
      temps[me].trouMs += Number(process.hrtime.bigint() - t0) / 1e6; temps[me].trouN++;
      if (choix === 'aller') {
        temps[me].aller++;
        st.releve++; st.points = [0, 0]; st.bredouille = [false, false]; resetRelevee(st);
        continue;   // celui qui s'en va commence la relevée
      }
    }
    applyEvents(st, ev.filter(e => e.who !== me));
    st.trouPending[opp] = 0;
    if (gameOver(st)) break;
    if (moves.length) {
      const t0 = process.hrtime.bigint();
      const mv = joueurs[me].coup(st, me, d1, d2, moves);
      temps[me].ms += Number(process.hrtime.bigint() - t0) / 1e6; temps[me].n++;
      st.b[me] = Int8Array.from(mv.final); st.off[me] = mv.off;
    }
    if (st.off[me] === 15) { st.releve++; resetRelevee(st); continue; }
    me = opp;
  }
  return st.trous;
}

const fa = joueur(A), fb = joueur(B);
let gagneA = 0, trousA = 0, trousB = 0, ecart2 = 0;
const tA = { ms: 0, n: 0, trouMs: 0, trouN: 0, aller: 0 }, tB = { ms: 0, n: 0, trouMs: 0, trouN: 0, aller: 0 };
for (let i = 0; i < N; i++) {
  const aBlanc = i % 2 === 0;
  const tm = aBlanc ? [tA, tB] : [tB, tA];
  const tr = partie(aBlanc ? [fa, fb] : [fb, fa], tm);
  const a = tr[aBlanc ? 0 : 1], b = tr[aBlanc ? 1 : 0];
  trousA += a; trousB += b; ecart2 += (a - b) * (a - b); if (a > b) gagneA++;
}
const ic = 1.96 * Math.sqrt(0.25 / N) * 100;
console.log(`${A} contre ${B}, ${N} parties : ${A} en gagne ${gagneA} (${(100 * gagneA / N).toFixed(1)} % ± ${ic.toFixed(1)}), trous ${trousA} contre ${trousB}`);
const em = (trousA - trousB) / N, et = Math.sqrt(Math.max(0, ecart2 / N - em * em) / N);
console.log(`écart de trous par partie : ${em.toFixed(2)} ± ${(1.96 * et).toFixed(2)}`);
console.log(`temps moyen par coup : ${A} ${(tA.ms / tA.n).toFixed(1)} ms, ${B} ${(tB.ms / tB.n).toFixed(1)} ms`);
const dec = t => `${t.aller} départs sur ${t.trouN} décisions, ${(t.trouMs / Math.max(1, t.trouN)).toFixed(0)} ms par décision`;
console.log(`tenir ou s'en aller : ${A} ${dec(tA)} ; ${B} ${dec(tB)}`);
