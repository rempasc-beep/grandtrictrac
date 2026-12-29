'use strict';
/* ============================================================
   « Voir ce qu'aurait fait l'IA » : option de l'écran d'accueil, au niveau « nouvelle IA » seulement.
   Pendant que le joueur joue, la nouvelle IA choisit son propre coup pour le même jet. Le coup du
   joueur fini (et pas encore validé), le tablier dit que l'IA aurait joué pareil, ou offre un bouton
   « Qu'aurait joué l'IA ? » : les dames reviennent à la position d'avant le coup (phase 'avis'),
   le coup du joueur en flèches pleines, celui de l'IA en flèches pointillées. « Détail » ouvre la
   comparaison des deux scores, critère par critère (js/ia2-detail.js).
   L'option s'applique aussitôt, même en cours de partie : elle ne change rien au jeu.
   ============================================================ */
const AVIS_KEY = 'trictrac.avis';
const AVIS = {
  on: false,      // choix de l'écran d'accueil
  cur: null,      // avis sur le jet en cours : { st : position et marque d'avant le coup, mv : coup de l'IA, null pendant le calcul }
  aide: null,     // « ? » du détail dont l'explication est affichée
  retour: null,   // pendant la phase 'avis' : ce qu'il faut remettre en la quittant
};
const avisActif = () => AVIS.on && G.level === LEVEL_IA2;

function avisInit() {
  try { AVIS.on = localStorage.getItem(AVIS_KEY) === '1'; } catch (e) { /* stockage indisponible */ }
  $('opt-avis').checked = AVIS.on;
  $('opt-avis').addEventListener('change', e => {
    AVIS.on = e.target.checked;
    try { localStorage.setItem(AVIS_KEY, AVIS.on ? '1' : '0'); } catch (err) { /* stockage indisponible */ }
    if (AVIS.on) avisPreparer();
    if (G.st) renderAll();
  });
  $('btn-avis-fermer').addEventListener('click', avisCacherDetail);
  deplacable($('avis-detail'), [$('avis-titre')]);
  /* explication d'une ligne : elle s'efface dès qu'on touche ailleurs ou que le tableau défile */
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.avis-aide')) avisCacherAide(); });
  $('avis-corps').addEventListener('scroll', avisCacherAide);
  window.addEventListener('resize', avisPlacerAide);
}

/* ---------- Le coup de l'IA ---------- */
/* nouveau jet, ou partie quittée : plus d'avis */
function avisOublier() {
  AVIS.cur = null; AVIS.retour = null;
  avisCacherDetail();
}
/* Lance le calcul (une fois par jet) : la position est celle d'avant le coup, avec la marque du
   moment, comme quand la nouvelle IA joue elle-même. */
function avisPreparer() {
  if (!avisActif() || AVIS.cur || !['move', 'confirm', 'after'].includes(G.phase)) return;
  if (G.turn !== G.human || !G.dice || !G.turnStart || !G.moves || !G.moves.length) return;
  const h = G.human, st = cloneState(G.st);
  st.b[h] = Int8Array.from(G.turnStart.b[h]);
  st.off[h] = G.turnStart.off[h];
  const A = AVIS.cur = { st, mv: null };
  IA2P.choisirCoup(st, h, G.dice[0], G.dice[1], G.moves).then(mv => {
    if (AVIS.cur !== A) return;   // jet suivant, ou partie quittée pendant le calcul
    A.mv = mv;
    if (G.phase === 'confirm' || G.phase === 'after') renderAll();
  });
}
const memeArrivee = (mv, m, off) => mv.off === off && mv.final.every((n, p) => n === m[p]);
/* Ce qu'on affiche une fois le coup du joueur fini : élément de rangée de boutons (buttonRow), ou null. */
function avisItem() {
  const A = AVIS.cur, h = G.human;
  if (!avisActif() || !A || G.turn !== h || !G.prefix.length) return null;
  /* écran tactile avec les écoles : la rangée est partagée avec Annuler et École, textes courts */
  const court = MOBILE.matches && ecoleOn() ? 'Court' : '';
  if (!A.mv) return { label: t('avisCalcul' + court), texte: true };
  if (memeArrivee(A.mv, G.st.b[h], G.st.off[h])) return { label: t('avisPareil' + court), texte: true };
  return { label: t('avisBtn' + court), title: t('avisBtnTitle'), dark: true, onClick: avisOuvrir };
}

