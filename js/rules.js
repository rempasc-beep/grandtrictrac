'use strict';
/* ============================================================
   Moteur de règles du grand trictrac
   Convention : chaque joueur possède un tableau b[c][1..24] exprimé
   dans SA propre numérotation (1 = talon, 12 = coin de repos,
   13 = coin adverse, 19..24 = jan de retour = petit jan adverse).
   La flèche t du joueur c correspond à la flèche 25-t de l'adversaire.
   ============================================================ */
const WHITE = 0, BLACK = 1;
const TALON = 1, COIN = 12, ADV_COIN = 13, OFF = 25;
const PLAYER_NAMES = ['Blanc', 'Vert'];
const JANS = { petit: [1, 2, 3, 4, 5, 6], grand: [7, 8, 9, 10, 11, 12], retour: [19, 20, 21, 22, 23, 24] };
const JAN_LABEL = { petit: 'petit jan', grand: 'grand jan', retour: 'jan de retour' };
const TROUS_PARTIE = 12;
/* Jans optionnels (non joués par défaut) : jan de rencontre, pile de misère, Margot la fendue. */
const DEFAULT_OPTS = { rencontre: false, pile: false, margot: false };

function newState(opts) {
  const st = {
    opts: Object.assign({}, DEFAULT_OPTS, opts),
    b: [new Int8Array(25), new Int8Array(25)],
    off: [0, 0],
    points: [0, 0],
    trous: [0, 0],
    bredouille: [false, false],
    lances: [[], []],        // dés des trois premiers jets de la relevée (jan de six tables)
    trouPending: [0, 0],
    premierTrou: null,       // joueur qui a marqué le premier trou de la partie (pavillon)
    ecrire: false,           // marqué d'une partie à écrire : les trous n'ont pas de limite (js/ecrire.js)
    affilee: [false, false], // le joueur a fait tous ses trous d'affilée (l'adversaire n'en a pas marqué depuis son premier)
    enfilade: null,          // série de trous d'un joueur, grand jan plein (annonce, compterEnfilade de js/ui.js)
    releve: 1,
    premiersJets: [],        // dés des deux premiers jets de la partie (jan de rencontre)
  };
  resetRelevee(st);
  return st;
}

function resetRelevee(st) {
  for (let c = 0; c < 2; c++) {
    st.b[c].fill(0);
    st.b[c][TALON] = 15;
    st.off[c] = 0;
    st.lances[c] = [];
    st.trouPending[c] = 0;
  }
}

function cloneState(st) {
  return {
    opts: st.opts,
    b: [Int8Array.from(st.b[0]), Int8Array.from(st.b[1])],
    off: st.off.slice(),
    points: st.points.slice(),
    trous: st.trous.slice(),
    bredouille: st.bredouille.slice(),
    lances: st.lances.map(a => a.slice()),
    trouPending: st.trouPending.slice(),
    premierTrou: st.premierTrou,
    ecrire: st.ecrire,
    affilee: st.affilee.slice(),
    enfilade: st.enfilade && Object.assign({}, st.enfilade),
    releve: st.releve,
    premiersJets: st.premiersJets,
  };
}

function allInLast(m, off) {
  let s = off;
  for (let p = 19; p <= 24; p++) s += m[p];
  return s === 15;
}

/* Le jan `key` est-il plein (deux dames au moins sur chacune de ses six flèches) ? */
function isPlein(m, key) {
  for (const p of JANS[key]) if (m[p] < 2) return false;
  return true;
}

/* Nombre de jans que le coup remplit (pleins faits, et non conservés). */
function pleinsFaits(before, after) {
  let n = 0;
  for (const key in JANS) if (isPlein(after, key) && !isPlein(before, key)) n++;
  return n;
}

/* Nombre de jans pleins avant le coup et toujours pleins après. */
function pleinsConserves(before, after) {
  let n = 0;
  for (const key in JANS) if (isPlein(before, key) && isPlein(after, key)) n++;
  return n;
}

/* Le joueur dont les dames sont m peut-il encore remplir le jan des flèches lo..lo+5 ?
   Une dame ne faisant qu'avancer, il lui faut au moins 2k dames en deçà de la
   k-ième flèche du jan (talon et flèches précédentes comprises). */
function canStillFill(m, lo) {
  let n = 0;
  for (let p = 1; p < lo; p++) n += m[p];
  for (let k = 1; k <= 6; k++) {
    n += m[lo + k - 1];
    if (n < 2 * k) return false;
  }
  return true;
}

/* Flèches (numérotation de me) où me ne peut pas poser de dame : celles que tient
   l'adversaire, et ses jans tant qu'il peut encore les remplir : son grand jan
   (ses flèches 7..12 = nos 13..18) et son petit jan (ses 1..6 = nos 19..24).
   blocked.held(t) : flèche tenue par l'adversaire. Une flèche vide d'un jan qu'il peut
   encore remplir sert de repos à une dame qui joue tout d'une : on y passe sans s'y arrêter. */
