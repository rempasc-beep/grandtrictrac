'use strict';
/* Tenir ou s'en aller (js/ia2.js, ia2DecisionTrou) : scènes types, décisions tirées de parties,
   et mesure de V_DEPART.
   node tools/tenir-exemples.js [décisions=40] [graine=1]
   node tools/tenir-exemples.js depart        mesure V_DEPART (à reporter dans IA2_K)
   Pour chaque décision, on affiche le détail par facteur :
   - bilan du jet en cours : nos points de reste, moins les points que l'adversaire ne marque à
     ce jet que si l'on tient (ia2BilanJet, tenir moins s'en aller) ;
   - trou de l'adversaire à son prochain jet (sa probabilité) ;
   - points espérés de chacun jusqu'à la fin de la relevée, par genre : pleins (faits et
     conservés), jan qui ne peut (marqués sur les dés de l'autre), autres ;
   - jets de l'adversaire avant l'ouverture de ses jans (nos flèches 13 à 18 et 19 à 24), et
     jusqu'à la fin de la relevée ;
   - avance (flèches parcourues, nous moins lui) et temps de jeu après notre coup. */
Object.assign(globalThis, require('../js/rules.js'));
Object.assign(globalThis, require('../js/ai.js'));
Object.assign(globalThis, require('../js/ia2.js'));

const args = process.argv.slice(2);

if (args[0] === 'depart') {
  const K = IA2_K, n = 10000;
  const v = [1, 2, 3, 4, 5].map(g => ia2ValeurDepart(K, n, g));
  const moy = v.reduce((a, b) => a + b, 0) / v.length;
  console.log(`V_DEPART (${5 * n} simulations) : ${v.map(x => x.toFixed(2)).join(' / ')} ; moyenne ${moy.toFixed(2)}` +
    ` (constante actuelle : ${K.V_DEPART})`);
  process.exit(0);
}

const [N = 40, SEED = 1] = args.map(Number);

/* flèches parcourues par les dames de c */
function avance(st, c) {
  let s = 24 * st.off[c];
  for (let p = 1; p <= 24; p++) s += (p - 1) * st.b[c][p];
  return s;
}

function texteCoup(mv) {
  if (!mv) return 'aucun';
  return mv.steps.map(s => `${s.from}→${s.to === 25 ? 'sortie' : s.to}`).join(' ') + (mv.puissance ? ' (par puissance)' : '');
}

/* Décision pour me qui vient de jeter d1,d2 dans st (avant de marquer). Renvoie null s'il ne
   fait pas de trou. */
function decider(st0, me, d1, d2) {
  const st = cloneState(st0), opp = 1 - me;
  const moves = genMoves(st, me, d1, d2);
  const ev = rollEvents(st, me, d1, d2, moves);
  const marque = { points: st.points.slice(), bredouille: st.bredouille.slice() };
  const gains = [0, 0];
  for (const e of ev) gains[e.who] += e.pts;
  noteLance(st, me, d1, d2);
  for (const e of ev) if (e.who === me) addPoints(st, me, e.pts);
  if (!st.trouPending[me]) return null;
  const t0 = process.hrtime.bigint();
  const d = ia2DecisionTrou(st, me, d1, d2, moves, ev);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const bt = ia2BilanJet(marque, me, gains, IA2_K, () => true), ba = ia2BilanJet(marque, me, gains, IA2_K, () => false);
  const bilan = (bt[me] - bt[opp]) - (ba[me] - ba[opp]);
  const ancienne = aiTrouDecision(st, me, true);
  return { st, ev, gains, d, ms, bilan, ancienne };
}

function afficher(titre, st0, me, d1, d2, r) {
  const opp = 1 - me, { d, st } = r, s = d.stats;
  const portee = ia2Portee(blockedFn(d.apres, me));
  console.log(`\n${titre}`);
  console.log(`  jet ${d1}-${d2} : ${r.ev.map(e => `${e.kind} ${e.pts} pour ${e.who === me ? 'nous' : 'lui'}`).join(', ') || 'rien'}`);
  console.log(`  marque après nos points : ${st.points[me]} (reste) contre ${st.points[opp]} ; points de l'adversaire à ce jet si l'on tient : ${r.gains[opp]}`);
  console.log(`  coup si l'on tient : ${texteCoup(d.coup)}`);
  console.log(`  1. bilan du jet en cours (tenir − aller) : ${r.bilan >= 0 ? '+' : ''}${r.bilan.toFixed(2)} ;` +
    ` trou adverse à son prochain jet : ${(100 * s.trouAdvPremier).toFixed(0)} %`);
  const pts = i => `pleins ${s.points[i].pleins.toFixed(1)}, jan qui ne peut de l'autre ${s.points[i].nepeut.toFixed(1)}, autres ${s.points[i].autres.toFixed(1)}`;
  console.log(`  2-3. points espérés jusqu'à la fin de la relevée : nous ${pts(0)} ; lui ${pts(1)}`);
  console.log(`  jets de l'adversaire avant l'ouverture de ses jans : grand ${s.ouvGrand.toFixed(1)}, petit ${s.ouvPetit.toFixed(1)},` +
    ` fin de la relevée ${s.jets.toFixed(1)} ; avance ${avance(d.apres, me) - avance(d.apres, opp)} flèches ;` +
    ` temps de jeu ${ia2Temps(d.apres.b[me], portee)}`);
  console.log(`  V_tenir ${d.vTenir.toFixed(2)}, V_DEPART ${IA2_K.V_DEPART}, Δ ${d.delta.toFixed(2)} → ${d.choix.toUpperCase()}` +
    ` (ancienne règle : ${r.ancienne}) ; ${r.ms.toFixed(0)} ms`);
}

