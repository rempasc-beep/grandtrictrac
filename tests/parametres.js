'use strict';
/* Taille de la référence des tests de non-régression (tests/generer-reference.js). */
module.exports = {
  POSITIONS_REGLES: 150,   // positions tirées de parties pour les règles
  GRAINE_REGLES: 1,
  POSITIONS_IA2: 60,       // positions tirées de parties pour la nouvelle IA (survie à 3 jets : coûteux)
  GRAINE_IA2: 2,
  GRAINE_PARTIE: 3,
  DEMI_TOURS_PARTIE: 400,  // partie de la nouvelle IA contre l'ancienne (au plus ces demi-tours)
};
