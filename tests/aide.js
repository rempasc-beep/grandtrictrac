'use strict';
/* Outils communs aux tests (node --test tests/*.test.js).
   Les tests de non-régression comparent ce que calculent les règles et les IA à une référence
   enregistrée (tests/reference/*.json) : les positions y sont stockées avec les résultats attendus,
   si bien qu'une modification du code qui ne doit rien changer (optimisation) se vérifie exactement.
   La référence se refait avec node tests/generer-reference.js, seulement quand un changement de
   résultat est voulu. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

Object.assign(globalThis, require('../js/rules.js'));
Object.assign(globalThis, require('../js/ai.js'));
Object.assign(globalThis, require('../js/ecrire.js'));
Object.assign(globalThis, require('../js/ia2.js'));

const DOSSIER_REFERENCE = path.join(__dirname, 'reference');

/* ---------- Positions ---------- */

/* Dames d'un camp en 25 chiffres hexadécimaux (indice 0 inutilisé, toujours 0). */
const enHex = m => Array.from(m, n => n.toString(16)).join('');
const deHex = s => Int8Array.from(s, ch => parseInt(ch, 16));

function etatVersJson(st) {
  return {
    b: [enHex(st.b[0]), enHex(st.b[1])], off: st.off.slice(), points: st.points.slice(), trous: st.trous.slice(),
    bredouille: st.bredouille.slice(), lances: st.lances.map(a => a.slice()), premiersJets: st.premiersJets,
    opts: st.opts, releve: st.releve,
  };
}
function etatDepuisJson(j) {
  const st = newState(j.opts);
  st.b = [deHex(j.b[0]), deHex(j.b[1])];
  st.off = j.off.slice(); st.points = j.points.slice(); st.trous = j.trous.slice();
  st.bredouille = j.bredouille.slice(); st.lances = j.lances.map(a => a.slice());
  st.premiersJets = j.premiersJets; st.releve = j.releve;
  return st;
}

/* Position décrite à la main : dames de chaque camp dans sa propre numérotation
   ({ flèche: nombre }) ; les dames qui manquent pour faire 15 (moins les sorties) vont au talon. */
function position({ b0 = {}, b1 = {}, off = [0, 0], opts, points, bredouille, lances, premiersJets }) {
  const st = newState(opts);
  st.off = off.slice();
  [b0, b1].forEach((dames, c) => {
    const m = st.b[c];
    m.fill(0);
    for (const [p, n] of Object.entries(dames)) m[p] = n;
    m[TALON] += 15 - st.off[c] - m.reduce((a, b) => a + b, 0);
    if (m[TALON] < 0) throw new Error(`trop de dames pour ${c}`);
  });
  if (points) st.points = points.slice();
  if (bredouille) st.bredouille = bredouille.slice();
  if (lances) st.lances = lances.map(a => a.slice());
  if (premiersJets) st.premiersJets = premiersJets.slice();
  return st;
}

/* Hasard reproductible pour les parties de référence (mulberry32, comme tools/match.js). */
function hasard(graine) { return ia2Hasard(graine); }

/* Positions tirées de parties de l'ancienne IA (niveau 1) contre elle-même : une décision sur
   `pas` demi-tours, jusqu'à en avoir n. Chaque entrée : { st, me, d }. Ne sert qu'à produire la
   référence : les tests relisent les positions enregistrées. */
