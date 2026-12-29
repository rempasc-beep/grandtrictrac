'use strict';
/* Nouvelle IA : détail du score d'un coup (js/ia2.js), critère par critère, pour expliquer au
   joueur pourquoi elle aurait joué autrement que lui (js/avis.js). Rien ici ne sert à choisir un coup.
   La somme des critères est exactement ia2ScoreCoup : toute modification de ia2ScoreCoup,
   ia2ScoreJetsAdverses, ia2BilanJet ou ia2ScorePleins doit être reportée ici (tests/detail.test.js
   le vérifie).

   Critères (clé → { v : part du score, n36 : jets sur 36 où il joue, pts : points en moyenne à ces jets }) :
   - 'lui:<événement>[:jan]' : points que l'adversaire marquerait à son jet (négatif pour nous) ;
   - 'moi:<événement>[:jan]' : points que son jet nous donnerait (à faux, jan qui ne peut…) ;
   - 'cases:<lo>'   : cases et demi-cases gagnées ou perdues par le coup dans le jan lo (1, 7, 19) ;
   - 'perdu:<lo>'   : le coup condamne le jan lo (ses cases ne comptent alors plus) ;
   - 'coin'         : le coup prend le coin de repos ;
   - 'prochain:<lo>', 'prochaincoin' : cases à faire dans le jan lo, coin à prendre à notre jet suivant ;
   - 'sorties'      : le coup sort la dernière dame (score infini). */

function ia2DetailCoup(st, me, mv, K = IA2_K, v1 = K.POIDS_PLEINS ? ia2PoidsJans(st, me, K) : {}) {
  if (mv.off === 15) return { total: Infinity, criteres: { sorties: { v: Infinity, n36: 0, pts: 0 } } };
  const after = applyMoveSim(st, me, mv), criteres = {};
  ia2DetailJets(after, me, K, criteres);
  if (K.POIDS_PLEINS) ia2DetailPleins(after, me, v1, K, st.b[me], criteres);
  let total = 0;
  for (const k in criteres) {
    const c = criteres[k];
    total += c.v;
    if (c.n36) c.pts /= c.n36;
  }
  return { total, criteres };
}
function ia2Critere(criteres, cle) {
  return criteres[cle] || (criteres[cle] = { v: 0, n36: 0, pts: 0 });
}

/* Partie 1 (ia2ScoreJetsAdverses). À chaque jet, la part de l'adversaire est ce que donnerait le
   bilan sans nos points ; la nôtre, ce que nos points y ajoutent. Les points effacés par un trou et les
   bonus de bredouille vont ainsi à qui les provoque. Chaque part se partage entre les événements du
   jet, au prorata de leurs points. */
function ia2DetailJets(after, me, K, criteres) {
  const opp = 1 - me, marque = { points: after.points, bredouille: after.bredouille };
  const net = g => { const d = ia2BilanJet(marque, opp, g, K); return d[me] - d[opp]; };
  for (const [d1, d2, p] of IA2_JETS) {
    const ev = rollEvents(after, opp, d1, d2, genMoves(after, opp, d1, d2));
    if (!ev.length) continue;
    const g = [0, 0], seul = [0, 0], part = [0, 0];
    for (const e of ev) g[e.who] += e.pts;
    seul[opp] = g[opp];
    part[opp] = g[opp] ? net(seul) : 0;
    part[me] = g[me] ? net(g) - part[opp] : 0;
    const vus = new Set();
    for (const e of ev) {
      const cle = (e.who === me ? 'moi:' : 'lui:') + e.kind + (e.jan ? ':' + e.jan : '');
      const c = ia2Critere(criteres, cle), n36 = Math.round(p * 36);
      c.v += p * part[e.who] * e.pts / g[e.who];
      c.pts += n36 * e.pts;
      if (!vus.has(cle)) { vus.add(cle); c.n36 += n36; }
    }
  }
}

