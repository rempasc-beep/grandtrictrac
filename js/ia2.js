'use strict';
/* ============================================================
   Nouvelle IA (niveau fort), en construction.
   L'ancienne IA (js/ai.js) est gardée telle quelle pour comparaison.

   Principe : on évalue tous les coups possibles et on garde celui dont le score est le plus haut.
   Le score se construit par parties ; pour l'instant seule la première est écrite :

   1. Points au jet de l'adversaire. Pour chacun des 21 jets qu'il peut faire après notre coup,
      on compte les points qu'il marquerait et ceux que nous marquerions (à faux, jan qui ne peut,
      contre-jans…). Ces points ne sont pas comptés tels quels mais par leur importance
      (pointImportance) : passer de 0 à 2 points pèse peu, de 8 à 10 bien plus, dépasser 12
      (un trou) beaucoup. S'y ajoutent les bonus de bredouille, et la perte des points effacés
      par un trou de l'autre. Importance pour nous moins importance pour lui, pondérée par la
      probabilité du jet, sommée sur les 21 jets.

   2. Pleins. Chaque jan à remplir reçoit un poids v1 = valeur de son rang (le plus bas encore
      à remplir parmi petit, grand et retour : gros, le suivant : petit) × sa survie (probabilité qu'il soit plein ou encore
      faisable après quelques-uns de nos jets, ia2SurvieJan). Puis, pour chacun de nos 21 jets
      suivants, v2 = C_CASE × v1 si le jet permet de faire une case dans ce jan, C_DEMI × v1 une
      demi-case ; la plus grande possibilité du jet seule compte. Score : espérance de v2, plus
      l'acquis du coup lui-même : pour chaque jan, v1 × (valeur de ses cases et demi-cases après
      le coup − avant), une case valant C_CASE_FAITE et une demi-case C_DEMI_FAITE.
      Coin de repos : BONUS_COIN quand le coup le prend ; au jet suivant, un coup qui le prend
      ajoute BONUS_COIN_PROCHAIN à sa valeur.

   Toutes les constantes sont dans IA2_K, passé en paramètre partout pour pouvoir les optimiser.
   ============================================================ */

const IA2_K = {
  /* Valeur d'un trou, dans l'unité du score (12 : un trou vaut ses douze points comptés linéairement).
     Un trou en bredouille en vaut deux. */
  VALEUR_TROU: 12,
  /* Part de la valeur d'un trou déjà acquise juste avant de le marquer (à 11,99 points) :
     le reste du trou est le saut obtenu en dépassant 12. */
  PART_AVANT_TROU: 0.5,
  /* Courbure de la valeur des points en deçà de 12 : 1 linéaire, 2 quadratique… Plus elle est
     forte, moins les premiers points comptent par rapport à ceux qui approchent du trou. */
  COURBURE: 2,
  /* Prendre la bredouille en premier : marquer depuis zéro point quand l'adversaire n'en a pas
     (y compris les points de reste d'un trou, qu'on garde en bredouille). */
  BONUS_BREDOUILLE_PREMIER: 1,
  /* Prendre la bredouille en second : marquer depuis zéro point quand l'adversaire en a
     (il perd sa bredouille, on prend la sienne). */
  BONUS_BREDOUILLE_SECOND: 2.5,
  /* Débredouiller sans prendre la bredouille : on a déjà des points sans bredouille, l'adversaire
     a des points en bredouille ; en marquant, on la lui ôte. */
  BONUS_DEBREDOUILLE: 1.5,
  /* Poids de la partie 2 (pleins) par rapport à la partie 1 : la partie 2 est multipliée par
     ce poids. Réglé par des matchs (voir IA-CONSTRUCTION.md) : plateau de 2 à 4. */
  POIDS_PLEINS: 3,
  /* Nombre de nos jets simulés pour la survie d'un jan : on la calcule d'abord sur
     N_SURVIE − 1 jets, puis sur N_SURVIE seulement si elle y est déjà sous 1. */
  N_SURVIE: 3,
  /* Valeur du rang d'un jan à remplir : le plus bas (petit, grand, puis retour) encore faisable
     et pas encore plein, puis le suivant. Le troisième vaut zéro. */
  VALEUR_RANG_1: 1,
  VALEUR_RANG_2: 0.25,
  /* v2 d'un de nos jets suivants : C_CASE × v1 s'il permet de faire une case dans le jan,
     C_DEMI × v1 une demi-case. */
  C_CASE: 2,
  C_DEMI: 0.5,
  /* Acquis du coup lui-même : valeur d'une case (flèche du jan à deux dames ou plus) et d'une
     demi-case (une dame) ; on compte, pour chaque jan, v1 × (valeur après − valeur avant). */
  C_CASE_FAITE: 3,
  C_DEMI_FAITE: 0.75,
  /* Prise du coin de repos par le coup (de lui-même ou par puissance). */
  BONUS_COIN: 4,
  /* Au jet suivant, un coup qui prend le coin ajoute ce bonus à sa valeur v2. */
  BONUS_COIN_PROCHAIN: 2.5,
};