function blockedFn(st, me) {
  const th = st.b[1 - me];
  const grand = canStillFill(th, 7), petit = canStillFill(th, 1);
  const held = t => th[25 - t] > 0;
  const blocked = t => held(t) || (grand && t >= 13 && t <= 18) || (petit && t >= 19);
  blocked.held = held;
  return blocked;
}

/* Destination d'un pas (1..24, 25 = sortie) ou 0 si illégal.
   blocked(t) : flèche interdite (voir blockedFn).
   flags : état transitoire dans le coup (prise / abandon du coin en cours) ; une dame seule
   arrivée sur son coin vide (pendingTake) peut en repartir : elle n'y fait que passer, tout d'une.
   flags.transit : le pas peut s'arrêter sur une flèche vide d'un jan adverse encore remplissable,
   ou sur le coin adverse vide, à condition que la même dame en reparte aussitôt (tout d'une). */
function stepDest(m, off, blocked, from, die, flags) {
  if (m[from] === 0) return 0;
  if (from === COIN && m[COIN] === 1 && !flags.pendingLeave && !flags.pendingTake) return 0;
  const to = from + die;
  if (to > 24) {
    if (!allInLast(m, off)) return 0;
    if (to > OFF) { for (let q = 19; q < from; q++) if (m[q] > 0) return 0; }
    return OFF;
  }
  /* le coin adverse, vide, n'est qu'une case de passage tout d'une, comme un jan adverse fermé */
  if ((to === ADV_COIN || blocked(to)) && !(flags.transit && !blocked.held(to))) return 0;
  if (to === COIN && m[COIN] === 1 && !flags.pendingTake) return 0;
  return to;
}

/* Tous les coups légaux (séquences de pas) pour le joueur me avec les dés d1,d2.
   Les doublets ne se jouent que deux fois. On doit jouer le plus de dés possible.
   Une dame seule peut passer par son coin vide en jouant tout d'une, sans s'y arrêter.
   Une dame peut aussi passer, tout d'une, par une flèche vide d'un jan que l'adversaire peut
   encore remplir, ou par le coin adverse vide, sans s'y arrêter : ce pas de passage est marqué transit.
   Chaque coup : { steps:[{from,to,die,transit?}], final:Int8Array, off, puissance } */
