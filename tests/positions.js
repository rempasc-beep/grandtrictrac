'use strict';
/* Positions décrites à la main pour les tests : dames de chaque camp dans sa propre numérotation
   (b0 : Blanc, b1 : Vert ; la flèche t de Vert est la flèche 25 − t de Blanc), les dames qui
   manquent pour faire 15 au talon. me : joueur qui a jeté, d : dés. */

/* Un cas par événement marqué au jet, repris des scènes de tools/scenes-indicateurs.js
   (attendu : genres d'événements, bénéficiaire et points). */
const SCENES_REGLES = {
  'battre-simple': { me: 0, d: [3, 4], b0: { 7: 1, 6: 1 }, b1: { 15: 1 } },
  'tout-d-une-vide': { me: 0, d: [5, 3], b0: { 4: 1 }, b1: { 13: 1 } },
  'tout-d-une-propre': { me: 0, d: [3, 4], b0: { 3: 1, 6: 2 }, b1: { 15: 1 } },
  'petit-jan': { me: 0, d: [4, 2], b0: { 15: 1 }, b1: { 4: 1 } },
  'son-petit-jan': { me: 0, d: [2, 3], b0: { 1: 14, 2: 1 }, b1: { 21: 1 } },
  'a-faux': { me: 0, d: [3, 4], b0: { 14: 1 }, b1: { 4: 1, 8: 2, 7: 2 } },
  'a-faux-doublet': { me: 0, d: [3, 3], b0: { 10: 1 }, b1: { 9: 1, 12: 2 } },
  'vert-tout-d-une': { me: 1, d: [5, 3], b0: { 13: 1 }, b1: { 4: 1 } },
  'vert-a-faux': { me: 1, d: [4, 2], b0: { 5: 1, 9: 2, 7: 2 }, b1: { 14: 1 } },
  'coin-battu': { me: 0, d: [6, 5], b0: { 12: 2, 7: 1, 8: 1 } },
  'coin-par-puissance': { me: 0, d: [6, 5], b0: { 7: 1, 8: 1 } },
  'deux-tables': { me: 0, d: [6, 4], b0: { 1: 13, 6: 1, 9: 1 } },
  'contre-deux-tables': { me: 0, d: [6, 4], b0: { 1: 13, 6: 1, 9: 1 }, b1: { 12: 2 } },
  'mezeas': { me: 0, d: [4, 1], b0: { 1: 13, 12: 2 } },
  'contre-mezeas': { me: 0, d: [4, 1], b0: { 1: 13, 12: 2 }, b1: { 12: 2 } },
  'six-tables': { me: 0, d: [5, 6], b0: { 1: 11, 2: 1, 3: 1, 4: 1, 5: 1 }, lances: [[1, 2, 3, 4], []] },
  'plein-petit-jan': { me: 0, d: [5, 2], b0: { 1: 5, 2: 2, 3: 2, 4: 3, 5: 2, 6: 1 } },
  'plein-grand-jan': { me: 0, d: [3, 1], b0: { 1: 3, 7: 3, 8: 2, 9: 2, 10: 1, 11: 2, 12: 2 } },
  'plein-conserve': { me: 0, d: [2, 1], b0: { 1: 3, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2 } },
  'plein-retour': { me: 0, d: [3, 2], b0: { 12: 2, 17: 1, 19: 2, 20: 2, 21: 2, 22: 1, 23: 2, 24: 2 }, b1: { 23: 5, 22: 3 }, off: [0, 7] },
  'sortie': { me: 0, d: [3, 2], b0: { 23: 1 }, b1: { 23: 15 }, off: [14, 0] },
  'jan-qui-ne-peut': { me: 0, d: [6, 5], b1: { 19: 2, 18: 2 } },
  'sonnez-ne-peut': { me: 0, d: [6, 6], b1: { 18: 2 } },
  'rencontre': { me: 1, d: [4, 3], opts: { rencontre: true }, premiersJets: [{ by: 0, dice: [3, 4] }] },
  'pile-de-misere': { me: 0, d: [3, 2], b0: { 12: 13, 10: 1, 9: 1 }, opts: { pile: true } },
  'pile-conservee': { me: 0, d: [6, 5], b0: { 12: 15 }, b1: { 8: 2, 7: 2, 6: 2, 5: 2, 4: 2, 3: 2 }, opts: { pile: true } },
  'margot': { me: 0, d: [4, 2], b0: { 12: 1, 14: 1, 10: 1 }, b1: { 10: 1, 8: 1 }, opts: { margot: true } },
};

