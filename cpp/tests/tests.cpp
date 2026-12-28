/* Tests du portage C++ : il doit calculer exactement ce que calcule le JavaScript.
     tests [suite ...]        (sans argument : toutes les suites ; --liste les nomme)
   - pow, constantes : Math.pow de V8 et constantes de IA2_K (cpp/tests/reference) ;
   - regles, ia2, tenir, marque, partie : les références des tests JavaScript (tests/reference), avec les
     mêmes calculs que tests/aide.js (calculRegles, calculIa2, calculTenir, calculMarque,
     calculPartie) ;
   - ancienne : ancienne IA aux niveaux 0 et 2 et décisions de tenir (cpp/tests/reference) ;
   - matchs : matchs entiers, mêmes lignes que node tools/match.js (cpp/tests/reference).
   Les nombres sont comparés au bit près (les tests JavaScript tolèrent 1e-9 : une optimisation du
   JavaScript qui change l'ordre des additions doit être reportée ici). Les références de
   cpp/tests/reference se refont avec node cpp/tests/generer-reference.js. */
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <functional>
#include <sstream>
#include <string>
#include <vector>

#include "ancienne.hpp"
#include "ia2.hpp"
#include "json.hpp"
#include "partie.hpp"
#include "regles.hpp"
#include "v8pow.hpp"

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#endif

#ifndef DOSSIER_DEPOT
#define DOSSIER_DEPOT ".."
#endif

using json::Valeur;
using namespace tt;

/* ---------- Lecture des références ---------- */

static Valeur lireReference(const std::string& chemin) {
  const std::string f = std::string(DOSSIER_DEPOT) + "/" + chemin;
  std::ifstream in(f, std::ios::binary);
  if (!in) throw std::runtime_error("référence absente : " + f);
  std::stringstream ss;
  ss << in.rdbuf();
  return json::lire(ss.str());
}

static int hexVal(char c) { return c >= '0' && c <= '9' ? c - '0' : c - 'a' + 10; }

/* etatDepuisJson de tests/aide.js */
static Etat etatDepuisJson(const Valeur& j) {
  Options o{};
  if (const Valeur* op = j.trouver("opts")) {
    o.rencontre = (*op)["rencontre"].b;
    o.pile = (*op)["pile"].b;
    o.margot = (*op)["margot"].b;
  }
  Etat st = newState(o);
  for (int c = 0; c < 2; c++) {
    const std::string& h = j["b"][c].s;
    if (h.size() != 25) throw std::runtime_error("dames : 25 chiffres attendus");
    for (int i = 0; i < 25; i++) st.b[c][i] = static_cast<int8_t>(hexVal(h[i]));
    st.off[c] = static_cast<int8_t>(j["off"][c].entier());
    st.points[c] = j["points"][c].entier();
    st.trous[c] = j["trous"][c].entier();
    st.bredouille[c] = j["bredouille"][c].b;
    const Valeur& l = j["lances"][c];
    if (l.a.size() > 6) throw std::runtime_error("lances : 6 dés au plus");
    st.nLances[c] = static_cast<int8_t>(l.a.size());
    for (size_t i = 0; i < l.a.size(); i++) st.lances[c][i] = static_cast<int8_t>(l[i].entier());
  }
  const Valeur& pj = j["premiersJets"];
  if (pj.a.size() > 2) throw std::runtime_error("premiersJets : 2 au plus");
  st.nPremiersJets = static_cast<int8_t>(pj.a.size());
  for (size_t i = 0; i < pj.a.size(); i++) {
    st.premiersJets[i] = PremierJet{static_cast<int8_t>(pj[i]["by"].entier()), static_cast<int8_t>(pj[i]["dice"][0].entier()),
                                    static_cast<int8_t>(pj[i]["dice"][1].entier())};
  }
  st.releve = j["releve"].entier();
  return st;
}

/* ---------- Ce qu'on compare (comme tests/aide.js) ---------- */

/* JSON.stringify : les nombres non finis deviennent null. */
static Valeur nb(double x) { return std::isfinite(x) ? Valeur(x) : Valeur(); }