function genMoves(st, me, d1, d2) {
  const m0 = st.b[me], th = st.b[1 - me];
  const thAt = t => th[25 - t];
  /* Flèches, dans la numérotation de me : held[t] tenue par l'adversaire ; barre[t] où l'on
     ne peut pas s'arrêter (tenue, jan adverse encore remplissable, coin adverse), comme
     blockedFn et stepDest, calculées une fois pour tout le coup. */
  const grand = canStillFill(th, 7), petit = canStillFill(th, 1);
  const held = new Uint8Array(25), barre = new Uint8Array(25);
  for (let t = 1; t <= 24; t++) {
    held[t] = th[25 - t] > 0 ? 1 : 0;
    barre[t] = held[t] || t === ADV_COIN || (grand && t >= 13 && t <= 18) || (petit && t >= 19) ? 1 : 0;
  }
  const out = [];
  const m = Int8Array.from(m0);
  let off = st.off[me];

  /* Destination d'un pas (comme stepDest) ou 0. transit : premier dé, le pas peut s'arrêter sur
     une flèche barrée non tenue si la même dame en repart aussitôt (tout d'une) ; take, leave :
     prise ou abandon du coin en cours (une dame seule arrivée sur son coin vide peut en repartir). */
  function dest(from, die, transit, take, leave) {
    if (from === COIN && m[COIN] === 1 && !leave && !take) return 0;
    const to = from + die;
    if (to > 24) {
      if (!allInLast(m, off)) return 0;
      if (to > OFF) { for (let q = 19; q < from; q++) if (m[q] > 0) return 0; }
      return OFF;
    }
    if (barre[to] && !(transit && !held[to])) return 0;
    if (to === COIN && m[COIN] === 1 && !take) return 0;
    return to;
  }
  const garder = steps => out.push({ steps, final: Int8Array.from(m), off, puissance: false });
  /* coups d'un seul dé (le second ne peut pas se jouer après lui) : ils ne comptent que si aucun
     coup ne joue les deux dés, on ne fait donc leurs dames finales qu'à la fin */
  const unDe = [];

  /* Les deux dés dans chaque ordre (un seul pour un doublet, qui ne se joue que deux fois). */
  for (let ordre = 0; ordre < (d1 === d2 ? 1 : 2); ordre++) {
    const a = ordre ? d2 : d1, b = ordre ? d1 : d2;
    for (let f1 = 1; f1 <= 24; f1++) {
      if (m[f1] === 0) continue;
      const t1 = dest(f1, a, true, false, false);
      if (!t1) continue;
      /* passage tout d'une : la même dame doit repartir ; dame seule sur le coin vide : une
         seconde l'y rejoint (prise du coin), ou elle repart ; coin à deux dames quitté par l'une :
         l'autre doit le quitter aussi */
      const pass = t1 !== OFF && barre[t1] ? t1 : 0;
      const take = t1 === COIN && m[COIN] === 0, leave = f1 === COIN && m[COIN] === 2;
      const s1 = pass ? { from: f1, to: t1, die: a, transit: true } : { from: f1, to: t1, die: a };
      m[f1]--; if (t1 === OFF) off++; else m[t1]++;
      let any = false;
      for (let f2 = 1; f2 <= 24; f2++) {
        if (m[f2] === 0) continue;
        if (leave && f2 !== COIN) continue;
        if (pass && f2 !== pass) continue;
        /* au second dé, dest refuse les flèches barrées : il ne peut pas y avoir de passage */
        const t2 = dest(f2, b, false, take, leave);
        if (!t2) continue;
        if (take && t2 !== COIN && f2 !== COIN) continue;
        /* le coup ne peut pas finir sur une prise ou un abandon du coin à moitié faits :
           ce second pas est alors illégal, et le premier dé peut rester seul jouable */
        if ((t2 === COIN && m[COIN] === 0) || (f2 === COIN && m[COIN] === 2)) continue;
        any = true;
        m[f2]--; if (t2 === OFF) off++; else m[t2]++;
        garder([s1, { from: f2, to: t2, die: b }]);
        m[f2]++; if (t2 === OFF) off--; else m[t2]--;
      }
      if (!any && !pass && !take && !leave) unDe.push(s1);
      m[f1]++; if (t1 === OFF) off--; else m[t1]--;
    }
  }

  /* On doit jouer le plus de dés possible. */
  let moves = out;
  if (!out.length) {
    for (const s1 of unDe) {
      const f = Int8Array.from(m0);
      f[s1.from]--; if (s1.to !== OFF) f[s1.to]++;
      out.push({ steps: [s1], final: f, off: st.off[me] + (s1.to === OFF ? 1 : 0), puissance: false });
    }
    /* Un seul des deux dés jouable (l'un ou l'autre, mais pas les deux) : on doit jouer le plus
       fort quand on le peut. */
    if (d1 !== d2) {
      const fort = Math.max(d1, d2);
      if (moves.some(mv => mv.steps[0].die === fort)) moves = moves.filter(mv => mv.steps[0].die === fort);
    }
  }
  /* Sortie : un nombre excédant (plus fort que nécessaire) fait sortir la dame la plus éloignée ;
     les autres nombres se jouent dans le jan quand c'est possible. On ne peut donc pas jouer l'un
     des nombres de telle sorte que l'autre ne puisse plus se jouer que comme excédant : on garde
     les coups qui jouent le moins de nombres excédants (Lois et règles du trictrac, art. VIII). */
  if (moves.length) {
    const excedants = mv => mv.steps.filter(s => s.to === OFF && s.from + s.die > OFF).length;
    const minExc = Math.min(...moves.map(excedants));
    moves = moves.filter(mv => excedants(mv) === minExc);
  }

  /* Prise de coin par puissance : coin vide, coin adverse vide, deux dames
     pourraient (fictivement) atteindre le coin adverse, et la prise naturelle
     est impossible avec ce coup. */
  if (m0[COIN] === 0 && thAt(ADV_COIN) === 0) {
    const ok = d1 !== d2 ? (m0[13 - d1] > 0 && m0[13 - d2] > 0) : m0[13 - d1] >= 2;
    const natural = moves.some(mv => mv.final[COIN] >= 2);
    if (ok && !natural) {
      const f = Int8Array.from(m0); f[13 - d1]--; f[13 - d2]--; f[COIN] += 2;
      moves.push({
        steps: [{ from: 13 - d1, to: COIN, die: d1 }, { from: 13 - d2, to: COIN, die: d2 }],
        final: f, off: st.off[me], puissance: true,
      });
    }
  }

  /* Remplir est obligatoire quand on le peut : on ne garde que les coups qui font
     le plus de pleins (prise du coin par puissance comprise).
     Un coup ne déplace que deux dames au plus : seul un jan à qui il en manque deux au plus
     peut être rempli (comme pleinsFaits, sans examiner les autres). */
  let res = moves;
  const pleinsAvant = [], aRemplir = [];
  for (const key in JANS) {
    if (isPlein(m0, key)) { pleinsAvant.push(key); continue; }
    let manque = 0;
    for (const p of JANS[key]) if (m0[p] < 2) manque += 2 - m0[p];
    if (manque <= 2) aRemplir.push(key);
  }
  const compter = (mv, keys) => { let n = 0; for (const key of keys) if (isPlein(mv.final, key)) n++; return n; };
  if (aRemplir.length) {
    const nf = res.map(mv => compter(mv, aRemplir));
    const best = Math.max(0, ...nf);
    if (best) res = res.filter((mv, i) => nf[i] === best);
  }
  /* Sortir toutes ses dames, quand on le peut, se marque au jet : le coup doit le faire. */
  if (res.some(mv => mv.off === 15)) res = res.filter(mv => mv.off === 15);
  /* On doit conserver ses pleins quand on le peut : on garde les coups qui en conservent le plus
     (comme pleinsConserves). */
  if (pleinsAvant.length) {
    const nc = res.map(mv => compter(mv, pleinsAvant));
    const bestC = Math.max(0, ...nc);
    if (bestC) res = res.filter((mv, i) => nc[i] === bestC);
  }
  /* (option) La pile de misère qui compte se marque au jet : le coup doit la faire. */
  if (st.opts.pile && pileFaite(m0, res)) res = res.filter(mv => mv.final[COIN] === 15);
  return res;
}