/* Les 21 jets, avec leur probabilité. */
const IA2_JETS = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) IA2_JETS.push([a, b, a === b ? 1 / 36 : 2 / 36]);

/* Valeur de p points (0 ≤ p < 12) en marche vers le trou :
   VALEUR_TROU × PART_AVANT_TROU × (p / 12)^COURBURE. */
function ia2ValeurPoints(p, K = IA2_K) {
  return K.VALEUR_TROU * K.PART_AVANT_TROU * Math.pow(p / 12, K.COURBURE);
}

/* Importance, pour celui qui les marque, de `gagnes` points marqués quand il en a `avant` (0..11).
   bredouille : le trou qu'il marquerait compte double (il a la bredouille, ou marque depuis zéro).
   tient : après un trou, il tient (ses points de reste comptent) ; s'il s'en va, ils sont perdus.
   Plusieurs trous d'un coup : après le premier, les suivants sont en bredouille (comme addPoints).
   Ni bonus de bredouille, ni points effacés de l'adversaire ici : voir ia2BilanJet.
   Renvoie { valeur, trous, reste }. */
function pointImportance(avant, gagnes, bredouille, tient = true, K = IA2_K) {
  const total = avant + gagnes;
  const v0 = ia2ValeurPoints(avant, K);
  if (total < 12) return { valeur: ia2ValeurPoints(total, K) - v0, trous: 0, reste: total };
  let trous = 0, reste = total, br = bredouille;
  while (reste >= 12) { reste -= 12; trous += br ? 2 : 1; br = true; }
  const vReste = tient ? ia2ValeurPoints(reste, K) : 0;
  return { valeur: trous * K.VALEUR_TROU + vReste - v0, trous, reste: tient ? reste : 0 };
}

/* Bilan d'un jet pour la marque : importance des points marqués par chacun.
   marque : { points:[2], bredouille:[2] } avant le jet ; jeteur : celui qui a jeté les dés ;
   gains[c] : points que c marque à ce jet.
   Comme au jeu : le jeteur marque d'abord ; s'il fait un trou il tient ou s'en va
   (tient(c, reste) le dit ; s'il s'en va, les points de l'autre à ce jet sont perdus et la
   relevée recommence, tous les points à zéro) ; puis l'autre marque (sans pouvoir s'en aller).
   Renvoie [importance pour 0, importance pour 1], points effacés et bonus compris. */
function ia2BilanJet(marque, jeteur, gains, K = IA2_K, tient = () => true) {
  const pts = marque.points.slice(), br = marque.bredouille.slice();
  const d = [0, 0];
  /* c marque g points ; renvoie false s'il s'en va */
  const marquer = (c, g, peutPartir) => {
    if (g <= 0) return true;
    const o = 1 - c;
    const depuisZero = pts[c] === 0;
    const advBred = pts[o] > 0 && br[o];
    const r = pointImportance(pts[c], g, depuisZero || br[c], true, K);
    if (!r.trous) {
      d[c] += r.valeur;
      if (depuisZero) d[c] += advBred ? K.BONUS_BREDOUILLE_SECOND : K.BONUS_BREDOUILLE_PREMIER;
      else if (advBred) d[c] += K.BONUS_DEBREDOUILLE;
      if (depuisZero) br[c] = true;
      br[o] = false;
      pts[c] = r.reste;
      return true;
    }
    /* trou : les points de l'adversaire sont effacés */
    d[o] -= ia2ValeurPoints(pts[o], K);
    pts[o] = 0; br[o] = false;
    if (peutPartir && !tient(c, r.reste)) {
      d[c] += pointImportance(pts[c], g, depuisZero || br[c], false, K).valeur;
      pts[c] = 0; br[c] = false;
      return false;
    }
    d[c] += r.valeur;
    if (r.reste > 0) d[c] += K.BONUS_BREDOUILLE_PREMIER;   // ses points de reste sont en bredouille
    pts[c] = r.reste; br[c] = true;
    return true;
  };
  if (marquer(jeteur, gains[jeteur], true)) marquer(1 - jeteur, gains[1 - jeteur], false);
  return d;
}

