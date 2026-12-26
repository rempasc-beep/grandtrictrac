/* Moteur de règles : portage de js/rules.js (voir regles.hpp). Les commentaires reprennent ceux
   du JavaScript ; l'ordre des boucles et des filtres est le même, pour garder l'ordre des coups. */
#include "regles.hpp"

#include <algorithm>

namespace tt {

const char* const JAN_NOM[NB_JANS] = {"petit", "grand", "retour"};
const char* const GENRE_NOM[NB_GENRES] = {
  "battre", "faux", "coin", "deuxtables", "contre-deuxtables", "mezeas", "contre-mezeas", "six", "plein",
  "conserve", "rencontre", "pile", "pile-conserve", "margot", "sortie", "nepeut"};

#define JET_(a, b) {a, b, (a) == (b) ? 1.0 / 36 : 2.0 / 36}
const Jet JETS[21] = {
  JET_(1, 1), JET_(1, 2), JET_(1, 3), JET_(1, 4), JET_(1, 5), JET_(1, 6),
  JET_(2, 2), JET_(2, 3), JET_(2, 4), JET_(2, 5), JET_(2, 6),
  JET_(3, 3), JET_(3, 4), JET_(3, 5), JET_(3, 6),
  JET_(4, 4), JET_(4, 5), JET_(4, 6),
  JET_(5, 5), JET_(5, 6),
  JET_(6, 6)};
#undef JET_

Etat newState(const Options& opts) {
  Etat st{};
  st.opts = opts;
  st.premierTrou = -1;
  st.releve = 1;
  resetRelevee(st);
  return st;
}

void resetRelevee(Etat& st) {
  for (int c = 0; c < 2; c++) {
    std::memset(st.b[c], 0, 25);
    st.b[c][TALON] = 15;
    st.off[c] = 0;
    st.nLances[c] = 0;
    st.trouPending[c] = 0;
  }
}

bool allInLast(const int8_t* m, int off) {
  int s = off;
  for (int p = 19; p <= 24; p++) s += m[p];
  return s == 15;
}

/* Le jan est-il plein (deux dames au moins sur chacune de ses six flèches) ? */
bool isPlein(const int8_t* m, int jan) {
  const int lo = JAN_LO[jan];
  for (int p = lo; p < lo + 6; p++) if (m[p] < 2) return false;
  return true;
}

/* Le joueur dont les dames sont m peut-il encore remplir le jan des flèches lo..lo+5 ?
   Une dame ne faisant qu'avancer, il lui faut au moins 2k dames en deçà de la
   k-ième flèche du jan (talon et flèches précédentes comprises). */
bool canStillFill(const int8_t* m, int lo) {
  int n = 0;
  for (int p = 1; p < lo; p++) n += m[p];
  for (int k = 1; k <= 6; k++) {
    n += m[lo + k - 1];
    if (n < 2 * k) return false;
  }
  return true;
}

static inline bool dansJan(int p, int jan) { return p >= JAN_LO[jan] && p < JAN_LO[jan] + 6; }

struct Drapeaux { bool pendingTake, pendingLeave, transit; };

/* Destination d'un pas (1..24, 25 = sortie) ou 0 si illégal (stepDest). */
static int stepDest(const int8_t* m, int off, const Bloque& blocked, int from, int die, const Drapeaux& flags) {
  if (m[from] == 0) return 0;
  if (from == COIN && m[COIN] == 1 && !flags.pendingLeave && !flags.pendingTake) return 0;
  const int to = from + die;
  if (to > 24) {
    if (!allInLast(m, off)) return 0;
    if (to > OFF) { for (int q = 19; q < from; q++) if (m[q] > 0) return 0; }
    return OFF;
  }
  if ((to == ADV_COIN || blocked(to)) && !(flags.transit && !blocked.held(to))) return 0;
  if (to == COIN && m[COIN] == 1 && !flags.pendingTake) return 0;
  return to;
}

/* Garde, dans l'ordre, les coups qui vérifient garder(coup). */
template <class F>
static void filtrer(Coups& res, F garder) {
  int k = 0;
  for (int i = 0; i < res.n; i++) {
    if (!garder(res.c[i])) continue;
    if (k != i) res.c[k] = res.c[i];
    k++;
  }
  res.n = k;
}

static int compterPleins(const int8_t* f, const int* jans, int nJans) {
  int n = 0;
  for (int i = 0; i < nJans; i++) if (isPlein(f, jans[i])) n++;
  return n;
}

/* ---------- Pile de misère (option) ---------- */
static bool passeAuRetour(const Coup& mv) {
  for (int i = 0; i < mv.nSteps; i++) if (mv.steps[i].to > COIN) return true;
  return false;
}
bool pileFaite(const int8_t* m0, const Coups& moves) {
  if (m0[COIN] >= 15) return false;
  bool pile = false;
  for (int i = 0; i < moves.n; i++) if (moves.c[i].final[COIN] == 15) { pile = true; break; }
  if (!pile) return false;
  for (int i = 0; i < moves.n; i++) if (passeAuRetour(moves.c[i])) return false;
  return true;
}
/* Les dames hors du coin pourraient-elles toutes y arriver d'un seul jet ? */
static bool presDeLaPile(const int8_t* m, int off) {
  if (off) return false;
  int n = 0;
  for (int p = 1; p <= 24; p++) {
    if (p == COIN || !m[p]) continue;
    if (p > COIN) return false;
    n += m[p];
  }
  return n >= 1 && n <= 2;
}

/* Tous les coups légaux (séquences de pas) pour le joueur me avec les dés d1,d2.
   Les doublets ne se jouent que deux fois. On doit jouer le plus de dés possible.
   Une dame seule peut passer par son coin vide en jouant tout d'une, sans s'y arrêter.
   Une dame peut aussi passer, tout d'une, par une flèche vide d'un jan que l'adversaire peut
   encore remplir, ou par le coin adverse vide, sans s'y arrêter : ce pas de passage est marqué transit. */
void genMoves(const Etat& st, int me, int d1, int d2, Coups& res) {
  const int8_t* m0 = st.b[me];
  const int8_t* th = st.b[1 - me];
  /* Flèches, dans la numérotation de me : held[t] tenue par l'adversaire ; barre[t] où l'on
     ne peut pas s'arrêter (tenue, jan adverse encore remplissable, coin adverse). */
  const bool grand = canStillFill(th, 7), petit = canStillFill(th, 1);
  uint32_t held = 0, barre = 0;   // bit t : flèche t
  for (int t = 1; t <= 24; t++) {
    const bool h = th[25 - t] > 0;
    if (h) held |= 1u << t;
    if (h || t == ADV_COIN || (grand && t >= 13 && t <= 18) || (petit && t >= 19)) barre |= 1u << t;
  }
  res.n = 0;
  int8_t m[25];
  std::memcpy(m, m0, 25);
  int off = st.off[me];
  /* flèches occupées (bit p), parcourues dans l'ordre croissant comme les boucles de 1 à 24 */
  uint32_t occ = 0;
  for (int p = 1; p <= 24; p++) if (m[p]) occ |= 1u << p;

  /* Destination d'un pas (comme stepDest) ou 0. transit : premier dé, le pas peut s'arrêter sur
     une flèche barrée non tenue si la même dame en repart aussitôt (tout d'une) ; take, leave :
     prise ou abandon du coin en cours. */
  auto dest = [&](int from, int die, bool transit, bool take, bool leave) -> int {
    if (from == COIN && m[COIN] == 1 && !leave && !take) return 0;
    const int to = from + die;
    if (to > 24) {
      if (!allInLast(m, off)) return 0;
      if (to > OFF) { for (int q = 19; q < from; q++) if (m[q] > 0) return 0; }
      return OFF;
    }
    if (((barre >> to) & 1u) && !(transit && !((held >> to) & 1u))) return 0;
    if (to == COIN && m[COIN] == 1 && !take) return 0;
    return to;
  };
  /* coups d'un seul dé (le second ne peut pas se jouer après lui) : ils ne comptent que si aucun
     coup ne joue les deux dés */
  Pas unDe[64];
  int nUnDe = 0;

  /* Les deux dés dans chaque ordre (un seul pour un doublet, qui ne se joue que deux fois). */
  const int nOrdres = d1 == d2 ? 1 : 2;
  for (int ordre = 0; ordre < nOrdres; ordre++) {
    const int a = ordre ? d2 : d1, b = ordre ? d1 : d2;
    for (uint32_t r1 = occ; r1; r1 &= r1 - 1) {
      const int f1 = bitBas(r1);
      const int t1 = dest(f1, a, true, false, false);
      if (!t1) continue;
      /* passage tout d'une : la même dame doit repartir ; dame seule sur le coin vide : une
         seconde l'y rejoint (prise du coin), ou elle repart ; coin à deux dames quitté par l'une :
         l'autre doit le quitter aussi */
      const int pass = t1 != OFF && ((barre >> t1) & 1u) ? t1 : 0;
      const bool take = t1 == COIN && m[COIN] == 0, leave = f1 == COIN && m[COIN] == 2;
      const Pas s1{static_cast<int8_t>(f1), static_cast<int8_t>(t1), static_cast<int8_t>(a), pass != 0};
      m[f1]--; if (t1 == OFF) off++; else m[t1]++;
      uint32_t occ2 = occ;
      if (!m[f1]) occ2 &= ~(1u << f1);
      if (t1 != OFF) occ2 |= 1u << t1;
      if (leave) occ2 &= 1u << COIN;
      if (pass) occ2 &= 1u << pass;
      bool any = false;
      for (uint32_t r2 = occ2; r2; r2 &= r2 - 1) {
        const int f2 = bitBas(r2);
        /* au second dé, dest refuse les flèches barrées : il ne peut pas y avoir de passage */
        const int t2 = dest(f2, b, false, take, leave);
        if (!t2) continue;
        if (take && t2 != COIN && f2 != COIN) continue;
        /* le coup ne peut pas finir sur une prise ou un abandon du coin à moitié faits :
           ce second pas est alors illégal, et le premier dé peut rester seul jouable */
        if ((t2 == COIN && m[COIN] == 0) || (f2 == COIN && m[COIN] == 2)) continue;
        any = true;
        m[f2]--; if (t2 == OFF) off++; else m[t2]++;
        Coup& c = res.c[res.n++];
        std::memcpy(c.final, m, 25);
        c.off = static_cast<int8_t>(off);
        c.nSteps = 2;
        c.puissance = false;
        c.steps[0] = s1;
        c.steps[1] = Pas{static_cast<int8_t>(f2), static_cast<int8_t>(t2), static_cast<int8_t>(b), false};
        m[f2]++; if (t2 == OFF) off--; else m[t2]--;
      }
      if (!any && !pass && !take && !leave) unDe[nUnDe++] = s1;
      m[f1]++; if (t1 == OFF) off--; else m[t1]--;
    }
  }

  /* On doit jouer le plus de dés possible. */
  if (res.n == 0) {
    for (int i = 0; i < nUnDe; i++) {
      const Pas& s1 = unDe[i];
      Coup& c = res.c[res.n++];
      std::memcpy(c.final, m0, 25);
      c.final[s1.from]--;
      if (s1.to != OFF) c.final[s1.to]++;
      c.off = static_cast<int8_t>(st.off[me] + (s1.to == OFF ? 1 : 0));
      c.nSteps = 1;
      c.puissance = false;
      c.steps[0] = s1;
    }
    /* Un seul des deux dés jouable (l'un ou l'autre, mais pas les deux) : on doit jouer le plus
       fort quand on le peut. */
    if (d1 != d2) {
      const int fort = std::max(d1, d2);
      bool fortJouable = false;
      for (int i = 0; i < res.n; i++) if (res.c[i].steps[0].die == fort) { fortJouable = true; break; }
      if (fortJouable) filtrer(res, [fort](const Coup& mv) { return mv.steps[0].die == fort; });
    }
  }
  /* Sortie : on garde les coups qui jouent le moins de nombres excédants (art. VIII). */
  if (res.n) {
    auto excedants = [](const Coup& mv) {
      int n = 0;
      for (int i = 0; i < mv.nSteps; i++) if (mv.steps[i].to == OFF && mv.steps[i].from + mv.steps[i].die > OFF) n++;
      return n;
    };
    int minExc = 99, maxExc = 0;
    for (int i = 0; i < res.n; i++) {
      const int e = excedants(res.c[i]);
      minExc = std::min(minExc, e);
      maxExc = std::max(maxExc, e);
    }
    if (maxExc > minExc) filtrer(res, [&](const Coup& mv) { return excedants(mv) == minExc; });
  }

  /* Prise de coin par puissance : coin vide, coin adverse vide, deux dames
     pourraient (fictivement) atteindre le coin adverse, et la prise naturelle
     est impossible avec ce coup. */
  if (m0[COIN] == 0 && th[25 - ADV_COIN] == 0) {
    const bool ok = d1 != d2 ? (m0[13 - d1] > 0 && m0[13 - d2] > 0) : m0[13 - d1] >= 2;
    bool natural = false;
    for (int i = 0; i < res.n; i++) if (res.c[i].final[COIN] >= 2) { natural = true; break; }
    if (ok && !natural) {
      Coup& c = res.c[res.n++];
      std::memcpy(c.final, m0, 25);
      c.final[13 - d1]--; c.final[13 - d2]--; c.final[COIN] += 2;
      c.off = st.off[me];
      c.nSteps = 2;
      c.puissance = true;
      c.steps[0] = Pas{static_cast<int8_t>(13 - d1), COIN, static_cast<int8_t>(d1), false};
      c.steps[1] = Pas{static_cast<int8_t>(13 - d2), COIN, static_cast<int8_t>(d2), false};
    }
  }

  /* Remplir est obligatoire quand on le peut : on ne garde que les coups qui font
     le plus de pleins (prise du coin par puissance comprise). Seul un jan à qui il manque deux
     dames au plus peut être rempli. */
  int pleinsAvant[NB_JANS], nAvant = 0, aRemplir[NB_JANS], nRemplir = 0;
  for (int jan = 0; jan < NB_JANS; jan++) {
    if (isPlein(m0, jan)) { pleinsAvant[nAvant++] = jan; continue; }
    int manque = 0;
    for (int p = JAN_LO[jan]; p < JAN_LO[jan] + 6; p++) if (m0[p] < 2) manque += 2 - m0[p];
    if (manque <= 2) aRemplir[nRemplir++] = jan;
  }
  if (nRemplir) {
    int best = 0;
    for (int i = 0; i < res.n; i++) best = std::max(best, compterPleins(res.c[i].final, aRemplir, nRemplir));
    if (best) filtrer(res, [&](const Coup& mv) { return compterPleins(mv.final, aRemplir, nRemplir) == best; });
  }
  /* Sortir toutes ses dames, quand on le peut, se marque au jet : le coup doit le faire. */
  {
    bool sortie = false;
    for (int i = 0; i < res.n; i++) if (res.c[i].off == 15) { sortie = true; break; }
    if (sortie) filtrer(res, [](const Coup& mv) { return mv.off == 15; });
  }
  /* On doit conserver ses pleins quand on le peut. */
  if (nAvant) {
    int bestC = 0;
    for (int i = 0; i < res.n; i++) bestC = std::max(bestC, compterPleins(res.c[i].final, pleinsAvant, nAvant));
    if (bestC) filtrer(res, [&](const Coup& mv) { return compterPleins(mv.final, pleinsAvant, nAvant) == bestC; });
  }
  /* (option) La pile de misère qui compte se marque au jet : le coup doit la faire. */
  if (st.opts.pile && pileFaite(m0, res)) filtrer(res, [](const Coup& mv) { return mv.final[COIN] == 15; });
}

int dedupeMoves(const Coups& moves, int* idx) {
  int n = 0;
  uint64_t cles[MAX_COUPS];
  for (int i = 0; i < moves.n; i++) {
    const Coup& mv = moves.c[i];
    uint64_t w[4] = {0, 0, 0, 0};
    std::memcpy(w, mv.final, 26);
    const uint64_t cle = (w[0] * 0x9E3779B97F4A7C15ull) ^ (w[1] * 0xC2B2AE3D27D4EB4Full) ^ (w[2] * 0x165667B19E3779F9ull) ^ w[3];
    bool vu = false;
    for (int j = 0; j < n; j++) {
      if (cles[j] == cle && std::memcmp(moves.c[idx[j]].final, mv.final, 26) == 0) { vu = true; break; }
    }
    if (!vu) { cles[n] = cle; idx[n++] = i; }
  }
  return n;
}

/* ---------- Pleins : manières de remplir chaque jan avec les dés d1,d2 ----------
   Une manière : les dames qui viennent garnir les flèches manquantes, chacune par un dé ou tout
   d'une. moves : coups légaux (vérification exacte) ; si nullptr, vérification approchée. */
struct Trajet { int from, to, nd, de[2]; };
struct Candidat { int n; Trajet t[2]; };

static bool stepIs(const Pas& s, const Trajet& t) { return s.from == t.from && s.to == t.to && s.die == t.de[0]; }
static bool realizes(const Coup& S, const Candidat& T) {
  if (T.n == 2) {
    return S.nSteps == 2 && T.t[0].nd == 1 && T.t[1].nd == 1
      && ((stepIs(S.steps[0], T.t[0]) && stepIs(S.steps[1], T.t[1])) || (stepIs(S.steps[0], T.t[1]) && stepIs(S.steps[1], T.t[0])));
  }
  const Trajet& t = T.t[0];
  if (t.nd == 1) {
    for (int i = 0; i < S.nSteps; i++) if (stepIs(S.steps[i], t)) return true;
    return false;
  }
  return S.nSteps == 2 && S.steps[0].from == t.from && S.steps[0].to == S.steps[1].from && S.steps[1].to == t.to;
}
/* Les dames qui remplissent existent et ne dégarnissent ni le jan ni le coin. */
static bool sourcesOk(const int8_t* m, int jan, const Candidat& T) {
  for (int i = 0; i < T.n; i++) {
    const int p = T.t[i].from;
    if (i == 1 && T.t[0].from == p) continue;
    int k = 0;
    for (int j = 0; j < T.n; j++) if (T.t[j].from == p) k++;
    if (m[p] < k) return false;
    if (dansJan(p, jan) && m[p] - k < 2) return false;
    if (p == COIN && m[COIN] - k == 1) return false;
  }
  return true;
}
static bool pathsOk(const Bloque& blocked, const Candidat& T) {
  for (int i = 0; i < T.n; i++) {
    const Trajet& t = T.t[i];
    if (blocked(t.to)) return false;
    if (t.nd == 2) {
      /* repos : on peut passer par un jan adverse fermé ou le coin adverse vide */
      if (blocked.held(t.from + t.de[0]) && blocked.held(t.from + t.de[1])) return false;
    }
  }
  return true;
}

int pleinWays(const Etat& st, int me, int d1, int d2, const Coups* moves, PleinWay* out) {
  const int8_t* m = st.b[me];
  const bool dbl = d1 == d2;
  const Bloque blocked(st, me);
  int nRes = 0;
  for (int jan = 0; jan < NB_JANS; jan++) {
    const int lo = JAN_LO[jan];
    if (isPlein(m, jan)) continue;
    int need[12], nNeed = 0;
    for (int q = lo; q < lo + 6; q++) for (int k = m[q]; k < 2; k++) need[nNeed++] = q;
    if (nNeed > 2) continue;
    Candidat cands[3];
    int nc = 0;
    if (nNeed == 1) {
      const int q = need[0];
      cands[nc++] = Candidat{1, {Trajet{q - d1, q, 1, {d1, 0}}, {}}};
      if (!dbl) cands[nc++] = Candidat{1, {Trajet{q - d2, q, 1, {d2, 0}}, {}}};
      cands[nc++] = Candidat{1, {Trajet{q - d1 - d2, q, 2, {d1, d2}}, {}}};
    } else {
      const int q = need[0], r = need[1];
      cands[nc++] = Candidat{2, {Trajet{q - d1, q, 1, {d1, 0}}, Trajet{r - d2, r, 1, {d2, 0}}}};
      if (!dbl && q != r) cands[nc++] = Candidat{2, {Trajet{q - d2, q, 1, {d2, 0}}, Trajet{r - d1, r, 1, {d1, 0}}}};
    }
    int n = 0;
    for (int c = 0; c < nc; c++) {
      const Candidat& T = cands[c];
      bool horsTablier = false;
      for (int i = 0; i < T.n; i++) if (T.t[i].from < 1) horsTablier = true;
      if (horsTablier || !sourcesOk(m, jan, T)) continue;
      bool ok;
      if (moves) {
        ok = false;
        for (int i = 0; i < moves->n; i++) {
          const Coup& mv = moves->c[i];
          if (!mv.puissance && isPlein(mv.final, jan) && realizes(mv, T)) { ok = true; break; }
        }
      } else {
        ok = pathsOk(blocked, T);
      }
      if (ok) n++;
    }
    /* prise du coin par puissance (offerte seulement si la prise naturelle est impossible) */
    if (moves) {
      for (int i = 0; i < moves->n; i++) {
        if (moves->c[i].puissance && isPlein(moves->c[i].final, jan)) { n++; break; }
      }
    }
    if (n) out[nRes++] = PleinWay{static_cast<int8_t>(jan), static_cast<int8_t>(n)};
  }
  return nRes;
}

/* Vérification rapide (approximative) : un dé est-il jouable ? */
bool canPlayDie(const Etat& st, int me, int d) {
  const int8_t* m = st.b[me];
  const Bloque blocked(st, me);
  const Drapeaux flags{true, true, false};
  for (int from = 1; from <= 24; from++) {
    if (m[from] == 0) continue;
    if (from == COIN && m[COIN] < 3) continue;
    const int to = stepDest(m, st.off[me], blocked, from, d, flags);
    if (to && !(to == COIN && m[COIN] < 2)) return true;
  }
  return false;
}

/* Vérification rapide (approximative) : le dé d se joue-t-il sans rompre le plein du jan ? */
bool canPlayDieKeeping(const Etat& st, int me, int d, int jan) {
  const int8_t* m = st.b[me];
  const Bloque blocked(st, me);
  const Drapeaux flags{true, true, false};
  for (int from = 1; from <= 24; from++) {
    if (m[from] == 0 || (dansJan(from, jan) && m[from] < 3)) continue;
    if (from == COIN && m[COIN] < 3) continue;
    const int to = stepDest(m, st.off[me], blocked, from, d, flags);
    if (to && !(to == COIN && m[COIN] < 2)) return true;
  }
  return false;
}

/* Les deux dés sortent-ils les dernières dames ? */
bool canSortir(const Etat& st, int me, int d1, int d2) {
  const int8_t* m = st.b[me];
  const int off = st.off[me];
  if (off < 13 || !allInLast(m, off)) return false;
  Coups moves;
  genMoves(st, me, d1, d2, moves);
  for (int i = 0; i < moves.n; i++) if (moves.c[i].off == 15) return true;
  return false;
}

static Evenement& nouvelEvenement(Evenements& ev, int kind, int who, int by, int pts) {
  Evenement& e = ev.e[ev.n++];
  e = Evenement{};
  e.kind = static_cast<int8_t>(kind);
  e.who = static_cast<int8_t>(who);
  e.by = static_cast<int8_t>(by);
  e.pts = static_cast<int16_t>(pts);
  return e;
}

/* Jans optionnels marqués au jet. */
static void optionEvents(const Etat& st, int me, int d1, int d2, const Coups* moves, Evenements& ev) {
  const Options& o = st.opts;
  const int8_t* m = st.b[me];
  const int8_t* th = st.b[1 - me];
  auto thAt = [th](int t) { return th[25 - t]; };
  const bool dbl = d1 == d2;
  const int opp = 1 - me;
  /* Jan de rencontre : au tout premier jet du second joueur de la partie, le même jet que
     le premier joueur lui vaut 4 points (6 par doublet). */
  if (o.rencontre && st.nPremiersJets == 1 && st.premiersJets[0].by != me) {
    const int a = st.premiersJets[0].d1, b = st.premiersJets[0].d2;
    if ((a == d1 && b == d2) || (a == d2 && b == d1)) nouvelEvenement(ev, RENCONTRE, me, me, dbl ? 6 : 4);
  }
  /* Pile de misère : la faire (si elle compte), ou la conserver faute de pouvoir jouer. */
  if (o.pile && st.off[me] == 0) {
    if (m[COIN] == 15) {
      const bool bloque = moves ? moves->n == 0 : !canPlayDie(st, me, d1) && !canPlayDie(st, me, d2);
      if (bloque) nouvelEvenement(ev, PILE_CONSERVE, me, me, dbl ? 6 : 4);
    } else if (presDeLaPile(m, 0)) {
      /* coups exacts, même pour l'IA : la situation est rare */
      bool faite;
      if (moves) {
        faite = pileFaite(m, *moves);
      } else {
        Coups exacts;
        genMoves(st, me, d1, d2, exacts);
        faite = pileFaite(m, exacts);
      }
      if (faite) nouvelEvenement(ev, PILE, me, me, dbl ? 6 : 4);
    }
  }
  /* Margot la fendue : une dame pourrait venir sur une flèche vide entre deux dames seules
     de l'adversaire. L'adversaire marque 2 points (4 par doublet) par manière, seulement à vrai. */
  if (o.margot) {
    auto passable = [&](int i) { return thAt(i) <= 1; };
    const int pts = dbl ? 4 : 2;
    const int dies[2] = {d1, d2};
    for (int t = 2; t <= 23; t++) {
      if (t == COIN || t == ADV_COIN || m[t] || thAt(t) || thAt(t - 1) != 1 || thAt(t + 1) != 1) continue;
      for (int k = 0; k < (dbl ? 1 : 2); k++) {
        const int d = dies[k], p = t - d;
        if (p >= 1 && m[p] > 0) {
          Evenement& e = nouvelEvenement(ev, MARGOT, opp, me, pts);
          e.t = static_cast<int8_t>(t); e.d = static_cast<int8_t>(d); e.from = static_cast<int8_t>(p);
        }
      }
      const int p = t - d1 - d2;
      if (p >= 1 && m[p] > 0) {
        const int via = passable(p + d1) ? p + d1 : (!dbl && passable(p + d2)) ? p + d2 : 0;
        if (via) {
          Evenement& e = nouvelEvenement(ev, MARGOT, opp, me, pts);
          e.t = static_cast<int8_t>(t); e.tout = true; e.d1 = static_cast<int8_t>(d1); e.d2 = static_cast<int8_t>(d2);
          e.from = static_cast<int8_t>(p); e.via = static_cast<int8_t>(via);
        }
      }
    }
  }
}

/* Événements marqués au moment du jet de dés (avant de jouer).
   moves : coups légaux (pour le jan qui ne peut) ; si nullptr, approximation rapide. */
void rollEvents(const Etat& st, int me, int d1, int d2, const Coups* moves, Evenements& ev) {
  ev.n = 0;
  const int8_t* m = st.b[me];
  const int8_t* th = st.b[1 - me];
  auto thAt = [th](int t) { return th[25 - t]; };
  const bool dbl = d1 == d2;
  const int opp = 1 - me;
  /* Les deux premières dames du coin peuvent battre une dame, mais pas le coin adverse. */
  auto canLeave = [m](int p) { return p != COIN || m[COIN] >= 3; };
  /* Case de repos d'un battage tout d'une : à vrai si elle n'est pas tenue par l'adversaire. */
  auto passable = [&](int i) { return thAt(i) <= 1; };
  const int dies[2] = {d1, d2};

  /* Battre une dame découverte : 4 points (6 par doublet) dans la table du petit jan,
     2 (4) dans celle du grand jan. À faux, l'adversaire marque autant. */
  for (int t = 1; t <= 24; t++) {
    if (t == ADV_COIN || thAt(t) != 1) continue;
    const int pts = t <= 6 || t >= 19 ? (dbl ? 6 : 4) : (dbl ? 4 : 2);
    for (int k = 0; k < (dbl ? 1 : 2); k++) {
      const int d = dies[k], p = t - d;
      if (p >= 1 && m[p] > 0) {
        Evenement& e = nouvelEvenement(ev, BATTRE, me, me, pts);
        e.t = static_cast<int8_t>(t); e.d = static_cast<int8_t>(d); e.from = static_cast<int8_t>(p);
      }
    }
    const int p = t - d1 - d2;
    if (p >= 1 && m[p] > 0) {
      const int via = passable(p + d1) ? p + d1 : (!dbl && passable(p + d2)) ? p + d2 : 0;
      Evenement& e = via ? nouvelEvenement(ev, BATTRE, me, me, pts) : nouvelEvenement(ev, FAUX, opp, me, pts);
      e.t = static_cast<int8_t>(t); e.d1 = static_cast<int8_t>(d1); e.d2 = static_cast<int8_t>(d2); e.from = static_cast<int8_t>(p);
      if (via) { e.tout = true; e.via = static_cast<int8_t>(via); }
    }
  }
  /* Battre le coin adverse : il faut avoir son propre coin, et les deux premières
     dames du coin ne peuvent y servir. */
  if (thAt(ADV_COIN) == 0 && m[COIN] >= 2) {
    const int a = 13 - d1, b = 13 - d2;
    const bool ok = dbl ? (a == COIN ? m[COIN] >= 4 : m[a] >= 2)
                        : (m[a] > 0 && m[b] > 0 && canLeave(a) && canLeave(b));
    if (ok) {
      Evenement& e = nouvelEvenement(ev, COIN_BATTU, me, me, dbl ? 6 : 4);
      e.a = static_cast<int8_t>(a); e.b = static_cast<int8_t>(b);
    }
  }
  /* Jan de deux tables / contre-jan */
  if (m[TALON] == 13 && m[COIN] == 0 && st.off[me] == 0) {
    int pos[2], nPos = 0;
    for (int p = 2; p <= 24 && nPos <= 2; p++) for (int k = 0; k < m[p] && nPos <= 2; k++) { if (nPos < 2) pos[nPos] = p; nPos++; }
    if (nPos == 2) {
      const int a = pos[0], b = pos[1];
      /* [dame allant à son coin, dame allant au coin adverse, dé de la première, dé de la seconde] */
      const int essais[4][4] = {{a, b, d1, d2}, {b, a, d1, d2}, {a, b, d2, d1}, {b, a, d2, d1}};
      for (const auto& h : essais) {
        if (h[0] + h[2] == COIN && h[1] + h[3] == ADV_COIN) {
          Evenement& e = thAt(ADV_COIN) == 0 ? nouvelEvenement(ev, DEUXTABLES, me, me, dbl ? 6 : 4)
                                             : nouvelEvenement(ev, CONTRE_DEUXTABLES, opp, me, dbl ? 6 : 4);
          e.a = static_cast<int8_t>(h[0]); e.b = static_cast<int8_t>(h[1]);
          break;
        }
      }
    }
  }
  /* Jan de mézéas / contre-jan */
  if (m[TALON] == 13 && m[COIN] == 2 && (d1 == 1 || d2 == 1)) {
    const int pts = dbl ? 6 : 4;
    if (thAt(ADV_COIN) == 0) nouvelEvenement(ev, MEZEAS, me, me, pts);
    else nouvelEvenement(ev, CONTRE_MEZEAS, opp, me, pts);
  }
  /* Jan de six tables : au troisième jet de la relevée, quatre dames abattues chacune sur
     une flèche différente des six premières (2 à 7), les onze autres au talon, et le jet
     permet d'abattre une dame sur chacune des deux flèches restantes. */
  if (st.nLances[me] == 4 && !dbl && m[TALON] == 11) {
    bool six = true;
    for (int t = 2; t <= 7 && six; t++) {
      six = t == TALON + d1 || t == TALON + d2 ? m[t] == 0 && thAt(t) == 0 : m[t] == 1;
    }
    if (six) nouvelEvenement(ev, SIX, me, me, 4);
  }
  /* Pleins : une fois par manière de remplir */
  PleinWay ways[NB_JANS];
  const int nWays = pleinWays(st, me, d1, d2, moves, ways);
  for (int i = 0; i < nWays; i++) {
    Evenement& e = nouvelEvenement(ev, PLEIN, me, me, ways[i].n * (dbl ? 6 : 4));
    e.jan = ways[i].jan; e.n = ways[i].n;
  }
  /* Pleins conservés : le coup peut se jouer sans les rompre (ou ne peut pas se jouer) */
  for (int jan = 0; jan < NB_JANS; jan++) {
    if (!isPlein(m, jan)) continue;
    bool ok;
    if (moves) {
      ok = moves->n == 0;
      for (int i = 0; i < moves->n && !ok; i++) if (isPlein(moves->c[i].final, jan)) ok = true;
    } else {
      ok = true;
      for (int k = 0; k < (dbl ? 1 : 2) && ok; k++) {
        const int d = dies[k];
        ok = !canPlayDie(st, me, d) || canPlayDieKeeping(st, me, d, jan);
      }
    }
    if (ok) {
      Evenement& e = nouvelEvenement(ev, CONSERVE, me, me, dbl ? 6 : 4);
      e.jan = static_cast<int8_t>(jan);
    }
  }
  optionEvents(st, me, d1, d2, moves, ev);
  /* Sortie de toutes ses dames */
  bool sortie;
  if (moves) {
    sortie = false;
    for (int i = 0; i < moves->n; i++) if (moves->c[i].off == 15) { sortie = true; break; }
  } else {
    sortie = canSortir(st, me, d1, d2);
  }
  if (sortie) { nouvelEvenement(ev, SORTIE, me, me, dbl ? 6 : 4); return; }
  /* Jan qui ne peut (pas quand la dernière dame sort) : 2 points par dé non joué. */
  int maxLen;
  if (moves) {
    maxLen = 0;
    for (int i = 0; i < moves->n; i++) if (moves->c[i].nSteps > maxLen) maxLen = moves->c[i].nSteps;
  } else {
    maxLen = (canPlayDie(st, me, d1) ? 1 : 0) + (canPlayDie(st, me, d2) ? 1 : 0);
  }
  const int unplayed = 2 - maxLen;
  if (unplayed > 0) {
    Evenement& e = nouvelEvenement(ev, NEPEUT, opp, me, unplayed * 2);
    e.n = static_cast<int8_t>(unplayed);
  }
}

/* Mémorise les dés des trois premiers jets de la relevée (jan de six tables). */
void noteLance(Etat& st, int me, int d1, int d2) {
  if (st.nLances[me] < 6) {
    st.lances[me][st.nLances[me]++] = static_cast<int8_t>(d1);
    st.lances[me][st.nLances[me]++] = static_cast<int8_t>(d2);
  }
  if (st.nPremiersJets < 2) {
    st.premiersJets[st.nPremiersJets++] = PremierJet{static_cast<int8_t>(me), static_cast<int8_t>(d1), static_cast<int8_t>(d2)};
  }
}

/* Applique un coup (simulation, sans les points) et renvoie un nouvel état. */
Etat applyMoveSim(const Etat& st, int me, const Coup& mv) {
  Etat s = st;
  std::memcpy(s.b[me], mv.final, 25);
  s.off[me] = mv.off;
  return s;
}

int netEvents(const Evenements& ev, int me) {
  int s = 0;
  for (int i = 0; i < ev.n; i++) s += ev.e[i].who == me ? ev.e[i].pts : -ev.e[i].pts;
  return s;
}

/* Marque des points pour who ; gère les trous et la bredouille.
   Un trou efface les points de l'adversaire : le décompte du trou suivant repart en bredouille. */
void addPoints(Etat& st, int who, int pts) {
  const int opp = 1 - who;
  if (pts <= 0) return;
  if (st.points[who] == 0) st.bredouille[who] = true;
  st.bredouille[opp] = false;
  st.points[who] += pts;
  while (st.points[who] >= 12) {
    st.points[who] -= 12;
    const bool br = st.bredouille[who];
    const int avant = st.trous[who];
    st.trous[who] += br ? 2 : 1;
    noteTrou(st, who, avant);
    st.trouPending[who]++;
    pavillon(st);
    st.points[opp] = 0;
    st.bredouille[who] = true;
  }
}

/* who vient de marquer des trous : ses trous sont d'affilée s'il n'en avait aucun, et
   l'adversaire, interrompu, ne peut plus avoir les siens d'affilée (partie à écrire). */
void noteTrou(Etat& st, int who, int avant) {
  if (avant == 0) st.affilee[who] = true;
  st.affilee[1 - who] = false;
}

/* Pavillon (voir js/rules.js) : tient st.premierTrou à jour ; renvoie le joueur qui a pris le
   pavillon, ou -1 s'il est encore au milieu. */
int pavillon(Etat& st) {
  const bool a = st.trous[WHITE] > 0, b = st.trous[BLACK] > 0;
  int p = st.premierTrou;
  if (p >= 0 && !(st.trous[p] > 0)) p = -1;
  if (p < 0 && (a || b)) p = a && b ? (st.trous[WHITE] >= st.trous[BLACK] ? WHITE : BLACK) : (a ? WHITE : BLACK);
  st.premierTrou = p;
  return a && b ? 1 - p : -1;
}

void applyEvents(Etat& st, const Evenements& ev, int who, bool pour) {
  for (int i = 0; i < ev.n; i++) {
    const Evenement& e = ev.e[i];
    if ((e.who == who) == pour) addPoints(st, e.who, e.pts);
  }
}

/* Partie en douze trous finie ; un marqué de partie à écrire ne finit que quand un joueur s'en va. */
bool gameOver(const Etat& st) {
  return !st.ecrire && (st.trous[0] >= TROUS_PARTIE || st.trous[1] >= TROUS_PARTIE);
}

}  // namespace tt