/* ---------- Pile de misère (option) ----------
   Toutes ses dames empilées sur son coin faute de pouvoir passer au retour. Elle ne compte
   pas si le même coup permet de passer une dame au jeu de retour (ce qui couvre aussi la
   pile « en passant », rompue par le second dé). */
function passeAuRetour(mv) { return mv.steps.some(s => s.to > COIN); }
function pileFaite(m0, moves) {
  return m0[COIN] < 15 && moves.some(mv => mv.final[COIN] === 15) && !moves.some(passeAuRetour);
}
/* Les dames hors du coin pourraient-elles toutes y arriver d'un seul jet (deux au plus,
   aucune passée au retour ni sortie) ? Filtre rapide avant de calculer les coups. */
function presDeLaPile(m, off) {
  if (off) return false;
  let n = 0;
  for (let p = 1; p <= 24; p++) {
    if (p === COIN || !m[p]) continue;
    if (p > COIN) return false;
    n += m[p];
  }
  return n >= 1 && n <= 2;
}

/* Manières de remplir chaque jan avec les dés d1,d2 (le plein se marque au jet,
   une fois par manière). Une manière : les dames qui viennent garnir les flèches
   manquantes, chacune par un dé ou tout d'une. moves : coups légaux (vérification
   exacte) ; si null, vérification approchée. Renvoie [{ jan, n }]. */
function pleinWays(st, me, d1, d2, moves) {
  const m = st.b[me], dbl = d1 === d2;
  const blocked = blockedFn(st, me);
  const res = [];
  for (const key in JANS) {
    const jan = JANS[key];
    if (isPlein(m, key)) continue;
    const need = [];
    for (const q of jan) for (let k = m[q]; k < 2; k++) need.push(q);
    if (need.length > 2) continue;
    /* candidats : listes de trajets { from, to, dice } */
    const cands = [];
    if (need.length === 1) {
      const q = need[0];
      for (const d of dbl ? [d1] : [d1, d2]) cands.push([{ from: q - d, to: q, dice: [d] }]);
      cands.push([{ from: q - d1 - d2, to: q, dice: [d1, d2] }]);
    } else {
      const [q, r] = need;
      cands.push([{ from: q - d1, to: q, dice: [d1] }, { from: r - d2, to: r, dice: [d2] }]);
      if (!dbl && q !== r) cands.push([{ from: q - d2, to: q, dice: [d2] }, { from: r - d1, to: r, dice: [d1] }]);
    }
    let n = 0;
    for (const T of cands) {
      if (T.some(t => t.from < 1) || !sourcesOk(m, jan, T)) continue;
      if (moves ? moves.some(mv => !mv.puissance && isPlein(mv.final, key) && realizes(mv.steps, T))
                : pathsOk(blocked, T)) n++;
    }
    /* prise du coin par puissance (offerte seulement si la prise naturelle est impossible) */
    if (moves && moves.some(mv => mv.puissance && isPlein(mv.final, key))) n++;
    if (n) res.push({ jan: key, n });
  }
  return res;
}
function stepIs(s, t) { return s.from === t.from && s.to === t.to && s.die === t.dice[0]; }
function realizes(S, T) {
  if (T.length === 2) {
    return S.length === 2 && T.every(t => t.dice.length === 1)
      && ((stepIs(S[0], T[0]) && stepIs(S[1], T[1])) || (stepIs(S[0], T[1]) && stepIs(S[1], T[0])));
  }
  const t = T[0];
  if (t.dice.length === 1) return S.some(s => stepIs(s, t));
  return S.length === 2 && S[0].from === t.from && S[0].to === S[1].from && S[1].to === t.to;
}
/* Les dames qui remplissent existent et ne dégarnissent ni le jan ni le coin. */
function sourcesOk(m, jan, T) {
  const use = new Map();
  for (const t of T) use.set(t.from, (use.get(t.from) || 0) + 1);
  for (const [p, k] of use) {
    if (m[p] < k) return false;
    if (jan.includes(p) && m[p] - k < 2) return false;
    if (p === COIN && m[COIN] - k === 1) return false;
  }
  return true;
}
function pathsOk(blocked, T) {
  for (const t of T) {
    if (blocked(t.to)) return false;
    if (t.dice.length === 2) {
      const ok = v => !blocked.held(v);   // repos : on peut passer par un jan adverse fermé ou le coin adverse vide
      if (!ok(t.from + t.dice[0]) && !ok(t.from + t.dice[1])) return false;
    }
  }
  return true;
}

