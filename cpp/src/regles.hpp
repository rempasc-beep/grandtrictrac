#pragma once
/* ============================================================
   Moteur de règles du grand trictrac : portage de js/rules.js, mêmes noms de fonctions et mêmes
   résultats (coups dans le même ordre, mêmes événements). Toute modification de js/rules.js
   doit être reportée ici (tests : cpp/tests/tests.cpp).
   Convention : chaque joueur possède un tableau b[c][1..24] exprimé dans SA propre numérotation
   (1 = talon, 12 = coin de repos, 13 = coin adverse, 19..24 = jan de retour = petit jan adverse).
   La flèche t du joueur c correspond à la flèche 25-t de l'adversaire.
   Les jans sont désignés par leur indice dans JANS : 0 petit (1..6), 1 grand (7..12), 2 retour (19..24).
   ============================================================ */
#include <cstdint>
#include <cstring>
#if defined(_MSC_VER)
#include <intrin.h>
#endif

namespace tt {

/* Indice du bit le plus bas (x non nul). */
inline int bitBas(uint32_t x) {
#if defined(_MSC_VER)
  unsigned long i;
  _BitScanForward(&i, x);
  return static_cast<int>(i);
#else
  return __builtin_ctz(x);
#endif
}

constexpr int WHITE = 0, BLACK = 1;
constexpr int TALON = 1, COIN = 12, ADV_COIN = 13, OFF = 25;
constexpr int TROUS_PARTIE = 12;
constexpr int NB_JANS = 3;
constexpr int JAN_LO[NB_JANS] = {1, 7, 19};
extern const char* const JAN_NOM[NB_JANS];   // "petit", "grand", "retour"

/* Indice du jan qui commence en lo (1, 7 ou 19). */
inline int janDeLo(int lo) { return lo == 1 ? 0 : lo == 7 ? 1 : 2; }

/* Les 21 jets, avec leur probabilité (ROLLS de js/ai.js, IA2_JETS de js/ia2.js). */
struct Jet { int a, b; double p; };
extern const Jet JETS[21];

/* Jans optionnels (non joués par défaut) : jan de rencontre, pile de misère, Margot la fendue. */
struct Options { bool rencontre, pile, margot; };

struct PremierJet { int8_t by, d1, d2; };

/* État de la partie (newState de js/rules.js, sans enfilade qui ne sert qu'à l'interface). */
struct Etat {
  Options opts;
  int8_t b[2][25];
  int8_t off[2];
  int points[2];
  int trous[2];
  bool bredouille[2];
  int8_t lances[2][8];     // dés des trois premiers jets de la relevée (jan de six tables)
  int8_t nLances[2];
  int trouPending[2];
  int premierTrou;         // joueur qui a marqué le premier trou de la partie, -1 : personne
  bool ecrire;
  bool affilee[2];
  int releve;
  PremierJet premiersJets[2];   // dés des deux premiers jets de la partie (jan de rencontre)
  int8_t nPremiersJets;
};

Etat newState(const Options& opts = Options{});
void resetRelevee(Etat& st);
bool allInLast(const int8_t* m, int off);
bool isPlein(const int8_t* m, int jan);
bool canStillFill(const int8_t* m, int lo);

/* Flèches (numérotation de me) où me ne peut pas poser de dame : celles que tient
   l'adversaire, et ses jans tant qu'il peut encore les remplir (blockedFn). */
struct Bloque {
  const int8_t* th;
  bool grand, petit;
  Bloque(const Etat& st, int me) : th(st.b[1 - me]), grand(canStillFill(th, 7)), petit(canStillFill(th, 1)) {}
  bool held(int t) const { return th[25 - t] > 0; }
  bool operator()(int t) const { return held(t) || (grand && t >= 13 && t <= 18) || (petit && t >= 19); }
};

/* Un coup : un ou deux pas, les dames finales, les dames sorties.
   final et off se suivent : dedupeMoves compare ces 26 octets. */
struct Pas { int8_t from, to, die; bool transit; };
struct Coup {
  int8_t final[25];
  int8_t off;
  int8_t nSteps;
  bool puissance;
  Pas steps[2];
};
/* Au plus 2 ordres × 15 flèches de départ × 15 flèches pour le second dé, plus la puissance. */
constexpr int MAX_COUPS = 512;
struct Coups {
  int n;
  Coup c[MAX_COUPS];
};

/* Tous les coups légaux pour le joueur me avec les dés d1, d2 (genMoves de js/rules.js). */
void genMoves(const Etat& st, int me, int d1, int d2, Coups& out);
/* Indices (dans moves) des coups aux dames finales distinctes, le premier de chaque ; renvoie leur nombre. */
int dedupeMoves(const Coups& moves, int* idx);

/* Événements marqués au jet. */
enum Genre : int8_t {
  BATTRE, FAUX, COIN_BATTU, DEUXTABLES, CONTRE_DEUXTABLES, MEZEAS, CONTRE_MEZEAS, SIX, PLEIN,
  CONSERVE, RENCONTRE, PILE, PILE_CONSERVE, MARGOT, SORTIE, NEPEUT, NB_GENRES
};
extern const char* const GENRE_NOM[NB_GENRES];   // kind de js/rules.js
struct Evenement {
  int8_t kind, who, by;
  bool tout;                         // battage ou Margot tout d'une
  int16_t pts;
  int8_t t, d, from, via, d1, d2;    // battages, à faux, Margot
  int8_t jan, n;                     // pleins (jan, manières), jan qui ne peut (dés non joués)
  int8_t a, b;                       // coin battu : from = [a, b] ; deux tables : paths = [[a, 12], [b, 13]]
};
constexpr int MAX_EV = 192;
struct Evenements {
  int n;
  Evenement e[MAX_EV];
};

/* moves : coups légaux, ou nullptr pour l'approximation rapide (null en JavaScript ; un tableau
   vide n'est pas null). */
void rollEvents(const Etat& st, int me, int d1, int d2, const Coups* moves, Evenements& ev);
struct PleinWay { int8_t jan, n; };
int pleinWays(const Etat& st, int me, int d1, int d2, const Coups* moves, PleinWay* out);
bool canPlayDie(const Etat& st, int me, int d);
bool canPlayDieKeeping(const Etat& st, int me, int d, int jan);
bool canSortir(const Etat& st, int me, int d1, int d2);
bool pileFaite(const int8_t* m0, const Coups& moves);
void noteLance(Etat& st, int me, int d1, int d2);
Etat applyMoveSim(const Etat& st, int me, const Coup& mv);
int netEvents(const Evenements& ev, int me);
void addPoints(Etat& st, int who, int pts);
void noteTrou(Etat& st, int who, int avant);
int pavillon(Etat& st);
/* Marque les événements de ev dont le bénéficiaire est who (pour = true : ev.filter(e => e.who === who))
   ou n'est pas who (pour = false : ev.filter(e => e.who !== who)), dans l'ordre. */
void applyEvents(Etat& st, const Evenements& ev, int who, bool pour);
bool gameOver(const Etat& st);

}  // namespace tt
