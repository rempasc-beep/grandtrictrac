'use strict';
/* Nouvelle IA dans la page : ses calculs sont répartis entre plusieurs web workers
   (js/ia2-worker.js), pour aller plus vite et ne pas figer l'écran pendant que l'ordinateur
   réfléchit. Le résultat est exactement celui de ia2ChooseMove, ia2DecisionTrou et ia2DecisionMarque (js/ia2.js) :
   les coups, puis les 21 jets des simulations de « tenir », sont partagés entre les workers et
   les résultats remis dans l'ordre.
   Sans worker (navigateur qui n'en a pas, page ouverte en file://, worker en panne), le calcul
   se fait dans la page, comme avant. */
const IA2P = (() => {
  let workers = null, panne = false, suivant = 0;
  const attente = new Map();   // id → { ok, ko }

  function abandonner(raison) {
    panne = true;
    if (workers) for (const w of workers) w.terminate();
    workers = null;
    for (const a of attente.values()) a.ko(raison);
    attente.clear();
  }
  function pool() {
    if (workers || panne) return workers;
    if (typeof Worker === 'undefined') { panne = true; return null; }
    try {
      const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
      workers = [];
      for (let i = 0; i < n; i++) {
        const w = new Worker('js/ia2-worker.js');
        w.onmessage = e => {
          const a = attente.get(e.data.id);
          if (!a) return;
          attente.delete(e.data.id);
          if (e.data.err) a.ko(e.data.err); else a.ok(e.data.r);
        };
        w.onerror = e => { e.preventDefault(); abandonner('worker : ' + (e.message || 'erreur')); };
        workers.push(w);
      }
    } catch (e) { abandonner(String(e)); }
    return workers;
  }
  function envoyer(w, msg) {
    return new Promise((ok, ko) => {
      const id = ++suivant;
      attente.set(id, { ok, ko });
      w.postMessage(Object.assign({ id }, msg));
    });
  }
  /* Calcule f(i) pour chaque i de 0 à n − 1 : les indices sont distribués tour à tour aux
     workers (msg : le reste du message), ou calculés dans la page par seul(i) sans worker. */
  async function repartir(n, msg, seul) {
    const ws = pool();
    if (ws) {
      try {
        const parts = ws.map(() => []);
        for (let i = 0; i < n; i++) parts[i % ws.length].push(i);
        const res = await Promise.all(parts.map((idx, k) => idx.length ? envoyer(ws[k], Object.assign({ idx }, msg)) : []));
        const r = new Array(n);
        parts.forEach((idx, k) => idx.forEach((i, m) => { r[i] = res[k][m]; }));
        return r;
      } catch (e) {
        if (typeof console !== 'undefined') console.warn('Nouvelle IA : calcul sans worker', e);
        abandonner(String(e));
      }
    }
    return Array.from({ length: n }, (_, i) => seul(i));
  }

  /* Équivalent de ia2ChooseMove. */
  async function choisirCoup(st, me, d1, d2, moves) {
    const uniq = dedupeMoves(moves);
    if (uniq.length === 1) return uniq[0];
    /* poids des jans, avant le coup : calculés une fois ici, communs à tous les coups */
    const v1 = IA2_K.POIDS_PLEINS ? ia2PoidsJans(st, me, IA2_K) : {};
    const scores = await repartir(uniq.length, { type: 'coups', st, me, moves: uniq, v1 },
      i => ia2ScoreCoup(st, me, uniq[i], IA2_K, v1));
    return ia2Meilleur(uniq, scores);
  }
  /* Valeur de tenir : les parts des 21 jets de l'adversaire après notre coup, dans l'ordre.
     msg : message des workers, complété ici ; part(sT, premier, j) : le même calcul dans la page. */
  async function valeurTenir(st, me, d1, d2, moves, ev, msg, part) {
    const sT = ia2EtatTenir(st, me, ev);
    const coup = moves.length ? await choisirCoup(sT, me, d1, d2, moves) : null;
    const premier = ia2JouerCoupTenir(sT, me, coup);
    const parts = await repartir(IA2_JETS.length, Object.assign({ sT, me, premier }, msg), j => part(sT, premier, j));
    let v = 0;
    for (const x of parts) v += x;
    return v;
  }
  /* Équivalent de ia2DecisionTrou(…).choix. */
  async function decisionTrou(st, me, d1, d2, moves, ev) {
    const v = await valeurTenir(st, me, d1, d2, moves, ev, { type: 'tenir' },
      (sT, premier, j) => ia2TenirJet(sT, me, premier, j, IA2_K));
    return ia2ChoixTenir(v).choix;
  }
  /* Équivalent de ia2DecisionMarque(…).choix. */
  async function decisionMarque(st, me, d1, d2, moves, ev, refaits) {
    const v = await valeurTenir(st, me, d1, d2, moves, ev, { type: 'marque', refaits },
      (sT, premier, j) => ia2MarqueJet(sT, me, premier, refaits, j, IA2_K));
    return ia2ChoixMarque(st, me, refaits, v).choix;
  }
  /* Lance les workers d'avance (chargement des scripts) quand une partie à ce niveau commence. */
  function prechauffer() { pool(); }

  return { choisirCoup, decisionTrou, decisionMarque, prechauffer };
})();
