#pragma once
/* Nouvelle IA : portage de js/ia2.js (mêmes noms, mêmes résultats). Toute modification de
   js/ia2.js doit être reportée ici, constantes de IA2_K comprises (le test « constantes » de
   cpp/tests/tests.cpp compare Ia2K à IA2_K). */
#include <string>

#include "hasard.hpp"
#include "regles.hpp"

namespace tt {

/* Valeur de vérité d'un nombre en JavaScript (0 et NaN sont faux). */
inline bool jsVrai(double x) { return !(x == 0 || x != x); }

/* Les constantes de IA2_K (voir leur rôle dans js/ia2.js), avec les mêmes valeurs par défaut.
   Toutes sont des nombres à virgule, comme en JavaScript ; N_SURVIE doit être entier. */
struct Ia2K {
  double VALEUR_TROU = 12;
  double PART_AVANT_TROU = 1;
  double COURBURE = 2;
  double BONUS_BREDOUILLE_PREMIER = 1;
  double BONUS_BREDOUILLE_SECOND = 2.5;
  double BONUS_DEBREDOUILLE = 1.5;
  double POIDS_PLEINS = 3;
  double N_SURVIE = 3;
  double VALEUR_RANG_1 = 1;
  double VALEUR_RANG_2 = 0.25;
  double C_CASE = 2;
  double C_DEMI = 0.5;
  double C_CASE_FAITE = 3;
  double C_DEMI_FAITE = 0.75;
  double C_JAN_PERDU = -1;
  double BONUS_COIN = 4;
  double BONUS_COIN_PROCHAIN = 2.5;
  double H_TENIR = 60;
  double M_TENIR = 20;
  double V_DEPART = 1.3;
  double SEUIL_TENIR = 0;
  double DECISION_TENIR = 1;
  double GRAINE_TENIR = 1;
  double POINTS_PAR_PLACE = 4;
  double DECISION_MARQUE = 1;
  double PRIX_MARQUE = 10;
  double PRUDENCE_SIMPLE = 0.1;
  double PRUDENCE_PETITE = 0.3;
  double PRUDENCE_GRANDE = 0.4;
};
/* Table des constantes par nom (pour « nouvelle:POIDS_PLEINS=2 »). */
struct ChampIa2K { const char* nom; double Ia2K::*champ; };
extern const ChampIa2K CHAMPS_IA2K[];
extern const int NB_CHAMPS_IA2K;
/* Change la constante nom ; false si elle n'existe pas. */
bool changerIa2K(Ia2K& K, const std::string& nom, double valeur);

double ia2ValeurPoints(double p, const Ia2K& K);
struct Importance { double valeur; int trous, reste; };
Importance pointImportance(int avant, int gagnes, bool bredouille, bool tient, const Ia2K& K);
/* Bilan d'un jet pour la marque (le jeteur tient toujours après un trou) ; d[0], d[1]. */
void ia2BilanJet(const int points[2], const bool bredouille[2], int jeteur, const int gains[2], const Ia2K& K, double d[2]);
double ia2ScoreJetsAdverses(const Etat& after, int me, const Ia2K& K);

/* Poids v1 des jans (objet { lo: v1 } de JavaScript) : present[jan] si la clé existe. */
struct PoidsJans { bool present[NB_JANS]; double v[NB_JANS]; };
PoidsJans ia2PoidsJans(const Etat& st, int me, const Ia2K& K);
double ia2ScoreCoup(const Etat& st, int me, const Coup& mv, const Ia2K& K, const PoidsJans& v1);
/* Choix du coup : indice dans moves du coup de meilleur score. */
int ia2ChooseMove(const Etat& st, int me, int d1, int d2, const Coups& moves, const Ia2K& K);

/* Survie d'un jan (n de nos jets), nouvelle table de mémoire à chaque appel. */
double ia2SurvieJan(const Etat& st, int me, int lo, int n);
double ia2ScorePleins(const Etat& st, int me, const PoidsJans& v1, const Ia2K& K, const int8_t* m0);
int ia2CaseFaite(const int8_t* m0, const int8_t* m1, int lo);
double ia2ValeurCases(const int8_t* m, int lo, const Ia2K& K);
double ia2DangerFleche(const int8_t* th, int t);
/* Politique rapide des simulations : indice dans moves (non vide) du coup choisi. */
int ia2PolitiqueRapide(const Etat& st, int me, const Coups& moves, const Ia2K& K);

/* Statistiques des simulations (ia2StatsVides) ; genres : 0 pleins, 1 nepeut, 2 autres. */
struct StatsTenir {
  double points[2][3];
  double trouAdvPremier, ouvGrand, ouvPetit, jets;
};
/* Une simulation jusqu'à la fin de la relevée (ia2Simuler) ; d0 : dés imposés du premier jet ou nullptr. */
double ia2Simuler(const Etat& st0, int me, int premier, const Ia2K& K, Mulberry32& hasard, const int* d0 = nullptr,
                  StatsTenir* stats = nullptr, double poids = 1);
double ia2ValeurDepart(const Ia2K& K, int n = 5000, double graine = 7);

/* Tenir ou s'en aller (ia2DecisionTrou). coup : indice dans moves, -1 s'il n'y en a pas.
   Kcoup (C++ seulement, pour les matchs) : constantes du choix du coup joué avant les simulations,
   si elles diffèrent de K, qui sert alors à la seule évaluation de tenir. */
struct DecisionTrou {
  bool tenir;
  double delta, vTenir;
  int coup;
  Etat apres;
  StatsTenir stats;
};
DecisionTrou ia2DecisionTrou(const Etat& st, int me, int d1, int d2, const Coups& moves, const Evenements& ev, const Ia2K& K,
                             const Ia2K* Kcoup = nullptr);

/* Partie à écrire, quand s'en aller nous fait gagner le marqué (voir js/ia2.js). */
bool ia2MarqueGagne(const Etat& st, int me);
double ia2ValeurMarque(const Etat& st, int me, int refaits, const Ia2K& K);
double ia2SimulerMarque(const Etat& st0, int me, int premier, int refaits, const Ia2K& K, Mulberry32& hasard, const int* d0 = nullptr);
struct DecisionMarque {
  bool tenir;
  double delta, vTenir, vAller, marge;
  int bred, coup;
};
DecisionMarque ia2DecisionMarque(const Etat& st, int me, int d1, int d2, const Coups& moves, const Evenements& ev, int refaits,
                                 const Ia2K& K, const Ia2K* Kcoup = nullptr);

}  // namespace tt