/* ---------- Comparaison sur le tablier ---------- */
function avisOuvrir() {
  const A = AVIS.cur, h = G.human, st = G.st;
  if (!A || !A.mv || (G.phase !== 'confirm' && G.phase !== 'after')) return;
  AVIS.retour = { phase: G.phase, ok: G.okCallback, b: st.b[h], off: st.off[h] };
  A.joueur = { steps: G.prefix.slice(), final: Int8Array.from(st.b[h]), off: st.off[h] };
  A.ia = avisVariante(A.mv, G.prefix);
  st.b[h] = Int8Array.from(A.st.b[h]);
  st.off[h] = A.st.off[h];
  G.phase = 'avis'; G.okCallback = null; G.selected = null;
  renderAll();
}
function avisFermer() {
  const R = AVIS.retour, h = G.human;
  if (G.phase !== 'avis' || !R) return;
  AVIS.retour = null;
  avisCacherDetail();
  G.st.b[h] = R.b; G.st.off[h] = R.off;
  G.phase = R.phase; G.okCallback = R.ok;
  renderAll();
}
/* Un même coup peut se jouer par des pas différents : celui qui en partage le plus avec le joueur,
   pour que seules les vraies différences ressortent. */
function avisVariante(mv, prefix) {
  let best = mv, bn = -1;
  for (const x of G.moves) {
    if (!memeArrivee(x, mv.final, mv.off)) continue;
    const reste = prefix.slice();
    let n = 0;
    for (const s of x.steps) {
      const i = reste.findIndex(r => r.from === s.from && r.to === s.to);
      if (i >= 0) { reste.splice(i, 1); n++; }
    }
    if (n > bn) { bn = n; best = x; }
  }
  return best;
}
/* couleurs : le coup du joueur dans celle de ses dames, celui de l'IA dans la sienne */
const avisPal = c => HINT_PAL[skin(c)];
/* Flèches des deux coups (renderBoard, phase 'avis'), et dames fictives à leurs arrivées. */
function renderAvis(svg) {
  const A = AVIS.cur;
  if (!A || !A.ia) return;
  const g = el('g', { 'pointer-events': 'none' }, svg), gZ = el('g', {}, g), gA = el('g', {}, g);
  const tracer = (steps, pal, o) => {
    const parties = {}, venues = {};
    for (const tr of jDameTrails({ who: G.human, steps })) {
      const i = parties[tr.from] = (parties[tr.from] || 0) + 1;
      const a = slotXY(tr.from, Math.max(0, Math.min(stackAt(tr.from), MAX_SHOWN) - i));
      let b;
      if (tr.to === OFF) b = { x: TRAY_X + TRAY_W / 2, y: trayY(tr.c) + TRAY_H / 2, top: a.top };
      else {
        const n = stackAt(tr.to) + (venues[tr.to] || 0);
        venues[tr.to] = (venues[tr.to] || 0) + 1;
        b = slotXY(tr.to, Math.min(n, MAX_SHOWN - 1));
        if (n < MAX_SHOWN) hintGhost(gZ, b, pal);
      }
      hintArrow(gA, [a, b], pal, Object.assign({}, o, { bend: (o.bend || 0) + 22 * (i - 1) }));
    }
  };
  /* celles de l'IA plus courbées : un pas commun aux deux coups montre ses deux flèches */
  tracer(A.joueur.steps, avisPal(G.human), { opacity: 0.8 });
  tracer(A.ia.steps, avisPal(G.ai), { opacity: 0.95, dashed: true, bend: 55 });
}
/* Légende à gauche des dés, boutons à droite. */
function drawAvisBoutons(svg) {
  const g = el('g', { 'pointer-events': 'none' }, svg);
  const L = TXT(54, 48), gap = TXT(28, 18), items = [[t('avisVotreCoup'), G.human, false], [t('avisCoupIA'), G.ai, true]];
  const largeurs = f => items.map(([s]) => L + 10 + textWidth(s, f));
  let fs = TXT(16, 24), ws = largeurs(fs);
  while (fs > 11 && ws[0] + ws[1] + gap > ROW_AVIS[1] - ROW_AVIS[0]) ws = largeurs(--fs);
  let x = (ROW_AVIS[0] + ROW_AVIS[1] - ws[0] - ws[1] - gap) / 2;
  items.forEach(([s, c, dashed], i) => {
    const pal = avisPal(c), y = BH / 2, line = { x1: x, y1: y, x2: x + L - 14, y2: y, stroke: pal.line, 'stroke-width': 6 };
    if (dashed) line['stroke-dasharray'] = '12 7';
    el('line', line, g);
    el('polygon', { points: `${x + L},${y} ${x + L - 17},${y - 10} ${x + L - 17},${y + 10}`, fill: pal.line }, g);
    centeredText(x + L + 10 + (ws[i] - L - 10) / 2, y, s, { 'font-size': fs, 'font-weight': 'bold', fill: IVORY }, g);
    x += ws[i] + gap;
  });
  buttonRow(svg, [
    { label: t('avisRetour'), title: t('avisRetourTitle'), primary: true, onClick: avisFermer },
    { label: t('avisDetail'), title: t('avisDetailTitle'), dark: true, onClick: avisBasculerDetail },
  ], ROW_RIGHT[0], ROW_RIGHT[1], 'start');
}

