/* Optimiseur des constantes de la nouvelle IA (IA2_K) qui servent au choix du coup, par des matchs.
     optimiseur [options]
   Tenir ou s'en aller est remplacé, pour les deux joueurs, par un tirage : s'en aller avec la
   probabilité --proba-aller (0,3). Les parties sont ainsi bien plus rapides, et les constantes de
   tenir (H_TENIR, M_TENIR, V_DEPART, SEUIL_TENIR, DECISION_TENIR, GRAINE_TENIR, POINTS_PAR_PLACE)
   ne jouent plus.

   Méthode : pour chaque constante, dans l'ordre de --constantes, on oppose à la meilleure version
   connue une variante où seule cette constante change : divisée par deux, puis, si la division n'a
   rien amélioré, multipliée par deux. Une variante nettement meilleure devient la meilleure version ;
   sinon rien ne change, mais le résultat est noté dans le journal.

   Un test se joue par paires de parties : mêmes dés, couleurs échangées (moins de chance dans
   l'écart). On mesure l'écart de trous par partie (variante − meilleure version), et on le regarde
   toutes les --pas parties. On s'arrête dès que |z| dépasse le seuil de Pocock, ou au plus tard à
   --parties-max parties. Le seuil de Pocock tient compte des regards répétés : sans différence
   réelle, la probabilité de conclure à tort, sur l'ensemble du test, est 1 − --confiance (avec le
   seuil habituel de 1,96 à chaque regard, elle serait bien plus grande). Le hasard d'un test est
   tiré de --graine et de son numéro : on peut refaire une optimisation à l'identique.

   Options :
     -j N                  threads (2)
     --parties-max N       parties au plus par test, nombre pair (600)
     --pas N               parties entre deux regards, nombre pair (40)
     --confiance X         certitude voulue sur l'ensemble d'un test (0.95)
     --proba-aller X       probabilité de s'en aller après un trou (0.3)
     --graine X            graine du hasard des parties (1)
     --constantes A,B,...  constantes à optimiser, dans l'ordre (par défaut les 15 du choix du coup)
     --depart A=x,B=y      constantes de la version de départ (par défaut celles de IA2_K) : pour
                           reprendre une optimisation interrompue
     --passes N            passages sur la liste (1) ; on s'arrête avant si un passage n'a rien changé
     --journal FICHIER     journal des résultats, complété à chaque test (optimiseur-journal.txt) */
#ifdef _WIN32
#define _CRT_SECURE_NO_WARNINGS   // fopen, localtime
#endif
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <exception>
#include <limits>
#include <random>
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

/* Les constantes du choix du coup, dans l'ordre par défaut (N_SURVIE, entière, est laissée de côté). */
static const char* const CONSTANTES_COUP[] = {
  "VALEUR_TROU", "PART_AVANT_TROU", "COURBURE", "BONUS_BREDOUILLE_PREMIER", "BONUS_BREDOUILLE_SECOND",
  "BONUS_DEBREDOUILLE", "POIDS_PLEINS", "VALEUR_RANG_1", "VALEUR_RANG_2", "C_CASE", "C_DEMI",
  "C_CASE_FAITE", "C_DEMI_FAITE", "C_JAN_PERDU", "BONUS_COIN", "BONUS_COIN_PROCHAIN",
};

struct Reglages {
  int threads = 2;
  int partiesMax = 600;
  int pas = 40;
  double confiance = 0.95;
  double probaAller = 0.3;
  double graine = 1;
  std::vector<std::string> constantes;
  std::string depart;
  int passes = 1;
  std::string journal = "optimiseur-journal.txt";
};

static double* champ(Ia2K& K, const std::string& nom) {
  for (int i = 0; i < NB_CHAMPS_IA2K; i++) if (nom == CHAMPS_IA2K[i].nom) return &(K.*(CHAMPS_IA2K[i].champ));
  return nullptr;
}
static double valeur(const Ia2K& K, const std::string& nom) { return *champ(const_cast<Ia2K&>(K), nom); }

static std::vector<std::string> decouper(const std::string& s, char sep) {
  std::vector<std::string> r;
  size_t debut = 0;
  while (debut <= s.size()) {
    const size_t f = s.find(sep, debut);
    const std::string morceau = s.substr(debut, f == std::string::npos ? std::string::npos : f - debut);
    if (!morceau.empty()) r.push_back(morceau);
    if (f == std::string::npos) break;
    debut = f + 1;
  }
  return r;
}

static std::string nombre(double x) {
  char t[64];
  std::snprintf(t, sizeof t, "%.10g", x);
  return t;
}