function positionsDeParties(n, graine, pas = 7) {
  const h = hasard(graine), de = () => 1 + Math.floor(h() * 6);
  const res = [];
  let k = 0;
  while (res.length < n) {
    const st = newState();
    let me = 0;
    for (let t = 0; t < 400 && res.length < n && !gameOver(st); t++) {
      const d1 = de(), d2 = de(), opp = 1 - me;
      if (++k % pas === 0) res.push({ st: cloneState(st), me, d: [d1, d2] });
      const moves = genMoves(st, me, d1, d2);
      const ev = rollEvents(st, me, d1, d2, moves);
      noteLance(st, me, d1, d2);
      applyEvents(st, ev.filter(e => e.who === me));
      st.trouPending[me] = 0;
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
  return res;
}

/* ---------- Ce qu'on enregistre ---------- */

/* Un coup en texte : pas (de>vers, t : passage tout d'une), dames finales, sorties, puissance. */
function texteCoup(mv) {
  if (!mv) return null;
  const pas = mv.steps.map(s => `${s.from}>${s.to}${s.transit ? 't' : ''}`).join(' ');
  return `${pas}|${enHex(mv.final)}|${mv.off}${mv.puissance ? '|p' : ''}`;
}
/* Événements d'un jet, sans les champs indéfinis (pour la comparaison avec le JSON). */
const evenements = ev => JSON.parse(JSON.stringify(ev));

/* Règles : coups légaux, dédoublonnés, événements du jet (exacts et approchés), évaluation et
   choix de l'ancienne IA au niveau 1. */
function calculRegles(st, me, [d1, d2]) {
  const moves = genMoves(st, me, d1, d2);
  const uniq = dedupeMoves(moves);
  return {
    coups: moves.map(texteCoup),
    distincts: uniq.map(mv => moves.indexOf(mv)),
    evenements: evenements(rollEvents(st, me, d1, d2, moves)),
    evenementsApproches: evenements(rollEvents(st, me, d1, d2, null)),
    staticEval: staticEval(st, me),
    expRollNet: [expRollNet(st, 0), expRollNet(st, 1)],
    ancienne1: moves.length ? texteCoup(aiChooseMove(st, me, d1, d2, moves, 1)) : null,
  };
}

/* Nouvelle IA : poids et survie des jans, score de chaque coup candidat par parties, coup choisi,
   danger et politique rapide, une simulation. */
function calculIa2(st, me, [d1, d2], K = IA2_K) {
  const moves = genMoves(st, me, d1, d2);
  const uniq = dedupeMoves(moves);
  const v1 = ia2PoidsJans(st, me, K);
  const survie = {};
  for (const lo of [1, 7, 19]) survie[lo] = [1, 2, 3].map(n => ia2SurvieJan(st, me, lo, n));
  const candidats = uniq.map(mv => {
    if (mv.off === 15) return { coup: texteCoup(mv), score: 'sortie' };
    const after = applyMoveSim(st, me, mv);
    return {
      coup: texteCoup(mv),
      jetsAdverses: ia2ScoreJetsAdverses(after, me, K),
      pleins: ia2ScorePleins(after, me, v1, K, st.b[me]),
      score: ia2ScoreCoup(st, me, mv, K, v1),
    };
  });
  const stats = ia2StatsVides();
  const simulation = ia2Simuler(st, me, me, K, ia2Hasard(12345), [d1, d2], stats);
  return {
    v1, survie, candidats,
    choix: moves.length ? texteCoup(ia2ChooseMove(st, me, d1, d2, moves, K)) : null,
    danger: Array.from(ia2Danger(st, me)),
    politique: moves.length ? texteCoup(ia2PolitiqueRapide(st, me, moves, K)) : null,
    simulation: { valeur: simulation, stats },
  };
}

/* Tenir ou s'en aller pour me qui vient de jeter d dans st (avant de marquer), comme
   tools/tenir-exemples.js. null si le jet ne fait pas de trou. */
function calculTenir(st0, me, [d1, d2], K = IA2_K) {
  const st = cloneState(st0);
  const moves = genMoves(st, me, d1, d2);
  const ev = rollEvents(st, me, d1, d2, moves);
  noteLance(st, me, d1, d2);
  for (const e of ev) if (e.who === me) addPoints(st, me, e.pts);
  if (!st.trouPending[me]) return null;
  const d = ia2DecisionTrou(st, me, d1, d2, moves, ev, K);
  return { choix: d.choix, delta: d.delta, vTenir: d.vTenir, coup: texteCoup(d.coup), stats: d.stats };
}

/* Partie à écrire : me vient de jeter d dans st (avant de marquer) ; affilee : trous d'affilée avant
   le jet ; refaits : refaits qui précèdent. null si s'en aller ne lui fait pas gagner le marqué. */
function calculMarque(st0, me, [d1, d2], affilee, refaits, K = IA2_K) {
  const st = cloneState(st0);
  st.ecrire = true; st.affilee = affilee.slice();
  const moves = genMoves(st, me, d1, d2);
  const ev = rollEvents(st, me, d1, d2, moves);
  noteLance(st, me, d1, d2);
  for (const e of ev) if (e.who === me) addPoints(st, me, e.pts);
  if (!st.trouPending[me] || !ia2MarqueGagne(st, me)) return null;
  const d = ia2DecisionMarque(st, me, d1, d2, moves, ev, refaits, K);
  return Object.assign({}, d, { coup: texteCoup(d.coup), trous: st.trous.slice() });
}

/* Une partie de la nouvelle IA (Blanc) contre l'ancienne au niveau 1 (Vert), avec le hasard de
   la graine, arrêtée après demiTours demi-tours. Renvoie une ligne par demi-tour : joueur, dés,
   événements, décision de tenir, coup joué. */
function calculPartie(graine, demiTours, K = IA2_K) {
  const h = hasard(graine), de = () => 1 + Math.floor(h() * 6);
  const st = newState();
  const trace = [];
  let me = WHITE;
  for (let t = 0; t < demiTours && !gameOver(st); t++) {
    const d1 = de(), d2 = de(), opp = 1 - me;
    const moves = genMoves(st, me, d1, d2);
    const ev = rollEvents(st, me, d1, d2, moves);
    let ligne = `${me} ${d1}${d2} ${ev.map(e => `${e.kind}:${e.who}:${e.pts}`).join(',')}`;
    noteLance(st, me, d1, d2);
    applyEvents(st, ev.filter(e => e.who === me));
    if (gameOver(st)) { trace.push(ligne); break; }
    if (st.trouPending[me]) {
      st.trouPending[me] = 0;
      const choix = me === WHITE ? ia2DecisionTrou(st, me, d1, d2, moves, ev, K).choix : aiTrouDecision(st, me, true);
      ligne += ` ${choix}`;
      if (choix === 'aller') {
        trace.push(ligne);
        st.releve++; st.points = [0, 0]; st.bredouille = [false, false]; resetRelevee(st);
        continue;
      }
    }
    applyEvents(st, ev.filter(e => e.who !== me));
    st.trouPending[opp] = 0;
    if (moves.length) {
      const mv = me === WHITE ? ia2ChooseMove(st, me, d1, d2, moves, K) : aiChooseMove(st, me, d1, d2, moves, 1);
      st.b[me] = Int8Array.from(mv.final); st.off[me] = mv.off;
      ligne += ` ${texteCoup(mv)}`;
    }
    ligne += ` ${st.points.join('-')} ${st.trous.join('-')}`;
    trace.push(ligne);
    if (st.off[me] === 15) { st.releve++; resetRelevee(st); continue; }
    me = opp;
  }
  return trace;
}

/* ---------- Comparaison ---------- */

/* Égalité profonde, les nombres à 1e-9 près (relatif) : une optimisation peut changer l'ordre
   des additions sans changer le résultat. Le message donne le chemin de la première différence. */
function memeValeur(obtenu, attendu, chemin = '') {
  if (typeof attendu === 'number' && typeof obtenu === 'number') {
    if (Number.isNaN(attendu) ? Number.isNaN(obtenu) : Math.abs(obtenu - attendu) <= 1e-9 * (1 + Math.abs(attendu))) return;
    assert.fail(`${chemin || 'valeur'} : obtenu ${obtenu}, attendu ${attendu}`);
  }
  if (attendu === null || typeof attendu !== 'object') {
    assert.strictEqual(obtenu, attendu, `${chemin || 'valeur'} : obtenu ${JSON.stringify(obtenu)}, attendu ${JSON.stringify(attendu)}`);
    return;
  }
  assert.ok(obtenu !== null && typeof obtenu === 'object', `${chemin} : obtenu ${JSON.stringify(obtenu)}, attendu un objet`);
  if (Array.isArray(attendu)) {
    assert.ok(Array.isArray(obtenu), `${chemin} : tableau attendu`);
    for (let i = 0; i < Math.min(obtenu.length, attendu.length); i++) memeValeur(obtenu[i], attendu[i], `${chemin}[${i}]`);
    assert.strictEqual(obtenu.length, attendu.length, `${chemin} : longueur ${obtenu.length}, attendu ${attendu.length}`);
    return;
  }
  const cles = new Set([...Object.keys(attendu), ...Object.keys(obtenu)]);
  for (const k of cles) {
    assert.ok(k in obtenu, `${chemin}.${k} manque`);
    assert.ok(k in attendu, `${chemin}.${k} en trop`);
    memeValeur(obtenu[k], attendu[k], `${chemin}.${k}`);
  }
}

/* Repasse par JSON (Float64Array → objet, -0 → 0…) pour comparer comme la référence enregistrée. */
const parJson = x => JSON.parse(JSON.stringify(x, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)));

function lireReference(nom) {
  const f = path.join(DOSSIER_REFERENCE, nom + '.json');
  if (!fs.existsSync(f)) throw new Error(`référence absente : ${f} (node tests/generer-reference.js)`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}
/* JSON à une ligne par élément : une position par ligne (ou une ligne de la trace d'une partie),
   pour que le diff d'une référence refaite montre les positions qui ont changé. */
function jsonParLigne(x) {
  if (Array.isArray(x)) return '[\n' + x.map(v => JSON.stringify(v)).join(',\n') + '\n]';
  return '{\n' + Object.entries(x).map(([k, v]) => JSON.stringify(k) + ': ' + (Array.isArray(v) ? jsonParLigne(v) : JSON.stringify(v))).join(',\n') + '\n}';
}
function ecrireReference(nom, donnees) {
  fs.mkdirSync(DOSSIER_REFERENCE, { recursive: true });
  fs.writeFileSync(path.join(DOSSIER_REFERENCE, nom + '.json'), jsonParLigne(parJson(donnees)) + '\n');
}

module.exports = {
  enHex, deHex, etatVersJson, etatDepuisJson, position, hasard, positionsDeParties,
  texteCoup, calculRegles, calculIa2, calculTenir, calculMarque, calculPartie,
  memeValeur, parJson, lireReference, ecrireReference,
};
