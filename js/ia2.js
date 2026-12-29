'use strict';
/* ============================================================
   Nouvelle IA (niveau fort), en construction.
   L'ancienne IA (js/ai.js) est gardée telle quelle pour comparaison.

   Principe : on évalue tous les coups possibles et on garde celui dont le score est le plus haut.
   Le score se construit par parties :

   1. Points au jet de l'adversaire. Pour chacun des 21 jets qu'il peut faire après notre coup,
      on compte les points qu'il marquerait et ceux que nous marquerions (à faux, jan qui ne peut,
      contre-jans…). Ces points ne sont pas comptés tels quels mais par leur importance
      (pointImportance) : passer de 0 à 2 points pèse peu, de 8 à 10 bien plus, dépasser 12
      (un trou) beaucoup. S'y ajoutent les bonus de bredouille, et la perte des points effacés
      par un trou de l'autre. Importance pour nous moins importance pour lui, pondérée par la
      probabilité du jet, sommée sur les 21 jets.

   2. Pleins. Chaque jan à remplir reçoit un poids v1 = valeur de son rang (le plus bas encore
      à remplir parmi petit, grand et retour : gros, le suivant : petit) × sa survie (probabilité qu'il soit plein ou encore
      faisable après quelques-uns de nos jets, ia2SurvieJan). Rang et survie se calculent dans la
      position avant le coup : les poids sont les mêmes pour tous les coups candidats. Puis, pour chacun de nos 21 jets
      suivants, v2 = C_CASE × v1 si le jet permet de faire une case dans ce jan, C_DEMI × v1 une
      demi-case ; la plus grande possibilité du jet seule compte. Score : espérance de v2, plus
      l'acquis du coup lui-même : pour chaque jan, v1 × (valeur de ses cases et demi-cases après
      le coup − avant), une case valant C_CASE_FAITE et une demi-case C_DEMI_FAITE.
      Un jan que le coup condamne (ni plein, ni encore faisable) ne coûte que C_JAN_PERDU × v1, quel
      que soit le nombre de cases défaites : ni ses cases défaites, ni ses cases à venir ne comptent.
      Coin de repos : BONUS_COIN quand le coup le prend ; au jet suivant, un coup qui le prend
      ajoute BONUS_COIN_PROCHAIN à sa valeur.

   3. Tenir ou s'en aller (ia2DecisionTrou), après un trou marqué sur notre jet : valeur de la
      relevée neuve (V_DEPART) contre simulations des deux joueurs jusqu'à la fin de la relevée,
      en partant de la position après notre coup (voir plus bas).
      Partie à écrire, quand s'en aller nous fait gagner le marqué (ia2DecisionMarque) : points du
      marqué tout de suite contre simulations de sa suite, avec une marge de prudence qui grandit
      avec la bredouille.

   Toutes les constantes sont dans IA2_K, passé en paramètre partout pour pouvoir les optimiser.
   ============================================================ */

