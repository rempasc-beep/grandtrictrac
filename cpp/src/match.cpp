/* Matchs sans interface entre IA, comme tools/match.js, en C++ et sur tous les cœurs.
     match [parties=100] [joueurA=nouvelle] [joueurB=ancienne:2] [graine=1] [options]
   Joueurs : « ancienne:0 », « ancienne:1 », « ancienne:2 » (niveaux de js/ai.js),
   « ancienne:2+tenir » (l'ancienne IA avec la décision de tenir de la nouvelle), « nouvelle »,
   « nouvelle:POIDS_PLEINS=0.5,C_CASE=3 » (constantes de IA2_K changées).
   Partie en douze trous, sans jans optionnels, chaque IA jouant tour à tour Blanc et Vert
   (A est Blanc aux parties paires).
   Options :
     -j N         nombre de threads (par défaut, tous les cœurs) ;
     --comme-js   un seul hasard pour tout le match, parties l'une après l'autre (un thread) :
                  mêmes résultats que node tools/match.js avec les mêmes arguments ;
     --paires     les parties 2k et 2k+1 ont le même hasard : mêmes dés au départ, couleurs
                  échangées (moins de chance dans l'écart mesuré). Une ligne de plus donne
                  l'écart de trous avec sa marge calculée par paires (la marge de la ligne
                  habituelle, qui traite les parties comme indépendantes, est alors trop large).
     --marques    partie à écrire : [parties] marqués, par paires (mêmes dés au départ, couleurs
                  échangées), comptés en points de marqué (js/ecrire.js).
   Sans --comme-js, chaque partie a son propre hasard, tiré de la graine et de son numéro : le
   résultat ne dépend pas du nombre de threads, mais diffère de celui de node tools/match.js. */
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <exception>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

#include "partie.hpp"

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#endif

using namespace tt;

/* Graine 64 bits de la partie k d'un match de graine g. */
static uint64_t grainePartie(double g, uint64_t k) {
  SplitMix64 m(static_cast<uint64_t>(static_cast<uint32_t>(versInt32(g))) * 0x9E3779B97F4A7C15ull ^ (k + 1) * 0xD1B54A32D192ED03ull);
  return m.suivant();
}

/* Écart de trous par partie (A − B) et sa marge à 95 %, une observation par paire de parties
   (2k, 2k+1), qui ont les mêmes dés : la chance des dés s'y annule en partie. */
static std::string lignePaires(const std::vector<int>& trousA, const std::vector<int>& trousB) {
  const int n = static_cast<int>(trousA.size()) / 2;
  if (n < 2) return "écart de trous par partie, par paires : trop peu de paires";
  std::vector<double> x(n);
  double s = 0, s2 = 0;
  for (int k = 0; k < n; k++) { x[k] = trousA[2 * k] - trousB[2 * k] + trousA[2 * k + 1] - trousB[2 * k + 1]; s += x[k]; }
  const double moy = s / n;
  for (int k = 0; k < n; k++) s2 += (x[k] - moy) * (x[k] - moy);
  const double et = std::sqrt(s2 / (n - 1) / n);
  return "écart de trous par partie, par paires : " + toFixed(moy / 2, 2) + " ± " + toFixed(1.96 * et / 2, 2) + " (" + std::to_string(n)
    + " paires)";
}

static ResultatMatch matchParallele(int parties, const std::string& A, const std::string& B, double graine, int threads, bool paires,
                                    std::string& ligneP) {
  const Joueur fa = joueurDepuisNom(A), fb = joueurDepuisNom(B);
  std::vector<int> trousA(parties), trousB(parties);
  std::vector<TempsJoueur> tempsA(threads), tempsB(threads);
  std::atomic<int> suivante{0};
  std::atomic<bool> erreur{false};
  std::string message;
  auto travail = [&](int t) {
    try {
      for (int i; !erreur && (i = suivante++) < parties;) {
        const bool aBlanc = i % 2 == 0;
        const Joueur* joueurs[2] = {aBlanc ? &fa : &fb, aBlanc ? &fb : &fa};
        TempsJoueur* temps[2] = {aBlanc ? &tempsA[t] : &tempsB[t], aBlanc ? &tempsB[t] : &tempsA[t]};
        SplitMix64 hasard(grainePartie(graine, paires ? i / 2 : i));
        int tr[2];
        jouerPartie(joueurs, hasard, temps, tr);
        trousA[i] = tr[aBlanc ? 0 : 1];
        trousB[i] = tr[aBlanc ? 1 : 0];
      }
    } catch (const std::exception& e) {
      if (!erreur.exchange(true)) message = e.what();
    }
  };
  std::vector<std::thread> pool;
  for (int t = 1; t < threads; t++) pool.emplace_back(travail, t);
  travail(0);
  for (std::thread& th : pool) th.join();
  if (erreur) throw std::runtime_error(message);
  ResultatMatch r;
  r.A = A; r.B = B;
  for (int i = 0; i < parties; i++) r.ajouterPartie(trousA[i], trousB[i]);
  for (int t = 0; t < threads; t++) { r.tA.ajouter(tempsA[t]); r.tB.ajouter(tempsB[t]); }
  if (paires) ligneP = lignePaires(trousA, trousB);
  return r;
}

/* Match en marqués de partie à écrire (--marques), par paires de marqués qui ont les mêmes dés au
   départ, couleurs échangées. Affiche les points des marqués (js/ecrire.js), les marqués gagnés, les
   bredouilles, et les départs de chacun quand s'en aller lui fait gagner le marqué. */