function dedupeMoves(moves) {
  const seen = new Set(), res = [];
  for (const mv of moves) {
    const k = mv.final.join(',') + '|' + mv.off;
    if (!seen.has(k)) { seen.add(k); res.push(mv); }
  }
  return res;
}

/* Vérification rapide (approximative) : un dé est-il jouable ? */
function canPlayDie(st, me, d) {
  const m = st.b[me];
  const blocked = blockedFn(st, me);
  const flags = { pendingTake: true, pendingLeave: true };
  for (let from = 1; from <= 24; from++) {
    if (m[from] === 0) continue;
    if (from === COIN && m[COIN] < 3) continue;
    const to = stepDest(m, st.off[me], blocked, from, d, flags);
    if (to && !(to === COIN && m[COIN] < 2)) return true;
  }
  return false;
}

/* Événements marqués au moment du jet de dés (avant de jouer).
   moves : coups légaux (pour le jan qui ne peut) ; si null, approximation rapide.
   Chaque événement : { kind, who (bénéficiaire), by (joueur qui a jeté), pts, ... } */
function rollEvents(st, me, d1, d2, moves) {
  const ev = [];
  const m = st.b[me], th = st.b[1 - me];
  const thAt = t => th[25 - t];
  const dbl = d1 === d2;
  const opp = 1 - me;
  /* Les deux premières dames du coin peuvent battre une dame, mais pas le coin adverse. */
  const canLeave = p => p !== COIN || m[COIN] >= 3;
  /* Case de repos d'un battage tout d'une : à vrai si elle n'est pas tenue par
     l'adversaire (vide, à soi, ou portant une seule dame adverse) ; le coin adverse
     compte s'il est libre. */
  const passable = i => thAt(i) <= 1;

  /* Battre une dame découverte : 4 points (6 par doublet) dans la table du petit jan
     (son petit jan 1..6 ou le jan de retour 19..24), 2 (4) dans celle du grand jan.
     À faux, l'adversaire marque autant. */
  for (let t = 1; t <= 24; t++) {
    if (t === ADV_COIN || thAt(t) !== 1) continue;
    const pts = t <= 6 || t >= 19 ? (dbl ? 6 : 4) : (dbl ? 4 : 2);
    const dies = dbl ? [d1] : [d1, d2];
    for (const d of dies) {
      const p = t - d;
      if (p >= 1 && m[p] > 0) ev.push({ kind: 'battre', who: me, by: me, pts, t, d, from: p });
    }
    const p = t - d1 - d2;
    if (p >= 1 && m[p] > 0) {
      const via = passable(p + d1) ? p + d1 : (!dbl && passable(p + d2)) ? p + d2 : 0;
      if (via) ev.push({ kind: 'battre', who: me, by: me, pts, t, tout: true, d1, d2, from: p, via });
      else ev.push({ kind: 'faux', who: opp, by: me, pts, t, d1, d2, from: p });
    }
  }
  /* Battre le coin adverse : il faut avoir son propre coin, et les deux premières
     dames du coin ne peuvent y servir (seules les surnuméraires comptent). */
  if (thAt(ADV_COIN) === 0 && m[COIN] >= 2) {
    const a = 13 - d1, b = 13 - d2;
    const ok = dbl ? (a === COIN ? m[COIN] >= 4 : m[a] >= 2)
                   : (m[a] > 0 && m[b] > 0 && canLeave(a) && canLeave(b));
    if (ok) ev.push({ kind: 'coin', who: me, by: me, pts: dbl ? 6 : 4, from: [a, b] });
  }
  /* Jan de deux tables / contre-jan */
  if (m[TALON] === 13 && m[COIN] === 0 && st.off[me] === 0) {
    const pos = [];
    for (let p = 2; p <= 24; p++) for (let k = 0; k < m[p]; k++) pos.push(p);
    if (pos.length === 2) {
      const [a, b] = pos;
      /* [dame allant à son coin, dame allant au coin adverse, dé de la première, dé de la seconde] */
      const hit = [[a, b, d1, d2], [b, a, d1, d2], [a, b, d2, d1], [b, a, d2, d1]]
        .find(([x, y, dx, dy]) => x + dx === COIN && y + dy === ADV_COIN);
      if (hit) {
        const paths = [[hit[0], COIN], [hit[1], ADV_COIN]];
        if (thAt(ADV_COIN) === 0) ev.push({ kind: 'deuxtables', who: me, by: me, pts: dbl ? 6 : 4, paths });
        else ev.push({ kind: 'contre-deuxtables', who: opp, by: me, pts: dbl ? 6 : 4, paths });
      }
    }
  }
  /* Jan de mézéas / contre-jan */
  if (m[TALON] === 13 && m[COIN] === 2 && (d1 === 1 || d2 === 1)) {
    const pts = dbl ? 6 : 4;
    if (thAt(ADV_COIN) === 0) ev.push({ kind: 'mezeas', who: me, by: me, pts });
    else ev.push({ kind: 'contre-mezeas', who: opp, by: me, pts });
  }
  /* Jan de six tables : au troisième jet de la relevée, quatre dames abattues chacune sur
     une flèche différente des six premières (2 à 7), les onze autres au talon, et le jet
     permet d'abattre une dame sur chacune des deux flèches restantes. Il se marque par
     puissance, quel que soit le coup joué (jamais par doublet : les deux flèches diffèrent). */
  if (st.lances[me].length === 4 && !dbl && m[TALON] === 11) {
    let six = true;
    for (let t = 2; t <= 7 && six; t++) {
      six = t === TALON + d1 || t === TALON + d2 ? m[t] === 0 && thAt(t) === 0 : m[t] === 1;
    }
    if (six) ev.push({ kind: 'six', who: me, by: me, pts: 4 });
  }
  /* Pleins : une fois par manière de remplir */
  for (const { jan, n } of pleinWays(st, me, d1, d2, moves)) {
    ev.push({ kind: 'plein', who: me, by: me, pts: n * (dbl ? 6 : 4), jan, n });
  }
  /* Pleins conservés : le coup peut se jouer sans les rompre (ou ne peut pas se jouer) */
  for (const key in JANS) {
    if (!isPlein(m, key)) continue;
    const ok = moves ? (moves.length === 0 || moves.some(mv => isPlein(mv.final, key)))
                     : (dbl ? [d1] : [d1, d2]).every(d => !canPlayDie(st, me, d) || canPlayDieKeeping(st, me, d, key));
    if (ok) ev.push({ kind: 'conserve', who: me, by: me, pts: dbl ? 6 : 4, jan: key });
  }
  optionEvents(st, me, d1, d2, moves, ev);
  /* Sortie de toutes ses dames */
  const sortie = moves ? moves.some(mv => mv.off === 15) : canSortir(st, me, d1, d2);
  if (sortie) ev.push({ kind: 'sortie', who: me, by: me, pts: dbl ? 6 : 4 });
  /* Jan qui ne peut (pas quand la dernière dame sort : le dé restant n'a plus d'emploi) */
  /* 2 points par dé non joué, doublet ou non (le total reste donc pair). */
  if (sortie) return ev;
  let maxLen;
  if (moves) {
    maxLen = 0;
    for (const mv of moves) if (mv.steps.length > maxLen) maxLen = mv.steps.length;
  } else {
    maxLen = (canPlayDie(st, me, d1) ? 1 : 0) + (canPlayDie(st, me, d2) ? 1 : 0);
  }
  const unplayed = 2 - maxLen;
  if (unplayed > 0) ev.push({ kind: 'nepeut', who: opp, by: me, pts: unplayed * 2, n: unplayed });
  return ev;
}