const IA2_K = {
  /* Valeur d'un trou, dans l'unité du score (12 : un trou vaut ses douze points comptés linéairement).
     Un trou en bredouille en vaut deux. */
  VALEUR_TROU: 12,
  /* Part de la valeur d'un trou déjà acquise juste avant de le marquer (à 11,99 points) :
     le reste du trou est le saut obtenu en dépassant 12. Réglée par des matchs (voir
     IA-CONSTRUCTION.md) : 1, pas de saut ; au-delà, 11,99 points vaudraient plus qu'un trou. */
  PART_AVANT_TROU: 1,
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
  /* Jan que le coup condamne (il n'est plus faisable) : pénalité C_JAN_PERDU × v1, à la place de
     tout ce qui compte ses cases. Elle est la même pour tous les coups qui le condamnent, et
     d'autant plus forte qu'il avait des chances d'être rempli. Réglée par des matchs (voir
     IA-CONSTRUCTION.md) : neutre jusqu'à 3, elle fait perdre au-delà. */
  C_JAN_PERDU: 3,
  /* Prise du coin de repos par le coup (de lui-même ou par puissance). */
  BONUS_COIN: 4,
  /* Au jet suivant, un coup qui prend le coin ajoute ce bonus à sa valeur v2. */
  BONUS_COIN_PROCHAIN: 2.5,
  /* Partie 3, tenir ou s'en aller. Les simulations vont jusqu'à la fin de la relevée (première
     sortie), sans dépasser ce nombre de tours de chaque joueur. */
  H_TENIR: 60,
  /* Simulations par jet de l'adversaire (21 jets) pour estimer la valeur de tenir. */
  M_TENIR: 20,
  /* Valeur d'une relevée neuve pour celui qui jette le premier (s'en aller), mesurée par
     ia2ValeurDepart avec la même politique : à remesurer si elle change
     (node tools/tenir-exemples.js depart). */
  V_DEPART: 1.3,
  /* On tient si V_tenir − V_DEPART dépasse ce seuil. */
  SEUIL_TENIR: 0,
  /* 1 : la nouvelle IA décide de tenir ou de s'en aller par ia2DecisionTrou ; 0 : par la règle
     de l'ancienne IA (aiTrouDecision), pour comparer dans les matchs. */
  DECISION_TENIR: 1,
  /* Graine du hasard des simulations. */
  GRAINE_TENIR: 1,
  /* Politique rapide des simulations : points d'exposition (espérance des points que
     l'adversaire marquerait en battant nos dames seules) qui valent une place comblée. */
  POINTS_PAR_PLACE: 4,
  /* Partie à écrire, quand s'en aller nous fait gagner le marqué. 1 : ia2DecisionMarque décide ;
     0 : la règle de l'ancienne IA (aiTrouDecisionEcrire), pour comparer dans les matchs. */
  DECISION_MARQUE: 1,
  /* Ce que rapporte un marqué gagné en plus de ses points (js/ecrire.js) : 4 points de marqué,
     2 de queue des jetons, et une part de la queue des marqués (20 points). */
  PRIX_MARQUE: 10,
  /* Prudence : on ne tient que si l'on espère gagner plus que cette part des points du marqué que
     l'on a en main, sans bredouille, en petite et en grande bredouille. 0 : le seul calcul des
     points ; plus elle est forte, plus on s'en va facilement. */
  PRUDENCE_SIMPLE: 0.1,
  PRUDENCE_PETITE: 0.3,
  PRUDENCE_GRANDE: 0.4,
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
   v1 : poids des jans dans la position st, avant le coup (ia2PoidsJans), les mêmes pour tous
   les coups d'une décision. */
function ia2ScoreCoup(st, me, mv, K = IA2_K, v1 = K.POIDS_PLEINS ? ia2PoidsJans(st, me, K) : {}) {
  if (mv.off === 15) return Infinity;
  const after = applyMoveSim(st, me, mv);
  const p2 = K.POIDS_PLEINS ? K.POIDS_PLEINS * ia2ScorePleins(after, me, v1, K, st.b[me]) : 0;
  return ia2ScoreJetsAdverses(after, me, K) + p2;
}

/* Choix du coup : le meilleur score. */
function ia2ChooseMove(st, me, d1, d2, moves, K = IA2_K) {
  const uniq = dedupeMoves(moves);
  if (uniq.length === 1) return uniq[0];
  const v1 = K.POIDS_PLEINS ? ia2PoidsJans(st, me, K) : {};
  return ia2Meilleur(uniq, uniq.map(mv => ia2ScoreCoup(st, me, mv, K, v1)));
}
/* Le coup de plus haut score (le premier en cas d'égalité). Les scores peuvent venir de plusieurs
   workers (js/ia2-parallele.js) : le choix est le même qu'en un seul calcul. */
function ia2Meilleur(uniq, scores) {
  let best = null, bestV = -Infinity;
  for (let i = 0; i < uniq.length; i++) if (scores[i] > bestV) { bestV = scores[i]; best = uniq[i]; }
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
   memo : Map partagée entre les jans d'une même position (la position de l'adversaire doit
   y être la même). */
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

/* Poids v1 des jans dans la position st (avant notre coup) : { lo: v1 }.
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

/* Le jan lo n'est ni plein ni encore faisable avec les dames m. */
function ia2JanPerdu(m, lo) {
  return !isPlein(m, IA2_NOM_JAN[lo]) && !canStillFill(m, lo);
}

/* Partie 2 du score, pour la position st après notre coup ; v1 : poids des jans calculés avant
   le coup (ia2PoidsJans). Un jan que le coup condamne (ia2JanPerdu) coûte C_JAN_PERDU × v1 (si m0
   est donné) et ne compte plus dans la suite.
   - acquis du coup (si m0, nos dames avant le coup, est donné) : pour chaque jan,
     v1 × (ia2ValeurCases après − avant) ; une case défaite se retranche ; BONUS_COIN si le
     coup prend le coin de repos ;
   - espérance, sur nos 21 jets suivants depuis st, de v2 = la plus grande valeur qu'un coup
     légal du jet permet (position de l'adversaire figée). Valeur d'un coup : la plus grande des
     C_CASE × v1 (case) ou C_DEMI × v1 (demi-case) sur les jans, plus BONUS_COIN_PROCHAIN s'il
     prend le coin. */
function ia2ScorePleins(st, me, v1, K = IA2_K, m0 = null) {
  const m = st.b[me];
  let s = 0;
  const jans = [];
  for (const lo of Object.keys(v1).map(Number)) {
    if (!(v1[lo] > 0)) continue;
    if (!ia2JanPerdu(m, lo)) jans.push(lo);
    else if (m0) s -= K.C_JAN_PERDU * v1[lo];
  }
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

/* ---------- Partie 3 : tenir ou s'en aller ----------
   Après un trou marqué sur son propre jet, avant que l'adversaire marque ses points du jet et
   avant de jouer son coup. On compare, dans l'unité du score (un trou vaut 12) :
   - s'en aller : relevée neuve, points à 0–0, et nous jetons les premiers. Elle vaut la
     constante V_DEPART, mesurée avec le même moteur (ia2ValeurDepart) ;
   - tenir : l'adversaire marque ses points du jet (à faux, jan qui ne peut…), nous jouons le
     coup que choisit ia2ChooseMove, puis on simule quelques tours des deux joueurs
     (ia2Simuler) jusqu'à la fin de la relevée, le premier jet adverse passant en revue ses 21
     valeurs.
   Les simulations marquent les points pour de vrai (rollEvents, addPoints) et les deux joueurs
   y jouent la politique rapide : les pleins tenus (points de conservation) et le passage au
   retour (jans adverses fermés, jan qui ne peut, pleins adverses pendant qu'on est bloqué) en
   ressortent d'eux-mêmes. */

/* Hasard reproductible (mulberry32) : une décision ne dépend que de la position. */
function ia2Hasard(graine) {
  let s = graine | 0;
  return () => {
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* Portée : pour chaque flèche p, la flèche la plus avancée qu'une dame partie de p peut
   atteindre dé après dé, sans s'arrêter sur une flèche fermée (blockedFn) ni sur le coin adverse.
   On ne compte pas la sortie. */
function ia2Portee(blocked) {
  const r = new Int8Array(25);
  for (let p = 24; p >= 1; p--) {
    r[p] = p;
    for (let q = p + 1; q <= Math.min(24, p + 6); q++) {
      if (q !== ADV_COIN && !blocked(q) && r[q] > r[p]) r[p] = r[q];
    }
  }
  return r;
}

/* Temps de jeu : somme, sur les dames libres (celles qui ne sont pas l'une des deux dames
   d'une flèche d'un jan plein), des flèches qu'elles peuvent encore parcourir (ia2Portee). */
function ia2Temps(m, portee) {
  const pleins = [1, 7, 19].filter(lo => isPlein(m, IA2_NOM_JAN[lo]));
  let t = 0;
  for (let p = 1; p <= 24; p++) {
    if (!m[p]) continue;
    const libres = pleins.some(lo => p >= lo && p < lo + 6) ? m[p] - 2 : m[p];
    t += libres * (portee[p] - p);
  }
  return t;
}

/* Danger d'une flèche t de me : les points qu'une dame seule de me posée en t donnerait en
   espérance à l'adversaire (ses dames : th) à son prochain jet, battue par puissance (chaque
   manière compte, comme dans rollEvents ; le passage tout d'une n'est pas vérifié). */
function ia2DangerFleche(th, t) {
  const u = 25 - t;   // la flèche t dans la numérotation de l'adversaire
  if (u === ADV_COIN) return 0;
  const tablePetit = u <= 6 || u >= 19;
  let s = 0;
  for (const [d1, d2, p] of IA2_JETS) {
    const dbl = d1 === d2;
    const voies = (dbl ? ia2Dame(th, u - d1) : ia2Dame(th, u - d1) + ia2Dame(th, u - d2)) + ia2Dame(th, u - d1 - d2);
    if (voies) s += p * voies * (tablePetit ? (dbl ? 6 : 4) : (dbl ? 4 : 2));
  }
  return s;
}
/* 1 si l'adversaire a une dame sur sa flèche q, 0 sinon (ou hors du tablier). */
function ia2Dame(th, q) { return q >= 1 && th[q] > 0 ? 1 : 0; }

/* Danger de toutes les flèches de me (diagnostic et tests ; la politique rapide ne calcule que
   celles où un coup laisse une dame seule). */
function ia2Danger(st, me) {
  const th = st.b[1 - me], dg = new Float64Array(25);
  for (let t = 1; t <= 24; t++) dg[t] = ia2DangerFleche(th, t);
  return dg;
}

/* Politique rapide des simulations, la même pour les deux joueurs. Sortir, faire ses pleins et
   les garder sont imposés par la règle (genMoves). Parmi les coups légaux, on garde le premier
   selon, dans l'ordre :
   1. le premier jan à remplir (petit, grand puis retour) est plein, ou reste faisable
      (ia2CleSurvie) ;
   2. ses places comblées (ia2CleSurvie), moins l'exposition divisée par POINTS_PAR_PLACE :
      l'exposition est la somme du danger (ia2Danger) des flèches où le coup laisse une dame seule ;
   3. la suite de la clé de survie ;
   4. le temps de jeu : le plus grand tant qu'il reste un plein à garder ou un jan à remplir,
      le plus petit sinon (on avance alors vers la sortie). */
function ia2PolitiqueRapide(st, me, moves, K = IA2_K) {
  if (moves.length === 1) return moves[0];
  const m0 = st.b[me];
  let lo1 = 0, plein = false;
  for (const lo of [1, 7, 19]) {
    if (isPlein(m0, IA2_NOM_JAN[lo])) plein = true;
    else if (!lo1 && canStillFill(m0, lo)) lo1 = lo;
  }
  const garder = plein || lo1 > 0;
  const portee = ia2Portee(blockedFn(st, me));
  /* danger calculé à la demande, seulement sur les flèches où un coup laisse une dame seule */
  const th = st.b[1 - me], danger = new Float64Array(25).fill(-1);
  let best = null, bk = null;
  for (const mv of moves) {
    const k = lo1 ? ia2CleSurvie(m0, mv.final, lo1) : [];
    while (k.length < 7) k.push(0);
    let expo = 0;
    for (let t = 1; t <= 24; t++) {
      if (mv.final[t] !== 1) continue;
      if (danger[t] < 0) danger[t] = ia2DangerFleche(th, t);
      expo += danger[t];
    }
    k[2] -= expo / K.POINTS_PAR_PLACE;
    const t = ia2Temps(mv.final, portee);
    k.push(garder ? t : -t);
    if (!bk || ia2CleSup(k, bk)) { best = mv; bk = k; }
  }
  return best;
}

/* Genre d'un événement pour le diagnostic : pleins (faits et conservés), jan qui ne peut,
   autres (battages, coin, jans de début…). */
function ia2Genre(e) {
  return e.kind === 'plein' || e.kind === 'conserve' ? 'pleins' : e.kind === 'nepeut' ? 'nepeut' : 'autres';
}

/* Une simulation depuis st (non modifié), `premier` jetant le premier, jusqu'à la fin de la
   relevée : la première sortie (au plus H_TENIR tours de chaque joueur). Après elle, les deux
   branches de la décision se rejoignent, à leurs points près. Les points se marquent comme au
   jeu (le jeteur d'abord, puis l'autre) ; un joueur qui fait un trou sur son jet tient toujours.
   d0 : dés imposés du premier jet.
   Renvoie, pour me : 12 × (nos trous − ses trous, marqués pendant la simulation)
   + V(nos points) − V(ses points) à la fin.
   stats (facultatif) : on y ajoute, pondérés par poids, les points de chacun par genre, le trou
   de l'adversaire à son premier jet, le nombre de ses jets avant l'ouverture de ses jans
   (grand jan : nos flèches 13 à 18 ; petit jan : 19 à 24 ; s'ils restent fermés, jusqu'à la
   fin de la simulation) et le nombre de tours simulés. */
function ia2Simuler(st0, me, premier, K = IA2_K, hasard = Math.random, d0 = null, stats = null, poids = 1) {
  const st = cloneState(st0), opp = 1 - me;
  st.trouPending = [0, 0];
  const t0 = st.trous.slice();
  const de = () => 1 + Math.floor(hasard() * 6);
  let c = premier, jetsAdv = 0;
  const ouv = { grand: -1, petit: -1 };
  const noteOuverture = () => {
    if (ouv.grand < 0 && !canStillFill(st.b[opp], 7)) ouv.grand = jetsAdv;
    if (ouv.petit < 0 && !canStillFill(st.b[opp], 1)) ouv.petit = jetsAdv;
  };
  if (stats) noteOuverture();
  for (let demi = 0; demi < 2 * K.H_TENIR; demi++) {
    const [d1, d2] = demi === 0 && d0 ? d0 : [de(), de()];
    const o = 1 - c;
    const moves = genMoves(st, c, d1, d2);
    const ev = rollEvents(st, c, d1, d2, moves);
    noteLance(st, c, d1, d2);
    const trousAdv = st.trous[opp];
    for (const e of ev) if (e.who === c) addPoints(st, c, e.pts);
    for (const e of ev) if (e.who !== c) addPoints(st, e.who, e.pts);
    st.trouPending = [0, 0];
    if (stats) {
      for (const e of ev) stats.points[e.who === me ? 0 : 1][ia2Genre(e)] += poids * e.pts;
      if (demi === 0 && c === opp && st.trous[opp] > trousAdv) stats.trouAdvPremier += poids;
    }
    if (moves.length) {
      const mv = ia2PolitiqueRapide(st, c, moves, K);
      st.b[c] = Int8Array.from(mv.final); st.off[c] = mv.off;
    }
    if (c === opp) jetsAdv++;
    if (stats) noteOuverture();
    if (st.off[c] === 15) break;
    c = o;
  }
  if (stats) {
    stats.ouvGrand += poids * (ouv.grand < 0 ? jetsAdv : ouv.grand);
    stats.ouvPetit += poids * (ouv.petit < 0 ? jetsAdv : ouv.petit);
    stats.jets += poids * jetsAdv;
  }
  return 12 * ((st.trous[me] - t0[me]) - (st.trous[opp] - t0[opp]))
    + ia2ValeurPoints(st.points[me], K) - ia2ValeurPoints(st.points[opp], K);
}

/* Valeur d'une relevée neuve pour celui qui jette le premier, avec le même moteur : moyenne de
   n simulations depuis le talon, points à 0–0. Sert à régler V_DEPART. */
function ia2ValeurDepart(K = IA2_K, n = 5000, graine = 7) {
  const st = newState();
  const hasard = ia2Hasard(graine);
  let s = 0;
  for (let i = 0; i < n; i++) s += ia2Simuler(st, 0, 0, K, hasard);
  return s / n;
}

function ia2StatsVides() {
  return { points: [{ pleins: 0, nepeut: 0, autres: 0 }, { pleins: 0, nepeut: 0, autres: 0 }], trouAdvPremier: 0, ouvGrand: 0, ouvPetit: 0, jets: 0 };
}

/* Tenir ou s'en aller. st : l'état après que nous (me) avons marqué nos points du jet d1,d2
   (le trou est fait) ; ev : les événements du jet (rollEvents) ; moves : nos coups légaux.
   Renvoie { choix: 'tenir' | 'aller', delta = V_tenir − V_DEPART, vTenir, coup, stats }. */
function ia2DecisionTrou(st, me, d1, d2, moves, ev, K = IA2_K) {
  const sT = ia2EtatTenir(st, me, ev);
  const coup = moves.length ? ia2ChooseMove(sT, me, d1, d2, moves, K) : null;
  const premier = ia2JouerCoupTenir(sT, me, coup);
  const stats = ia2StatsVides();
  let v = 0;
  for (let j = 0; j < IA2_JETS.length; j++) v += ia2TenirJet(sT, me, premier, j, K, stats);
  return Object.assign(ia2ChoixTenir(v, K), { coup, apres: sT, stats });
}
/* Les étapes de ia2DecisionTrou, que js/ia2-parallele.js répartit entre plusieurs workers.
   Position de départ des simulations : st, plus les points de l'adversaire au jet (nous tenons). */
function ia2EtatTenir(st, me, ev) {
  const sT = cloneState(st);
  sT.trouPending = [0, 0];
  for (const e of ev) if (e.who !== me) addPoints(sT, e.who, e.pts);
  sT.trouPending = [0, 0];
  return sT;
}
/* Joue notre coup dans sT ; renvoie qui jette ensuite (nous après une sortie : la position
   repart du talon et nous rejetons). */
function ia2JouerCoupTenir(sT, me, coup) {
  if (!coup) return 1 - me;
  sT.b[me] = Int8Array.from(coup.final); sT.off[me] = coup.off;
  if (coup.off === 15) { resetRelevee(sT); return me; }
  return 1 - me;
}
/* Hasard des simulations dont le premier jet est IA2_JETS[j]. */
function ia2HasardJet(j, K = IA2_K) { return ia2Hasard(K.GRAINE_TENIR + Math.imul(j, 0x9E3779B9)); }
/* Part de la valeur de tenir due au jet j de l'adversaire (IA2_JETS[j]) : M_TENIR simulations,
   pondérées par la probabilité du jet. Chaque jet a son propre hasard, tiré de GRAINE_TENIR :
   le résultat ne dépend pas de la façon dont les jets sont répartis entre les workers. */
function ia2TenirJet(sT, me, premier, j, K = IA2_K, stats = null) {
  const [a, b, p] = IA2_JETS[j];
  const hasard = ia2HasardJet(j, K);
  let v = 0;
  for (let i = 0; i < K.M_TENIR; i++) v += p / K.M_TENIR * ia2Simuler(sT, me, premier, K, hasard, [a, b], stats, p / K.M_TENIR);
  return v;
}
function ia2ChoixTenir(v, K = IA2_K) {
  const delta = v - K.V_DEPART;
  return { choix: delta > K.SEUIL_TENIR ? 'tenir' : 'aller', delta, vTenir: v };
}

/* ---------- Partie à écrire : s'en aller en gagnant le marqué ----------
   Dès que nous avons six trous et plus de trous que l'adversaire, s'en aller termine le marqué et le
   gagne. On compare, en points de marqué (resultatMarque de js/ecrire.js) :
   - s'en aller : les points du marqué tel qu'il est, plus PRIX_MARQUE ;
   - tenir : le marqué simulé jusqu'à sa fin (ia2SimulerMarque), où un trou de l'adversaire peut
     nous ôter la bredouille (points doublés ou quadruplés) et même le marqué.
   On ne tient que si l'espoir de gain dépasse une part des points en main, la prudence, qui grandit
   avec la bredouille : PRUDENCE_SIMPLE, PRUDENCE_PETITE, PRUDENCE_GRANDE.
   Avant six trous (s'en aller ne termine rien), ia2DecisionTrou décide ; mené ou à égalité, c'est
   aiTrouDecisionEcrire (js/ai.js). */

/* me, qui peut s'en aller, gagnerait-il ainsi le marqué ? */
function ia2MarqueGagne(st, me) { return marqueFini(st.trous) && st.trous[me] > st.trous[1 - me]; }

/* Ce que vaut pour me le marqué s'il finit avec les trous de st (0 : refait). */
function ia2ValeurMarque(st, me, refaits, K = IA2_K) {
  const r = resultatMarque(st.trous, st.affilee, refaits);
  if (r.gagnant === null) return 0;
  const v = r.points + K.PRIX_MARQUE;
  return r.gagnant === me ? v : -v;
}

/* Une simulation de la suite du marqué depuis st0 (non modifié), `premier` jetant le premier, avec la
   politique rapide pour les deux joueurs : le premier qui fait un trou sur son jet et gagnerait ainsi
   le marqué s'en va. Une sortie commence la relevée suivante. Au bout de H_TENIR tours de chaque
   joueur, le marqué compte tel qu'il est. d0 : dés imposés du premier jet.
   Renvoie la valeur du marqué pour me (ia2ValeurMarque). */
function ia2SimulerMarque(st0, me, premier, refaits, K = IA2_K, hasard = Math.random, d0 = null) {
  const st = cloneState(st0);
  st.trouPending = [0, 0];
  const de = () => 1 + Math.floor(hasard() * 6);
  let c = premier;
  for (let demi = 0; demi < 2 * K.H_TENIR; demi++) {
    const [d1, d2] = demi === 0 && d0 ? d0 : [de(), de()];
    const moves = genMoves(st, c, d1, d2);
    const ev = rollEvents(st, c, d1, d2, moves);
    noteLance(st, c, d1, d2);
    for (const e of ev) if (e.who === c) addPoints(st, c, e.pts);
    if (st.trouPending[c] && ia2MarqueGagne(st, c)) break;   // il s'en va et gagne le marqué
    for (const e of ev) if (e.who !== c) addPoints(st, e.who, e.pts);
    st.trouPending = [0, 0];
    if (moves.length) {
      const mv = ia2PolitiqueRapide(st, c, moves, K);
      st.b[c] = Int8Array.from(mv.final); st.off[c] = mv.off;
    }
    if (st.off[c] === 15) resetRelevee(st);   // relevée suivante : il rejette
    else c = 1 - c;
  }
  return ia2ValeurMarque(st, me, refaits, K);
}

/* Tenir ou s'en aller quand s'en aller nous fait gagner le marqué (ia2MarqueGagne). Mêmes arguments
   que ia2DecisionTrou, et refaits : les refaits qui précèdent ce marqué.
   Renvoie { choix, delta = V_tenir − V_aller, vTenir, vAller, marge, bred, coup }. */
function ia2DecisionMarque(st, me, d1, d2, moves, ev, refaits, K = IA2_K) {
  const sT = ia2EtatTenir(st, me, ev);
  const coup = moves.length ? ia2ChooseMove(sT, me, d1, d2, moves, K) : null;
  const premier = ia2JouerCoupTenir(sT, me, coup);
  let v = 0;
  for (let j = 0; j < IA2_JETS.length; j++) v += ia2MarqueJet(sT, me, premier, refaits, j, K);
  return Object.assign(ia2ChoixMarque(st, me, refaits, v, K), { coup });
}
/* Part de la valeur de tenir due au jet j de l'adversaire, comme ia2TenirJet. */
function ia2MarqueJet(sT, me, premier, refaits, j, K = IA2_K) {
  const [a, b, p] = IA2_JETS[j];
  const hasard = ia2HasardJet(j, K);
  let v = 0;
  for (let i = 0; i < K.M_TENIR; i++) v += p / K.M_TENIR * ia2SimulerMarque(sT, me, premier, refaits, K, hasard, [a, b]);
  return v;
}
/* v : valeur de tenir ; st : l'état avant de tenir, qui dit ce que rapporte le marqué en main. */
function ia2ChoixMarque(st, me, refaits, v, K = IA2_K) {
  const r = resultatMarque(st.trous, st.affilee, refaits);
  const marge = [K.PRUDENCE_SIMPLE, K.PRUDENCE_PETITE, K.PRUDENCE_GRANDE][r.bred] * r.points;
  const vAller = ia2ValeurMarque(st, me, refaits, K), delta = v - vAller;
  return { choix: delta > marge ? 'tenir' : 'aller', delta, vTenir: v, vAller, marge, bred: r.bred };
}

if (typeof module !== 'undefined') {
  module.exports = { IA2_K, IA2_JETS, ia2ValeurPoints, pointImportance, ia2BilanJet, ia2ScoreJetsAdverses, ia2ScoreCoup, ia2ChooseMove, ia2Meilleur,
    ia2CleSurvie, ia2CoupSurvie, ia2SurvieJan, ia2Survie, ia2PoidsJans, ia2JanPerdu, ia2CaseFaite, ia2ValeurCases, ia2ScorePleins,
    ia2Hasard, ia2Portee, ia2Temps, ia2DangerFleche, ia2Danger, ia2PolitiqueRapide, ia2Simuler, ia2ValeurDepart, ia2StatsVides, ia2DecisionTrou,
    ia2EtatTenir, ia2JouerCoupTenir, ia2HasardJet, ia2TenirJet, ia2ChoixTenir,
    ia2MarqueGagne, ia2ValeurMarque, ia2SimulerMarque, ia2DecisionMarque, ia2MarqueJet, ia2ChoixMarque };
}