static std::string enHex(const int8_t* m) {
  static const char* H = "0123456789abcdef";
  std::string s(25, '0');
  for (int i = 0; i < 25; i++) s[i] = H[m[i] & 15];
  return s;
}

static std::string texteCoup(const Coup& mv) {
  std::string s;
  for (int i = 0; i < mv.nSteps; i++) {
    if (i) s += ' ';
    s += std::to_string(mv.steps[i].from) + ">" + std::to_string(mv.steps[i].to) + (mv.steps[i].transit ? "t" : "");
  }
  s += "|" + enHex(mv.final) + "|" + std::to_string(mv.off);
  if (mv.puissance) s += "|p";
  return s;
}
static Valeur texteCoupOuNull(const Coups& moves, int i) { return i < 0 ? Valeur() : Valeur(texteCoup(moves.c[i])); }

/* Un événement avec les champs qu'il a en JavaScript. */
static Valeur evenementJson(const Evenement& e) {
  Valeur v = Valeur::objet();
  v.mettre("kind", GENRE_NOM[e.kind]).mettre("who", e.who).mettre("by", e.by).mettre("pts", e.pts);
  switch (e.kind) {
    case BATTRE:
    case MARGOT:
      v.mettre("t", e.t);
      if (e.tout) v.mettre("tout", true).mettre("d1", e.d1).mettre("d2", e.d2).mettre("from", e.from).mettre("via", e.via);
      else v.mettre("d", e.d).mettre("from", e.from);
      break;
    case FAUX:
      v.mettre("t", e.t).mettre("d1", e.d1).mettre("d2", e.d2).mettre("from", e.from);
      break;
    case COIN_BATTU:
      v.mettre("from", Valeur::tableau().pousser(e.a).pousser(e.b));
      break;
    case DEUXTABLES:
    case CONTRE_DEUXTABLES:
      v.mettre("paths", Valeur::tableau().pousser(Valeur::tableau().pousser(e.a).pousser(COIN))
                                          .pousser(Valeur::tableau().pousser(e.b).pousser(ADV_COIN)));
      break;
    case PLEIN:
      v.mettre("jan", JAN_NOM[e.jan]).mettre("n", e.n);
      break;
    case CONSERVE:
      v.mettre("jan", JAN_NOM[e.jan]);
      break;
    case NEPEUT:
      v.mettre("n", e.n);
      break;
    default:
      break;
  }
  return v;
}
static Valeur evenementsJson(const Evenements& ev) {
  Valeur v = Valeur::tableau();
  for (int i = 0; i < ev.n; i++) v.pousser(evenementJson(ev.e[i]));
  return v;
}

static Valeur statsJson(const StatsTenir& s) {
  Valeur pts = Valeur::tableau();
  for (int c = 0; c < 2; c++) {
    pts.pousser(Valeur::objet().mettre("pleins", nb(s.points[c][0])).mettre("nepeut", nb(s.points[c][1])).mettre("autres", nb(s.points[c][2])));
  }
  return Valeur::objet().mettre("points", pts).mettre("trouAdvPremier", nb(s.trouAdvPremier)).mettre("ouvGrand", nb(s.ouvGrand))
    .mettre("ouvPetit", nb(s.ouvPetit)).mettre("jets", nb(s.jets));
}

/* calculRegles de tests/aide.js */
static Valeur calculRegles(const Etat& st, int me, int d1, int d2) {
  Coups moves;
  genMoves(st, me, d1, d2, moves);
  int idx[MAX_COUPS];
  const int nu = dedupeMoves(moves, idx);
  Valeur coups = Valeur::tableau(), distincts = Valeur::tableau();
  for (int i = 0; i < moves.n; i++) coups.pousser(texteCoup(moves.c[i]));
  for (int k = 0; k < nu; k++) distincts.pousser(idx[k]);
  Evenements ev, approches;
  rollEvents(st, me, d1, d2, &moves, ev);
  rollEvents(st, me, d1, d2, nullptr, approches);
  return Valeur::objet()
    .mettre("coups", coups)
    .mettre("distincts", distincts)
    .mettre("evenements", evenementsJson(ev))
    .mettre("evenementsApproches", evenementsJson(approches))
    .mettre("staticEval", nb(staticEval(st, me)))
    .mettre("expRollNet", Valeur::tableau().pousser(nb(expRollNet(st, 0))).pousser(nb(expRollNet(st, 1))))
    .mettre("ancienne1", moves.n ? Valeur(texteCoup(moves.c[aiChooseMove(st, me, d1, d2, moves, 1)])) : Valeur());
}