/* Les constantes de K qui diffèrent de IA2_K, au format de tools/match.js (« A=x,B=y »). */
static std::string differences(const Ia2K& K) {
  const Ia2K defaut;
  std::string s;
  for (int i = 0; i < NB_CHAMPS_IA2K; i++) {
    const double a = K.*(CHAMPS_IA2K[i].champ), b = defaut.*(CHAMPS_IA2K[i].champ);
    if (a != b) s += (s.empty() ? "" : ",") + std::string(CHAMPS_IA2K[i].nom) + "=" + nombre(a);
  }
  return s;
}

/* Regards d'un test, en paires de parties : pas/2, pas, ... jusqu'à partiesMax/2. */
static std::vector<int> regardsDuTest(const Reglages& o) {
  std::vector<int> r;
  for (int g = o.pas; g < o.partiesMax; g += o.pas) r.push_back(g / 2);
  r.push_back(o.partiesMax / 2);
  return r;
}

/* Seuil de Pocock : la valeur c telle que, sans différence réelle, |z| dépasse c à l'un des regards
   (après regards[k] paires) avec la probabilité 1 − confiance. Par Monte-Carlo sur une marche
   gaussienne, hasard fixe (le même seuil à chaque lancement). Un seul regard : 1,96. */
static double seuilPocock(const std::vector<int>& regards, double confiance, int tirages = 400000) {
  std::mt19937_64 gen(12345);
  std::normal_distribution<double> normale(0.0, 1.0);
  std::vector<double> maxima(tirages);
  for (int t = 0; t < tirages; t++) {
    double s = 0, m = 0;
    int avant = 0;
    for (int n : regards) {
      s += normale(gen) * std::sqrt(static_cast<double>(n - avant));
      avant = n;
      m = std::max(m, std::fabs(s) / std::sqrt(static_cast<double>(n)));
    }
    maxima[t] = m;
  }
  const size_t k = static_cast<size_t>(std::ceil(confiance * tirages)) - 1;
  std::nth_element(maxima.begin(), maxima.begin() + k, maxima.end());
  return maxima[k];
}

/* Graine 64 bits de la paire p du test de graine g. */
static uint64_t grainePaire(uint64_t g, int p) {
  SplitMix64 m(g ^ (static_cast<uint64_t>(p) + 1) * 0xD1B54A32D192ED03ull);
  return m.suivant();
}
static uint64_t graineTest(double graine, int numero) {
  SplitMix64 m(static_cast<uint64_t>(static_cast<uint32_t>(versInt32(graine))) * 0x9E3779B97F4A7C15ull ^
               (static_cast<uint64_t>(numero) + 1) * 0xBF58476D1CE4E5B9ull);
  return m.suivant();
}

struct ResultatTest {
  int parties = 0;
  double ecart = 0, marge = 0, z = 0;   // écart de trous par partie (variante − meilleure), marge = seuil × erreur type
  double gagneVariante = 0;             // part des parties gagnées par la variante
  int verdict = 0;                      // 1 meilleure, −1 moins bonne, 0 pas de différence significative
  double secondes = 0;
};

/* Joue les parties [debut, fin) du test : la partie i oppose la meilleure version (Blanc si i est
   pair) à la variante ; les parties 2p et 2p+1 ont les mêmes dés. d[i] : trous de la variante −
   trous de la meilleure ; g[i] : la variante gagne. */
static void jouerParties(const Joueur& meilleur, const Joueur& variante, uint64_t gTest, int debut, int fin, int threads,
                         std::vector<int>& d, std::vector<char>& g) {
  std::atomic<int> suivante{debut};
  std::atomic<bool> erreur{false};
  std::string message;
  auto travail = [&]() {
    try {
      TempsJoueur t0, t1;
      TempsJoueur* temps[2] = {&t0, &t1};
      for (int i; !erreur && (i = suivante++) < fin;) {
        const bool mBlanc = i % 2 == 0;
        const Joueur* joueurs[2] = {mBlanc ? &meilleur : &variante, mBlanc ? &variante : &meilleur};
        const uint64_t gp = grainePaire(gTest, i / 2);
        SplitMix64 des(gp), aller(gp ^ 0x5851F42D4C957F2Dull);
        int tr[2];
        jouerPartie(joueurs, des, temps, tr, &aller);
        const int tm = tr[mBlanc ? 0 : 1], tv = tr[mBlanc ? 1 : 0];
        d[i] = tv - tm;
        g[i] = tv > tm;
      }
    } catch (const std::exception& e) {
      if (!erreur.exchange(true)) message = e.what();
    }
  };
  std::vector<std::thread> pool;
  for (int t = 1; t < threads; t++) pool.emplace_back(travail);
  travail();
  for (std::thread& th : pool) th.join();
  if (erreur) throw std::runtime_error(message);
}

