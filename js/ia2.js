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

/* Score d'un coup (pour l'instant : partie 1 seule). */
function ia2ScoreCoup(st, me, mv, K = IA2_K) {
  if (mv.off === 15) return Infinity;
  return ia2ScoreJetsAdverses(applyMoveSim(st, me, mv), me, K);
}

/* Choix du coup : le meilleur score. */
function ia2ChooseMove(st, me, d1, d2, moves, K = IA2_K) {
  const uniq = dedupeMoves(moves);
  if (uniq.length === 1) return uniq[0];
  let best = null, bestV = -Infinity;
  for (const mv of uniq) {
    const v = ia2ScoreCoup(st, me, mv, K);
    if (v > bestV) { bestV = v; best = mv; }
  }
  return best;
}

if (typeof module !== 'undefined') {
  module.exports = { IA2_K, IA2_JETS, ia2ValeurPoints, pointImportance, ia2BilanJet, ia2ScoreJetsAdverses, ia2ScoreCoup, ia2ChooseMove };
}