/* calculIa2 de tests/aide.js */
static Valeur calculIa2(const Etat& st, int me, int d1, int d2, const Ia2K& K) {
  Coups moves;
  genMoves(st, me, d1, d2, moves);
  int idx[MAX_COUPS];
  const int nu = dedupeMoves(moves, idx);
  const PoidsJans v1 = ia2PoidsJans(st, me, K);
  Valeur jv1 = Valeur::objet();
  for (int jan = 0; jan < NB_JANS; jan++) if (v1.present[jan]) jv1.mettre(std::to_string(JAN_LO[jan]), nb(v1.v[jan]));
  Valeur survie = Valeur::objet();
  for (int jan = 0; jan < NB_JANS; jan++) {
    Valeur s = Valeur::tableau();
    for (int n = 1; n <= 3; n++) s.pousser(nb(ia2SurvieJan(st, me, JAN_LO[jan], n)));
    survie.mettre(std::to_string(JAN_LO[jan]), s);
  }
  Valeur candidats = Valeur::tableau();
  for (int k = 0; k < nu; k++) {
    const Coup& mv = moves.c[idx[k]];
    if (mv.off == 15) { candidats.pousser(Valeur::objet().mettre("coup", texteCoup(mv)).mettre("score", "sortie")); continue; }
    const Etat after = applyMoveSim(st, me, mv);
    candidats.pousser(Valeur::objet()
      .mettre("coup", texteCoup(mv))
      .mettre("jetsAdverses", nb(ia2ScoreJetsAdverses(after, me, K)))
      .mettre("pleins", nb(ia2ScorePleins(after, me, v1, K, st.b[me])))
      .mettre("score", nb(ia2ScoreCoup(st, me, mv, K, v1))));
  }
  StatsTenir stats{};
  Mulberry32 hasard(12345);
  const int d[2] = {d1, d2};
  const double simulation = ia2Simuler(st, me, me, K, hasard, d, &stats);
  Valeur danger = Valeur::tableau().pousser(0);
  for (int t = 1; t <= 24; t++) danger.pousser(nb(ia2DangerFleche(st.b[1 - me], t)));
  return Valeur::objet()
    .mettre("v1", jv1)
    .mettre("survie", survie)
    .mettre("candidats", candidats)
    .mettre("choix", moves.n ? Valeur(texteCoup(moves.c[ia2ChooseMove(st, me, d1, d2, moves, K)])) : Valeur())
    .mettre("danger", danger)
    .mettre("politique", moves.n ? Valeur(texteCoup(moves.c[ia2PolitiqueRapide(st, me, moves, K)])) : Valeur())
    .mettre("simulation", Valeur::objet().mettre("valeur", nb(simulation)).mettre("stats", statsJson(stats)));
}

/* calculTenir de tests/aide.js : null si le jet ne fait pas de trou. */
static Valeur calculTenir(const Etat& st0, int me, int d1, int d2, const Ia2K& K) {
  Etat st = st0;
  Coups moves;
  Evenements ev;
  genMoves(st, me, d1, d2, moves);
  rollEvents(st, me, d1, d2, &moves, ev);
  noteLance(st, me, d1, d2);
  for (int i = 0; i < ev.n; i++) if (ev.e[i].who == me) addPoints(st, me, ev.e[i].pts);
  if (!st.trouPending[me]) return Valeur();
  const DecisionTrou d = ia2DecisionTrou(st, me, d1, d2, moves, ev, K);
  return Valeur::objet()
    .mettre("choix", d.tenir ? "tenir" : "aller")
    .mettre("delta", nb(d.delta))
    .mettre("vTenir", nb(d.vTenir))
    .mettre("coup", texteCoupOuNull(moves, d.coup))
    .mettre("stats", statsJson(d.stats));
}