static ResultatTest tester(const Ia2K& kMeilleur, const Ia2K& kVariante, uint64_t gTest, const Reglages& o, double seuil,
                           const std::vector<int>& regards) {
  const auto t0 = std::chrono::steady_clock::now();
  Joueur meilleur, variante;
  meilleur.nom = "meilleure"; meilleur.nouvelle = true; meilleur.K = kMeilleur; meilleur.probaAller = o.probaAller;
  variante.nom = "variante"; variante.nouvelle = true; variante.K = kVariante; variante.probaAller = o.probaAller;
  std::vector<int> d(o.partiesMax);
  std::vector<char> g(o.partiesMax);
  ResultatTest r;
  int jouees = 0;
  for (int n : regards) {
    jouerParties(meilleur, variante, gTest, jouees, 2 * n, o.threads, d, g);
    jouees = 2 * n;
    /* une observation par paire : somme des écarts de ses deux parties */
    double s = 0, s2 = 0, gagnees = 0;
    for (int p = 0; p < n; p++) s += d[2 * p] + d[2 * p + 1];
    const double moy = s / n;
    for (int p = 0; p < n; p++) { const double x = d[2 * p] + d[2 * p + 1] - moy; s2 += x * x; }
    for (int i = 0; i < jouees; i++) gagnees += g[i];
    const double et = n > 1 ? std::sqrt(s2 / (n - 1) / n) : 0;   // erreur type de la moyenne par paire
    r.parties = jouees;
    r.ecart = moy / 2;
    r.marge = seuil * et / 2;
    r.z = et > 0 ? moy / et : moy == 0 ? 0 : std::copysign(std::numeric_limits<double>::infinity(), moy);
    r.gagneVariante = gagnees / jouees;
    r.verdict = r.z >= seuil ? 1 : r.z <= -seuil ? -1 : 0;
    std::printf("    %4d parties : écart %+.2f ± %.2f trou/partie, z = %+.2f, variante %.1f %%\n", jouees, r.ecart, r.marge, r.z,
                100 * r.gagneVariante);
    std::fflush(stdout);
    if (r.verdict) break;
  }
  r.secondes = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  return r;
}

static void ecrire(std::FILE* journal, const std::string& ligne) {
  std::printf("%s\n", ligne.c_str());
  std::fflush(stdout);
  std::fprintf(journal, "%s\n", ligne.c_str());
  std::fflush(journal);
}

static std::string maintenant() {
  const std::time_t t = std::time(nullptr);
  char s[64];
  std::strftime(s, sizeof s, "%Y-%m-%d %H:%M", std::localtime(&t));
  return s;
}

static void aide() {
  std::printf(
    "optimiseur [-j 2] [--parties-max 600] [--pas 40] [--confiance 0.95] [--proba-aller 0.3] [--graine 1]\n"
    "           [--constantes A,B,...] [--depart A=x,B=y] [--passes 1] [--journal optimiseur-journal.txt]\n");
}

