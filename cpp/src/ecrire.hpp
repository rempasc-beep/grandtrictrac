#pragma once
/* Partie à écrire : portage de marqueFini et resultatMarque (js/ecrire.js). Toute modification
   doit être reportée ici. */
#include <algorithm>

namespace tt {

constexpr int TROUS_MARQUE = 6;   // dès qu'un joueur a six trous, s'en aller termine le marqué
constexpr int CONSOLATION = 2;

inline bool marqueFini(const int trous[2]) { return std::max(trous[0], trous[1]) >= TROUS_MARQUE; }

/* Marqué terminé avec ces trous : gagnant -1 pour un refait ; bred : 0 (sans bredouille),
   1 (petite), 2 (grande) ; points du marqué. */
struct ResultatMarque { int gagnant, bred, points; };
inline ResultatMarque resultatMarque(const int trous[2], const bool affilee[2], int refaits) {
  const int cons = CONSOLATION * (refaits + 1);
  if (trous[0] == trous[1]) return ResultatMarque{-1, 0, 0};
  const int w = trous[0] > trous[1] ? 0 : 1, tw = trous[w], tl = trous[1 - w];
  const int bred = tl == 0 || affilee[w] ? (tw >= 12 ? 2 : 1) : 0;
  const int mult = bred == 2 ? 4 : bred == 1 ? 2 : 1;
  return ResultatMarque{w, bred, (tw + cons) * mult - tl};
}

}  // namespace tt