/* Scène : nos dames et les siennes ({ flèche: nombre }, chacun dans sa numérotation). */
function scene(titre, nous, lui, points, des, autres = {}) {
  const st = newState();
  st.b[0].fill(0); st.b[1].fill(0);
  for (const [p, n] of Object.entries(nous)) st.b[0][p] = n;
  for (const [p, n] of Object.entries(lui)) st.b[1][p] = n;
  for (const c of [0, 1]) {
    const tot = st.b[c].reduce((a, b) => a + b, 0);
    if (tot !== 15) throw new Error(`${titre} : ${tot} dames pour ${c}`);
  }
  st.points = points.slice();
  st.bredouille = autres.bredouille || [points[0] > 0 && points[1] === 0, points[1] > 0 && points[0] === 0];
  st.lances = [[1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1]];   // plus de jan de six tables
  const r = decider(st, 0, des[0], des[1]);
  if (!r) { console.log(`\n${titre} : pas de trou avec ce jet (à corriger)`); return; }
  afficher(titre, st, 0, des[0], des[1], r);
}

console.log('=== Scènes types ===');
scene('A. Grand jan plein, petit jan passé, adversaire en retard (ses jans fermés) : 8 points + plein conservé',
  { 4: 1, 5: 1, 6: 1, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2 },
  { 1: 7, 2: 2, 3: 2, 4: 2, 5: 2 },
  [8, 0], [1, 2]);
scene('A2. Même position, doublet de 6 : une dame ne joue pas (jan qui ne peut pour lui)',
  { 4: 1, 5: 1, 6: 1, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2 },
  { 1: 7, 2: 2, 3: 2, 4: 2, 5: 2 },
  [8, 0], [6, 6]);
scene('B. Petit jan plein en début de relevée, trois dames au talon en réserve',
  { 1: 5, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 },
  { 1: 11, 2: 1, 3: 1, 4: 1, 5: 1 },
  [10, 0], [3, 1]);
scene('C. Son petit jan est plein, le nôtre est loin ; nous battons une dame',
  { 1: 6, 2: 2, 3: 1, 4: 1, 7: 1, 8: 2, 9: 1, 11: 1 },
  { 1: 3, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 7: 1, 8: 1 },
  [11, 0], [6, 5]);
scene('D. Jan de retour plein, l\'adversaire loin derrière',
  { 17: 1, 18: 2, 19: 2, 20: 2, 21: 2, 22: 2, 23: 2, 24: 2 },
  { 9: 2, 10: 2, 11: 2, 12: 2, 13: 2, 14: 2, 15: 3 },
  [10, 0], [1, 2]);
scene('E. Grand jan plein, adversaire au même stade (ses jans bientôt ouverts)',
  { 5: 1, 6: 2, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2 },
  { 3: 1, 5: 2, 6: 2, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2 },
  [8, 0], [1, 2]);

/* ---------- Décisions tirées de parties (ancienne IA, niveau 1, contre elle-même) ---------- */
let seed = SEED;
Math.random = () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const de = () => 1 + Math.floor(Math.random() * 6);

console.log(`\n=== ${N} décisions tirées de parties ===`);
const tab = { 'tenir/tenir': 0, 'tenir/aller': 0, 'aller/tenir': 0, 'aller/aller': 0 };
const temps = [];
let montres = 0, n = 0;
while (n < N) {
  const st = newState();
  let me = 0;
  for (let t = 0; t < 400 && n < N && !gameOver(st); t++) {
    const d1 = de(), d2 = de(), opp = 1 - me;
    const avant = cloneState(st);
    const moves = genMoves(st, me, d1, d2);
    const ev = rollEvents(st, me, d1, d2, moves);
    noteLance(st, me, d1, d2);
    applyEvents(st, ev.filter(e => e.who === me));
    if (gameOver(st)) break;
    if (st.trouPending[me]) {
      st.trouPending[me] = 0;
      const r = decider(avant, me, d1, d2);
      n++; temps.push(r.ms);
      tab[`${r.d.choix}/${r.ancienne}`]++;
      if (r.d.choix !== r.ancienne && montres < 6) {
        montres++;
        afficher(`Décision ${n} (nouvelle : ${r.d.choix}, ancienne : ${r.ancienne})`, avant, me, d1, d2, r);
      }
      if (r.ancienne === 'aller') {   // la partie suit l'ancienne règle
        st.releve++; st.points = [0, 0]; st.bredouille = [false, false]; resetRelevee(st);
        continue;
      }
    }
    applyEvents(st, ev.filter(e => e.who !== me));
    st.trouPending[opp] = 0;
    if (moves.length) {
      const mv = aiChooseMove(st, me, d1, d2, moves, 1);
      st.b[me] = Int8Array.from(mv.final); st.off[me] = mv.off;
    }
    if (st.off[me] === 15) { st.releve++; resetRelevee(st); continue; }
    me = opp;
  }
}
temps.sort((a, b) => a - b);
console.log(`\nnouvelle/ancienne : ${Object.entries(tab).map(([k, v]) => `${k} ${v}`).join(', ')}`);
if (temps.length) console.log(`temps par décision : médian ${temps[temps.length >> 1].toFixed(0)} ms, moyen ${(temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(0)} ms, pire ${temps[temps.length - 1].toFixed(0)} ms`);
