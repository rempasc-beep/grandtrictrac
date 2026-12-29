/* Parties sans interface entre IA : portage de tools/match.js (voir partie.hpp). */
#include "partie.hpp"

#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <utility>
#include <vector>

#include "ancienne.hpp"
#include "ecrire.hpp"

namespace tt {

static double lireNombre(const std::string& texte, const std::string& contexte) {
  size_t fin = 0;
  double v;
  try {
    v = std::stod(texte, &fin);
  } catch (const std::exception&) {
    throw std::invalid_argument(contexte + " : nombre illisible « " + texte + " »");
  }
  if (fin != texte.size()) throw std::invalid_argument(contexte + " : nombre illisible « " + texte + " »");
  return v;
}

Joueur joueurDepuisNom(const std::string& nom) {
  Joueur j;
  j.nom = nom;
  const size_t dp = nom.find(':');
  const std::string tete = nom.substr(0, dp);
  const std::string reste = dp == std::string::npos ? "" : nom.substr(dp + 1);
  if (nom.rfind("nouvelle", 0) == 0) {
    j.nouvelle = true;
    static const std::string TENIR = "tenir.";
    std::vector<std::pair<std::string, double>> pourTenir;   // appliquées après les autres, à Ktenir seule
    size_t debut = 0;
    while (debut <= reste.size()) {
      const size_t v = reste.find(',', debut);
      const std::string kv = reste.substr(debut, v == std::string::npos ? std::string::npos : v - debut);
      if (!kv.empty()) {
        const size_t eg = kv.find('=');
        const std::string k = kv.substr(0, eg);
        const std::string val = eg == std::string::npos ? "" : kv.substr(eg + 1);
        if (k.rfind(TENIR, 0) == 0) pourTenir.emplace_back(k.substr(TENIR.size()), lireNombre(val, k));
        else if (!changerIa2K(j.K, k, lireNombre(val, k))) throw std::invalid_argument("constante inconnue : " + k);
      }
      if (v == std::string::npos) break;
      debut = v + 1;
    }
    j.Ktenir = j.K;
    for (const auto& [k, x] : pourTenir) {
      if (!changerIa2K(j.Ktenir, k, x)) throw std::invalid_argument("constante inconnue : " + TENIR + k);
    }
    j.kTenirSepare = !pourTenir.empty();
    return j;
  }
  if (tete != "ancienne" || reste.empty()) throw std::invalid_argument("joueur inconnu : " + nom);
  const size_t plus = reste.find('+');
  j.niveau = static_cast<int>(lireNombre(reste.substr(0, plus), "niveau"));
  j.tenir = nom.size() >= 6 && nom.compare(nom.size() - 6, 6, "+tenir") == 0;
  return j;
}

static int coupDuJoueur(const Joueur& j, const Etat& st, int me, int d1, int d2, const Coups& moves, Aleatoire& hasard) {
  if (j.nouvelle) return ia2ChooseMove(st, me, d1, d2, moves, j.K);
  return aiChooseMove(st, me, d1, d2, moves, j.niveau, &hasard);
}

/* true : s'en aller. */
static bool allerDuJoueur(const Joueur& j, const Etat& st, int me, int d1, int d2, const Coups& moves, const Evenements& ev,
                          Aleatoire* hasardAller) {
  if (j.probaAller >= 0) {
    if (!hasardAller) throw std::invalid_argument(j.nom + " : probaAller sans hasardAller");
    return (*hasardAller)() < j.probaAller;
  }
  if (j.nouvelle) {
    if (!jsVrai(j.K.DECISION_TENIR)) return aiTrouDecision(st, me, true);
    return j.kTenirSepare ? !ia2DecisionTrou(st, me, d1, d2, moves, ev, j.Ktenir, &j.K).tenir
                          : !ia2DecisionTrou(st, me, d1, d2, moves, ev, j.K).tenir;
  }
  return j.tenir ? !ia2DecisionTrou(st, me, d1, d2, moves, ev, Ia2K{}).tenir : aiTrouDecision(st, me, true);
}

/* Partie à écrire (aiChoixTrou de js/ui.js) ; true : s'en aller. */
static bool allerMarque(const Joueur& j, const Etat& st, int me, int d1, int d2, const Coups& moves, const Evenements& ev, int refaits) {
  if (!j.nouvelle) return aiTrouDecisionEcrire(st, me, true, refaits);
  if (!marqueFini(st.trous)) return allerDuJoueur(j, st, me, d1, d2, moves, ev, nullptr);
  if (!jsVrai(j.K.DECISION_MARQUE) || !ia2MarqueGagne(st, me)) return aiTrouDecisionEcrire(st, me, true, refaits);
  return !ia2DecisionMarque(st, me, d1, d2, moves, ev, refaits, j.Ktenir, &j.K).tenir;
}

using Horloge = std::chrono::steady_clock;
static double msDepuis(Horloge::time_point t0) {
  return std::chrono::duration<double, std::milli>(Horloge::now() - t0).count();
}

void jouerPartie(const Joueur* joueurs[2], Aleatoire& hasard, TempsJoueur* temps[2], int trous[2], Aleatoire* hasardAller) {
  Etat st = newState();
  Coups moves;
  Evenements ev;
  const int a = lancerDe(hasard), b = lancerDe(hasard);
  int me = a > b ? WHITE : BLACK, tours = 0;
  while (!gameOver(st) && tours < 2000) {
    tours++;
    const int d1 = lancerDe(hasard), d2 = lancerDe(hasard), opp = 1 - me;
    genMoves(st, me, d1, d2, moves);
    rollEvents(st, me, d1, d2, &moves, ev);
    noteLance(st, me, d1, d2);
    applyEvents(st, ev, me, true);
    if (gameOver(st)) break;
    if (st.trouPending[me]) {
      st.trouPending[me] = 0;
      const auto t0 = Horloge::now();
      const bool aller = allerDuJoueur(*joueurs[me], st, me, d1, d2, moves, ev, hasardAller);
      temps[me]->trouMs += msDepuis(t0);
      temps[me]->trouN++;
      if (aller) {
        temps[me]->aller++;
        st.releve++;
        st.points[0] = st.points[1] = 0;
        st.bredouille[0] = st.bredouille[1] = false;
        resetRelevee(st);
        continue;   // celui qui s'en va commence la relevée
      }
    }
    applyEvents(st, ev, me, false);
    st.trouPending[opp] = 0;
    if (gameOver(st)) break;
    if (moves.n) {
      const auto t0 = Horloge::now();
      const Coup& mv = moves.c[coupDuJoueur(*joueurs[me], st, me, d1, d2, moves, hasard)];
      temps[me]->ms += msDepuis(t0);
      temps[me]->n++;
      std::memcpy(st.b[me], mv.final, 25);
      st.off[me] = mv.off;
    }
    if (st.off[me] == 15) { st.releve++; resetRelevee(st); continue; }
    me = opp;
  }
  trous[0] = st.trous[0];
  trous[1] = st.trous[1];
}

void jouerMarque(const Joueur* joueurs[2], int premier, Aleatoire& hasard, CompteMarque* compte[2], int points[2], int& bred) {
  Coups moves;
  Evenements ev;
  int me = premier;
  points[0] = points[1] = 0;
  bred = 0;
  for (int refaits = 0;; refaits++) {
    Etat st = newState();
    st.ecrire = true;
    ResultatMarque r{-1, 0, 0};
    for (int tours = 0;; tours++) {
      if (tours >= 4000) { r = resultatMarque(st.trous, st.affilee, refaits); break; }
      const int d1 = lancerDe(hasard), d2 = lancerDe(hasard), opp = 1 - me;
      genMoves(st, me, d1, d2, moves);
      rollEvents(st, me, d1, d2, &moves, ev);
      noteLance(st, me, d1, d2);
      applyEvents(st, ev, me, true);
      if (st.trouPending[me]) {
        st.trouPending[me] = 0;
        const bool aller = allerMarque(*joueurs[me], st, me, d1, d2, moves, ev, refaits);
        if (ia2MarqueGagne(st, me)) {
          CompteMarque& c = compte[me][resultatMarque(st.trous, st.affilee, refaits).bred];
          c.n++;
          if (aller) c.aller++;
        }
        if (aller) {
          if (marqueFini(st.trous)) { r = resultatMarque(st.trous, st.affilee, refaits); break; }
          st.releve++;
          st.points[0] = st.points[1] = 0;
          st.bredouille[0] = st.bredouille[1] = false;
          resetRelevee(st);
          continue;
        }
      }
      applyEvents(st, ev, me, false);
      st.trouPending[opp] = 0;
      if (moves.n) {
        const Coup& mv = moves.c[coupDuJoueur(*joueurs[me], st, me, d1, d2, moves, hasard)];
        std::memcpy(st.b[me], mv.final, 25);
        st.off[me] = mv.off;
      }
      if (st.off[me] == 15) { st.releve++; resetRelevee(st); continue; }
      me = opp;
    }
    if (r.gagnant >= 0) { points[r.gagnant] = r.points; bred = r.bred; return; }
    me = premier;   // refait : commencé par qui avait la primauté
  }
}

std::string toFixed(double x, int chiffres) {
  if (std::isnan(x)) return "NaN";
  if (std::isinf(x)) return x < 0 ? "-Infinity" : "Infinity";
  std::string signe;
  if (x < 0) { signe = "-"; x = -x; }
  /* développement décimal exact (les doubles de cette taille en ont moins de 80 chiffres utiles) */
  char tampon[512];
  std::snprintf(tampon, sizeof tampon, "%.80f", x);
  std::string s = tampon;
  const size_t point = s.find('.');
  std::string chiffresGardes = s.substr(0, point) + s.substr(point + 1, chiffres);
  const bool arrondir = s[point + 1 + chiffres] >= '5';
  if (arrondir) {
    int i = static_cast<int>(chiffresGardes.size()) - 1;
    while (i >= 0 && chiffresGardes[i] == '9') { chiffresGardes[i] = '0'; i--; }
    if (i >= 0) chiffresGardes[i]++;
    else chiffresGardes.insert(chiffresGardes.begin(), '1');
  }
  const size_t nEntier = chiffresGardes.size() - chiffres;
  std::string r = signe + chiffresGardes.substr(0, nEntier);
  if (chiffres) r += "." + chiffresGardes.substr(nEntier);
  return r;
}

std::string ResultatMatch::ligneGagne() const {
  const double N = parties;
  const double ic = 1.96 * std::sqrt(0.25 / N) * 100;
  return A + " contre " + B + ", " + std::to_string(parties) + " parties : " + A + " en gagne " + std::to_string(gagneA)
    + " (" + toFixed(100 * static_cast<double>(gagneA) / N, 1) + " % ± " + toFixed(ic, 1) + "), trous "
    + std::to_string(trousA) + " contre " + std::to_string(trousB);
}

std::string ResultatMatch::ligneEcart() const {
  const double N = parties;
  const double em = static_cast<double>(trousA - trousB) / N;
  const double et = std::sqrt(std::max(0.0, ecart2 / N - em * em) / N);
  return "écart de trous par partie : " + toFixed(em, 2) + " ± " + toFixed(1.96 * et, 2);
}

std::string ResultatMatch::ligneTemps() const {
  return "temps moyen par coup : " + A + " " + toFixed(tA.ms / tA.n, 1) + " ms, " + B + " " + toFixed(tB.ms / tB.n, 1) + " ms";
}

std::string ResultatMatch::ligneTenir(bool avecMs) const {
  auto dec = [avecMs](const TempsJoueur& t) {
    std::string s = std::to_string(t.aller) + " départs sur " + std::to_string(t.trouN) + " décisions";
    if (avecMs) s += ", " + toFixed(t.trouMs / std::max(1L, t.trouN), 0) + " ms par décision";
    return s;
  };
  return "tenir ou s'en aller : " + A + " " + dec(tA) + " ; " + B + " " + dec(tB);
}

ResultatMatch matchCommeJs(int parties, const std::string& A, const std::string& B, double graine) {
  const Joueur fa = joueurDepuisNom(A), fb = joueurDepuisNom(B);
  ResultatMatch r;
  r.A = A; r.B = B;
  Mulberry32 hasard(graine);
  for (int i = 0; i < parties; i++) {
    const bool aBlanc = i % 2 == 0;
    const Joueur* joueurs[2] = {aBlanc ? &fa : &fb, aBlanc ? &fb : &fa};
    TempsJoueur* temps[2] = {aBlanc ? &r.tA : &r.tB, aBlanc ? &r.tB : &r.tA};
    int tr[2];
    jouerPartie(joueurs, hasard, temps, tr);
    r.ajouterPartie(tr[aBlanc ? 0 : 1], tr[aBlanc ? 1 : 0]);
  }
  return r;
}

}  // namespace tt