/* Partie 1 du score : espérance, sur les 21 jets de l'adversaire après notre coup (position
   `after`), de [importance de nos points − importance des siens]. Les points du jet sont exacts
   (coups légaux calculés : jan qui ne peut, pleins, sortie). */
function ia2ScoreJetsAdverses(after, me, K = IA2_K) {
  const opp = 1 - me;
  const marque = { points: after.points, bredouille: after.bredouille };
  let s = 0;
  for (const [d1, d2, p] of IA2_JETS) {
    const ev = rollEvents(after, opp, d1, d2, genMoves(after, opp, d1, d2));
    if (!ev.length) continue;
    const g = [0, 0];
    for (const e of ev) g[e.who] += e.pts;
    const d = ia2BilanJet(marque, opp, g, K);
    s += p * (d[me] - d[opp]);
  }
  return s;
}

/* Score d'un coup : partie 1 (jet de l'adversaire) + partie 2 (pleins).
   memo : mémoïsation de la survie des jans, partagée entre les coups d'une même décision. */
function ia2ScoreCoup(st, me, mv, K = IA2_K, memo = new Map()) {
  if (mv.off === 15) return Infinity;
  const after = applyMoveSim(st, me, mv);
  const p2 = K.POIDS_PLEINS ? K.POIDS_PLEINS * ia2ScorePleins(after, me, K, memo, st.b[me]) : 0;
  return ia2ScoreJetsAdverses(after, me, K) + p2;
}

/* Choix du coup : le meilleur score. */
function ia2ChooseMove(st, me, d1, d2, moves, K = IA2_K) {
  const uniq = dedupeMoves(moves);
  if (uniq.length === 1) return uniq[0];
  let best = null, bestV = -Infinity;
  const memo = new Map();
  for (const mv of uniq) {
    const v = ia2ScoreCoup(st, me, mv, K, memo);
    if (v > bestV) { bestV = v; best = mv; }
  }
  return best;
}

/* ---------- Partie 2 : pleins. Survie d'un jan ----------
   Un jan (premier point lo : 1 petit jan, 7 grand jan, 19 jan de retour) « survit » s'il est
   plein, ou encore faisable (canStillFill) après n de nos jets. On ne simule que nos dés.
   La faisabilité ignore l'adversaire (canStillFill ne compte que nos dames : une dame adverse
   sur une flèche de notre jan de retour ne le rend pas infaisable). Les coups simulés gardent
   sa position réelle, figée : ses jans fermés et ses flèches tenues contraignent nos dames. */

const IA2_NOM_JAN = { 1: 'petit', 7: 'grand', 19: 'retour' };

/* Code d'une liste d'indices (0..5, plus proches du talon d'abord) : leur nombre d'abord,
   puis les plus proches du talon. */
function ia2CodeIndices(idx) {
  let s = 1000 * idx.length;
  for (const i of idx) s += 1 << (5 - i);
  return s;
}

/* Clé de la politique gloutonne pour le coup qui mène de m0 à m1 ; on garde la plus grande,
   comparée critère par critère :
   1. le plein est fait ;
   2. le jan reste faisable ;
   3. places manquantes comblées (une flèche du jan en demande deux dames), en net : prendre
      une dame d'une case du jan pour garnir une autre flèche ne compte pas ; puis les plus
      proches du talon ;
   4. flèches vides du jan d'avant garnies, à six au plus d'une flèche du jan à garnir ;
   5. surcases faites sur des flèches du jan qui n'en ont pas ;
   6. marge de canStillFill : les dames sources gardées le plus en arrière. */