int main(int argc, char** argv) {
#ifdef _WIN32
  SetConsoleOutputCP(CP_UTF8);
#endif
  Reglages o;
  for (const char* c : CONSTANTES_COUP) o.constantes.push_back(c);
  try {
    for (int i = 1; i < argc; i++) {
      const std::string a = argv[i];
      auto suivant = [&]() -> std::string {
        if (i + 1 >= argc) throw std::invalid_argument(a + " : valeur manquante");
        return argv[++i];
      };
      if (a == "-h" || a == "--help") { aide(); return 0; }
      else if (a == "-j") o.threads = std::max(1, std::stoi(suivant()));
      else if (a == "--parties-max") o.partiesMax = std::stoi(suivant());
      else if (a == "--pas") o.pas = std::stoi(suivant());
      else if (a == "--confiance") o.confiance = std::stod(suivant());
      else if (a == "--proba-aller") o.probaAller = std::stod(suivant());
      else if (a == "--graine") o.graine = std::stod(suivant());
      else if (a == "--constantes") o.constantes = decouper(suivant(), ',');
      else if (a == "--depart") o.depart = suivant();
      else if (a == "--passes") o.passes = std::max(1, std::stoi(suivant()));
      else if (a == "--journal") o.journal = suivant();
      else throw std::invalid_argument("option inconnue : " + a);
    }
    if (o.partiesMax < 2 || o.partiesMax % 2 || o.pas < 2 || o.pas % 2)
      throw std::invalid_argument("--parties-max et --pas doivent être des nombres pairs (paires de parties)");
    if (!(o.confiance > 0 && o.confiance < 1)) throw std::invalid_argument("--confiance doit être entre 0 et 1");
    if (!(o.probaAller >= 0 && o.probaAller <= 1)) throw std::invalid_argument("--proba-aller doit être entre 0 et 1");
    Ia2K essai;
    for (const std::string& c : o.constantes) {
      if (!champ(essai, c)) throw std::invalid_argument("constante inconnue : " + c);
      if (c == "N_SURVIE") throw std::invalid_argument("N_SURVIE doit rester entière : pas prise en charge par l'optimiseur");
    }
  } catch (const std::exception& e) {
    std::fprintf(stderr, "%s\n", e.what());
    aide();
    return 1;
  }

  Ia2K meilleur;
  for (const std::string& kv : decouper(o.depart, ',')) {
    const size_t eg = kv.find('=');
    if (eg == std::string::npos || !changerIa2K(meilleur, kv.substr(0, eg), std::atof(kv.substr(eg + 1).c_str()))) {
      std::fprintf(stderr, "--depart : « %s » incompris\n", kv.c_str());
      return 1;
    }
  }
  std::FILE* journal = std::fopen(o.journal.c_str(), "a");
  if (!journal) { std::fprintf(stderr, "impossible d'ouvrir %s\n", o.journal.c_str()); return 1; }

  const std::vector<int> regards = regardsDuTest(o);
  const double seuil = seuilPocock(regards, o.confiance);
  std::string liste;
  for (const std::string& c : o.constantes) liste += (liste.empty() ? "" : ",") + c;
  ecrire(journal, "");
  ecrire(journal, "== Optimisation du " + maintenant() + " ==");
  ecrire(journal, "s'en aller avec la probabilité " + nombre(o.probaAller) + " ; tests de " + std::to_string(o.partiesMax)
                    + " parties au plus, regard toutes les " + std::to_string(o.pas) + " parties ("
                    + std::to_string(regards.size()) + " regards), confiance " + nombre(o.confiance) + " : seuil |z| > "
                    + nombre(std::round(seuil * 1000) / 1000) + " ; graine " + nombre(o.graine) + ", "
                    + std::to_string(o.threads) + " thread(s)");
  ecrire(journal, "constantes : " + liste);
  ecrire(journal, "départ : " + (differences(meilleur).empty() ? std::string("IA2_K") : differences(meilleur)));

  const auto debut = std::chrono::steady_clock::now();
  int numero = 0, adoptees = 0;
  try {
    for (int passe = 1; passe <= o.passes; passe++) {
      if (o.passes > 1) ecrire(journal, "-- passage " + std::to_string(passe) + " --");
      bool change = false;
      for (const std::string& nom : o.constantes) {
        const double v = valeur(meilleur, nom);
        for (const double facteur : {0.5, 2.0}) {
          Ia2K variante = meilleur;
          *champ(variante, nom) = v * facteur;
          numero++;
          std::printf("[%d] %s %s -> %s\n", numero, nom.c_str(), nombre(v).c_str(), nombre(v * facteur).c_str());
          const ResultatTest r = tester(meilleur, variante, graineTest(o.graine, numero), o, seuil, regards);
          char ligne[512];
          std::snprintf(ligne, sizeof ligne, "[%d] %-25s %s -> %-8s : %3d parties, écart %+.2f ± %.2f trou/partie (z = %+.2f), variante %.1f %%, %s (%.0f s)",
                        numero, nom.c_str(), nombre(v).c_str(), nombre(v * facteur).c_str(), r.parties, r.ecart, r.marge, r.z,
                        100 * r.gagneVariante,
                        r.verdict > 0 ? "MEILLEURE, adoptée" : r.verdict < 0 ? "moins bonne" : "pas de différence significative",
                        r.secondes);
          ecrire(journal, ligne);
          if (r.verdict > 0) {
            meilleur = variante;
            change = true;
            adoptees++;
            ecrire(journal, "    meilleure version : " + differences(meilleur));
            break;
          }
        }
      }
      if (!change) break;
    }
  } catch (const std::exception& e) {
    ecrire(journal, std::string("erreur : ") + e.what());
    std::fclose(journal);
    return 1;
  }
  const double s = std::chrono::duration<double>(std::chrono::steady_clock::now() - debut).count();
  const std::string diff = differences(meilleur);
  ecrire(journal, "fin : " + std::to_string(numero) + " tests, " + std::to_string(adoptees) + " variante(s) adoptée(s), "
                    + nombre(std::round(s / 60)) + " min");
  ecrire(journal, "meilleure version : " + (diff.empty() ? std::string("IA2_K inchangé") : "nouvelle:" + diff));
  std::fclose(journal);
  return 0;
}