/* ---------- Détail des deux scores ---------- */
const avisDetailVisible = () => !$('avis-detail').classList.contains('hidden');
function avisCacherDetail() { avisCacherAide(); $('avis-detail').classList.add('hidden'); }
function avisBasculerDetail() {
  if (avisDetailVisible()) { avisCacherDetail(); return; }
  avisEcrireDetail();
  /* dans la moitié du tablier où l'on joue le moins : les flèches restent visibles */
  const A = AVIS.cur;
  let haut = 0, n = 0;
  for (const s of [...A.joueur.steps, ...A.ia.steps]) for (const p of [s.from, s.to]) { n++; if (p > COIN) haut++; }
  $('avis-detail').dataset.place = 2 * haut > n ? 'bas' : 'haut';
  $('avis-detail').classList.remove('hidden');
}
/* 1,3 → « +1,3 » ; un chiffre après la virgule (un point en anglais), vrai signe moins */
function avisNombre(v, signe) {
  if (!Number.isFinite(v)) return (v < 0 ? '−' : signe ? '+' : '') + '∞';
  const a = Math.abs(v).toFixed(1);
  const s = Number(a) === 0 ? '' : v < 0 ? '−' : signe ? '+' : '';
  return s + (LANG === 'fr' ? a.replace('.', ',') : a);
}
/* nom d'un critère de ia2DetailCoup */
function avisCritere(cle) {
  const [fam, x, jan] = cle.split(':');
  const noms = t('janNoms'), parLo = { 1: noms.petit, 7: noms.grand, 19: noms.retour };
  switch (fam) {
    case 'cases': return t('avisCases', parLo[x]);
    case 'perdu': return t('avisPerdu', parLo[x]);
    case 'prochain': return t('avisProchain', parLo[x]);
    case 'coin': return t('avisCoin');
    case 'prochaincoin': return t('avisProchainCoin');
    case 'sorties': return t('avisSorties');
  }
  if (x === 'battre') return t('avisBattues');
  if (x === 'faux') return t('avisFaux');
  if (x === 'coin') return t('avisCoinBattu');
  return t(fam === 'lui' ? 'avisLui' : 'avisMoi', jEvLabel({ kind: x, jan, n: 1 }));
}
/* constante de l'IA, telle quelle : « 0,75 », « 3 » */
function avisConst(v) {
  const s = String(Number(v.toFixed(2)));
  return LANG === 'fr' ? s.replace('.', ',') : s;
}

/* Explication du calcul d'une ligne (l : ligne de ia2ComparerCoups C) : paragraphes. La règle, avec les
   constantes de IA2_K, puis le calcul de chaque coup. */
