#pragma once
/* Lecteur JSON minimal pour les tests (références de tests/reference et cpp/tests/reference). */
#include <charconv>
#include <cstdio>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace json {

struct Valeur {
  enum Type { NUL, BOOLEEN, NOMBRE, TEXTE, TABLEAU, OBJET } type = NUL;
  bool b = false;
  double x = 0;
  std::string s;
  std::vector<Valeur> a;
  std::vector<std::pair<std::string, Valeur>> o;

  Valeur() = default;
  Valeur(bool v) : type(BOOLEEN), b(v) {}
  Valeur(int v) : type(NOMBRE), x(v) {}
  Valeur(long v) : type(NOMBRE), x(static_cast<double>(v)) {}
  Valeur(double v) : type(NOMBRE), x(v) {}
  Valeur(const char* v) : type(TEXTE), s(v) {}
  Valeur(std::string v) : type(TEXTE), s(std::move(v)) {}
  static Valeur tableau() { Valeur v; v.type = TABLEAU; return v; }
  static Valeur objet() { Valeur v; v.type = OBJET; return v; }

  Valeur& pousser(Valeur v) { a.push_back(std::move(v)); return *this; }
  Valeur& mettre(const std::string& k, Valeur v) { o.emplace_back(k, std::move(v)); return *this; }
  const Valeur* trouver(const std::string& k) const {
    for (const auto& kv : o) if (kv.first == k) return &kv.second;
    return nullptr;
  }
  const Valeur& operator[](const std::string& k) const {
    const Valeur* v = trouver(k);
    if (!v) throw std::runtime_error("clé absente : " + k);
    return *v;
  }
  const Valeur& operator[](size_t i) const { return a.at(i); }
  int entier() const { return static_cast<int>(x); }

  /* Texte JSON compact (pour les messages). */
  std::string texte() const {
    switch (type) {
      case NUL: return "null";
      case BOOLEEN: return b ? "true" : "false";
      case NOMBRE: { char t[40]; std::snprintf(t, sizeof t, "%.17g", x); return t; }
      case TEXTE: return "\"" + s + "\"";
      case TABLEAU: {
        std::string r = "[";
        for (size_t i = 0; i < a.size(); i++) r += (i ? "," : "") + a[i].texte();
        return r + "]";
      }
      case OBJET: {
        std::string r = "{";
        for (size_t i = 0; i < o.size(); i++) r += (i ? ",\"" : "\"") + o[i].first + "\":" + o[i].second.texte();
        return r + "}";
      }
    }
    return "";
  }
};

class Lecteur {
 public:
  explicit Lecteur(const std::string& t) : t_(t) {}
  Valeur lire() {
    Valeur v = valeur();
    blancs();
    if (i_ != t_.size()) erreur("texte en trop");
    return v;
  }

 private:
  const std::string& t_;
  size_t i_ = 0;

