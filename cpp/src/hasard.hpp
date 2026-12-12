#pragma once
/* Hasard reproductible.
   - Mulberry32 : celui de ia2Hasard (js/ia2.js) et de tools/match.js, au bit près.
   - SplitMix64 : un hasard par partie pour les matchs en parallèle (état de 64 bits : les
     suites de deux parties ne se recouvrent pas en pratique). */
#include <cmath>
#include <cstdint>

namespace tt {

/* ToInt32 de JavaScript (x | 0). */
inline int32_t versInt32(double x) {
  if (!std::isfinite(x)) return 0;
  double m = std::fmod(std::trunc(x), 4294967296.0);
  if (m < 0) m += 4294967296.0;
  return static_cast<int32_t>(static_cast<uint32_t>(m));
}

/* Source de hasard dans [0, 1), comme Math.random. */
struct Aleatoire {
  virtual double operator()() = 0;
  virtual ~Aleatoire() = default;
};

struct Mulberry32 final : Aleatoire {
  uint32_t s;
  explicit Mulberry32(double graine) : s(static_cast<uint32_t>(versInt32(graine))) {}
  double operator()() override {
    s += 0x6D2B79F5u;
    uint32_t t = (s ^ (s >> 15)) * (1u | s);
    t = (t + (t ^ (t >> 7)) * (61u | t)) ^ t;
    return static_cast<double>(t ^ (t >> 14)) / 4294967296.0;
  }
};

struct SplitMix64 final : Aleatoire {
  uint64_t x;
  explicit SplitMix64(uint64_t graine) : x(graine) {}
  uint64_t suivant() {
    x += 0x9E3779B97F4A7C15ull;
    uint64_t z = x;
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
    return z ^ (z >> 31);
  }
  double operator()() override { return static_cast<double>(suivant() >> 11) * (1.0 / 9007199254740992.0); }
};

/* Un dé : 1 + Math.floor(hasard() * 6). */
template <class H>
inline int lancerDe(H& h) { return 1 + static_cast<int>(std::floor(h() * 6)); }

}  // namespace tt