/* Jans optionnels marqués au jet. */
function optionEvents(st, me, d1, d2, moves, ev) {
  const o = st.opts;
  const m = st.b[me], th = st.b[1 - me];
  const thAt = t => th[25 - t];
  const dbl = d1 === d2, opp = 1 - me;
  /* Jan de rencontre : au tout premier jet du second joueur de la partie, le même jet que
     le premier joueur (même simple ou même doublet) lui vaut 4 points (6 par doublet). */
  const pj = st.premiersJets;
  if (o.rencontre && pj.length === 1 && pj[0].by !== me) {
    const [a, b] = pj[0].dice;
    if ((a === d1 && b === d2) || (a === d2 && b === d1)) ev.push({ kind: 'rencontre', who: me, by: me, pts: dbl ? 6 : 4 });
  }
  /* Pile de misère : la faire (si elle compte), ou la conserver faute de pouvoir jouer. */
  if (o.pile && st.off[me] === 0) {
    if (m[COIN] === 15) {
      const bloque = moves ? moves.length === 0 : !canPlayDie(st, me, d1) && !canPlayDie(st, me, d2);
      if (bloque) ev.push({ kind: 'pile-conserve', who: me, by: me, pts: dbl ? 6 : 4 });
    } else if (presDeLaPile(m, 0)) {
      /* coups exacts, même pour l'IA : la situation est rare */
      if (pileFaite(m, moves || genMoves(st, me, d1, d2))) ev.push({ kind: 'pile', who: me, by: me, pts: dbl ? 6 : 4 });
    }
  }
  /* Margot la fendue : une dame pourrait venir sur une flèche vide entre deux dames seules
     de l'adversaire. L'adversaire marque 2 points (4 par doublet) par manière (par l'un ou
     l'autre dé, ou tout d'une), seulement à vrai : la case de repos doit être libre. */
  if (o.margot) {
    const passable = i => thAt(i) <= 1;
    const pts = dbl ? 4 : 2;
    for (let t = 2; t <= 23; t++) {
      if (t === COIN || t === ADV_COIN || m[t] || thAt(t) || thAt(t - 1) !== 1 || thAt(t + 1) !== 1) continue;
      for (const d of dbl ? [d1] : [d1, d2]) {
        const p = t - d;
        if (p >= 1 && m[p] > 0) ev.push({ kind: 'margot', who: opp, by: me, pts, t, d, from: p });
      }
      const p = t - d1 - d2;
      if (p >= 1 && m[p] > 0) {
        const via = passable(p + d1) ? p + d1 : (!dbl && passable(p + d2)) ? p + d2 : 0;
        if (via) ev.push({ kind: 'margot', who: opp, by: me, pts, t, tout: true, d1, d2, from: p, via });
      }
    }
  }
}