  [[noreturn]] void erreur(const char* m) { throw std::runtime_error(std::string("JSON : ") + m + " à l'octet " + std::to_string(i_)); }
  void blancs() { while (i_ < t_.size() && (t_[i_] == ' ' || t_[i_] == '\n' || t_[i_] == '\r' || t_[i_] == '\t')) i_++; }
  bool mot(const char* m) {
    size_t n = 0;
    while (m[n]) n++;
    if (t_.compare(i_, n, m) != 0) return false;
    i_ += n;
    return true;
  }
  Valeur valeur() {
    blancs();
    if (i_ >= t_.size()) erreur("fin inattendue");
    const char c = t_[i_];
    if (c == '{') return objet();
    if (c == '[') return tableau();
    if (c == '"') return Valeur(chaine());
    if (mot("true")) return Valeur(true);
    if (mot("false")) return Valeur(false);
    if (mot("null")) return Valeur();
    return nombre();
  }
  Valeur objet() {
    Valeur v = Valeur::objet();
    i_++;
    blancs();
    if (i_ < t_.size() && t_[i_] == '}') { i_++; return v; }
    for (;;) {
      blancs();
      if (i_ >= t_.size() || t_[i_] != '"') erreur("clé attendue");
      std::string k = chaine();
      blancs();
      if (i_ >= t_.size() || t_[i_] != ':') erreur("':' attendu");
      i_++;
      v.mettre(k, valeur());
      blancs();
      if (i_ < t_.size() && t_[i_] == ',') { i_++; continue; }
      if (i_ < t_.size() && t_[i_] == '}') { i_++; return v; }
      erreur("',' ou '}' attendu");
    }
  }
  Valeur tableau() {
    Valeur v = Valeur::tableau();
    i_++;
    blancs();
    if (i_ < t_.size() && t_[i_] == ']') { i_++; return v; }
    for (;;) {
      v.pousser(valeur());
      blancs();
      if (i_ < t_.size() && t_[i_] == ',') { i_++; continue; }
      if (i_ < t_.size() && t_[i_] == ']') { i_++; return v; }
      erreur("',' ou ']' attendu");
    }
  }
  static void utf8(std::string& r, unsigned cp) {
    if (cp < 0x80) r += static_cast<char>(cp);
    else if (cp < 0x800) { r += static_cast<char>(0xC0 | (cp >> 6)); r += static_cast<char>(0x80 | (cp & 0x3F)); }
    else if (cp < 0x10000) {
      r += static_cast<char>(0xE0 | (cp >> 12)); r += static_cast<char>(0x80 | ((cp >> 6) & 0x3F)); r += static_cast<char>(0x80 | (cp & 0x3F));
    } else {
      r += static_cast<char>(0xF0 | (cp >> 18)); r += static_cast<char>(0x80 | ((cp >> 12) & 0x3F));
      r += static_cast<char>(0x80 | ((cp >> 6) & 0x3F)); r += static_cast<char>(0x80 | (cp & 0x3F));
    }
  }
  unsigned hex4() {
    if (i_ + 4 > t_.size()) erreur("\\u incomplet");
    unsigned v = 0;
    for (int k = 0; k < 4; k++) {
      const char c = t_[i_++];
      v = v * 16 + (c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : 99);
      if (v > 0xFFFF) erreur("\\u invalide");
    }
    return v;
  }
  std::string chaine() {
    std::string r;
    i_++;
    while (i_ < t_.size() && t_[i_] != '"') {
      char c = t_[i_++];
      if (c != '\\') { r += c; continue; }
      if (i_ >= t_.size()) erreur("échappement incomplet");
      c = t_[i_++];
      switch (c) {
        case '"': r += '"'; break;
        case '\\': r += '\\'; break;
        case '/': r += '/'; break;
        case 'b': r += '\b'; break;
        case 'f': r += '\f'; break;
        case 'n': r += '\n'; break;
        case 'r': r += '\r'; break;
        case 't': r += '\t'; break;
        case 'u': {
          unsigned cp = hex4();
          if (cp >= 0xD800 && cp < 0xDC00 && i_ + 1 < t_.size() && t_[i_] == '\\' && t_[i_ + 1] == 'u') {
            i_ += 2;
            const unsigned bas = hex4();
            cp = 0x10000 + ((cp - 0xD800) << 10) + (bas - 0xDC00);
          }
          utf8(r, cp);
          break;
        }
        default: erreur("échappement inconnu");
      }
    }
    if (i_ >= t_.size()) erreur("chaîne non terminée");
    i_++;
    return r;
  }
  Valeur nombre() {
    double v = 0;
    const auto r = std::from_chars(t_.data() + i_, t_.data() + t_.size(), v);
    if (r.ec != std::errc()) erreur("nombre invalide");
    i_ = static_cast<size_t>(r.ptr - t_.data());
    return Valeur(v);
  }
};

inline Valeur lire(const std::string& texte) { return Lecteur(texte).lire(); }

}  // namespace json
