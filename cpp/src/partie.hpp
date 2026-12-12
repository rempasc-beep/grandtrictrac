#pragma once
/* Parties sans interface entre IA, comme tools/match.js : joueurs, déroulement d'une partie,
   résumé d'un match dans le format de tools/match.js. */
#include <string>
#include <vector>

#include "hasard.hpp"
#include "ia2.hpp"
#include "regles.hpp"

namespace tt {

/* Un joueur, d'après son nom dans tools/match.js : « ancienne:0 », « ancienne:1 », « ancienne:2 »
   (niveaux de js/ai.js), « ancienne:2+tenir » (l'ancienne IA avec la décision de tenir de la
   nouvelle), « nouvelle », ou « nouvelle:POIDS_PLEINS=0.5,C_CASE=3 » (constantes de IA2_K changées). */
struct Joueur {
  std::string nom;
  bool nouvelle = false;
  Ia2K K;              // nouvelle : ses constantes ; ancienne+tenir : IA2_K par défaut
  int niveau = 1;      // ancienne : niveau de js/ai.js
  bool tenir = false;  // ancienne : décision de tenir de la nouvelle IA
};
/* Lève std::invalid_argument si le nom n'est pas compris (constante inconnue, nombre illisible). */
Joueur joueurDepuisNom(const std::string& nom);

/* Temps et décisions d'un joueur pendant un match (comme tools/match.js). */
struct TempsJoueur {
  double ms = 0;
  long n = 0;
  double trouMs = 0;
  long trouN = 0;
  long aller = 0;
  void ajouter(const TempsJoueur& o) { ms += o.ms; n += o.n; trouMs += o.trouMs; trouN += o.trouN; aller += o.aller; }
};

/* Une partie (partie() de tools/match.js) : joueurs[c] joue la couleur c, hasard donne les dés (et
   le bruit du niveau facile). Remplit trous[Blanc, Vert] ; temps[c] reçoit les temps de joueurs[c]. */
void jouerPartie(const Joueur* joueurs[2], Aleatoire& hasard, TempsJoueur* temps[2], int trous[2]);

/* Résultat d'un match de A contre B, et ses lignes dans le format de tools/match.js. */
struct ResultatMatch {
  std::string A, B;
  int parties = 0;
  long gagneA = 0, trousA = 0, trousB = 0;
  double ecart2 = 0;
  TempsJoueur tA, tB;
  void ajouterPartie(int a, int b) {
    parties++;
    trousA += a; trousB += b; ecart2 += static_cast<double>(a - b) * (a - b);
    if (a > b) gagneA++;
  }
  std::string ligneGagne() const;
  std::string ligneEcart() const;
  std::string ligneTemps() const;
  /* avecMs = false : sans le temps par décision (pour comparer à une référence). */
  std::string ligneTenir(bool avecMs = true) const;
};

/* Number.prototype.toFixed de JavaScript (arrondi de la valeur exacte, vers le haut en cas d'égalité). */
std::string toFixed(double x, int chiffres);

/* Match comme tools/match.js : un seul hasard (mulberry32 de graine), parties l'une après l'autre,
   A jouant Blanc aux parties paires. Mêmes résultats que node tools/match.js. */
ResultatMatch matchCommeJs(int parties, const std::string& A, const std::string& B, double graine);

}  // namespace tt