/* calculMarque de tests/aide.js : null si s'en aller ne fait pas gagner le marqué. */
static Valeur calculMarque(const Etat& st0, int me, int d1, int d2, const bool affilee[2], int refaits, const Ia2K& K) {
  Etat st = st0;
  st.ecrire = true;
  st.affilee[0] = affilee[0]; st.affilee[1] = affilee[1];
  Coups moves;
  Evenements ev;
  genMoves(st, me, d1, d2, moves);
  rollEvents(st, me, d1, d2, &moves, ev);
  noteLance(st, me, d1, d2);
  for (int i = 0; i < ev.n; i++) if (ev.e[i].who == me) addPoints(st, me, ev.e[i].pts);
  if (!st.trouPending[me] || !ia2MarqueGagne(st, me)) return Valeur();
  const DecisionMarque d = ia2DecisionMarque(st, me, d1, d2, moves, ev, refaits, K);
  return Valeur::objet()
    .mettre("choix", d.tenir ? "tenir" : "aller")
    .mettre("delta", nb(d.delta))
    .mettre("vTenir", nb(d.vTenir))
    .mettre("vAller", nb(d.vAller))
    .mettre("marge", nb(d.marge))
    .mettre("bred", d.bred)
    .mettre("coup", texteCoupOuNull(moves, d.coup))
    .mettre("trous", Valeur::tableau().pousser(st.trous[0]).pousser(st.trous[1]));
}