/* Tenir ou s'en aller : les scènes types de tools/tenir-exemples.js (Blanc jette, avant de
   marquer ; plus de jan de six tables). */
const SANS_SIX_TABLES = [[1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1]];
const SCENES_TENIR = {
  A: { me: 0, d: [1, 2], points: [8, 0], bredouille: [true, false], lances: SANS_SIX_TABLES,
    b0: { 4: 1, 5: 1, 6: 1, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2 }, b1: { 1: 7, 2: 2, 3: 2, 4: 2, 5: 2 } },
  A2: { me: 0, d: [6, 6], points: [8, 0], bredouille: [true, false], lances: SANS_SIX_TABLES,
    b0: { 4: 1, 5: 1, 6: 1, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2 }, b1: { 1: 7, 2: 2, 3: 2, 4: 2, 5: 2 } },
  B: { me: 0, d: [3, 1], points: [10, 0], bredouille: [true, false], lances: SANS_SIX_TABLES,
    b0: { 1: 5, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 }, b1: { 1: 11, 2: 1, 3: 1, 4: 1, 5: 1 } },
  C: { me: 0, d: [6, 5], points: [11, 0], bredouille: [true, false], lances: SANS_SIX_TABLES,
    b0: { 1: 6, 2: 2, 3: 1, 4: 1, 7: 1, 8: 2, 9: 1, 11: 1 }, b1: { 1: 3, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 7: 1, 8: 1 } },
  D: { me: 0, d: [1, 2], points: [10, 0], bredouille: [true, false], lances: SANS_SIX_TABLES,
    b0: { 17: 1, 18: 2, 19: 2, 20: 2, 21: 2, 22: 2, 23: 2, 24: 2 }, b1: { 9: 2, 10: 2, 11: 2, 12: 2, 13: 2, 14: 2, 15: 3 } },
  E: { me: 0, d: [1, 2], points: [8, 0], bredouille: [true, false], lances: SANS_SIX_TABLES,
    b0: { 5: 1, 6: 2, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2 }, b1: { 3: 1, 5: 2, 6: 2, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2 } },
};

/* Partie à écrire, quand s'en aller gagne le marqué : trois scènes ci-dessus, chacune sans bredouille,
   en petite et en grande bredouille (trous et affilee avant le jet ; refaits qui précèdent). */
const SCENES_MARQUE = {};
for (const nom of ['B', 'C', 'D']) {
  const s = SCENES_TENIR[nom];
  SCENES_MARQUE[`${nom} sans bredouille`] = { ...s, trous: [6, 3], affilee: [false, false], refaits: 0 };
  SCENES_MARQUE[`${nom} petite`] = { ...s, trous: [6, 3], affilee: [true, false], refaits: 0 };
  SCENES_MARQUE[`${nom} grande`] = { ...s, trous: [11, 3], affilee: [true, false], refaits: 0 };
}
SCENES_MARQUE['B petite, après un refait'] = { ...SCENES_MARQUE['B petite'], refaits: 1 };

/* Nouvelle IA : exemples d'IA-CONSTRUCTION.md. */
const SCENES_IA2 = {
  /* Poids des jans calculés avant le coup : 5 dames au talon, flèche 2 vide, flèches 3 à 6 à
     2, 2, 3 et 2 dames, une dame en 7 ; jet 6-1. */
  'petit-jan-a-un-du-plein': { me: 0, d: [6, 1], b0: { 1: 5, 3: 2, 4: 2, 5: 3, 6: 2, 7: 1 } },
  /* Survie : 4 dames au talon, flèche 2 vide, flèches 3 à 6 garnies, 3 dames dans le grand jan. */
  'survie-fleche-2-vide': { me: 0, d: [3, 1], b0: { 1: 4, 3: 2, 4: 2, 5: 2, 6: 2, 7: 1, 8: 1, 9: 1 } },
  'debut': { me: 0, d: [6, 5] },
  'debut-doublet': { me: 1, d: [4, 4], b0: { 1: 12, 5: 1, 7: 2 } },
};

module.exports = { SCENES_REGLES, SCENES_TENIR, SCENES_MARQUE, SCENES_IA2 };