static void matchMarques(int marques, const std::string& A, const std::string& B, double graine, int threads) {
  const Joueur fa = joueurDepuisNom(A), fb = joueurDepuisNom(B);
  std::vector<int> ptsA(marques), ptsB(marques), breds(marques);
  std::vector<std::vector<CompteMarque>> compteA(threads, std::vector<CompteMarque>(3)), compteB = compteA;
  std::atomic<int> suivant{0};
  auto travail = [&](int t) {
    for (int i; (i = suivant++) < marques;) {
      const bool aBlanc = i % 2 == 0;
      const Joueur* joueurs[2] = {aBlanc ? &fa : &fb, aBlanc ? &fb : &fa};
      CompteMarque* compte[2] = {aBlanc ? compteA[t].data() : compteB[t].data(), aBlanc ? compteB[t].data() : compteA[t].data()};
      SplitMix64 hasard(grainePartie(graine, i / 2));
      int p[2];
      jouerMarque(joueurs, i / 2 % 2, hasard, compte, p, breds[i]);
      ptsA[i] = p[aBlanc ? 0 : 1];
      ptsB[i] = p[aBlanc ? 1 : 0];
    }
  };
  std::vector<std::thread> pool;
  for (int t = 1; t < threads; t++) pool.emplace_back(travail, t);
  travail(0);
  for (std::thread& th : pool) th.join();
  auto ligne = [&](const std::string& nom, const std::vector<int>& p, const std::vector<std::vector<CompteMarque>>& compte) {
    long pts = 0, gagnes = 0, b[3] = {0, 0, 0};
    for (int i = 0; i < marques; i++) if (p[i] > 0) { pts += p[i]; gagnes++; b[breds[i]]++; }
    std::printf("%s : %ld marqués gagnés (%s %%), dont %ld en petite et %ld en grande bredouille, %ld points\n", nom.c_str(), gagnes,
                toFixed(100.0 * static_cast<double>(gagnes) / marques, 1).c_str(), b[1], b[2], pts);
    static const char* NOMS[3] = {"sans bredouille", "petite", "grande"};
    std::printf("  départs quand il gagne le marqué :");
    for (int k = 0; k < 3; k++) {
      CompteMarque c;
      for (const auto& x : compte) { c.n += x[k].n; c.aller += x[k].aller; }
      std::printf("%s %s %ld sur %ld", k ? "," : "", NOMS[k], c.aller, c.n);
    }
    std::printf("\n");
  };
  std::printf("%s contre %s, %d marqués\n", A.c_str(), B.c_str(), marques);
  ligne(A, ptsA, compteA);
  ligne(B, ptsB, compteB);
  const int n = marques / 2;
  double s = 0, s2 = 0;
  for (int k = 0; k < n; k++) {
    const double x = (ptsA[2 * k] - ptsB[2 * k] + ptsA[2 * k + 1] - ptsB[2 * k + 1]) / 2.0;
    s += x; s2 += x * x;
  }
  const double moy = s / n, et = std::sqrt(std::max(0.0, s2 / n - moy * moy) / n);
  std::printf("écart de points par marqué, par paires : %s ± %s\n", toFixed(moy, 2).c_str(), toFixed(1.96 * et, 2).c_str());
}

int main(int argc, char** argv) {
#ifdef _WIN32
  SetConsoleOutputCP(CP_UTF8);
#endif
  std::vector<std::string> pos;
  int threads = static_cast<int>(std::max(1u, std::thread::hardware_concurrency()));
  bool commeJs = false, paires = false, marques = false;
  for (int i = 1; i < argc; i++) {
    const std::string a = argv[i];
    if (a == "-j" && i + 1 < argc) threads = std::max(1, std::atoi(argv[++i]));
    else if (a == "--comme-js") commeJs = true;
    else if (a == "--paires") paires = true;
    else if (a == "--marques") marques = true;
    else if (a == "-h" || a == "--help") {
      std::printf("match [parties=100] [joueurA=nouvelle] [joueurB=ancienne:2] [graine=1] [-j threads] [--comme-js] [--paires] [--marques]\n");
      return 0;
    } else pos.push_back(a);
  }
  const int parties = pos.size() > 0 ? std::atoi(pos[0].c_str()) : 100;
  const std::string A = pos.size() > 1 ? pos[1] : "nouvelle";
  const std::string B = pos.size() > 2 ? pos[2] : "ancienne:2";
  const double graine = pos.size() > 3 ? std::atof(pos[3].c_str()) : 1;
  if (parties <= 0) { std::fprintf(stderr, "nombre de parties invalide\n"); return 1; }
  if (commeJs && paires) { std::fprintf(stderr, "--paires ne va pas avec --comme-js\n"); return 1; }
  if (marques && commeJs) { std::fprintf(stderr, "--marques ne va pas avec --comme-js\n"); return 1; }
  if (commeJs) threads = 1;
  threads = std::min(threads, parties);
  try {
    if (marques) { matchMarques(std::max(1, parties / 2) * 2, A, B, graine, threads); return 0; }
    const auto t0 = std::chrono::steady_clock::now();
    std::string ligneP;
    const ResultatMatch r = commeJs ? matchCommeJs(parties, A, B, graine) : matchParallele(parties, A, B, graine, threads, paires, ligneP);
    const double s = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    std::printf("%s\n%s\n", r.ligneGagne().c_str(), r.ligneEcart().c_str());
    if (!ligneP.empty()) std::printf("%s\n", ligneP.c_str());
    std::printf("%s\n%s\n", r.ligneTemps().c_str(), r.ligneTenir().c_str());
    std::printf("%d parties en %.1f s (%.2f s par partie, %d thread%s%s)\n", parties, s, s / parties, threads, threads > 1 ? "s" : "",
                commeJs ? ", hasard de node tools/match.js" : paires ? ", parties par paires" : "");
  } catch (const std::exception& e) {
    std::fprintf(stderr, "%s\n", e.what());
    return 1;
  }
  return 0;
}
