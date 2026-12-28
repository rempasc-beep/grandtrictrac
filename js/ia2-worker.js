'use strict';
/* Worker de la nouvelle IA (js/ia2.js) : calcule une part d'une décision, hors du fil de la page,
   pour qu'elle ne se fige pas. Plusieurs workers travaillent ensemble (js/ia2-parallele.js).
   Messages reçus : { id, type, idx, ... } ; réponse : { id, r } (un résultat par indice de idx)
   ou { id, err }.
   - 'coups' { st, me, moves, v1, idx } : scores ia2ScoreCoup des coups moves[i], i dans idx
     (v1 : poids des jans avant le coup, calculés par la page) ;
   - 'tenir' { sT, me, premier, idx } : parts ia2TenirJet de la valeur de tenir, jets j dans idx ;
   - 'marque' { sT, me, premier, refaits, idx } : de même avec ia2MarqueJet (partie à écrire). */
importScripts('rules.js', 'ecrire.js', 'ia2.js');

onmessage = e => {
  const d = e.data;
  try {
    let r;
    if (d.type === 'coups') {
      r = d.idx.map(i => ia2ScoreCoup(d.st, d.me, d.moves[i], IA2_K, d.v1));
    } else if (d.type === 'tenir') {
      r = d.idx.map(j => ia2TenirJet(d.sT, d.me, d.premier, j, IA2_K));
    } else if (d.type === 'marque') {
      r = d.idx.map(j => ia2MarqueJet(d.sT, d.me, d.premier, d.refaits, j, IA2_K));
    } else throw new Error('type inconnu : ' + d.type);
    postMessage({ id: d.id, r });
  } catch (err) {
    postMessage({ id: d.id, err: String(err && err.message || err) });
  }
};