function avisExplication(l, C) {
  const K = IA2_K, n = avisConst, [fam, x] = l.cle.split(':'), W = K.POIDS_PLEINS;
  const j = C.jans.find(z => String(z.lo) === x);
  const deux = f => [t('vous') + t('jSep') + f(l.a), t('avisIA') + t('jSep') + f(l.b)];
  /* valeur moyenne aux jets où le critère joue */
  const parJet = c => (c.n36 ? t('avisCalcJets', c.n36, avisNombre(c.v * 36 / c.n36), avisNombre(c.v)) : avisNombre(0));
  switch (fam) {
    case 'cases':
      return [t('avisExpCases', n(K.C_CASE_FAITE), n(K.C_DEMI_FAITE)), t('avisExpPoids', n(W), n(j.rang), Math.round(100 * j.survie)),
        ...deux(c => t('avisCalcCases', avisSigne(c.v / (W * j.rang * j.survie)), n(W), n(j.rang), Math.round(100 * j.survie), avisNombre(c.v)))];
    case 'perdu':
      return [t('avisExpPerdu', n(K.C_JAN_PERDU)), t('avisExpPoids', n(W), n(j.rang), Math.round(100 * j.survie)),
        ...deux(c => (c.v ? t('avisCalcCases', avisSigne(-K.C_JAN_PERDU), n(W), n(j.rang), Math.round(100 * j.survie), avisNombre(c.v)) : avisNombre(0)))];
    case 'prochain':
      return [t('avisExpProchain', n(K.C_CASE), n(K.C_DEMI)), t('avisExpPoids', n(W), n(j.rang), Math.round(100 * j.survie)), ...deux(parJet)];
    case 'coin': return [t('avisExpCoin', n(K.BONUS_COIN), n(W), n(K.BONUS_COIN * W))];
    case 'prochaincoin': return [t('avisExpProchainCoin', n(K.BONUS_COIN_PROCHAIN), n(W), n(K.BONUS_COIN_PROCHAIN * W)), ...deux(parJet)];
    case 'sorties': return [t('avisExpSorties')];
  }
  const st = AVIS.cur.st, qui = fam === 'lui' ? G.ai : G.human, p = st.points[qui];
  const vaut = Math.min(p + 4, 12);
  return [t(fam === 'lui' ? 'avisExpLui' : 'avisExpMoi'),
    t('avisExpImportance', n(K.VALEUR_TROU), fam === 'lui', p, vaut, avisNombre((vaut === 12 ? K.VALEUR_TROU : ia2ValeurPoints(vaut)) - ia2ValeurPoints(p))),
    t('avisExpBonus', n(K.BONUS_BREDOUILLE_PREMIER), n(K.BONUS_BREDOUILLE_SECOND), n(K.BONUS_DEBREDOUILLE)),
    ...deux(parJet)];
}
const avisSigne = v => (v < 0 ? '−' : '') + avisConst(Math.abs(v));

/* Petit « ? » d'une ligne : l'explication au survol, au clavier (focus) ou d'un toucher ; un second
   toucher la referme. */
function avisBoutonAide(nom, textes) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'avis-aide';
  b.textContent = '?';
  b.setAttribute('aria-label', t('avisAide', nom));
  let ouverte = false;   // déjà affichée au début du toucher
  b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') avisMontrerAide(b, nom, textes()); });
  b.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') avisCacherAide(); });
  b.addEventListener('pointerdown', e => { ouverte = e.pointerType !== 'mouse' && AVIS.aide === b; });
  b.addEventListener('focus', () => avisMontrerAide(b, nom, textes()));
  b.addEventListener('blur', avisCacherAide);
  b.addEventListener('click', () => { if (ouverte) avisCacherAide(); else avisMontrerAide(b, nom, textes()); ouverte = false; });
  return b;
}
function avisMontrerAide(b, titre, textes) {
  const box = $('avis-bulle');
  AVIS.aide = b;
  box.innerHTML = '';
  box.append(Object.assign(document.createElement('b'), { textContent: titre }));
  for (const s of textes) box.append(Object.assign(document.createElement('p'), { textContent: s }));
  box.classList.remove('hidden');
  avisPlacerAide();
}
/* sous le « ? », ou au-dessus s'il n'y a pas la place ; toujours dans la fenêtre */
function avisPlacerAide() {
  const box = $('avis-bulle'), b = AVIS.aide;
  if (!b) return;
  const r = b.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, M = 6;
  const haut = r.bottom + M + h <= window.innerHeight - M ? r.bottom + M : r.top - M - h;
  box.style.left = Math.max(M, Math.min(window.innerWidth - w - M, r.left - 24)) + 'px';
  box.style.top = Math.max(M, Math.min(window.innerHeight - h - M, haut)) + 'px';
  /* fenêtre trop basse pour l'un comme pour l'autre : à côté, pour ne pas couvrir le « ? » */
  const c = box.getBoundingClientRect();
  if (c.top < r.bottom && c.bottom > r.top) box.style.left = Math.min(window.innerWidth - w - M, r.right + M) + 'px';
}
const avisAideVisible = () => !$('avis-bulle').classList.contains('hidden');
function avisCacherAide() { AVIS.aide = null; $('avis-bulle').classList.add('hidden'); }