function ia2CleSurvie(m0, m1, lo) {
  const key = IA2_NOM_JAN[lo];
  if (isPlein(m1, key)) return [1];
  if (!canStillFill(m1, lo)) return [0, 0];
  let comblees = 0, poids = 0;
  const prev = [], sur = [];
  for (let i = 0; i < 6; i++) {
    const p = lo + i;
    const g = Math.max(0, 2 - m0[p]) - Math.max(0, 2 - m1[p]);
    comblees += g; poids += g * (1 << (5 - i));
    if (m0[p] === 2 && m1[p] >= 3) sur.push(i);
  }
  for (let i = 0; i < 6 && lo > 1; i++) {
    const p = lo - 6 + i;
    if (m0[p] !== 0 || m1[p] < 1) continue;
    for (let q = lo; q < lo + 6; q++) if (q - p <= 6 && m1[q] < 2) { prev.push(i); break; }
  }
  let n = 0, marge = 0;
  for (let p = 1; p < lo; p++) n += m1[p];
  for (let k = 1; k <= 6; k++) { n += m1[lo + k - 1]; marge += n - 2 * k; }
  return [0, 1, comblees, poids, ia2CodeIndices(prev), ia2CodeIndices(sur), marge];
}

function ia2CleSup(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/* Coup choisi par la politique gloutonne pour remplir le jan lo (null s'il n'y en a pas). */
function ia2CoupSurvie(st, me, lo, moves) {
  let best = null, bk = null;
  for (const mv of moves) {
    const k = ia2CleSurvie(st.b[me], mv.final, lo);
    if (!bk || ia2CleSup(k, bk)) { best = mv; bk = k; }
  }
  return best;
}

/* Probabilité que le jan lo soit plein ou encore faisable après n de nos jets.
   memo : Map partagée entre les coups candidats d'une même décision (la position de
   l'adversaire doit y être la même). */
function ia2SurvieJan(st, me, lo, n = IA2_K.N_SURVIE, memo = new Map()) {
  const m = st.b[me], key = IA2_NOM_JAN[lo];
  if (isPlein(m, key)) return 1;
  if (!canStillFill(m, lo)) return 0;
  if (n === 0) return 1;
  const h = lo + ':' + n + ':' + m.join(',');
  const vu = memo.get(h);
  if (vu !== undefined) return vu;
  /* Marge la plus faible de canStillFill. Chaque dé fait passer au plus une dame au-delà
     d'une flèche (un doublet ne se joue que deux fois) : si la marge vaut au moins 2, tout coup
     garde le jan faisable. */
  let marge = Infinity;
  if (n === 1) {
    let c = 0;
    for (let p = 1; p < lo; p++) c += m[p];
    for (let k = 1; k <= 6; k++) { c += m[lo + k - 1]; marge = Math.min(marge, c - 2 * k); }
  }
  let s = 0;
  for (const [d1, d2, p] of IA2_JETS) {
    if (n === 1 && marge >= 2) { s += p; continue; }
    const moves = genMoves(st, me, d1, d2);
    /* dernier jet : la politique fait le plein, sinon garde le jan faisable si un coup le permet */
    if (n === 1) {
      if (!moves.length || moves.some(x => isPlein(x.final, key) || canStillFill(x.final, lo))) s += p;
      continue;
    }
    const mv = ia2CoupSurvie(st, me, lo, moves);
    if (!mv) s += p * ia2SurvieJan(st, me, lo, n - 1, memo);
    else if (isPlein(mv.final, key)) s += p;
    else s += p * ia2SurvieJan(applyMoveSim(st, me, mv), me, lo, n - 1, memo);
  }
  memo.set(h, s);
  return s;
}

/* Survie avec N_SURVIE − 1 jets, puis N_SURVIE si elle y est déjà sous 1
   (la survie ne peut que baisser avec plus de jets). */
function ia2Survie(st, me, lo, K = IA2_K, memo = new Map()) {
  const p = ia2SurvieJan(st, me, lo, K.N_SURVIE - 1, memo);
  return p < 1 - 1e-9 ? ia2SurvieJan(st, me, lo, K.N_SURVIE, memo) : p;
}

/* Poids v1 des jans dans la position st (après notre coup) : { lo: v1 }.
   Rang : parmi le petit jan, le grand jan puis le jan de retour, ceux qui ne sont pas pleins
   et restent faisables. */
function ia2PoidsJans(st, me, K = IA2_K, memo = new Map()) {
  const m = st.b[me], v1 = {};
  const rangs = [K.VALEUR_RANG_1, K.VALEUR_RANG_2];
  let r = 0;
  for (const lo of [1, 7, 19]) {
    if (isPlein(m, IA2_NOM_JAN[lo]) || !canStillFill(m, lo)) continue;
    if (r < rangs.length && rangs[r] > 0) v1[lo] = rangs[r] * ia2Survie(st, me, lo, K, memo);
    r++;
  }
  return v1;
}

/* Ce que le coup m0 → m1 fait dans le jan lo, en net : 2 une case (plus de flèches à deux
   dames ou plus), 1 une demi-case (plus de flèches garnies, sans case perdue), 0 rien. */
function ia2CaseFaite(m0, m1, lo) {
  let c0 = 0, c1 = 0, o0 = 0, o1 = 0;
  for (let p = lo; p < lo + 6; p++) {
    if (m0[p] >= 2) c0++; if (m1[p] >= 2) c1++;
    if (m0[p] >= 1) o0++; if (m1[p] >= 1) o1++;
  }
  if (c1 > c0) return 2;
  return o1 > o0 && c1 >= c0 ? 1 : 0;
}

/* Valeur des cases et demi-cases du jan lo : C_CASE_FAITE par flèche à deux dames ou plus,
   C_DEMI_FAITE par flèche à une dame. */
function ia2ValeurCases(m, lo, K = IA2_K) {
  let v = 0;
  for (let p = lo; p < lo + 6; p++) v += m[p] >= 2 ? K.C_CASE_FAITE : m[p] === 1 ? K.C_DEMI_FAITE : 0;
  return v;
}

/* Partie 2 du score, pour la position st après notre coup :
   - acquis du coup (si m0, nos dames avant le coup, est donné) : pour chaque jan,
     v1 × (ia2ValeurCases après − avant) ; une case défaite se retranche ; BONUS_COIN si le
     coup prend le coin de repos ;
   - espérance, sur nos 21 jets suivants depuis st, de v2 = la plus grande valeur qu'un coup
     légal du jet permet (position de l'adversaire figée). Valeur d'un coup : la plus grande des
     C_CASE × v1 (case) ou C_DEMI × v1 (demi-case) sur les jans, plus BONUS_COIN_PROCHAIN s'il
     prend le coin. */
function ia2ScorePleins(st, me, K = IA2_K, memo = new Map(), m0 = null) {
  const v1 = ia2PoidsJans(st, me, K, memo);
  const jans = Object.keys(v1).map(Number).filter(lo => v1[lo] > 0);
  const m = st.b[me];
  let s = 0;
  if (m0) {
    for (const lo of jans) s += v1[lo] * (ia2ValeurCases(m, lo, K) - ia2ValeurCases(m0, lo, K));
    if (m0[COIN] === 0 && m[COIN] >= 2) s += K.BONUS_COIN;
  }
  const coinLibre = m[COIN] === 0 && K.BONUS_COIN_PROCHAIN > 0;
  if (!jans.length && !coinLibre) return s;
  for (const [d1, d2, p] of IA2_JETS) {
    let best = 0;
    for (const mv of genMoves(st, me, d1, d2)) {
      let v = 0;
      for (const lo of jans) {
        const f = ia2CaseFaite(m, mv.final, lo);
        const w = f === 2 ? K.C_CASE * v1[lo] : f === 1 ? K.C_DEMI * v1[lo] : 0;
        if (w > v) v = w;
      }
      if (coinLibre && mv.final[COIN] >= 2) v += K.BONUS_COIN_PROCHAIN;
      if (v > best) best = v;
    }
    s += p * best;
  }
  return s;
}

if (typeof module !== 'undefined') {
  module.exports = { IA2_K, IA2_JETS, ia2ValeurPoints, pointImportance, ia2BilanJet, ia2ScoreJetsAdverses, ia2ScoreCoup, ia2ChooseMove,
    ia2CleSurvie, ia2CoupSurvie, ia2SurvieJan, ia2Survie, ia2PoidsJans, ia2CaseFaite, ia2ValeurCases, ia2ScorePleins };
}
