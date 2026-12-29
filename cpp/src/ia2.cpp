/* Nouvelle IA : portage de js/ia2.js (voir ia2.hpp). Les calculs en virgule flottante se font
   dans le même ordre qu'en JavaScript, pour des résultats identiques au bit près. */
#include "ia2.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <limits>
#include <unordered_map>
#include <vector>

#include "ancienne.hpp"
#include "ecrire.hpp"
#include "v8pow.hpp"

namespace tt {

#define CHAMP_(n) {#n, &Ia2K::n}
const ChampIa2K CHAMPS_IA2K[] = {
  CHAMP_(VALEUR_TROU), CHAMP_(PART_AVANT_TROU), CHAMP_(COURBURE), CHAMP_(BONUS_BREDOUILLE_PREMIER),
  CHAMP_(BONUS_BREDOUILLE_SECOND), CHAMP_(BONUS_DEBREDOUILLE), CHAMP_(POIDS_PLEINS), CHAMP_(N_SURVIE),
  CHAMP_(VALEUR_RANG_1), CHAMP_(VALEUR_RANG_2), CHAMP_(C_CASE), CHAMP_(C_DEMI), CHAMP_(C_CASE_FAITE),
  CHAMP_(C_DEMI_FAITE), CHAMP_(C_JAN_PERDU), CHAMP_(BONUS_COIN), CHAMP_(BONUS_COIN_PROCHAIN), CHAMP_(H_TENIR), CHAMP_(M_TENIR),
  CHAMP_(V_DEPART), CHAMP_(SEUIL_TENIR), CHAMP_(DECISION_TENIR), CHAMP_(GRAINE_TENIR), CHAMP_(POINTS_PAR_PLACE),
  CHAMP_(DECISION_MARQUE), CHAMP_(PRIX_MARQUE), CHAMP_(PRUDENCE_SIMPLE), CHAMP_(PRUDENCE_PETITE), CHAMP_(PRUDENCE_GRANDE),
};
#undef CHAMP_
const int NB_CHAMPS_IA2K = sizeof CHAMPS_IA2K / sizeof CHAMPS_IA2K[0];

bool changerIa2K(Ia2K& K, const std::string& nom, double valeur) {
  for (const ChampIa2K& c : CHAMPS_IA2K) {
    if (nom == c.nom) { K.*(c.champ) = valeur; return true; }
  }
  return false;
}

/* Valeur de p points (0 ≤ p < 12) en marche vers le trou. */
double ia2ValeurPoints(double p, const Ia2K& K) {
  return K.VALEUR_TROU * K.PART_AVANT_TROU * v8pow(p / 12, K.COURBURE);
}

/* Importance, pour celui qui les marque, de `gagnes` points marqués quand il en a `avant`. */
Importance pointImportance(int avant, int gagnes, bool bredouille, bool tient, const Ia2K& K) {
  const int total = avant + gagnes;
  const double v0 = ia2ValeurPoints(avant, K);
  if (total < 12) return Importance{ia2ValeurPoints(total, K) - v0, 0, total};
  int trous = 0, reste = total;
  bool br = bredouille;
  while (reste >= 12) { reste -= 12; trous += br ? 2 : 1; br = true; }
  const double vReste = tient ? ia2ValeurPoints(reste, K) : 0;
  return Importance{trous * K.VALEUR_TROU + vReste - v0, trous, tient ? reste : 0};
}

/* Bilan d'un jet pour la marque : importance des points marqués par chacun. Le jeteur marque
   d'abord, puis l'autre ; après un trou, le jeteur tient (comme ia2ScoreJetsAdverses, qui appelle
   ia2BilanJet sans la fonction tient). */
void ia2BilanJet(const int points[2], const bool bredouille[2], int jeteur, const int gains[2], const Ia2K& K, double d[2]) {
  int pts[2] = {points[0], points[1]};
  bool br[2] = {bredouille[0], bredouille[1]};
  d[0] = d[1] = 0;
  auto marquer = [&](int c, int g) {
    if (g <= 0) return;
    const int o = 1 - c;
    const bool depuisZero = pts[c] == 0;
    const bool advBred = pts[o] > 0 && br[o];
    const Importance r = pointImportance(pts[c], g, depuisZero || br[c], true, K);
    if (!r.trous) {
      d[c] += r.valeur;
      if (depuisZero) d[c] += advBred ? K.BONUS_BREDOUILLE_SECOND : K.BONUS_BREDOUILLE_PREMIER;
      else if (advBred) d[c] += K.BONUS_DEBREDOUILLE;
      if (depuisZero) br[c] = true;
      br[o] = false;
      pts[c] = r.reste;
      return;
    }
    /* trou : les points de l'adversaire sont effacés */
    d[o] -= ia2ValeurPoints(pts[o], K);
    pts[o] = 0; br[o] = false;
    d[c] += r.valeur;
    if (r.reste > 0) d[c] += K.BONUS_BREDOUILLE_PREMIER;   // ses points de reste sont en bredouille
    pts[c] = r.reste; br[c] = true;
  };
  marquer(jeteur, gains[jeteur]);
  marquer(1 - jeteur, gains[1 - jeteur]);
}

/* Partie 1 du score : espérance, sur les 21 jets de l'adversaire après notre coup, de
   [importance de nos points − importance des siens]. */
double ia2ScoreJetsAdverses(const Etat& after, int me, const Ia2K& K) {
  const int opp = 1 - me;
  double s = 0;
  Coups moves;
  Evenements ev;
  for (const Jet& r : JETS) {
    genMoves(after, opp, r.a, r.b, moves);
    rollEvents(after, opp, r.a, r.b, &moves, ev);
    if (!ev.n) continue;
    int g[2] = {0, 0};
    for (int i = 0; i < ev.n; i++) g[ev.e[i].who] += ev.e[i].pts;
    double d[2];
    ia2BilanJet(after.points, after.bredouille, opp, g, K, d);
    s += r.p * (d[me] - d[opp]);
  }
  return s;
}

/* ---------- Partie 2 : pleins. Survie d'un jan ---------- */

/* Clé de la politique gloutonne pour le coup qui mène de m0 à m1 (ia2CleSurvie de js/ia2.js) ;
   on garde la plus grande, comparée critère par critère :
   1. le plein est fait ; 2. le jan reste faisable ; 3. places manquantes comblées (une flèche du
   jan en demande deux dames), en net, puis les plus proches du talon ; 4. flèches vides du jan
   d'avant garnies, à six au plus d'une flèche du jan à garnir ; 5. surcases faites sur des flèches
   du jan qui n'en ont pas ; 6. marge de canStillFill : les dames sources gardées le plus en arrière.
   En JavaScript la clé vaut [1] (plein fait), [0, 0] (jan perdu) ou a sept critères ; ici elle est
   complétée par des zéros jusqu'à sept : deux clés de longueurs différentes diffèrent toujours
   avant la fin de la plus courte, la comparaison donne donc le même résultat. */
static void ia2CleSurvie(const int8_t* m0, const int8_t* m1, int lo, double* k) {
  const int jan = janDeLo(lo);
  for (int i = 0; i < 7; i++) k[i] = 0;
  if (isPlein(m1, jan)) { k[0] = 1; return; }
  if (!canStillFill(m1, lo)) return;
  int comblees = 0, poids = 0, codePrev = 0, codeSur = 0;
  for (int i = 0; i < 6; i++) {
    const int p = lo + i;
    const int g = std::max(0, 2 - m0[p]) - std::max(0, 2 - m1[p]);
    comblees += g; poids += g * (1 << (5 - i));
    if (m0[p] == 2 && m1[p] >= 3) codeSur += 1000 + (1 << (5 - i));
  }
  for (int i = 0; i < 6 && lo > 1; i++) {
    const int p = lo - 6 + i;
    if (m0[p] != 0 || m1[p] < 1) continue;
    for (int q = lo; q < lo + 6; q++) if (q - p <= 6 && m1[q] < 2) { codePrev += 1000 + (1 << (5 - i)); break; }
  }
  int n = 0, marge = 0;
  for (int p = 1; p < lo; p++) n += m1[p];
  for (int kk = 1; kk <= 6; kk++) { n += m1[lo + kk - 1]; marge += n - 2 * kk; }
  k[1] = 1; k[2] = comblees; k[3] = poids; k[4] = codePrev; k[5] = codeSur; k[6] = marge;
}

/* a > b, critère par critère (ia2CleSup). */
static inline bool ia2CleSup(const double* a, const double* b, int n) {
  for (int i = 0; i < n; i++) if (a[i] != b[i]) return a[i] > b[i];
  return false;
}

/* Coups aux mêmes dames finales qu'un coup déjà vu. Les politiques gloutonnes gardent le premier
   coup de clé strictement plus grande, et la clé ne dépend que des dames finales : un coup aux mêmes
   dames qu'un précédent ne peut pas l'emporter, on peut le sauter sans rien changer au choix.
   Table de 128 places (adressage ouvert) ; au-delà de 96 coups on ne saute plus rien, ce qui ne
   change pas non plus le choix. */
struct DejaVu {
  static constexpr int TAILLE = 128, LIMITE = 96;
  uint64_t h[TAILLE];
  const int8_t* f[TAILLE];
  int n = 0;
  DejaVu() { std::memset(f, 0, sizeof f); }
  bool vu(const int8_t* fin) {
    if (n >= LIMITE) return false;
    uint64_t w[4] = {0, 0, 0, 0};
    std::memcpy(w, fin, 25);
    const uint64_t x = (w[0] * 0x9E3779B97F4A7C15ull) ^ (w[1] * 0xC2B2AE3D27D4EB4Full) ^ (w[2] * 0x165667B19E3779F9ull) ^ w[3];
    for (unsigned j = static_cast<unsigned>(x >> 57);; j = (j + 1) & (TAILLE - 1)) {
      if (!f[j]) { h[j] = x; f[j] = fin; n++; return false; }
      if (h[j] == x && std::memcmp(f[j], fin, 25) == 0) return true;
    }
  }
};

/* Coup choisi par la politique gloutonne pour remplir le jan lo (-1 s'il n'y en a pas). */
static int ia2CoupSurvie(const Etat& st, int me, int lo, const Coups& moves) {
  int best = -1;
  double bk[7], k[7];
  for (int i = 0; i < moves.n; i++) {
    ia2CleSurvie(st.b[me], moves.c[i].final, lo, k);
    if (best < 0 || ia2CleSup(k, bk, 7)) { best = i; std::memcpy(bk, k, sizeof k); }
  }
  return best;
}

/* Mémoire de ia2SurvieJan : position de nos dames (4 bits par flèche), jan et nombre de jets. */
struct CleMemo {
  uint64_t a, b;
  bool operator==(const CleMemo& o) const { return a == o.a && b == o.b; }
};
struct HachageMemo {
  size_t operator()(const CleMemo& k) const { return static_cast<size_t>((k.a * 0x9E3779B97F4A7C15ull) ^ (k.b * 0xC2B2AE3D27D4EB4Full)); }
};
using MemoSurvie = std::unordered_map<CleMemo, double, HachageMemo>;

static CleMemo cleMemo(const int8_t* m, int lo, int n) {
  CleMemo k{0, 0};
  for (int p = 1; p <= 16; p++) k.a |= static_cast<uint64_t>(m[p] & 15) << (4 * (p - 1));
  for (int p = 17; p <= 24; p++) k.b |= static_cast<uint64_t>(m[p] & 15) << (4 * (p - 17));
  k.b |= static_cast<uint64_t>(lo) << 32;
  k.b |= static_cast<uint64_t>(n & 0xFF) << 40;
  return k;
}

/* Probabilité que le jan lo soit plein ou encore faisable après n de nos jets. */
static double ia2SurvieJanMemo(const Etat& st, int me, int lo, int n, MemoSurvie& memo) {
  const int8_t* m = st.b[me];
  const int jan = janDeLo(lo);
  if (isPlein(m, jan)) return 1;
  if (!canStillFill(m, lo)) return 0;
  if (n == 0) return 1;
  const CleMemo h = cleMemo(m, lo, n);
  const auto vu = memo.find(h);
  if (vu != memo.end()) return vu->second;
  /* Marge la plus faible de canStillFill : si elle vaut au moins 2, tout coup garde le jan faisable. */
  int marge = std::numeric_limits<int>::max();
  if (n == 1) {
    int c = 0;
    for (int p = 1; p < lo; p++) c += m[p];
    for (int k = 1; k <= 6; k++) { c += m[lo + k - 1]; marge = std::min(marge, c - 2 * k); }
  }
  double s = 0;
  Coups moves;
  for (const Jet& r : JETS) {
    if (n == 1 && marge >= 2) { s += r.p; continue; }
    genMoves(st, me, r.a, r.b, moves);
    /* dernier jet : la politique fait le plein, sinon garde le jan faisable si un coup le permet */
    if (n == 1) {
      bool ok = moves.n == 0;
      for (int i = 0; i < moves.n && !ok; i++) if (isPlein(moves.c[i].final, jan) || canStillFill(moves.c[i].final, lo)) ok = true;
      if (ok) s += r.p;
      continue;
    }
    const int i = ia2CoupSurvie(st, me, lo, moves);
    if (i < 0) s += r.p * ia2SurvieJanMemo(st, me, lo, n - 1, memo);
    else if (isPlein(moves.c[i].final, jan)) s += r.p;
    else s += r.p * ia2SurvieJanMemo(applyMoveSim(st, me, moves.c[i]), me, lo, n - 1, memo);
  }
  memo.emplace(h, s);
  return s;
}

double ia2SurvieJan(const Etat& st, int me, int lo, int n) {
  MemoSurvie memo;
  return ia2SurvieJanMemo(st, me, lo, n, memo);
}

/* Survie avec N_SURVIE − 1 jets, puis N_SURVIE si elle y est déjà sous 1. */
static double ia2Survie(const Etat& st, int me, int lo, const Ia2K& K, MemoSurvie& memo) {
  const int n = static_cast<int>(K.N_SURVIE);
  const double p = ia2SurvieJanMemo(st, me, lo, n - 1, memo);
  return p < 1 - 1e-9 ? ia2SurvieJanMemo(st, me, lo, n, memo) : p;
}

/* Poids v1 des jans dans la position st (avant notre coup). */
PoidsJans ia2PoidsJans(const Etat& st, int me, const Ia2K& K) {
  MemoSurvie memo;
  const int8_t* m = st.b[me];
  PoidsJans v1{};
  const double rangs[2] = {K.VALEUR_RANG_1, K.VALEUR_RANG_2};
  int r = 0;
  for (int jan = 0; jan < NB_JANS; jan++) {
    const int lo = JAN_LO[jan];
    if (isPlein(m, jan) || !canStillFill(m, lo)) continue;
    if (r < 2 && rangs[r] > 0) { v1.present[jan] = true; v1.v[jan] = rangs[r] * ia2Survie(st, me, lo, K, memo); }
    r++;
  }
  return v1;
}

/* Ce que le coup m0 → m1 fait dans le jan lo, en net : 2 une case, 1 une demi-case, 0 rien. */
int ia2CaseFaite(const int8_t* m0, const int8_t* m1, int lo) {
  int c0 = 0, c1 = 0, o0 = 0, o1 = 0;
  for (int p = lo; p < lo + 6; p++) {
    if (m0[p] >= 2) c0++;
    if (m1[p] >= 2) c1++;
    if (m0[p] >= 1) o0++;
    if (m1[p] >= 1) o1++;
  }
  if (c1 > c0) return 2;
  return o1 > o0 && c1 >= c0 ? 1 : 0;
}

/* Valeur des cases et demi-cases du jan lo. */
double ia2ValeurCases(const int8_t* m, int lo, const Ia2K& K) {
  double v = 0;
  for (int p = lo; p < lo + 6; p++) v += m[p] >= 2 ? K.C_CASE_FAITE : m[p] == 1 ? K.C_DEMI_FAITE : 0;
  return v;
}

/* Partie 2 du score, pour la position st après notre coup ; m0 : nos dames avant le coup, ou nullptr. */
double ia2ScorePleins(const Etat& st, int me, const PoidsJans& v1, const Ia2K& K, const int8_t* m0) {
  int jans[NB_JANS], nj = 0;
  for (int jan = 0; jan < NB_JANS; jan++) if (v1.present[jan] && v1.v[jan] > 0) jans[nj++] = jan;
  const int8_t* m = st.b[me];
  double s = 0;
  /* un jan que le coup condamne : seulement la pénalité, ni cases défaites ni cases à venir
     (C_JAN_PERDU négatif : ancien calcul, le temps des essais) */
  if (K.C_JAN_PERDU >= 0) {
    int nv = 0;
    for (int k = 0; k < nj; k++) {
      const int jan = jans[k];
      if (isPlein(m, jan) || canStillFill(m, JAN_LO[jan])) jans[nv++] = jan;
      else if (m0) s -= K.C_JAN_PERDU * v1.v[jan];
    }
    nj = nv;
  }
  if (m0) {
    for (int k = 0; k < nj; k++) {
      const int jan = jans[k];
      s += v1.v[jan] * (ia2ValeurCases(m, JAN_LO[jan], K) - ia2ValeurCases(m0, JAN_LO[jan], K));
    }
    if (m0[COIN] == 0 && m[COIN] >= 2) s += K.BONUS_COIN;
  }
  const bool coinLibre = m[COIN] == 0 && K.BONUS_COIN_PROCHAIN > 0;
  if (!nj && !coinLibre) return s;
  Coups moves;
  for (const Jet& r : JETS) {
    double best = 0;
    genMoves(st, me, r.a, r.b, moves);
    for (int i = 0; i < moves.n; i++) {
      const int8_t* f = moves.c[i].final;
      double v = 0;
      for (int k = 0; k < nj; k++) {
        const int jan = jans[k];
        const int cf = ia2CaseFaite(m, f, JAN_LO[jan]);
        const double w = cf == 2 ? K.C_CASE * v1.v[jan] : cf == 1 ? K.C_DEMI * v1.v[jan] : 0;
        if (w > v) v = w;
      }
      if (coinLibre && f[COIN] >= 2) v += K.BONUS_COIN_PROCHAIN;
      if (v > best) best = v;
    }
    s += r.p * best;
  }
  return s;
}

/* Score d'un coup : partie 1 (jet de l'adversaire) + partie 2 (pleins). */
double ia2ScoreCoup(const Etat& st, int me, const Coup& mv, const Ia2K& K, const PoidsJans& v1) {
  if (mv.off == 15) return std::numeric_limits<double>::infinity();
  const Etat after = applyMoveSim(st, me, mv);
  const double p2 = jsVrai(K.POIDS_PLEINS) ? K.POIDS_PLEINS * ia2ScorePleins(after, me, v1, K, st.b[me]) : 0;
  return ia2ScoreJetsAdverses(after, me, K) + p2;
}

/* Choix du coup : le meilleur score (le premier en cas d'égalité). */
int ia2ChooseMove(const Etat& st, int me, int d1, int d2, const Coups& moves, const Ia2K& K) {
  (void)d1; (void)d2;
  int idx[MAX_COUPS];
  const int nu = dedupeMoves(moves, idx);
  if (nu == 1) return idx[0];
  const PoidsJans v1 = jsVrai(K.POIDS_PLEINS) ? ia2PoidsJans(st, me, K) : PoidsJans{};
  int best = -1;
  double bestV = -std::numeric_limits<double>::infinity();
  for (int k = 0; k < nu; k++) {
    const double v = ia2ScoreCoup(st, me, moves.c[idx[k]], K, v1);
    if (v > bestV) { bestV = v; best = idx[k]; }
  }
  return best < 0 ? idx[0] : best;
}

/* ---------- Partie 3 : tenir ou s'en aller ---------- */

/* Portée : pour chaque flèche p, la flèche la plus avancée qu'une dame partie de p peut
   atteindre dé après dé, sans s'arrêter sur une flèche fermée ni sur le coin adverse. */
static void ia2Portee(const Bloque& blocked, int8_t* r) {
  r[0] = 0;
  for (int p = 24; p >= 1; p--) {
    r[p] = static_cast<int8_t>(p);
    for (int q = p + 1; q <= std::min(24, p + 6); q++) {
      if (q != ADV_COIN && !blocked(q) && r[q] > r[p]) r[p] = r[q];
    }
  }
}

/* Danger d'une flèche t de me : les points qu'une dame seule de me posée en t donnerait en
   espérance à l'adversaire à son prochain jet, battue par puissance (chaque manière compte ; le
   passage tout d'une n'est pas vérifié). Il ne dépend que de la table de la flèche (u = 25 − t dans
   la numérotation de l'adversaire : petit jan et jan de retour, ou grand jan) et des douze flèches
   u − 1 … u − 12 de l'adversaire qui portent des dames : on le lit dans une table calculée une
   fois par la formule de js/ia2.js (mêmes opérations dans le même ordre, mêmes valeurs). */
static double ia2DangerMotif(bool tablePetit, unsigned motif) {
  auto dame = [motif](int d) { return d >= 1 && d <= 12 ? static_cast<int>((motif >> (d - 1)) & 1u) : 0; };
  double s = 0;
  for (const Jet& r : JETS) {
    const bool dbl = r.a == r.b;
    const int voies = (dbl ? dame(r.a) : dame(r.a) + dame(r.b)) + dame(r.a + r.b);
    if (voies) s += r.p * voies * (tablePetit ? (dbl ? 6 : 4) : (dbl ? 4 : 2));
  }
  return s;
}
static const double* tableDanger() {
  static const std::vector<double> table = [] {
    std::vector<double> t(2 * 4096);
    for (unsigned motif = 0; motif < 4096; motif++) {
      t[motif] = ia2DangerMotif(false, motif);
      t[4096 + motif] = ia2DangerMotif(true, motif);
    }
    return t;
  }();
  return table.data();
}

double ia2DangerFleche(const int8_t* th, int t) {
  const int u = 25 - t;
  if (u == ADV_COIN) return 0;
  const bool tablePetit = u <= 6 || u >= 19;
  /* motif : bit d − 1 si l'adversaire a une dame sur sa flèche u − d (q ≥ 1, comme ia2Dame) */
  unsigned motif = 0;
  for (int d = 1; d <= 12 && u - d >= 1; d++) if (th[u - d] > 0) motif |= 1u << (d - 1);
  return tableDanger()[(tablePetit ? 4096 : 0) + motif];
}

/* Politique rapide des simulations, la même pour les deux joueurs. Parmi les coups légaux, on
   garde le premier selon, dans l'ordre :
   1. le premier jan à remplir (petit, grand puis retour) est plein, ou reste faisable (clé de survie) ;
   2. ses places comblées, moins l'exposition divisée par POINTS_PAR_PLACE : l'exposition est la
      somme du danger des flèches où le coup laisse une dame seule ;
   3. la suite de la clé de survie ;
   4. le temps de jeu : le plus grand tant qu'il reste un plein à garder ou un jan à remplir, le
      plus petit sinon.
   Temps de jeu (ia2Temps) : somme, sur les dames libres (celles qui ne sont pas l'une des deux dames
   d'une flèche d'un jan plein), des flèches qu'elles peuvent encore parcourir (portée − flèche).
   Il vaut Σ m[p]·w[p] − 2·Σ (w du jan) sur les jans pleins, w[p] = portée − p : la somme se met à
   jour pas à pas depuis la position de départ (entiers, même valeur). L'exposition se somme dans
   l'ordre des flèches, comme en JavaScript. */
int ia2PolitiqueRapide(const Etat& st, int me, const Coups& moves, const Ia2K& K) {
  if (moves.n == 1) return 0;
  const int8_t* m0 = st.b[me];
  int lo1 = 0;
  bool plein = false;
  for (int jan = 0; jan < NB_JANS; jan++) {
    if (isPlein(m0, jan)) plein = true;
    else if (!lo1 && canStillFill(m0, JAN_LO[jan])) lo1 = JAN_LO[jan];
  }
  const bool garder = plein || lo1 > 0;
  int8_t portee[25];
  ia2Portee(Bloque(st, me), portee);
  int w[26];
  w[0] = 0; w[OFF] = 0;
  int S0 = 0;
  uint32_t seuls0 = 0;
  for (int p = 1; p <= 24; p++) {
    w[p] = portee[p] - p;
    S0 += m0[p] * w[p];
    if (m0[p] == 1) seuls0 |= 1u << p;
  }
  int wJan[NB_JANS];
  for (int jan = 0; jan < NB_JANS; jan++) {
    wJan[jan] = 0;
    for (int p = JAN_LO[jan]; p < JAN_LO[jan] + 6; p++) wJan[jan] += w[p];
  }
  /* danger calculé à la demande, seulement sur les flèches où un coup laisse une dame seule */
  const int8_t* th = st.b[1 - me];
  double danger[25];
  for (double& x : danger) x = -1;
  int best = -1;
  double bk[8], k[8];
  DejaVu vus;
  for (int i = 0; i < moves.n; i++) {
    const Coup& mv = moves.c[i];
    const int8_t* f = mv.final;
    if (vus.vu(f)) continue;
    if (lo1) ia2CleSurvie(m0, f, lo1, k);
    else for (int j = 0; j < 7; j++) k[j] = 0;
    int S = S0;
    uint32_t seuls = seuls0;
    for (int j = 0; j < mv.nSteps; j++) {
      const int a = mv.steps[j].from, b = mv.steps[j].to;
      S += w[b] - w[a];
      if (f[a] == 1) seuls |= 1u << a; else seuls &= ~(1u << a);
      if (b != OFF) { if (f[b] == 1) seuls |= 1u << b; else seuls &= ~(1u << b); }
    }
    double expo = 0;
    for (uint32_t r = seuls; r; r &= r - 1) {
      const int t = bitBas(r);
      if (danger[t] < 0) danger[t] = ia2DangerFleche(th, t);
      expo += danger[t];
    }
    k[2] -= expo / K.POINTS_PAR_PLACE;
    int t = S;
    for (int jan = 0; jan < NB_JANS; jan++) if (isPlein(f, jan)) t -= 2 * wJan[jan];
    k[7] = garder ? t : -t;
    if (best < 0 || ia2CleSup(k, bk, 8)) { best = i; std::memcpy(bk, k, sizeof k); }
  }
  return best;
}

/* Genre d'un événement pour le diagnostic : 0 pleins (faits et conservés), 1 jan qui ne peut, 2 autres. */
static int ia2Genre(const Evenement& e) {
  return e.kind == PLEIN || e.kind == CONSERVE ? 0 : e.kind == NEPEUT ? 1 : 2;
}

/* Une simulation depuis st0, `premier` jetant le premier, jusqu'à la fin de la relevée. */
double ia2Simuler(const Etat& st0, int me, int premier, const Ia2K& K, Mulberry32& hasard, const int* d0,
                  StatsTenir* stats, double poids) {
  Etat st = st0;
  const int opp = 1 - me;
  st.trouPending[0] = st.trouPending[1] = 0;
  const int t0[2] = {st.trous[0], st.trous[1]};
  int c = premier, jetsAdv = 0;
  int ouvGrand = -1, ouvPetit = -1;
  auto noteOuverture = [&]() {
    if (ouvGrand < 0 && !canStillFill(st.b[opp], 7)) ouvGrand = jetsAdv;
    if (ouvPetit < 0 && !canStillFill(st.b[opp], 1)) ouvPetit = jetsAdv;
  };
  if (stats) noteOuverture();
  Coups moves;
  Evenements ev;
  for (int demi = 0; demi < 2 * K.H_TENIR; demi++) {
    int d1, d2;
    if (demi == 0 && d0) { d1 = d0[0]; d2 = d0[1]; }
    else { d1 = lancerDe(hasard); d2 = lancerDe(hasard); }
    const int o = 1 - c;
    genMoves(st, c, d1, d2, moves);
    rollEvents(st, c, d1, d2, &moves, ev);
    noteLance(st, c, d1, d2);
    const int trousAdv = st.trous[opp];
    for (int i = 0; i < ev.n; i++) if (ev.e[i].who == c) addPoints(st, c, ev.e[i].pts);
    for (int i = 0; i < ev.n; i++) if (ev.e[i].who != c) addPoints(st, ev.e[i].who, ev.e[i].pts);
    st.trouPending[0] = st.trouPending[1] = 0;
    if (stats) {
      for (int i = 0; i < ev.n; i++) stats->points[ev.e[i].who == me ? 0 : 1][ia2Genre(ev.e[i])] += poids * ev.e[i].pts;
      if (demi == 0 && c == opp && st.trous[opp] > trousAdv) stats->trouAdvPremier += poids;
    }
    if (moves.n) {
      const Coup& mv = moves.c[ia2PolitiqueRapide(st, c, moves, K)];
      std::memcpy(st.b[c], mv.final, 25);
      st.off[c] = mv.off;
    }
    if (c == opp) jetsAdv++;
    if (stats) noteOuverture();
    if (st.off[c] == 15) break;
    c = o;
  }
  if (stats) {
    stats->ouvGrand += poids * (ouvGrand < 0 ? jetsAdv : ouvGrand);
    stats->ouvPetit += poids * (ouvPetit < 0 ? jetsAdv : ouvPetit);
    stats->jets += poids * jetsAdv;
  }
  return 12 * ((st.trous[me] - t0[me]) - (st.trous[opp] - t0[opp]))
    + ia2ValeurPoints(st.points[me], K) - ia2ValeurPoints(st.points[opp], K);
}

/* Valeur d'une relevée neuve pour celui qui jette le premier (sert à régler V_DEPART). */
double ia2ValeurDepart(const Ia2K& K, int n, double graine) {
  const Etat st = newState();
  Mulberry32 hasard(graine);
  double s = 0;
  for (int i = 0; i < n; i++) s += ia2Simuler(st, 0, 0, K, hasard);
  return s / n;
}

/* Hasard des simulations dont le premier jet est le jet j, tiré de GRAINE_TENIR. */
static Mulberry32 ia2HasardJet(int j, const Ia2K& K) {
  return Mulberry32(K.GRAINE_TENIR + static_cast<double>(static_cast<int32_t>(static_cast<uint32_t>(j) * 0x9E3779B9u)));
}

/* Part de la valeur de tenir due au jet j de l'adversaire : M_TENIR simulations, chacune
   pondérée par la probabilité du jet ; chaque jet a son propre hasard, tiré de GRAINE_TENIR. */
static double ia2TenirJet(const Etat& sT, int me, int premier, int j, const Ia2K& K, StatsTenir* stats) {
  const Jet& J = JETS[j];
  Mulberry32 hasard = ia2HasardJet(j, K);
  const int d0[2] = {J.a, J.b};
  double v = 0;
  for (int i = 0; i < K.M_TENIR; i++) v += J.p / K.M_TENIR * ia2Simuler(sT, me, premier, K, hasard, d0, stats, J.p / K.M_TENIR);
  return v;
}

/* Position de départ des simulations quand nous tenons : st, plus les points de l'adversaire au
   jet, puis notre coup (son indice dans coup, -1 s'il n'y en a pas), choisi avec Kcoup. Renvoie
   qui jette ensuite (nous après une sortie : la position repart du talon et nous rejetons). */
static int ia2JouerTenir(Etat& sT, int me, int d1, int d2, const Coups& moves, const Evenements& ev, const Ia2K& Kcoup, int& coup) {
  sT.trouPending[0] = sT.trouPending[1] = 0;
  for (int i = 0; i < ev.n; i++) if (ev.e[i].who != me) addPoints(sT, ev.e[i].who, ev.e[i].pts);
  sT.trouPending[0] = sT.trouPending[1] = 0;
  coup = moves.n ? ia2ChooseMove(sT, me, d1, d2, moves, Kcoup) : -1;
  if (coup < 0) return 1 - me;
  const Coup& c = moves.c[coup];
  std::memcpy(sT.b[me], c.final, 25);
  sT.off[me] = c.off;
  if (c.off == 15) { resetRelevee(sT); return me; }
  return 1 - me;
}

/* Tenir ou s'en aller. st : l'état après que nous (me) avons marqué nos points du jet d1,d2
   (le trou est fait) ; ev : les événements du jet ; moves : nos coups légaux. */
DecisionTrou ia2DecisionTrou(const Etat& st, int me, int d1, int d2, const Coups& moves, const Evenements& ev, const Ia2K& K,
                             const Ia2K* Kcoup) {
  DecisionTrou r{};
  Etat sT = st;
  const int premier = ia2JouerTenir(sT, me, d1, d2, moves, ev, Kcoup ? *Kcoup : K, r.coup);
  double v = 0;
  for (int j = 0; j < 21; j++) v += ia2TenirJet(sT, me, premier, j, K, &r.stats);
  r.vTenir = v;
  r.delta = v - K.V_DEPART;
  r.tenir = r.delta > K.SEUIL_TENIR;
  r.apres = sT;
  return r;
}

/* ---------- Partie à écrire : s'en aller en gagnant le marqué (voir js/ia2.js) ---------- */

bool ia2MarqueGagne(const Etat& st, int me) { return marqueFini(st.trous) && st.trous[me] > st.trous[1 - me]; }

/* Ce que vaut pour me le marqué s'il finit avec ces trous. */
static double ia2ValeurResultat(const ResultatMarque& r, int me, const Ia2K& K) {
  if (r.gagnant < 0) return 0;
  const double v = r.points + K.PRIX_MARQUE;
  return r.gagnant == me ? v : -v;
}
double ia2ValeurMarque(const Etat& st, int me, int refaits, const Ia2K& K) {
  return ia2ValeurResultat(resultatMarque(st.trous, st.affilee, refaits), me, K);
}

double ia2SimulerMarque(const Etat& st0, int me, int premier, int refaits, const Ia2K& K, Mulberry32& hasard, const int* d0) {
  Etat st = st0;
  st.trouPending[0] = st.trouPending[1] = 0;
  int c = premier;
  Coups moves;
  Evenements ev;
  for (int demi = 0; demi < 2 * K.H_TENIR; demi++) {
    int d1, d2;
    if (demi == 0 && d0) { d1 = d0[0]; d2 = d0[1]; }
    else { d1 = lancerDe(hasard); d2 = lancerDe(hasard); }
    genMoves(st, c, d1, d2, moves);
    rollEvents(st, c, d1, d2, &moves, ev);
    noteLance(st, c, d1, d2);
    for (int i = 0; i < ev.n; i++) if (ev.e[i].who == c) addPoints(st, c, ev.e[i].pts);
    if (st.trouPending[c] && ia2MarqueGagne(st, c)) break;   // il s'en va et gagne le marqué
    for (int i = 0; i < ev.n; i++) if (ev.e[i].who != c) addPoints(st, ev.e[i].who, ev.e[i].pts);
    st.trouPending[0] = st.trouPending[1] = 0;
    if (moves.n) {
      const Coup& mv = moves.c[ia2PolitiqueRapide(st, c, moves, K)];
      std::memcpy(st.b[c], mv.final, 25);
      st.off[c] = mv.off;
    }
    if (st.off[c] == 15) resetRelevee(st);   // relevée suivante : il rejette
    else c = 1 - c;
  }
  return ia2ValeurMarque(st, me, refaits, K);
}

DecisionMarque ia2DecisionMarque(const Etat& st, int me, int d1, int d2, const Coups& moves, const Evenements& ev, int refaits,
                                 const Ia2K& K, const Ia2K* Kcoup) {
  DecisionMarque r{};
  Etat sT = st;
  const int premier = ia2JouerTenir(sT, me, d1, d2, moves, ev, Kcoup ? *Kcoup : K, r.coup);
  double v = 0;
  for (int j = 0; j < 21; j++) {
    const Jet& J = JETS[j];
    Mulberry32 hasard = ia2HasardJet(j, K);
    const int d0[2] = {J.a, J.b};
    double vj = 0;
    for (int i = 0; i < K.M_TENIR; i++) vj += J.p / K.M_TENIR * ia2SimulerMarque(sT, me, premier, refaits, K, hasard, d0);
    v += vj;
  }
  const ResultatMarque a = resultatMarque(st.trous, st.affilee, refaits);
  const double prudence = a.bred == 2 ? K.PRUDENCE_GRANDE : a.bred == 1 ? K.PRUDENCE_PETITE : K.PRUDENCE_SIMPLE;
  r.bred = a.bred;
  r.vTenir = v;
  r.vAller = ia2ValeurResultat(a, me, K);
  r.marge = prudence * a.points;
  r.delta = v - r.vAller;
  r.tenir = r.delta > r.marge;
  return r;
}

}  // namespace tt