/* calculPartie de tests/aide.js : nouvelle IA (Blanc) contre l'ancienne au niveau 1 (Vert). */
static Valeur calculPartie(double graine, int demiTours, const Ia2K& K) {
  Mulberry32 h(graine);
  Etat st = newState();
  Valeur trace = Valeur::tableau();
  Coups moves;
  Evenements ev;
  int me = WHITE;
  for (int t = 0; t < demiTours && !gameOver(st); t++) {
    const int d1 = lancerDe(h), d2 = lancerDe(h), opp = 1 - me;
    genMoves(st, me, d1, d2, moves);
    rollEvents(st, me, d1, d2, &moves, ev);
    std::string ligne = std::to_string(me) + " " + std::to_string(d1) + std::to_string(d2) + " ";
    for (int i = 0; i < ev.n; i++) {
      ligne += (i ? "," : "") + std::string(GENRE_NOM[ev.e[i].kind]) + ":" + std::to_string(ev.e[i].who) + ":" + std::to_string(ev.e[i].pts);
    }
    noteLance(st, me, d1, d2);
    applyEvents(st, ev, me, true);
    if (gameOver(st)) { trace.pousser(ligne); break; }
    if (st.trouPending[me]) {
      st.trouPending[me] = 0;
      const bool aller = me == WHITE ? !ia2DecisionTrou(st, me, d1, d2, moves, ev, K).tenir : aiTrouDecision(st, me, true);
      ligne += aller ? " aller" : " tenir";
      if (aller) {
        trace.pousser(ligne);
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
      const int i = me == WHITE ? ia2ChooseMove(st, me, d1, d2, moves, K) : aiChooseMove(st, me, d1, d2, moves, 1);
      const Coup& mv = moves.c[i];
      std::memcpy(st.b[me], mv.final, 25);
      st.off[me] = mv.off;
      ligne += " " + texteCoup(mv);
    }
    ligne += " " + std::to_string(st.points[0]) + "-" + std::to_string(st.points[1]) + " " + std::to_string(st.trous[0]) + "-" + std::to_string(st.trous[1]);
    trace.pousser(ligne);
    if (st.off[me] == 15) { st.releve++; resetRelevee(st); continue; }
    me = opp;
  }
  return trace;
}

/* ---------- Comparaison (memeValeur de tests/aide.js, nombres au bit près) ---------- */

static void memeValeur(const Valeur& obtenu, const Valeur& attendu, const std::string& chemin, std::vector<std::string>& diffs) {
  if (diffs.size() >= 5) return;
  const std::string ch = chemin.empty() ? "valeur" : chemin;
  if (attendu.type == Valeur::NOMBRE && obtenu.type == Valeur::NOMBRE) {
    const bool egal = std::isnan(attendu.x) ? std::isnan(obtenu.x) : obtenu.x == attendu.x;
    if (!egal) {
      char m[200];
      std::snprintf(m, sizeof m, " : obtenu %.17g, attendu %.17g (écart %.3g)", obtenu.x, attendu.x, obtenu.x - attendu.x);
      diffs.push_back(ch + m);
    }
    return;
  }
  if (attendu.type != Valeur::TABLEAU && attendu.type != Valeur::OBJET) {
    const bool egal = obtenu.type == attendu.type
      && (attendu.type == Valeur::NUL || (attendu.type == Valeur::BOOLEEN && obtenu.b == attendu.b) || (attendu.type == Valeur::TEXTE && obtenu.s == attendu.s));
    if (!egal) diffs.push_back(ch + " : obtenu " + obtenu.texte() + ", attendu " + attendu.texte());
    return;
  }
  if (obtenu.type != attendu.type) { diffs.push_back(ch + " : obtenu " + obtenu.texte() + ", attendu " + attendu.texte()); return; }
  if (attendu.type == Valeur::TABLEAU) {
    for (size_t i = 0; i < std::min(obtenu.a.size(), attendu.a.size()); i++) memeValeur(obtenu.a[i], attendu.a[i], chemin + "[" + std::to_string(i) + "]", diffs);
    if (obtenu.a.size() != attendu.a.size()) {
      diffs.push_back(chemin + " : longueur " + std::to_string(obtenu.a.size()) + ", attendu " + std::to_string(attendu.a.size()));
    }
    return;
  }
  for (const auto& kv : attendu.o) {
    const Valeur* o = obtenu.trouver(kv.first);
    if (!o) diffs.push_back(chemin + "." + kv.first + " manque");
    else memeValeur(*o, kv.second, chemin + "." + kv.first, diffs);
  }
  for (const auto& kv : obtenu.o) if (!attendu.trouver(kv.first)) diffs.push_back(chemin + "." + kv.first + " en trop");
}

/* ---------- Suites ---------- */

struct Bilan {
  int cas = 0, echecs = 0;
  std::vector<std::string> messages;
  /* Compare un cas ; garde les messages des premiers échecs. */
  void comparer(const std::string& nom, const Valeur& obtenu, const Valeur& attendu) {
    cas++;
    std::vector<std::string> diffs;
    memeValeur(obtenu, attendu, "", diffs);
    if (diffs.empty()) return;
    echecs++;
    if (messages.size() < 30) for (const std::string& d : diffs) messages.push_back(nom + " " + d);
  }
  void verifier(const std::string& nom, bool ok, const std::string& detail = "") {
    cas++;
    if (ok) return;
    echecs++;
    if (messages.size() < 30) messages.push_back(nom + (detail.empty() ? "" : " : " + detail));
  }
};

/* Math.pow de V8 : mêmes entrées que cpp/tests/generer-reference.js. */
static void suitePow(Bilan& b) {
  const Valeur ref = lireReference("cpp/tests/reference/pow.json");
  const int n = ref["n"].entier();
  Mulberry32 h(ref["graine"].x);
  const double ys[8] = {2, 3, 1.5, 2.5, 0.5, 1, 4, 1.7};
  uint32_t e = 0x811c9dc5u;
  for (int i = 0; i < n; i++) {
    double x, y;
    switch (i % 6) {
      case 0: x = h(); y = ys[i % 8]; break;
      case 1: x = h(); y = 0.5 + 3.5 * h(); break;
      case 2: x = std::floor(h() * 1200) / 100 / 12; y = ys[(i >> 3) % 8]; break;
      case 3: x = h(); y = 1 + std::floor(h() * 12); break;
      case 4: x = h() * 100; y = -10 + 20 * h(); break;
      default: x = std::floor(h() * 13) / 12; y = 0.25 + 5 * h(); break;
    }
    const double r = v8pow(x, y);
    unsigned char o[8];
    std::memcpy(o, &r, 8);   // petit-boutiste, comme Float64Array sur x86
    for (unsigned char c : o) { e ^= c; e *= 0x01000193u; }
  }
  b.verifier("empreinte de " + std::to_string(n) + " puissances", e == static_cast<uint32_t>(ref["empreinte"].x),
             "obtenu " + std::to_string(e) + ", attendu " + ref["empreinte"].texte());
}

static void suiteConstantes(Bilan& b) {
  const Valeur ref = lireReference("cpp/tests/reference/constantes.json");
  const Ia2K K;
  for (const auto& kv : ref.o) {
    const ChampIa2K* c = nullptr;
    for (int i = 0; i < NB_CHAMPS_IA2K; i++) if (kv.first == CHAMPS_IA2K[i].nom) c = &CHAMPS_IA2K[i];
    if (!c) { b.verifier(kv.first, false, "absente de Ia2K (cpp/src/ia2.hpp)"); continue; }
    b.comparer(kv.first, Valeur(K.*(c->champ)), kv.second);
  }
  for (int i = 0; i < NB_CHAMPS_IA2K; i++) {
    if (!ref.trouver(CHAMPS_IA2K[i].nom)) b.verifier(CHAMPS_IA2K[i].nom, false, "absente de IA2_K (js/ia2.js)");
  }
}

static void suiteRegles(Bilan& b) {
  for (const Valeur& p : lireReference("tests/reference/regles.json").a) {
    const Etat st = etatDepuisJson(p["etat"]);
    const int me = p["me"].entier(), d1 = p["d"][0].entier(), d2 = p["d"][1].entier();
    b.comparer(p["nom"].s, calculRegles(st, me, d1, d2), p["attendu"]);
    Coups moves;
    genMoves(st, me, d1, d2, moves);
    bool quinze = true;
    for (int i = 0; i < moves.n; i++) {
      int s = moves.c[i].off;
      for (int t = 0; t < 25; t++) s += moves.c[i].final[t];
      if (s != 15) quinze = false;
    }
    b.verifier(p["nom"].s + " (15 dames après chaque coup)", quinze);
  }
}

static void suiteIa2(Bilan& b) {
  const Ia2K K;
  for (const Valeur& p : lireReference("tests/reference/ia2.json").a) {
    const Etat st = etatDepuisJson(p["etat"]);
    b.comparer(p["nom"].s, calculIa2(st, p["me"].entier(), p["d"][0].entier(), p["d"][1].entier(), K), p["attendu"]);
  }
}

static void suiteTenir(Bilan& b) {
  const Ia2K K;
  for (const Valeur& p : lireReference("tests/reference/tenir.json").a) {
    const Etat st = etatDepuisJson(p["etat"]);
    b.comparer(p["nom"].s, calculTenir(st, p["me"].entier(), p["d"][0].entier(), p["d"][1].entier(), K), p["attendu"]);
  }
}

static void suiteMarque(Bilan& b) {
  const Ia2K K;
  for (const Valeur& p : lireReference("tests/reference/marque.json").a) {
    const Etat st = etatDepuisJson(p["etat"]);
    const bool affilee[2] = {p["affilee"][0].b, p["affilee"][1].b};
    b.comparer(p["nom"].s, calculMarque(st, p["me"].entier(), p["d"][0].entier(), p["d"][1].entier(), affilee, p["refaits"].entier(), K), p["attendu"]);
  }
}

static void suitePartie(Bilan& b) {
  const Valeur ref = lireReference("tests/reference/partie.json");
  b.comparer("partie", calculPartie(ref["graine"].x, ref["demiTours"].entier(), Ia2K{}), ref["trace"]);
}

static void suiteAncienne(Bilan& b) {
  const Valeur ref = lireReference("cpp/tests/reference/ancienne.json");
  int i = 0;
  for (const Valeur& p : ref.a) {
    const Etat st = etatDepuisJson(p["etat"]);
    const int me = p["me"].entier(), d1 = p["d"][0].entier(), d2 = p["d"][1].entier();
    Coups moves;
    genMoves(st, me, d1, d2, moves);
    Mulberry32 alea(i + 1);
    const int n0 = moves.n ? aiChooseMove(st, me, d1, d2, moves, 0, &alea) : -1;
    const int n2 = moves.n ? aiChooseMove(st, me, d1, d2, moves, 2) : -1;
    Etat st2 = st;
    st2.trous[0] = (i * 5) % 13;
    st2.trous[1] = (i * 7) % 13;
    st2.affilee[0] = i % 2 == 0;
    st2.affilee[1] = i % 3 == 0;
    auto choix = [](bool aller) { return Valeur(aller ? "aller" : "tenir"); };
    const Valeur obtenu = Valeur::objet()
      .mettre("niveau0", texteCoupOuNull(moves, n0))
      .mettre("niveau2", texteCoupOuNull(moves, n2))
      .mettre("deuxPlis", n2 >= 0 && moves.c[n2].off != 15 ? nb(twoPly(applyMoveSim(st, me, moves.c[n2]), me)) : Valeur())
      .mettre("plyValue", Valeur::tableau().pousser(nb(plyValue(st, 0))).pousser(nb(plyValue(st, 1))))
      .mettre("trou", Valeur::tableau().pousser(choix(aiTrouDecision(st, me, true))).pousser(choix(aiTrouDecision(st, me, false))))
      .mettre("ecrire", choix(aiTrouDecisionEcrire(st2, me, i % 2 == 0, i % 3)));
    b.comparer(p["nom"].s, obtenu, p["attendu"]);
    i++;
  }
}

static void suiteMatchs(Bilan& b) {
  for (const Valeur& m : lireReference("cpp/tests/reference/matchs.json").a) {
    const Valeur& args = m["args"];
    const ResultatMatch r = matchCommeJs(std::stoi(args[0].s), args[1].s, args[2].s, std::stod(args[3].s));
    const Valeur obtenu = Valeur::tableau().pousser(r.ligneGagne()).pousser(r.ligneEcart()).pousser(r.ligneTenir(false));
    b.comparer(args[0].s + " " + args[1].s + " " + args[2].s + " " + args[3].s, obtenu, m["lignes"]);
  }
}

int main(int argc, char** argv) {
#ifdef _WIN32
  SetConsoleOutputCP(CP_UTF8);
#endif
  const std::vector<std::pair<std::string, std::function<void(Bilan&)>>> suites = {
    {"pow", suitePow}, {"constantes", suiteConstantes}, {"regles", suiteRegles}, {"ia2", suiteIa2},
    {"tenir", suiteTenir}, {"marque", suiteMarque}, {"partie", suitePartie}, {"ancienne", suiteAncienne}, {"matchs", suiteMatchs},
  };
  std::vector<std::string> demandees(argv + 1, argv + argc);
  if (demandees.size() == 1 && demandees[0] == "--liste") {
    for (const auto& s : suites) std::printf("%s\n", s.first.c_str());
    return 0;
  }
  for (const std::string& d : demandees) {
    bool connue = false;
    for (const auto& s : suites) connue = connue || s.first == d;
    if (!connue) { std::fprintf(stderr, "suite inconnue : %s (--liste)\n", d.c_str()); return 2; }
  }
  int echecs = 0;
  for (const auto& s : suites) {
    if (!demandees.empty() && std::find(demandees.begin(), demandees.end(), s.first) == demandees.end()) continue;
    Bilan b;
    const auto t0 = std::chrono::steady_clock::now();
    try {
      s.second(b);
    } catch (const std::exception& e) {
      b.echecs++;
      b.messages.push_back(std::string("exception : ") + e.what());
    }
    const double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    std::printf("%-11s %s : %d cas, %d échec%s (%.1f s)\n", s.first.c_str(), b.echecs ? "ÉCHEC" : "ok   ", b.cas, b.echecs, b.echecs > 1 ? "s" : "", sec);
    for (const std::string& m : b.messages) std::printf("    %s\n", m.c_str());
    std::fflush(stdout);
    echecs += b.echecs;
  }
  return echecs ? 1 : 0;
}
