/* Ancienne IA : portage de js/ai.js (voir ancienne.hpp). Les calculs en virgule flottante se font
   dans le même ordre qu'en JavaScript, pour des résultats identiques au bit près. */
#include "ancienne.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <vector>

#include "v8pow.hpp"

namespace tt {

/* Espérance (sur les 21 jets) du gain net de points de `me` à son prochain jet,
   la position étant supposée inchangée. */
double expRollNet(const Etat& st, int me) {
  double s = 0;
  Evenements ev;
  for (const Jet& r : JETS) {
    rollEvents(st, me, r.a, r.b, nullptr, ev);
    s += r.p * netEvents(ev, me);
  }
  return s;
}

static const double PLEIN_VALUE = 12;
static const double JAN_WEIGHT[NB_JANS] = {1.0, 0.85, 1.0};
static const double FILL_ALPHA = 3;
static const double FILL_SCALE = 6;
static const double HELD_FACTOR = 0.3;
static const double COIN_VALUE = 1.5, COIN_LATE = 0.4;
static const double PIP_WEIGHT = 0.006;
static const double SORTIE_WEIGHT = 1;
static const double SORTIE_VIDE = 0.15, SORTIE_SURNOMBRE = 0.1;
static const int REPLY_CANDIDATES = 4;
static const double EASY_NOISE = 1.5;

/* Avance de la sortie, en jets, quand toutes les dames sont dans le jan de retour. */
double sortieAvance(const int8_t* m, int off) {
  if (!allInLast(m, off)) return 0;
  int fond = 0, n = 0, surnombre = 0, vides = 0;
  for (int p = 19; p <= 24; p++) {
    if (m[p]) { if (!fond) fond = p; n += m[p]; surnombre += std::max(0, m[p] - 2); }
    else if (fond) vides++;
  }
  surnombre -= std::max(0, n - 12);
  return off / 2.0 - SORTIE_VIDE * vides - SORTIE_SURNOMBRE * surnombre;
}

/* Progression vers le plein du jan qui commence en lo, en « places » garnies (0..12) ;
   -1 si le jan ne peut plus être rempli. */
double janProgress(const int8_t* m, const int8_t* th, int lo, bool closed) {
  int8_t sup[25] = {};
  for (int p = 1; p < lo; p++) sup[p] = m[p];
  double P = 0;
  for (int q = lo; q < lo + 6; q++) {
    const int have = std::min<int>(m[q], 2);
    P += have;
    const bool held = closed || th[25 - q] > 0;
    for (int k = have; k < 2; k++) {
      int p = q - 1;
      while (p >= 1 && sup[p] == 0) p--;
      if (p < 1) return -1;
      sup[p]--;
      P += (held ? HELD_FACTOR : 1) / (1 + (q - p) / FILL_SCALE);
    }
    sup[q] = static_cast<int8_t>(std::max(0, m[q] - 2));
  }
  return P;
}

/* Évaluation statique (en "points de trictrac" approximatifs) du point de vue de `me`. */
double staticEval(const Etat& st, int me) {
  double s = 0;
  for (int c = 0; c < 2; c++) {
    const int8_t* m = st.b[c];
    const int8_t* th = st.b[1 - c];
    double v = 0;
    for (int jan = 0; jan < NB_JANS; jan++) {
      if (isPlein(m, jan)) { v += JAN_WEIGHT[jan] * PLEIN_VALUE; continue; }
      /* le jan de retour (petit jan adverse) reste fermé tant que l'adversaire peut remplir son petit jan */
      const bool closed = jan == 2 && canStillFill(th, 1);
      const double P = janProgress(m, th, JAN_LO[jan], closed);
      if (P > 0) v += JAN_WEIGHT[jan] * PLEIN_VALUE * v8pow(P / 12, FILL_ALPHA);
    }
    /* le coin compte surtout tant qu'il peut servir au grand jan */
    if (m[COIN] >= 2) v += canStillFill(m, 7) ? COIN_VALUE : COIN_LATE;
    int pips = st.off[c] * 24;
    for (int p = 1; p <= 24; p++) pips += (p - 1) * m[p];
    v += PIP_WEIGHT * pips + SORTIE_WEIGHT * sortieAvance(m, st.off[c]);
    s += c == me ? v : -v;
  }
  return s;
}

/* Valeur d'une position pour `who` qui vient de jouer : position, puis jet de l'adversaire,
   puis son propre jet suivant. */
double plyValue(const Etat& pos, int who) {
  return staticEval(pos, who) - expRollNet(pos, 1 - who) + expRollNet(pos, who);
}

/* Valeur, pour `me`, du tour de l'adversaire à partir de la position `after`. */
double twoPly(const Etat& after, int me) {
  const int opp = 1 - me;
  double total = 0;
  Coups moves;
  Evenements ev;
  int idx[MAX_COUPS];
  struct Cand { int i; Etat a2; double s; };
  std::vector<Cand> cands;
  for (const Jet& r : JETS) {
    genMoves(after, opp, r.a, r.b, moves);
    rollEvents(after, opp, r.a, r.b, &moves, ev);
    const int base = netEvents(ev, opp);
    double best;
    if (moves.n == 0) {
      best = staticEval(after, opp) - expRollNet(after, me);
    } else {
      const int nu = dedupeMoves(moves, idx);
      cands.clear();
      for (int k = 0; k < nu; k++) cands.push_back(Cand{idx[k], applyMoveSim(after, opp, moves.c[idx[k]]), 0});
      const bool trie = static_cast<int>(cands.size()) > REPLY_CANDIDATES;
      if (trie) {
        for (Cand& c : cands) c.s = moves.c[c.i].off == 15 ? std::numeric_limits<double>::infinity() : staticEval(c.a2, opp);
        std::stable_sort(cands.begin(), cands.end(), [](const Cand& x, const Cand& y) { return x.s > y.s; });
        cands.resize(REPLY_CANDIDATES);
      }
      best = -std::numeric_limits<double>::infinity();
      for (const Cand& c : cands) {
        /* staticEval(a2, opp) déjà calculé pour le tri : même valeur */
        const double v = moves.c[c.i].off == 15 ? 1 : (trie ? c.s : staticEval(c.a2, opp)) - expRollNet(c.a2, me);
        if (v > best) best = v;
      }
    }
    total += r.p * (base + best);
  }
  return -total;
}

/* Choix du coup. level : 0 facile (position seule, avec du hasard), 1 normal (1 pli + espérance
   des jets), 2 fort (2 plis). */
int aiChooseMove(const Etat& st, int me, int d1, int d2, const Coups& moves, int level, Aleatoire* alea) {
  (void)d1; (void)d2;
  int idx[MAX_COUPS];
  const int nu = dedupeMoves(moves, idx);
  if (nu == 1) return idx[0];
  struct Note { int i; Etat after; double v; };
  std::vector<Note> scored;
  scored.reserve(nu);
  for (int k = 0; k < nu; k++) {
    const Coup& mv = moves.c[idx[k]];
    Note n{idx[k], applyMoveSim(st, me, mv), 0};
    if (mv.off == 15) n.v = 1;
    else if (level == 0) {
      if (!alea) throw std::logic_error("aiChooseMove : le niveau 0 demande un hasard");
      n.v = staticEval(n.after, me) + (*alea)() * EASY_NOISE;
    } else n.v = plyValue(n.after, me);
    scored.push_back(n);
  }
  auto ordre = [](const Note& a, const Note& b) { return a.v > b.v; };
  std::stable_sort(scored.begin(), scored.end(), ordre);
  if (level >= 2) {
    if (scored.size() > 6) scored.resize(6);
    for (Note& c : scored) if (moves.c[c.i].off != 15) c.v = twoPly(c.after, me);
    std::stable_sort(scored.begin(), scored.end(), ordre);
  }
  return scored[0].i;
}

/* Après un trou : s'en aller (nouvelle relevée) ou tenir ? */
bool aiTrouDecision(const Etat& st, int me, bool meToMove) {
  const int opp = 1 - me;
  double v = staticEval(st, me);
  if (meToMove) v += expRollNet(st, me) - expRollNet(st, opp);
  else v += -expRollNet(st, opp) + expRollNet(st, me);
  const double threshold = -0.5 - 0.6 * st.points[me];
  return v < threshold;
}

/* Partie à écrire : voir js/ai.js. */
bool aiTrouDecisionEcrire(const Etat& st, int me, bool meToMove, int refaits) {
  const bool base = aiTrouDecision(st, me, meToMove);
  const int opp = 1 - me, tm = st.trous[me], to = st.trous[opp];
  if (std::max(tm, to) < 6) return base;
  const double v = staticEval(st, me) + expRollNet(st, me) - expRollNet(st, opp) + st.points[me] - st.points[opp];
  const double p = std::max(0.15, std::min(0.85, 0.5 + v / 24));
  if (tm < to) return p < 0.3;
  if (tm == to) return p < 0.45;
  if (!(st.affilee[me] || to == 0)) return p < 0.55;
  if (tm >= 12) return true;
  const int cons = 2 * (refaits + 1);
  const double pk = v8pow(p, 12 - tm);
  const double gain = (12 + cons) * 4 - (tm + cons) * 2, perte = tm + cons + 1;
  return !(pk * gain > (1 - pk) * perte);
}

}  // namespace tt