function avisEcrireDetail() {
  avisCacherAide();
  const A = AVIS.cur, box = $('avis-corps');
  if (!A || !A.ia) return;
  const C = A.compare || (A.compare = ia2ComparerCoups(A.st, G.human, A.joueur, A.ia));
  box.innerHTML = '';
  box.style.setProperty('--avis-ia', avisPal(G.ai).ink);
  box.style.setProperty('--avis-vous', avisPal(G.human).ink);
  const add = (tag, cls, txt, parent) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = txt;
    parent.append(e);
    return e;
  };
  const table = add('table', 'avis-table', undefined, box);
  const tr0 = add('tr', '', undefined, add('thead', '', undefined, table));
  for (const s of ['', t('vous'), t('avisIA'), t('avisEcart')]) add('th', '', s, tr0);
  const corps = add('tbody', '', undefined, table);
  const cellule = (tr, x) => {
    const td = add('td', '', avisNombre(x.v), tr);
    if (x.n36) add('small', '', t('avisJets', x.n36, x.pts ? avisNombre(x.pts).replace(/[.,]0$/, '') : ''), td);
  };
  const ligne = (nom, a, b, ecart, cls, aide) => {
    const tr = add('tr', cls, undefined, corps);
    add('th', '', nom + '\u00a0', tr).append(avisBoutonAide(nom, aide));
    cellule(tr, a); cellule(tr, b);
    add('td', 'avis-ecart', avisNombre(ecart, true), tr);
  };
  const groupe = (titre, lignes, cls) => {
    if (!lignes.length) return;
    add('th', '', titre, add('tr', 'avis-groupe ' + cls, undefined, corps)).colSpan = 4;
    for (const l of lignes) ligne(avisCritere(l.cle), l.a, l.b, l.ecart, cls, () => avisExplication(l, C));
  };
  /* seuls les critères qui départagent les deux coups sont détaillés ; les autres, sur une ligne */
  const net = l => Math.abs(l.ecart) >= 0.05, reste = C.lignes.filter(l => !net(l));
  groupe(t('avisPourIA'), C.lignes.filter(l => net(l) && l.ecart > 0), 'pour-ia');
  groupe(t('avisPourVous'), C.lignes.filter(l => net(l) && l.ecart < 0).reverse(), 'pour-vous');
  const somme = k => ({ v: reste.reduce((s, l) => s + l[k].v, 0), n36: 0 });
  if (reste.length) ligne(t('avisReste'), somme('a'), somme('b'), reste.reduce((s, l) => s + l.ecart, 0), 'avis-reste',
    () => [t('avisExpReste'), ...reste.map(l => avisCritere(l.cle) + t('jSep') + `${avisNombre(l.a.v)} / ${avisNombre(l.b.v)}`)]);
  ligne(t('avisTotal'), { v: C.a }, { v: C.b }, C.ecart, 'avis-total', () => [t('avisExpTotal')]);
  if (Math.abs(C.ecart) < 1e-9) add('p', '', t('avisEgaux'), box);
  if (C.jans.length) add('p', '', t('avisJans', C.jans.map(j =>
    t('avisJan', t('janNoms')[IA2_NOM_JAN[j.lo]], Math.round(100 * j.survie))).join(', ')), box);
  add('p', 'avis-note', t('avisNote', IA2_K.VALEUR_TROU), box);
}