/* Partie 2 (ia2ScorePleins), multipliée par POIDS_PLEINS. Au jet suivant, seule compte la plus
   grande possibilité : elle va au jan (et au coin) du coup qui la donne. */
function ia2DetailPleins(st, me, v1, K, m0, criteres) {
  const m = st.b[me], W = K.POIDS_PLEINS, jans = [];
  for (const lo of Object.keys(v1).map(Number)) {
    if (!(v1[lo] > 0)) continue;
    if (!ia2JanPerdu(m, lo)) jans.push(lo);
    else ia2Critere(criteres, 'perdu:' + lo).v -= W * K.C_JAN_PERDU * v1[lo];
  }
  for (const lo of jans) {
    const v = v1[lo] * (ia2ValeurCases(m, lo, K) - ia2ValeurCases(m0, lo, K));
    if (v) ia2Critere(criteres, 'cases:' + lo).v += W * v;
  }
  if (m0[COIN] === 0 && m[COIN] >= 2) ia2Critere(criteres, 'coin').v += W * K.BONUS_COIN;
  const coinLibre = m[COIN] === 0 && K.BONUS_COIN_PROCHAIN > 0;
  if (!jans.length && !coinLibre) return;
  for (const [d1, d2, p] of IA2_JETS) {
    let best = 0, bv = 0, bLo = 0, bCoin = false;
    for (const mv of genMoves(st, me, d1, d2)) {
      let v = 0, lo1 = 0;
      for (const lo of jans) {
        const f = ia2CaseFaite(m, mv.final, lo);
        const w = f === 2 ? K.C_CASE * v1[lo] : f === 1 ? K.C_DEMI * v1[lo] : 0;
        if (w > v) { v = w; lo1 = lo; }
      }
      const coin = coinLibre && mv.final[COIN] >= 2, tot = v + (coin ? K.BONUS_COIN_PROCHAIN : 0);
      if (tot > best) { best = tot; bv = v; bLo = lo1; bCoin = coin; }
    }
    const n36 = Math.round(p * 36);
    if (bv) { const c = ia2Critere(criteres, 'prochain:' + bLo); c.v += W * p * bv; c.n36 += n36; }
    if (bCoin) { const c = ia2Critere(criteres, 'prochaincoin'); c.v += W * p * K.BONUS_COIN_PROCHAIN; c.n36 += n36; }
  }
}

/* Compare deux coups jouables dans la même position st : a (le joueur) et b (l'IA).
   Renvoie { a, b : totaux, ecart : b − a, lignes : [{ cle, a, b, ecart }] du plus favorable à b au plus
   favorable à a (critère absent d'un coup : v 0), jans : [{ lo, rang, survie }] valeur du rang et chances
   de remplir les jans visés, estimées avant le coup }. */
function ia2ComparerCoups(st, me, a, b, K = IA2_K) {
  const v1 = K.POIDS_PLEINS ? ia2PoidsJans(st, me, K) : {};
  const A = ia2DetailCoup(st, me, a, K, v1), B = ia2DetailCoup(st, me, b, K, v1);
  const rien = { v: 0, n36: 0, pts: 0 };
  const lignes = [...new Set([...Object.keys(A.criteres), ...Object.keys(B.criteres)])].map(cle => {
    const x = A.criteres[cle] || rien, y = B.criteres[cle] || rien;
    return { cle, a: x, b: y, ecart: y.v - x.v };
  }).sort((x, y) => y.ecart - x.ecart);
  /* v1 = valeur du rang × survie, les jans par rang croissant (ia2PoidsJans) */
  const rangs = [K.VALEUR_RANG_1, K.VALEUR_RANG_2];
  const jans = Object.keys(v1).map(Number).sort((x, y) => x - y).map((lo, i) => ({ lo, rang: rangs[i], survie: v1[lo] / rangs[i] }));
  return { a: A.total, b: B.total, ecart: B.total - A.total, lignes, jans };
}

if (typeof module !== 'undefined') module.exports = { ia2DetailCoup, ia2ComparerCoups };