/* Les deux dés sortent-ils les dernières dames ? Une ou deux dames seulement : les coups exacts
   coûtent peu, et suivent les règles de la sortie (nombres excédants). */
function canSortir(st, me, d1, d2) {
  const m = st.b[me], off = st.off[me];
  if (off < 13 || !allInLast(m, off)) return false;
  return genMoves(st, me, d1, d2).some(mv => mv.off === 15);
}

/* Vérification rapide (approximative) : le dé d se joue-t-il sans rompre le plein du jan key ? */
function canPlayDieKeeping(st, me, d, key) {
  const m = st.b[me], jan = JANS[key];
  const blocked = blockedFn(st, me);
  const flags = { pendingTake: true, pendingLeave: true };
  for (let from = 1; from <= 24; from++) {
    if (m[from] === 0 || (jan.includes(from) && m[from] < 3)) continue;
    if (from === COIN && m[COIN] < 3) continue;
    const to = stepDest(m, st.off[me], blocked, from, d, flags);
    if (to && !(to === COIN && m[COIN] < 2)) return true;
  }
  return false;
}

/* Mémorise les dés des trois premiers jets de la relevée (jan de six tables). */
function noteLance(st, me, d1, d2) {
  if (st.lances[me].length < 6) st.lances[me].push(d1, d2);
  if (st.premiersJets.length < 2) st.premiersJets = st.premiersJets.concat([{ by: me, dice: [d1, d2] }]);
}

/* Applique un coup (simulation, sans les points) et renvoie un nouvel état. */
function applyMoveSim(st, me, mv) {
  const s = cloneState(st);
  s.b[me] = Int8Array.from(mv.final);
  s.off[me] = mv.off;
  return s;
}

function netEvents(events, me) {
  let s = 0;
  for (const e of events) s += e.who === me ? e.pts : -e.pts;
  return s;
}

/* Marque des points pour who ; gère les trous et la bredouille.
   Un trou efface les points de l'adversaire : le décompte du trou suivant repart
   donc en bredouille. Renvoie la liste des trous marqués ({who, bredouille, effaces}). */
function addPoints(st, who, pts) {
  const opp = 1 - who;
  const trous = [];
  if (pts <= 0) return trous;
  if (st.points[who] === 0) st.bredouille[who] = true;
  st.bredouille[opp] = false;
  st.points[who] += pts;
  while (st.points[who] >= 12) {
    st.points[who] -= 12;
    const br = st.bredouille[who], avant = st.trous[who];
    st.trous[who] += br ? 2 : 1;
    noteTrou(st, who, avant);
    st.trouPending[who]++;
    pavillon(st);
    trous.push({ who, bredouille: br, effaces: st.points[opp] });
    st.points[opp] = 0;
    st.bredouille[who] = true;
  }
  return trous;
}

