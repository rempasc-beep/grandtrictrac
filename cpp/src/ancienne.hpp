#pragma once
/* Ancienne IA : portage de js/ai.js (mêmes noms, mêmes résultats). Toute modification de js/ai.js
   doit être reportée ici. */
#include "hasard.hpp"
#include "regles.hpp"

namespace tt {

double expRollNet(const Etat& st, int me);
double janProgress(const int8_t* m, const int8_t* th, int lo, bool closed);
double sortieAvance(const int8_t* m, int off);
double staticEval(const Etat& st, int me);
double plyValue(const Etat& pos, int who);
double twoPly(const Etat& after, int me);
/* Choix du coup ; renvoie son indice dans moves. level : 0 facile (avec le hasard alea, qui
   remplace Math.random), 1 normal, 2 fort. */
int aiChooseMove(const Etat& st, int me, int d1, int d2, const Coups& moves, int level, Aleatoire* alea = nullptr);
/* Après un trou : true pour s'en aller, false pour tenir. */
bool aiTrouDecision(const Etat& st, int me, bool meToMove);
bool aiTrouDecisionEcrire(const Etat& st, int me, bool meToMove, int refaits);

}  // namespace tt