/* who vient de marquer des trous (il en avait avant) : ses trous sont d'affilée s'il n'en avait
   aucun, et l'adversaire, interrompu, ne peut plus avoir les siens d'affilée (partie à écrire). */
function noteTrou(st, who, avant) {
  if (!st.affilee) return;
  if (avant === 0) st.affilee[who] = true;
  st.affilee[1 - who] = false;
}

/* Pavillon : planté au milieu de la bande de gauche, entre les trous de départ des deux fichets,
   tant que l'un des joueurs n'a pas de trou (celui qui en a fait ses trous d'affilée).
   Le second joueur à marquer un trou le prend et le plante dans le trou de départ que son fichet
   vient de quitter : c'est lui qui fait désormais ses trous d'affilée ; si le premier marque de
   nouveau, personne ne les fait plus et le pavillon reprend sa place au milieu (st.affilee, js/ui.js).
   st.premierTrou (joueur qui a marqué le premier trou, null : personne) est tenu à jour d'après les
   trous, qui peuvent reculer quand on rectifie une marque (école). Renvoie le joueur qui a pris
   le pavillon, ou null s'il est encore au milieu. */
function pavillon(st) {
  const a = st.trous[WHITE] > 0, b = st.trous[BLACK] > 0;
  let p = st.premierTrou;
  if (p != null && !(st.trous[p] > 0)) p = null;
  /* les deux ont des trous sans qu'on sache qui a commencé (ne devrait pas arriver) : le plus avancé */
  if (p == null && (a || b)) p = a && b ? (st.trous[WHITE] >= st.trous[BLACK] ? WHITE : BLACK) : (a ? WHITE : BLACK);
  st.premierTrou = p;
  return a && b ? 1 - p : null;
}

function applyEvents(st, events) {
  const notes = [];
  for (const e of events) {
    const trous = addPoints(st, e.who, e.pts);
    notes.push({ event: e, trous });
  }
  return notes;
}

/* Partie en douze trous finie ; un marqué de partie à écrire ne finit que quand un joueur s'en va. */
function gameOver(st) {
  return !st.ecrire && (st.trous[0] >= TROUS_PARTIE || st.trous[1] >= TROUS_PARTIE);
}

/* Texte d'un événement, flèches exprimées dans la numérotation de Blanc. */
function describeEvent(e) {
  const M = PLAYER_NAMES[e.by];
  const P = t => (e.by === WHITE ? t : 25 - t);
  switch (e.kind) {
    case 'battre':
      return e.tout
        ? `${M} bat la dame en ${P(e.t)} tout d'une (${e.d1}+${e.d2})`
        : `${M} bat la dame en ${P(e.t)} par ${e.d}`;
    case 'faux': return `${M} bat à faux la dame en ${P(e.t)} (passage barré)`;
    case 'coin': return `${M} bat le coin adverse`;
    case 'deuxtables': return `${M} fait un jan de deux tables`;
    case 'contre-deuxtables': return `${M} fait un contre-jan de deux tables`;
    case 'mezeas': return `${M} fait un jan de mézéas`;
    case 'contre-mezeas': return `${M} fait un contre-jan de mézéas`;
    case 'nepeut': return `${M} : jan qui ne peut (${e.n === 2 ? 'aucun dé jouable' : 'un dé injouable'})`;
    case 'plein': return `${M} remplit son ${JAN_LABEL[e.jan]}${e.n > 1 ? ` (${e.n} manières)` : ''}`;
    case 'conserve': return `${M} conserve le plein de son ${JAN_LABEL[e.jan]}`;
    case 'six': return `${M} fait un jan de six tables`;
    case 'sortie': return `${M} a sorti toutes ses dames`;
    case 'rencontre': return `${M} fait un jan de rencontre (même jet que l'adversaire au premier coup)`;
    case 'pile': return `${M} fait la pile de misère`;
    case 'pile-conserve': return `${M} conserve la pile de misère`;
    case 'margot': return e.tout
      ? `${M} peut visiter Margot la fendue en ${P(e.t)} tout d'une (${e.d1}+${e.d2})`
      : `${M} peut visiter Margot la fendue en ${P(e.t)} par ${e.d}`;
  }
  return e.kind;
}

if (typeof module !== 'undefined') {
  module.exports = { WHITE, BLACK, TALON, COIN, ADV_COIN, OFF, PLAYER_NAMES, JANS, JAN_LABEL, TROUS_PARTIE, DEFAULT_OPTS, pileFaite,
    newState, resetRelevee, cloneState, allInLast, isPlein, pleinsFaits, pleinsConserves, canStillFill, blockedFn, genMoves,
    dedupeMoves, canPlayDie, canPlayDieKeeping, pleinWays, canSortir, rollEvents, noteLance, applyMoveSim, netEvents, addPoints, noteTrou, pavillon, applyEvents, gameOver, describeEvent };
}
