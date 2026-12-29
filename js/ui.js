'use strict';
/* ============================================================
   Interface : tablier SVG, dés, marque, déroulement de la partie.
   L'humain joue Blanc (en bas), l'ordinateur joue Vert (en haut) : ce sont les camps
   des règles. Le joueur peut choisir de jouer avec les dames vertes (G.swap) : il joue
   toujours en bas, seules les couleurs des deux camps sont échangées (skin).
   Toutes les flèches affichées sont dans la numérotation de Blanc.
   ============================================================ */
const G = {
  st: null, human: WHITE, ai: BLACK, level: 1,
  phase: 'init',          // init | roll | wait | mark | move | confirm | after | ecole | bulle | pause | aimark | seen | anim | tuto | marque | avis | over
  turn: WHITE, dice: null, moves: null, prefix: [], turnStart: null,
  selected: null,
  hints: null, hintsOn: false,   // indicateurs de points du dernier jet, et leur visibilité
  okCallback: null,       // suite du jeu, en attente du bouton OK (phases 'wait' et 'confirm')
  /* Réglages : ceux de la partie en cours (undoMode, opts, ecole, swap, tuto) et ceux choisis sur
     l'écran d'accueil (…Pref), qui ne s'appliquent qu'à la partie suivante (appliquerReglages). */
  undoMode: 'libre',      // règle d'annulation : touchee | deplacee | libre
  undoPref: 'libre',
  touched: false,         // (dame cliquée, dame jouée) la dame sélectionnée l'a été par le joueur : elle doit être jouée
  opts: Object.assign({}, DEFAULT_OPTS),   // jans optionnels (partagés avec l'état de la partie)
  optsPref: Object.assign({}, DEFAULT_OPTS),
  ecole: 'off', ecolePref: 'off',   // écoles (js/ecoles.js)
  tuto: true,             // tutoriel (js/tuto.js) ; le choix de l'écran d'accueil est TUTO.on
  mark: null,             // marque en cours du joueur : { c, kind: 'roll' (son jet) | 'opp' (jet adverse), S0, T, dt, fichetDone }
  decl: null,             // école que le joueur déclare : { S, dt, fichetDone, aiTrousMin, back }
  aiClaim: null,          // dernière marque de l'ordinateur : { S0, T, m, caught }
  ecoleUsed: false,       // le bouton École a servi pour ce jet
  pause: null,            // écoles : pause avant que le jeu n'avance sans le joueur (pauseEcole)
  pick: null,             // jeton ou fichet sélectionné : { kind: 'jeton' | 'fichet', c }
  rollPts: [0, 0],        // points réels du dernier jet, pour chaque joueur
  log: [],                // erreurs du jet (récapitulatif « Points réels »)
  trails: [],             // fantômes des déplacements faits par l'ordinateur (dames, jetons, fichets)
  bulleOk: null,          // fermeture de la bulle d'école (bouton OK)
  seenSwap: null,         // dames du moment, mises de côté pendant « Points réels »
  swap: false,            // le joueur a choisi les dames vertes (couleurs des camps échangées)
  colorPref: 'blanc',
  talonDroite: false,     // tablier vu en miroir : talons, casiers et départ des fichets à droite (affichage seul)
  pendingDice: null,      // dés du jet en cours d'une partie reprise : rejoués à l'identique
  aiDice: null,           // dés du dernier jet de l'ordinateur : restent au tablier, pâlis, jusqu'au jet du joueur
  /* Type de partie (écran d'accueil) : en douze trous, ou à écrire en n marqués (js/ecrire.js).
     modePref / marquesPref : choix de l'écran d'accueil, appliqués à la nouvelle partie ;
     partie : la partie en cours. fiche : marqués gagnés ({ gagnant, points, trous, cons, bred, refaits, aller }),
     refaits : refaits depuis le dernier marqué gagné, primaute : joueur qui a commencé le marqué. */
  modePref: 'douze', marquesPref: MARQUES_DEFAUT,
  partie: { mode: 'douze', n: MARQUES_DEFAUT, fiche: [], refaits: 0, primaute: WHITE },
  marqueFin: null,        // marqué qui vient de finir : { r, next } (résumé affiché, marqué suivant à lancer)
};
const ecrire = () => G.partie.mode === 'ecrire';
const ecoleOn = () => G.ecole !== 'off';
/* Le joueur peut-il défaire ce qu'il a joué ? Seulement en « annulation autorisée ». */
const undoAllowed = () => G.undoMode === 'libre';
const $ = id => document.getElementById(id);
const rnd = () => 1 + Math.floor(Math.random() * 6);

/* ---------- Géométrie ---------- */
/* Les casiers de sortie sont hors du tablier, à gauche, à côté des jans de retour (Blanc sort en haut, Vert en bas).
   Le tablier est entouré d'un cadre : bandes longues (RAIL) percées d'un trou en face de chaque flèche,
   bandes de côté (SIDE) percées de trois trous chacune ; les fichets partent des trous de la bande de gauche,
   chacun du côté de son joueur. */
/* une flèche part du bord du tablier (EDGE au-delà de TOP / BOT) et mesure 3,25 dames (ARROW_L) ;
   on n'affiche que trois dames par flèche (au-delà, le nombre est inscrit sur la dernière) ;
   l'écart entre les pointes des flèches du haut et du bas vaut 80 % d'une flèche (GAP_RATIO) :
   la hauteur du tablier (BH) en découle.
   PH : position de la pointe, comptée depuis TOP / BOT */
const R = 39, TOP = 54, EDGE = 11, ARROW_L = 3.25 * (2 * R - 4), GAP_RATIO = 0.8,
  BH = 2 * Math.round(((2 + GAP_RATIO) * ARROW_L) / 2 + TOP - EDGE);   // pair : milieu entier
const TRAY_X = 14, TRAY_W = 60, FRAME_X = TRAY_X + TRAY_W + 14, SIDE = 40, RAIL = 30,
  LEFT = FRAME_X + SIDE + 8, PW = 2 * R - 4, BAR = 50, BOT = BH - TOP;
/* flèche dessinée un peu plus large et plus longue (ARROW_PLUS) que la flèche de référence ARROW_L, qui fixe
   la hauteur du tablier : sa couleur se voit de part et d'autre des dames et au-delà de la troisième ;
   la pointe reste à l'écart des jetons de points */
const ARROW_PLUS = 8;
const MAX_SHOWN = 3, PH = Math.round(ARROW_L) - EDGE + ARROW_PLUS, ARROW_W = 40;
/* rayon d'une dame, bordure comprise : 2 px de jour entre deux dames voisines */
const DR = R - 3;
/* longueur de la zone cliquable d'une flèche : du bord du tablier au bout de la dernière dame affichée */
const HIT_L = 2 * DR + (MAX_SHOWN - 1) * (2 * R - 4);
const FRAME_T = TOP - 12 - RAIL, FRAME_W = 12 * PW + BAR + 16 + 2 * SIDE, FRAME_H = BOT - TOP + 24 + 2 * RAIL;
const BW = FRAME_X + FRAME_W + 14;
const TRAY_H = (BOT - TOP + 24) / 2 - 6;
function trayY(c) { return c === WHITE ? TOP - 12 : TOP - 12 + TRAY_H + 12; }
const MID_X = LEFT + 6 * PW + BAR / 2 + 45;   // centre des dés et du bouton OK
function colX(c) { return LEFT + c * PW + (c >= 6 ? BAR : 0); }
function geo(p) { return p <= 12 ? { col: p - 1, top: false } : { col: 24 - p, top: true }; }
/* flèche p (numérotation du joueur c) -> numérotation de Blanc */
function toWhite(c, p) { return (c === WHITE || p === OFF) ? p : 25 - p; }
function fromWhite(c, wp) { return (c === WHITE || wp === OFF) ? wp : 25 - wp; }
/* ordonnée de la i-ème dame d'une pile (0 = collée au bord du tablier) */
function slotY(top, i) { return top ? TOP - EDGE + DR + i * (2 * R - 4) : BOT + EDGE - DR - i * (2 * R - 4); }
/* marque : trous des fichets sur les bandes du cadre (Vert en haut, Blanc en bas) ;
   jetons de points au milieu du tablier, entre les pointes des flèches */
function holeY(c) { return c === BLACK ? FRAME_T + RAIL / 2 : BOT + 12 + RAIL / 2; }
/* jetons de points : rayon JR ; Vert sur la rangée du haut, Blanc sur celle du bas, à mi-chemin
   entre la pointe des flèches et les boutons du centre, assez près du jeton de bredouille
   qui attend au milieu (JETON_DY : écart vertical entre leurs centres) */
const JR = 23, JETON_DY = 60;
function jetonY(c) { return BH / 2 + (c === BLACK ? -JETON_DY : JETON_DY); }
const TALON_X = colX(0) + PW / 2;   // au départ, les trois jetons sont entre les deux talons
/* positions de 0 à 10 points, de 2 en 2, au bout des flèches (cases comptées depuis le talon, case 0) :
   0 au talon, 2 entre les pointes des cases 1 et 2, 4 entre celles des cases 3 et 4,
   6 contre la bande médiane (case 5), 8 de l'autre côté de la bande (case 6),
   10 contre la bande latérale (case 11) ; le jeton laisse 2 px de jour contre une bande */
const JETON_X = [
  TALON_X,
  colX(2),
  colX(4),
  colX(5) + PW + 4 - JR - 2,       // bord gauche de la bande médiane
  colX(6) - 4 + JR + 2,            // bord droit de la bande médiane
  colX(11) + PW + 8 - JR - 2,      // bord de la table, contre la bande latérale
];
const MARK_START_X = FRAME_X + SIDE / 2;      // trous de la bande de gauche, d'où partent les fichets
const SIDE_DY = 150;
const SIDE_HOLES = [BH / 2 - SIDE_DY, BH / 2, BH / 2 + SIDE_DY];  // trois trous par bande de côté
/* trou de départ du fichet de c : sur la bande de gauche, de son côté (Vert en haut, Blanc en bas) */
function startY(c) { return c === BLACK ? BH / 2 - SIDE_DY : BH / 2 + SIDE_DY; }
/* trou de la bande où est planté le fichet de n trous : au-delà du douzième (partie à écrire),
   il repart du premier (14 trous : deuxième trou) */
function trouPos(n) { return n > 12 && ecrire() ? (n - 1) % 12 + 1 : Math.min(n, 12); }
function markX(n) { return n <= 0 ? MARK_START_X : colX(trouPos(n) - 1) + PW / 2; }
/* position du fichet de c après n trous : trou de départ (n = 0) ou l'un des douze trous de sa bande */
function markPos(c, n) { return { x: markX(n), y: n <= 0 ? startY(c) : holeY(c) }; }

/* ---------- SVG helpers ---------- */
const NS = 'http://www.w3.org/2000/svg';
function el(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function text(x, y, str, attrs, parent) {
  const t = el('text', Object.assign({ x, y, 'text-anchor': 'middle' }, attrs), parent);
  t.textContent = str;
  return t;
}
/* Texte centré en (x, y) d'après son encre : la police de la page (Georgia) n'a que des chiffres
   elzéviriens (2 bas, 8 haut, 3 qui descend), qu'une ligne de base fixe décentre selon le nombre. */
let inkCtx = null;
const inkCache = new Map();
function inkMiddle(str, size) {
  const key = size + '|' + str;
  if (inkCache.has(key)) return inkCache.get(key);
  let dy = size * 0.35;
  try {
    inkCtx = inkCtx || document.createElement('canvas').getContext('2d');
    inkCtx.font = `bold ${size}px ${getComputedStyle(document.body).fontFamily}`;
    const m = inkCtx.measureText(str);
    if (m.actualBoundingBoxAscent || m.actualBoundingBoxDescent) dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  } catch (e) { /* valeur par défaut */ }
  inkCache.set(key, dy);
  return dy;
}
function centeredText(x, y, str, attrs, parent) {
  return text(x, y + inkMiddle(str, attrs['font-size']), str, attrs, parent);
}

/* ---------- Matières du tablier (ébène, ivoire) ---------- */
const WOOD = { ebonyLine: '#2c221b', inlay: '#efe5cc', inlayDark: '#140e0a', label: '#e9dcc0' };
/* aspect des dames, fichets et jetons de chaque camp : Blanc en ivoire, Vert en os teinté de vert */
const DAME = [
  { fill: 'url(#g-dame-w)', flat: '#ece2cb', stroke: '#b3a07a', groove: '#a08c66', ink: '#3a2e20', shine: '#fffaf0' },
  { fill: 'url(#g-dame-v)', flat: '#7d8c3c', stroke: '#4c5720', groove: '#3f481a', ink: '#1a1f06', shine: '#b2c174' },
];
/* couleur affichée du camp c : celle de son camp, ou l'autre si le joueur a choisi Vert */
const skin = c => (G.swap ? 1 - c : c);
/* nom de la couleur affichée du camp c (Blanc ou Vert) */
const colorName = c => t('players')[skin(c)];
function grad(defs, id, stops, attrs, radial) {
  const g = el(radial ? 'radialGradient' : 'linearGradient', Object.assign({ id }, attrs || {}), defs);
  for (const [o, c, op] of stops) {
    const a = { offset: o, 'stop-color': c };
    if (op !== undefined) a['stop-opacity'] = op;
    el('stop', a, g);
  }
}
function boardDefs(svg) {
  const d = el('defs', {}, svg);
  grad(d, 'g-ebony', [[0, '#1d1612'], [0.5, '#0b0807'], [1, '#18120e']], { x1: 0, y1: 0, x2: 0, y2: 1 });
  grad(d, 'g-rim', [[0, '#2a201a'], [0.5, '#130e0b'], [1, '#241b15']], { x1: 0, y1: 0, x2: 0, y2: 1 });
  grad(d, 'g-ivory', [[0, '#f1ead8'], [1, '#d8ccb0']], { x1: 0, y1: 0, x2: 1, y2: 0 });
  grad(d, 'g-green', [[0, '#4cab86'], [0.5, '#2f9268'], [1, '#22785a']], { x1: 0, y1: 0, x2: 1, y2: 0 });
  grad(d, 'g-sheen', [[0, '#fff', 0.10], [0.45, '#fff', 0.02], [1, '#fff', 0]], { x1: 0, y1: 0, x2: 0.6, y2: 1 });
  /* fichets (chevilles bombées) ; les dames et les jetons sont plats */
  grad(d, 'g-dame-w', [[0, '#fffaf0'], [0.6, '#ece2cb'], [1, '#c4b28d']], { cx: 0.4, cy: 0.35, r: 0.7 }, true);
  grad(d, 'g-dame-v', [[0, '#b2c174'], [0.6, '#7d8c3c'], [1, '#4c5720']], { cx: 0.4, cy: 0.35, r: 0.7 }, true);
  /* tige des fichets, éclairée de la gauche (g-tige-0 : ivoire, g-tige-1 : vert) */
  DAME.forEach((D, i) => grad(d, 'g-tige-' + i, [[0, D.shine], [0.45, D.flat], [1, D.groove]], { x1: 0, y1: 0, x2: 1, y2: 0 }));
}
/* dame plate, gravée de deux petits cercles concentriques autour d'un point central */
function drawDame(svg, cx, cy, c, plain) {
  const s = DAME[skin(c)], r = DR - 0.6;   // la bordure (1,2) reste dans le rayon DR
  el('circle', { cx, cy: cy + 2, r, fill: 'rgba(0,0,0,0.55)' }, svg);
  el('circle', { cx, cy, r, fill: s.flat, stroke: s.stroke, 'stroke-width': 1.2 }, svg);
  if (plain) return;   // dame portant le nombre de la pile : sans gravure, pour la lisibilité
  el('circle', { cx, cy, r: r * 0.46, fill: 'none', stroke: s.groove, 'stroke-width': 1 }, svg);
  el('circle', { cx, cy, r: r * 0.32, fill: 'none', stroke: s.groove, 'stroke-width': 1 }, svg);
  el('circle', { cx, cy, r: 1.6, fill: s.groove }, svg);
}

/* ---------- Tablier ---------- */
/* svg : tablier où dessiner (le tablier du jeu, ou celui du journal, js/journal.js) */
function renderBoard(svg = $('board')) {
  svg.setAttribute('viewBox', `0 0 ${BW} ${BH}`);
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const st = G.st;

  boardDefs(svg);
  /* talon à droite : le tablier est dessiné comme d'habitude dans un groupe retourné de gauche à
     droite ; les textes sont ensuite remis à l'endroit (redresserTextes) */
  const root = svg;
  if (G.talonDroite) svg = el('g', { transform: `matrix(-1 0 0 1 ${BW} 0)` }, root);
  /* fond noir, sans liseré clair autour du tablier */
  el('rect', { x: 0, y: 0, width: BW, height: BH, fill: '#050302', rx: 10 }, svg);
  el('rect', { x: 6, y: FRAME_T - 8, width: BW - 12, height: FRAME_H + 16, fill: 'url(#g-rim)', stroke: '#050302', 'stroke-width': 2, rx: 6 }, svg);
  /* bandes du cadre (ébène) avec un filet */
  el('rect', { x: FRAME_X, y: FRAME_T, width: FRAME_W, height: FRAME_H, fill: 'url(#g-rim)', stroke: '#050302', 'stroke-width': 2, rx: 6 }, svg);
  el('rect', { x: FRAME_X + 5, y: FRAME_T + 5, width: FRAME_W - 10, height: FRAME_H - 10, fill: 'none', stroke: WOOD.ebonyLine, 'stroke-width': 1, rx: 4 }, svg);
  /* les deux tables : fond d'ébène, en creux */
  for (const half of [0, 1]) {
    const x = colX(half * 6) - 8;
    el('rect', { x, y: TOP - 12, width: 6 * PW + 16, height: BOT - TOP + 24, fill: 'url(#g-ebony)', stroke: '#000', 'stroke-width': 2, rx: 3 }, svg);
    el('rect', { x: x + 2, y: TOP - 10, width: 6 * PW + 12, height: BOT - TOP + 20, fill: 'none', stroke: 'rgba(255,255,255,0.06)', 'stroke-width': 1, rx: 2 }, svg);
  }
  /* bande du milieu, en relief */
  const barX = colX(5) + PW + 4, barW = BAR - 8;
  el('rect', { x: barX, y: TOP - 12, width: barW, height: BOT - TOP + 24, fill: 'url(#g-rim)', stroke: '#000', 'stroke-width': 1.5, rx: 3 }, svg);
  el('line', { x1: barX + 3, y1: TOP - 8, x2: barX + 3, y2: BOT + 8, stroke: 'rgba(255,255,255,0.12)', 'stroke-width': 1 }, svg);

  /* casiers de sortie, en ébène noir */
  for (const c of [WHITE, BLACK]) {
    el('rect', { x: TRAY_X, y: trayY(c), width: TRAY_W, height: TRAY_H, fill: 'url(#g-ebony)', stroke: '#000', 'stroke-width': 2, rx: 3 }, svg);
    el('rect', { x: TRAY_X + 3, y: trayY(c) + 3, width: TRAY_W - 6, height: TRAY_H - 6, fill: 'none', stroke: 'rgba(255,255,255,0.06)', 'stroke-width': 1, rx: 2 }, svg);
  }
  const trayInk = { 'font-size': TXT(13, 16), fill: '#f0d9b5', 'font-style': 'italic' };
  text(TRAY_X + TRAY_W / 2, TOP + 20, t('tray'), trayInk, svg);
  text(TRAY_X + TRAY_W / 2, TOP + 60, String(st.off[WHITE]), { 'font-size': 26, fill: DAME[skin(WHITE)].flat, 'font-weight': 'bold', stroke: '#1a0904', 'stroke-width': 0.8 }, svg);
  text(TRAY_X + TRAY_W / 2, BOT - 8, t('tray'), trayInk, svg);
  text(TRAY_X + TRAY_W / 2, BOT - 40, String(st.off[BLACK]), { 'font-size': 26, fill: DAME[skin(BLACK)].flat, 'font-weight': 'bold', stroke: '#1a0904', 'stroke-width': 0.8 }, svg);

  renderMarque(svg);
  const sel = selectionInfo();

  for (let p = 1; p <= 24; p++) {
    const { col, top } = geo(p);
    const x0 = colX(col), cx = x0 + PW / 2;
    const dark = col % 2 === (top ? 1 : 0);
    const pts = top
      ? `${cx - ARROW_W / 2},${TOP - EDGE} ${cx + ARROW_W / 2},${TOP - EDGE} ${cx},${TOP + PH}`
      : `${cx - ARROW_W / 2},${BOT + EDGE} ${cx + ARROW_W / 2},${BOT + EDGE} ${cx},${BOT - PH}`;
    el('polygon', { points: pts, fill: dark ? 'url(#g-green)' : 'url(#g-ivory)', stroke: '#000', 'stroke-width': 0.8, 'stroke-linejoin': 'round' }, svg);
    const wn = st.b[WHITE][p], bn = st.b[BLACK][25 - p];
    const n = wn + bn, color = wn > 0 ? WHITE : BLACK;
    const shown = Math.min(n, MAX_SHOWN);
    for (let i = 0; i < shown; i++) {
      const cy = slotY(top, i);
      drawDame(svg, cx, cy, color, n > MAX_SHOWN && i === shown - 1);
    }
    if (n > MAX_SHOWN) {
      const cy = slotY(top, shown - 1);
      centeredText(cx, cy, String(n), { 'font-size': TXT(22, 26), 'font-weight': 'bold', fill: DAME[skin(color)].ink }, svg);
    }

    /* surbrillances */
    const wp = p;
    if (sel.sources.has(wp)) {
      const cy = slotY(top, shown - 1);
      /* anneau tracé à l'intérieur de la dame, pour ne pas mordre sur la voisine */
      el('circle', { cx, cy, r: DR - 2, fill: sel.selected === wp ? SEL_FILL : 'none', stroke: LISERE, 'stroke-width': 4 }, svg);
    }
    if (sel.targets.has(wp)) {
      el('polygon', { points: pts, fill: 'rgba(60,140,255,0.35)', stroke: '#2b6fd6', 'stroke-width': 3 }, svg);
      /* rond sur la place libre suivante ; flèche pleine (MAX_SHOWN dames affichées) : sur la dernière
         dame, plus petit, pour rester visible dans le liseré de la dame quand elle peut aussi partir */
      const full = shown >= MAX_SHOWN, cy = slotY(top, full ? MAX_SHOWN - 1 : shown);
      el('circle', { cx, cy, r: full ? R - 14 : R - 6, fill: 'none', stroke: '#2b6fd6', 'stroke-width': 3, 'stroke-dasharray': '6 4' }, svg);
    }

    /* zone cliquable : du bord du tablier jusqu'au bout de la troisième dame (HIT_L), un peu
       avant la pointe, sans marge (elle ne doit pas mordre sur les jetons de points) */
    const hit = el('rect', { x: x0, y: top ? TOP - EDGE : BOT + EDGE - HIT_L, width: PW, height: HIT_L, fill: 'transparent', style: 'cursor:pointer' }, svg);
    hit.addEventListener('click', () => onPointClick(wp));
  }

  /* léger reflet sur les tables */
  for (const half of [0, 1]) {
    el('rect', { x: colX(half * 6) - 8, y: TOP - 12, width: 6 * PW + 16, height: BOT - TOP + 24, fill: 'url(#g-sheen)', rx: 3, 'pointer-events': 'none' }, svg);
  }

  /* casier de sortie de Blanc cliquable */
  if (sel.targets.has(OFF)) {
    el('rect', { x: TRAY_X, y: trayY(WHITE), width: TRAY_W, height: TRAY_H, fill: 'rgba(60,140,255,0.35)', stroke: '#2b6fd6', 'stroke-width': 3, rx: 4 }, svg);
  }
  const tray = el('rect', { x: TRAY_X, y: trayY(WHITE), width: TRAY_W, height: TRAY_H, fill: 'transparent', style: 'cursor:pointer' }, svg);
  tray.addEventListener('click', () => onPointClick(OFF));

  /* dés au centre (avant le jet du joueur : ceux de l'ordinateur, pâlis, le bouton « Lancer les dés » à leur droite) */
  const dice = shownDice();
  if (dice) {
    const used = usedDice(), dy = diceLift();
    drawDie(svg, MID_X - 60, BH / 2 - 24 - dy, dice[0], used[0]);
    drawDie(svg, MID_X + 12, BH / 2 - 24 - dy, dice[1], used[1]);
    /* doublet : son nom sous les dés (Bezas, Double deux, Ternes, Carmes, Quines, Sonnez) */
    if (dice[0] === dice[1]) {
      centeredText(MID_X, doubletY(), t('doublet', dice[0]),
        { 'font-size': DOUBLET_FS(), 'font-weight': 'bold', 'font-style': 'italic', fill: IVORY, 'pointer-events': 'none',
          opacity: G.dice ? 1 : USED_DIE }, svg);
    }
  }

  if (G.phase === 'avis') renderAvis(svg);
  else if (G.phase !== 'seen' && G.phase !== 'bulle') renderTrails(svg);
  renderMarkTargets(svg);
  if (G.hints && G.hintsOn) renderHints(svg, G.hints);
  drawButtons(svg);
  if (svg !== root) redresserTextes(svg);
}
/* Tablier en miroir : chaque texte est retourné autour de son abscisse, ce qui annule le miroir
   du groupe (il est seulement déplacé) ; un texte calé à gauche de x l'est alors à droite, et
   inversement, pour rester du même côté de ce qu'il accompagne (nombre de trous près du fichet). */
const ANCRE_MIROIR = { start: 'end', end: 'start' };
function redresserTextes(g) {
  for (const n of g.querySelectorAll('text')) {
    const x = parseFloat(n.getAttribute('x')) || 0, a = n.getAttribute('text-anchor');
    n.setAttribute('transform', `matrix(-1 0 0 1 ${2 * x} 0)`);
    if (ANCRE_MIROIR[a]) n.setAttribute('text-anchor', ANCRE_MIROIR[a]);
  }
}

/* ---------- Marque : trous (fichets) et jetons de points ---------- */
/* trou de la marque ; D : aspect du camp dont la jauge passe par ce trou (trou teinté à sa couleur) */
function drawHole(svg, x, y, D) {
  if (D) { el('circle', { cx: x, cy: y, r: 6.5, fill: D.flat, stroke: D.stroke, 'stroke-width': 1.5 }, svg); return; }
  el('circle', { cx: x, cy: y, r: 6.5, fill: WOOD.inlay, stroke: '#000', 'stroke-width': 0.8 }, svg);
  el('circle', { cx: x, cy: y, r: 3, fill: WOOD.inlayDark }, svg);
}
/* Jauge des trous de c : réglette à sa couleur, du trou de départ (bande de gauche, côté des talons)
   jusqu'au fichet, en tournant au coin du cadre ; rien au-delà du fichet. Chaque tour de douze trous
   ajoute une couche translucide (JAUGE_TOUR pour le premier, JAUGE_TOUR_SUIV pour les suivants, plus
   opaques pour que la différence se voie) : les tours finis (partie à écrire, au-delà de 12) couvrent
   toute la bande, le dernier va jusqu'au fichet ; la bande fonce à chaque groupe de douze trous. */
const JAUGE_W = 14, JAUGE_R = 14, JAUGE_TOUR = 0.4, JAUGE_TOUR_SUIV = 0.55;
function drawJauge(svg, c, n) {
  if (n <= 0) return;
  const x0 = MARK_START_X, y0 = startY(c), y1 = holeY(c), s = Math.sign(y1 - y0);
  const bande = (xEnd, opacity) => el('path', {
    d: `M${x0},${y0} V${y1 - s * JAUGE_R} Q${x0},${y1} ${x0 + JAUGE_R},${y1} H${xEnd}`,
    fill: 'none', stroke: DAME[skin(c)].flat, 'stroke-width': JAUGE_W, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity }, svg);
  const tours = Math.ceil(n / 12), op = k => (k === 1 ? JAUGE_TOUR : JAUGE_TOUR_SUIV);
  for (let k = 1; k < tours; k++) bande(markX(12), op(k));
  bande(markX(n), op(tours));
}
/* Fichet de c planté dans le trou (x, y), vu de profil : tige et tête ronde, tournées vers l'extérieur
   du tablier (vers le haut sur la rangée du haut, vers le bas sur celle du bas) ; n : trous marqués,
   inscrits sur la bande à droite du fichet.
   mode : 'plein' (le fichet), 'cible' (destination du fichet sélectionné, en bleu, avec le nombre de
   trous qu'on aurait) ou 'fantome' (ancienne place, en pointillé, couleur pal) ; halo : liseré autour. */
const FICHET_L = 12, FICHET_W = 5, FICHET_HR = 6.5;
/* taille du nombre de trous : l'encre des chiffres (environ 0,73 de la taille) occupe la hauteur
   de la bande longue (RAIL), moins une marge de 2,5 de chaque côté */
const FICHET_FS = Math.floor((RAIL - 5) / 0.73);
function drawFichet(parent, c, x, y, n, mode, halo, pal) {
  /* les deux fichets ont le même sens : la tête au-dessus du trou */
  const g = el('g', {}, parent), D = DAME[skin(c)], d = -1;
  const plein = mode === 'plein', col = mode === 'cible' ? SEL_BLUE : pal && pal.line;
  const ty = y + d * FICHET_L;
  const shaft = { x: x - FICHET_W / 2, y: Math.min(y, ty), width: FICHET_W, height: FICHET_L, rx: 1.5 };
  const look = plein ? {} : { fill: col, 'fill-opacity': mode === 'cible' ? 0.45 : 0.18, stroke: col,
    'stroke-width': mode === 'cible' ? 1.2 : 2, 'stroke-dasharray': mode === 'cible' ? 'none' : '4 3' };
  if (halo) {
    const hs = { fill: 'none', stroke: halo, 'stroke-width': 7, 'stroke-linejoin': 'round' };
    el('rect', Object.assign({}, shaft, hs), g);
    el('circle', Object.assign({ cx: x, cy: ty, r: FICHET_HR }, hs), g);
  }
  if (plein) el('ellipse', { cx: x + 3, cy: y + 1.5, rx: 6, ry: 3.5, fill: 'rgba(0,0,0,0.6)' }, g);   // ombre
  el('rect', Object.assign({}, shaft, plein ? { fill: `url(#g-tige-${skin(c)})`, stroke: D.stroke, 'stroke-width': 1.2 } : look), g);
  /* collet au ras du trou */
  el('ellipse', Object.assign({ cx: x, cy: y, rx: FICHET_W / 2 + 1.8, ry: 2.2 },
    plein ? { fill: D.flat, stroke: D.stroke, 'stroke-width': 1 } : Object.assign({}, look, { fill: 'none' })), g);
  el('circle', Object.assign({ cx: x, cy: ty, r: FICHET_HR }, plein ? { fill: D.fill, stroke: D.stroke, 'stroke-width': 1.2 } : look), g);
  if (plein) {
    el('ellipse', { cx: x - FICHET_HR * 0.35, cy: ty - FICHET_HR * 0.35, rx: FICHET_HR * 0.35, ry: FICHET_HR * 0.25, fill: D.shine, opacity: 0.9 }, g);
    /* nombre de trous, aussi grand que la bande le permet (FICHET_FS) : à droite du fichet sur la bande
       longue, sous le trou sur la bande de gauche (trou de départ), qui est trop étroite à côté */
    const lab = { 'font-size': FICHET_FS, 'font-weight': 'bold', fill: D.shine, stroke: '#000', 'stroke-width': 1 };
    if (n <= 0) centeredText(x, y + 8 + FICHET_FS * 0.4, String(n), lab, g);
    else centeredText(x + FICHET_HR + 4, y, String(n), Object.assign(lab, { 'text-anchor': 'start' }), g);
  } else if (mode === 'cible') centeredText(x + 15, y, String(n), { 'font-size': TXT(12, 16), 'font-weight': 'bold', fill: '#9cc0f5' }, g);
  return g;
}
function renderMarque(svg) {
  const st = G.st, mi = markInfo();
  /* liseré d'un jeton ou d'un fichet que le joueur peut déplacer (teinté de bleu s'il est sélectionné), et clic */
  const movable = (g, kind, c, x, y, r) => {
    if (!mi.mov.has(kind + c)) return;
    const picked = G.pick && G.pick.kind === kind && G.pick.c === c;
    el('circle', { cx: x, cy: y, r, fill: picked ? SEL_FILL : 'none', stroke: LISERE, 'stroke-width': 4 }, g);
    g.setAttribute('style', 'cursor:pointer');
    g.addEventListener('click', () => pickMarker(kind, c));
  };
  /* jauges des trous, sous les trous et les fichets */
  for (const c of [BLACK, WHITE]) drawJauge(svg, c, st.trous[c]);
  /* trois trous sur chaque bande de côté (comme sur un vrai tablier) ; le trou de départ d'un fichet
     qui est parti est teinté, comme les trous passés */
  const RX = FRAME_X + FRAME_W - SIDE / 2;
  const startTint = y => [BLACK, WHITE].find(c => st.trous[c] > 0 && startY(c) === y);
  for (const y of SIDE_HOLES) {
    const c = startTint(y);
    drawHole(svg, MARK_START_X, y, c === undefined ? null : DAME[skin(c)]);
    drawHole(svg, RX, y, null);
  }
  for (const c of [BLACK, WHITE]) {
    /* bande longue percée de douze trous, en face des flèches ; trous passés teintés */
    for (let n = 1; n <= 12; n++) drawHole(svg, markX(n), holeY(c), n < trouPos(st.trous[c]) ? DAME[skin(c)] : null);
    /* fichet */
    const { x: fx, y } = markPos(c, st.trous[c]);
    const can = mi.mov.has('fichet' + c), picked = can && G.pick && G.pick.kind === 'fichet' && G.pick.c === c;
    const fichet = drawFichet(svg, c, fx, y, st.trous[c], 'plein', can ? LISERE : null);
    el('title', {}, fichet).textContent = t('fichetTitle', colorName(c), st.trous[c]);
    if (can) {   // liseré dessiné par drawFichet ; zone cliquable un peu plus large que le fichet
      el('circle', { cx: fx, cy: y - FICHET_L / 2, r: 17, fill: picked ? SEL_FILL : 'transparent' }, fichet);
      fichet.setAttribute('style', 'cursor:pointer');
      fichet.addEventListener('click', () => pickMarker('fichet', c));
    }
  }
  /* jetons de points, posés au milieu du tablier sur la rangée du joueur (Vert en haut, Blanc en bas) ;
     le jeton de bredouille n'est ajouté, à côté du sien, qu'au joueur en bredouille qui a commencé à marquer
     alors que l'adversaire avait déjà des points (avec un seul jeton, la bredouille va de soi). */
  let bred = null;
  for (const c of [BLACK, WHITE]) {
    const pts = st.points[c];
    const { x, dir } = jetonPos(pts);
    const y = jetonY(c);
    if (st.bredouille[c] && pts > 0 && st.points[1 - c] > 0) bred = { x: x + dir * (2 * JR + 4), y };
    const D = DAME[skin(c)];
    const g = drawJeton(svg, x, y, D.flat, D.stroke, D.ink,
      pts > 0 ? String(pts) : '', t('jetonTitle', colorName(c), pts));
    movable(g, 'jeton', c, x, y, JR + 4);
  }
  if (!bred) bred = { x: TALON_X, y: BH / 2 };
  drawJeton(svg, bred.x, bred.y, '#d9a441', '#6b4a24', '#3d2614', 'B', t('bredouilleJeton'));
  /* pavillon : au trou du milieu de la bande de gauche tant que personne n'a de trou */
  const pv = pavillon(st), first = st.premierTrou;
  if (first !== null) { renderPavillonAffilee(svg, st, pv); return; }
  const pg = drawPavillon(svg, MARK_START_X, BH / 2);
  el('title', {}, pg).textContent = t('pavillonMilieu');
}
/* Un joueur au moins ayant des trous (partie en douze trous comme partie à écrire) : le pavillon
   reste au milieu tant que l'adversaire n'en a pas ; ensuite, il est au trou de départ de celui qui
   a fait tous ses trous d'affilée depuis ceux de l'adversaire (il peut encore gagner en grande
   bredouille, ou gagnerait le marqué en bredouille) ; si l'adversaire l'a interrompu, plus personne
   ne peut l'être : le pavillon reprend sa place au milieu de la bande de gauche (les deux fichets
   partis suffisent à dire que la bredouille n'est plus possible).
   pv : second joueur à avoir marqué un trou (null : un seul joueur a des trous). */
function renderPavillonAffilee(svg, st, pv) {
  const c = pv === null ? st.premierTrou : st.affilee[WHITE] ? WHITE : st.affilee[BLACK] ? BLACK : null;
  const y = pv === null || c === null ? BH / 2 : startY(c);
  const pg = drawPavillon(svg, MARK_START_X, y);
  const e = ecrire();
  el('title', {}, pg).textContent = c === null ? t(e ? 'pavillonHorsJeu' : 'pavillonFini')
    : t(e ? 'pavillonAffilee' : 'pavillonAttente', colorName(c));
}
/* Pavillon planté dans le trou (x, y), vu de profil, en os, dessin épuré d'après ceux des anciens
   tabliers : hampe droite à pommeau rond, manche en fuseau au-dessus du trou ; drapeau carré aux
   coins adoucis, tourné vers le tablier, percé de trois ronds en triangle (fond visible au travers). */
const PAV_L = 54, PAV_FW = 22, PAV_FH = 19;
const OS = { fill: '#efe5cb', shade: '#cdbd98', stroke: '#6e5d3e' };
function drawPavillon(parent, x, y) {
  const g = el('g', {}, parent), top = y - PAV_L;
  const line = { stroke: OS.stroke, 'stroke-width': 0.9, 'stroke-linejoin': 'round' };
  el('ellipse', { cx: x + 3, cy: y + 1.5, rx: 5, ry: 3, fill: 'rgba(0,0,0,0.6)' }, g);   // ombre
  /* drapeau : rectangle aux coins arrondis, trous percés (pair-impair) */
  const x0 = x + 1, x1 = x0 + PAV_FW, y0 = top + 2, y1 = y0 + PAV_FH, k = 2.5;
  const hole = (cx, cy, r) => ` M${cx - r},${cy} a${r},${r} 0 1 0 ${2 * r},0 a${r},${r} 0 1 0 ${-2 * r},0 Z`;
  const fx = (x0 + x1) / 2 + 0.5, fy = (y0 + y1) / 2;
  let d = `M${x0},${y0} H${x1 - k} Q${x1},${y0} ${x1},${y0 + k} V${y1 - k} Q${x1},${y1} ${x1 - k},${y1} H${x0} Z`;
  d += hole(fx, fy - 3.2, 1.8) + hole(fx - 4.4, fy + 3.2, 1.8) + hole(fx + 4.4, fy + 3.2, 1.8);
  el('path', Object.assign({ d, fill: OS.fill, 'fill-rule': 'evenodd' }, line), g);
  /* hampe, puis manche en fuseau (pointe dans le trou), ombrés à droite */
  el('rect', Object.assign({ x: x - 1.5, y: top, width: 3, height: PAV_L - 20, fill: OS.fill }, line), g);
  const b = y - 3, m = y - 13, t = y - 23;   // bas, ventre et haut du fuseau
  el('path', Object.assign({ d: `M${x - 1.3},${y} L${x - 1.3},${b} C${x - 4.2},${m + 4} ${x - 3.6},${m - 4} ${x - 1.6},${t}` +
    ` L${x + 1.6},${t} C${x + 3.6},${m - 4} ${x + 4.2},${m + 4} ${x + 1.3},${b} L${x + 1.3},${y} Z`, fill: OS.fill }, line), g);
  el('path', { d: `M${x + 1.4},${b - 2} C${x + 2.8},${m + 2} ${x + 2.4},${m - 3} ${x + 0.9},${t + 1} V${top + 2}`,
    fill: 'none', stroke: OS.shade, 'stroke-width': 1.1, 'stroke-linecap': 'round' }, g);
  el('circle', Object.assign({ cx: x, cy: top - 2, r: 2.6, fill: OS.fill }, line), g);   // pommeau
  return g;
}
/* Destinations du jeton ou du fichet sélectionné : petits ronds bleus pour le jeton, fichets bleus
   (avec le nombre de trous qu'on aurait) pour le fichet, cliquables (dessinés par-dessus les fantômes). */
function renderMarkTargets(svg) {
  const mi = markInfo(), p = G.pick;
  if (!p || !mi.targets.length) return;
  for (const v of mi.targets) {
    const { x, y } = p.kind === 'jeton' ? { x: jetonPos(v).x, y: jetonY(p.c) } : markPos(p.c, v);
    const g = el('g', { style: 'cursor:pointer' }, svg);
    if (p.kind === 'fichet') drawFichet(g, p.c, x, y, v, 'cible');
    else el('circle', { cx: x, cy: y, r: 9, fill: SEL_BLUE, stroke: '#fff', 'stroke-width': 1.5 }, g);
    el('circle', { cx: x, cy: y, r: p.kind === 'jeton' ? JR : 18, fill: 'transparent' }, g);
    g.addEventListener('click', () => moveMarker(p.kind, p.c, v));
  }
}
/* Abscisse du jeton de points, de 2 en 2 points (JETON_X ; un nombre impair, qui ne devrait pas
   arriver, tombe entre les deux positions voisines) ; au-delà de 10, le jeton reste à 10.
   dir : côté où poser le jeton de bredouille, celui où il reste dans la table. */
function jetonPos(pts) {
  const n = Math.max(0, Math.min(pts, 10));
  const i = Math.floor(n / 2), f = n / 2 - i;
  const x = f ? JETON_X[i] + f * (JETON_X[i + 1] - JETON_X[i]) : JETON_X[i];
  const dir = (n >= 5 && n <= 6) || n >= 9 ? -1 : 1;
  return { x, dir };
}
function drawJeton(svg, x, y, fill, stroke, ink, label, title) {
  const g = el('g', {}, svg);
  el('title', {}, g).textContent = title;
  el('circle', { cx: x, cy: y + 2, r: JR, fill: 'rgba(0,0,0,0.45)' }, g);
  el('circle', { cx: x, cy: y, r: JR, fill, stroke, 'stroke-width': 2 }, g);
  el('circle', { cx: x, cy: y, r: JR - 5, fill: 'none', stroke, 'stroke-width': 1, opacity: 0.6 }, g);
  if (label) centeredText(x, y, label, { 'font-size': 22, 'font-weight': 'bold', fill: ink }, g);
  return g;
}

const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
const USED_DIE = 0.35;   // opacité d'un dé déjà joué
function drawDie(parent, x, y, n, used) {
  const g = el('g', { opacity: used ? USED_DIE : 1 }, parent);
  el('rect', { x, y, width: 48, height: 48, rx: 8, fill: '#fffaf0', stroke: '#333', 'stroke-width': 1.5 }, g);
  for (const [dx, dy] of PIPS[n]) el('circle', { cx: x + 24 + dx * 13, cy: y + 24 + dy * 13, r: 4.5, fill: '#222' }, g);
}

/* Dés affichés : ceux du jet en cours ; avant le jet du joueur, ceux du dernier jet de l'ordinateur,
   pour qu'on voie encore ce qu'il a joué (ils partent quand le joueur lance). */
const shownDice = () => G.dice || (G.phase === 'roll' && G.turn === G.human ? G.aiDice : null);
/* dés déjà joués dans le coup en cours (pour l'affichage) ; ceux de l'ordinateur l'ont été tous les deux */
function usedDice() {
  if (!G.dice) return shownDice() ? [true, true] : [false, false];
  const used = [false, false];
  for (const s of G.prefix) {
    if (!used[0] && G.dice[0] === s.die) used[0] = true;
    else if (!used[1] && G.dice[1] === s.die) used[1] = true;
    else if (!used[0]) used[0] = true; else used[1] = true;
  }
  if (G.phase === 'roll' || G.phase === 'avis' || G.phase === 'anim' && G.moves === null) return [false, false];
  return used;
}

/* ---------- Indicateurs de points (après le jet) ----------
   Affichés après chaque jet, que ce soit celui de l'humain ou de l'ordinateur : le jeu
   attend alors le bouton OK au centre du tablier (ou la touche Espace) pour continuer :
   tous les points se marquent au jet : dames battues (flèche unie translucide ; tout d'une,
   elle passe par la case de repos ; à faux, les deux chemins se reposent chez l'adversaire), coin battu, jan de deux tables, de mézéas, de six tables,
   pleins faits ou conservés, sortie, jan qui ne peut ; en option, jan de rencontre,
   pile de misère (faite ou conservée), Margot la fendue (flèche en pointillé vers la flèche vide).
   Couleur du joueur qui marque : celle de ses dames, ivoire ou vert (HINT_PAL[skin(c)]).
   edge : liseré des pointes et des pastilles, text : texte des pastilles. */
const IVORY = '#efe5cc';
/* liseré bleu de tout ce que le joueur peut toucher (dames, dés, jeton, fichet, boutons),
   du même bleu que les destinations ; l'élément sélectionné est en plus teinté de bleu (SEL_FILL) */
const SEL_BLUE = '#2b6fd6', LISERE = SEL_BLUE, SEL_FILL = 'rgba(60,140,255,0.35)';
const HINT_PAL = [
  { line: '#f1e8d2', fill: '#e6dabb', ink: '#f4ecd6', edge: '#140e0a', text: '#3a2e20', arrowEdge: '#140e0a' },   // Blanc
  { line: '#7fae42', fill: '#4f7424', ink: '#a9cc6c', edge: IVORY, text: IVORY, arrowEdge: '#2a4410' },          // Vert
];
/* arrowEdge : bordure des flèches de battage, plus foncée que leur intérieur translucide */
const SIX_TABLES = [2, 3, 4, 5, 6, 7];

function buildHints(me, rollEv) {
  return rollEv.length ? { me, roll: rollEv.slice() } : null;
}

/* centre de la i-ème dame sur la flèche wp (numérotation de Blanc) */
function slotXY(wp, i) {
  const { col, top } = geo(wp);
  return { x: colX(col) + PW / 2, y: slotY(top, i), top };
}
function stackAt(wp) { return G.st.b[WHITE][wp] + G.st.b[BLACK][25 - wp]; }
function topSlot(wp) { return slotXY(wp, Math.max(0, Math.min(stackAt(wp), MAX_SHOWN) - 1)); }
function unit(x, y) { const n = Math.hypot(x, y) || 1; return { x: x / n, y: y / n }; }

/* Flèche courbe, unie et translucide, de la dame a vers la dame b, en passant par les
   points intermédiaires de pts = [a, …, b] (cases de repos d'un battage tout d'une) ;
   renvoie le milieu du dernier tronçon. Chaque tronçon s'incurve vers le milieu du tablier
   sur une même rangée, sinon vers les coins (à droite). o : bend (courbure en plus), dashed
   (pointillé), opacity (de l'intérieur, 0,5 par défaut). */
let hintArrowSeq = 0;
function hintArrow(g, pts, pal, o = {}) {
  const ctrl = (a, b) => {
    if (a.top === b.top) {
      const h = Math.min(220, 50 + 0.35 * Math.abs(b.x - a.x)) + (o.bend || 0);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + (a.top ? h : -h) };
    }
    return { x: Math.max(a.x, b.x) + 80 + (o.bend || 0), y: (a.y + b.y) / 2 };
  };
  const cs = pts.slice(1).map((b, i) => ctrl(pts[i], b));
  const a = pts[0], b = pts[pts.length - 1], c0 = cs[0], cn = cs[cs.length - 1];
  const u1 = unit(c0.x - a.x, c0.y - a.y), u2 = unit(b.x - cn.x, b.y - cn.y);
  const HL = 18, HW = 11;
  const s = { x: a.x + u1.x * (R - 6), y: a.y + u1.y * (R - 6) };
  const tip = { x: b.x - u2.x * (R - 2), y: b.y - u2.y * (R - 2) };
  const e = { x: tip.x - u2.x * (HL - 3), y: tip.y - u2.y * (HL - 3) };
  let d = `M${s.x},${s.y}`;
  cs.forEach((c, i) => { const q = i === cs.length - 1 ? e : pts[i + 1]; d += ` Q${c.x},${c.y} ${q.x},${q.y}`; });
  const n = { x: -u2.y, y: u2.x }, bx = tip.x - u2.x * HL, by = tip.y - u2.y * HL;
  const headPts = `${tip.x},${tip.y} ${bx + n.x * HW},${by + n.y * HW} ${bx - n.x * HW},${by - n.y * HW}`;
  /* la flèche (trait, point de départ, cases de repos, pointe), grossie de k tout autour */
  const shape = (parent, color, k) => {
    const line = { d, fill: 'none', stroke: color, 'stroke-width': 6 + 2 * k,
      'stroke-linecap': o.dashed ? 'butt' : 'round', 'stroke-linejoin': 'round' };
    if (o.dashed) line['stroke-dasharray'] = '12 7';
    el('path', line, parent);
    el('circle', { cx: s.x, cy: s.y, r: 5 + k, fill: color }, parent);
    pts.slice(1, -1).forEach(v => el('circle', { cx: v.x, cy: v.y, r: 7 + k, fill: color }, parent));
    el('polygon', { points: headPts, fill: color, stroke: color, 'stroke-width': 2 * k, 'stroke-linejoin': 'round' }, parent);
  };
  /* bordure opaque : la flèche grossie, évidée de la flèche elle-même (masque),
     puis l'intérieur translucide */
  const id = 'hint-arrow-' + (++hintArrowSeq), BD = 1.5;
  const mask = el('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: BW, height: BH }, g);
  el('rect', { x: 0, y: 0, width: BW, height: BH, fill: '#fff' }, mask);
  shape(mask, '#000', 0);
  shape(el('g', { mask: `url(#${id})` }, g), pal.arrowEdge, BD);
  shape(el('g', { opacity: o.opacity || 0.5 }, g), pal.line, 0);
  const p = pts[pts.length - 2];
  return { x: 0.25 * p.x + 0.5 * cn.x + 0.25 * b.x, y: 0.25 * p.y + 0.5 * cn.y + 0.25 * b.y };
}
/* dame fictive (case d'arrivée vide) */
function hintGhost(g, p, pal) {
  el('circle', { cx: p.x, cy: p.y, r: DR - 1.5, fill: pal.line, 'fill-opacity': 0.2, stroke: pal.line, 'stroke-width': 2.5, 'stroke-dasharray': '5 4' }, g);
}
/* ---------- Fantômes des déplacements ----------
   Dame, jeton ou fichet déplacé, par l'ordinateur comme par le joueur : fantôme en pointillé à
   l'ancienne place, fine flèche vers la nouvelle, dans la couleur du propriétaire. Ils restent
   jusqu'au jet suivant : on retrouve ainsi la position du jet et la marque de chacun (pratique pour
   relever une école). Les dames de l'ordinateur ont leurs flèches dans tous les modes ; celles du
   joueur, seulement avec les écoles de l'ordinateur (pour voir ce qu'il pouvait relever après son
   coup) ; les jetons et fichets, seulement quand on joue avec les écoles. */
function trailGhost(g, p, r, pal) {
  el('circle', { cx: p.x, cy: p.y, r, fill: pal.line, 'fill-opacity': 0.15, stroke: pal.line, 'stroke-width': 2.5, 'stroke-dasharray': '5 4' }, g);
}
/* flèche fine de a vers b (rayons ra, rb laissés libres), courbée par le point de contrôle c ;
   un peu transparente, d'un seul tenant (le liseré ne se voit pas à travers le trait) */
const TRAIL_OPACITY = 0.7;
function trailArrow(parent, a, b, ra, rb, c, pal) {
  const g = el('g', { opacity: TRAIL_OPACITY }, parent);
  const u1 = unit(c.x - a.x, c.y - a.y), u2 = unit(b.x - c.x, b.y - c.y);
  const HL = 13, HW = 8;
  const s = { x: a.x + u1.x * ra, y: a.y + u1.y * ra }, tip = { x: b.x - u2.x * rb, y: b.y - u2.y * rb };
  const e = { x: tip.x - u2.x * (HL - 2), y: tip.y - u2.y * (HL - 2) };
  const d = `M${s.x},${s.y} Q${c.x},${c.y} ${e.x},${e.y}`;
  const n = { x: -u2.y, y: u2.x }, bx = tip.x - u2.x * HL, by = tip.y - u2.y * HL;
  const head = `${tip.x},${tip.y} ${bx + n.x * HW},${by + n.y * HW} ${bx - n.x * HW},${by - n.y * HW}`;
  el('path', { d, fill: 'none', stroke: pal.arrowEdge, 'stroke-width': 6, 'stroke-linecap': 'round' }, g);
  el('polygon', { points: head, fill: pal.arrowEdge, stroke: pal.arrowEdge, 'stroke-width': 3, 'stroke-linejoin': 'round' }, g);
  el('path', { d, fill: 'none', stroke: pal.line, 'stroke-width': 3, 'stroke-linecap': 'round' }, g);
  el('polygon', { points: head, fill: pal.line }, g);
}
function renderTrails(svg) {
  if (!G.trails.length) return;
  const g = el('g', { 'pointer-events': 'none' }, svg);
  const leaving = {}, arriving = {};
  for (const tr of G.trails.slice().reverse()) if (tr.kind === 'dame') arriving[tr.to] = (arriving[tr.to] || 0) + 1;
  const seen = {}, nth = {};
  for (const tr of G.trails) {
    /* plusieurs trajets d'un même jeton ou fichet : ils se courbent alternativement d'un côté et de l'autre */
    const key = tr.kind + tr.c, flip = (nth[key] = (nth[key] || 0) + 1) % 2 === 0 ? -1 : 1;
    const pal = HINT_PAL[skin(tr.c)];
    if (tr.kind === 'dame') {
      /* fantôme au-dessus des dames restées sur la flèche de départ ; flèche vers la dame arrivée
         (les dernières arrivées sont en haut de la pile) */
      const i = leaving[tr.from] = (leaving[tr.from] || 0) + 1;
      const a = slotXY(tr.from, Math.min(stackAt(tr.from) + i - 1, MAX_SHOWN - 1));
      trailGhost(g, a, DR - 1.5, pal);
      let b;
      if (tr.to === OFF) b = { x: TRAY_X + TRAY_W / 2, y: trayY(tr.c) + TRAY_H / 2, top: tr.c === WHITE };
      else {
        const k = seen[tr.to] = (seen[tr.to] || 0) + 1;
        b = slotXY(tr.to, Math.max(0, Math.min(stackAt(tr.to), MAX_SHOWN) - 1 - (arriving[tr.to] - k)));
      }
      let c;
      if (tr.to === OFF) c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      else if (a.top === b.top) {
        const h = Math.min(150, 30 + 0.3 * Math.abs(b.x - a.x));
        c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + (a.top ? h : -h) };
      } else c = { x: Math.max(a.x, b.x) + 80, y: (a.y + b.y) / 2 };
      trailArrow(g, a, b, DR - 2, DR, c, pal);
    } else if (tr.kind === 'jeton') {
      /* le long de la rangée des jetons, légèrement courbée vers le milieu du tablier */
      const y = jetonY(tr.c), a = { x: jetonPos(tr.from).x, y }, b = { x: jetonPos(tr.to).x, y };
      const h = Math.min(36, 16 + 0.04 * Math.abs(b.x - a.x));
      trailGhost(g, a, JR, pal);
      trailArrow(g, a, b, JR + 2, JR + 2, { x: (a.x + b.x) / 2, y: y + flip * (tr.c === BLACK ? h : -h) }, pal);
    } else {
      /* le long de la bande, courbée vers l'extérieur du tablier ; depuis (ou vers) le trou de départ,
         elle passe par le coin du cadre */
      const y = holeY(tr.c), a = markPos(tr.c, tr.from), b = markPos(tr.c, tr.to);
      const ctl = tr.from <= 0 || tr.to <= 0 ? { x: MARK_START_X, y }
        : { x: (a.x + b.x) / 2, y: y + flip * (tr.c === BLACK ? -18 : 18) };
      drawFichet(g, tr.c, a.x, a.y, tr.from, 'fantome', null, pal);
      trailArrow(g, a, b, 15, 15, ctl, pal);
    }
  }
}
/* Fantômes des jetons et fichets qui viennent d'être déplacés (marque avant / après) par by :
   'h' (le joueur), 'ai' (l'ordinateur) ou 'auto' (marque automatique, sans école). Les déplacements
   successifs d'un même jeton par le même acteur n'en font qu'un ; ceux d'acteurs différents restent
   distincts (jeton de l'ordinateur effacé par le joueur qui tient, puis avancé par l'ordinateur :
   on voit les deux). colors : les camps à regarder. */
function addMarkTrails(before, by, colors = [WHITE, BLACK]) {
  const st = G.st;
  if (!ecoleOn()) return;
  for (const c of colors) {
    for (const [kind, from, to] of [['jeton', before.points[c], st.points[c]], ['fichet', before.trous[c], st.trous[c]]]) {
      if (from === to) continue;
      let last = -1;
      G.trails.forEach((tr, i) => { if (tr.kind === kind && tr.c === c) last = i; });
      const tr = last >= 0 ? G.trails[last] : null;
      if (tr && tr.by === by) {
        if (tr.from === to) G.trails.splice(last, 1); else tr.to = to;
      } else G.trails.push({ kind, c, from, to, by });
    }
  }
}
/* Fantôme d'un pas de dame (numérotation du joueur c), appelé après l'ajout du pas à G.prefix ;
   un pas qui prolonge le précédent (même dame, tout d'une) allonge sa flèche. Toujours pour
   l'ordinateur ; pour le joueur, seulement avec les écoles de l'ordinateur. */
function addDameTrail(c, s) {
  if (c === G.human && G.ecole !== 'tous') return;
  const from = toWhite(c, s.from), to = toWhite(c, s.to);
  const prev = G.trails.find(tr => tr.kind === 'dame' && tr.c === c && tr.to === from && tr.step === G.prefix.length - 1);
  if (prev) { prev.to = to; prev.step = G.prefix.length; }
  else G.trails.push({ kind: 'dame', c, from, to, step: G.prefix.length });
}

function hintFrame(g, x, y, w, h, pal, certain) {
  const a = { x, y, width: w, height: h, rx: 10, fill: pal.line, 'fill-opacity': 0.07, stroke: pal.line, 'stroke-width': 3 };
  if (!certain) a['stroke-dasharray'] = '10 6';
  el('rect', a, g);
}
/* cadre autour de flèches contiguës d'une même rangée ; renvoie la place de l'étiquette (côté pointes) */
function hintZone(g, wps, pal, certain) {
  const cols = wps.map(p => geo(p).col), top = geo(wps[0]).top;
  const x0 = colX(Math.min(...cols)) + 2, x1 = colX(Math.max(...cols)) + PW - 2;
  const y0 = top ? TOP - 6 : BOT - PH - 8, y1 = top ? TOP + PH + 8 : BOT + 6;
  hintFrame(g, x0, y0, x1 - x0, y1 - y0, pal, certain);
  return { x: (x0 + x1) / 2, y: top ? TOP + PH + 20 : BOT - PH - 20 };
}
function hintTray(g, me, pal, certain) {
  const h = TRAY_H, y0 = trayY(me);
  hintFrame(g, TRAY_X - 3, y0 - 3, TRAY_W + 6, h + 6, pal, certain);
  return { x: TRAY_X + TRAY_W / 2, y: y0 + h / 2 };
}
/* étiquettes de points, décalées verticalement pour ne pas se chevaucher */
function hintBadges(g, list) {
  const m = MOBILE.matches, H = m ? 34 : 22, B = btnBoxes();
  /* emplacements déjà pris (centre, taille) : les dés et le bouton OK, puis les étiquettes posées */
  const placed = [Object.assign({}, DICE_BOX),
    ...[B.ok, B.undo].map(b => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w + 8, h: b.h + 8 }))];
  const dice = shownDice();
  if (dice && dice[0] === dice[1]) placed.push({ x: MID_X, y: doubletY(), w: m ? 170 : 130, h: m ? 26 : 20 });   // nom du doublet
  for (const b of list) {
    const t = el('text', { x: 0, y: 0, 'font-size': m ? 22 : 13, 'font-weight': 'bold', 'font-style': 'italic', 'text-anchor': 'middle' }, g);
    t.textContent = b.label;
    let w = 0;
    try { w = t.getComputedTextLength(); } catch (err) { w = 0; }
    w = (w || b.label.length * (m ? 13 : 7.5)) + (m ? 22 : 18);
    const x = Math.max(w / 2 + 4, Math.min(BW - w / 2 - 4, b.x));
    const dir = b.y > BH / 2 ? -1 : 1;
    let y = b.y;
    for (const k of [0, 1, 2, -1, 3, -2, 4]) {
      const yy = b.y + k * dir * (H + 4);
      if (!placed.some(p => Math.abs(p.x - x) < (p.w + w) / 2 + 4 && Math.abs(p.y - yy) < (p.h + H) / 2 + 3)) { y = yy; break; }
    }
    placed.push({ x, y, w, h: H });
    const r = { x: x - w / 2, y: y - H / 2, width: w, height: H, rx: H / 2 };
    if (b.certain) Object.assign(r, { fill: b.pal.fill, stroke: b.pal.edge, 'stroke-width': 1 });
    else Object.assign(r, { fill: '#140e0a', stroke: b.pal.line, 'stroke-width': 1.5, 'stroke-dasharray': '5 3' });
    g.insertBefore(el('rect', r), t);
    t.setAttribute('x', x);
    t.setAttribute('y', y + (m ? 7.8 : 4.5));
    t.setAttribute('fill', b.certain ? b.pal.text : b.pal.ink);
  }
}

function renderHints(svg, H) {
  const g = el('g', { 'pointer-events': 'none' }, svg);
  const gZ = el('g', {}, g), gA = el('g', {}, g), gB = el('g', {}, g);
  const badges = [];
  const W = p => toWhite(H.me, p);
  const palOf = e => HINT_PAL[skin(e.who)];
  const add = (pos, label, pal, certain = true) => badges.push({ x: pos.x, y: pos.y, label, pal, certain });
  /* arrivée sur une flèche : sur la dame adverse si elle est occupée, sinon dame fictive */
  const landing = (wp, i, pal) => {
    if (stackAt(wp)) return topSlot(wp);
    const p = slotXY(wp, i);
    hintGhost(gZ, p, pal);
    return p;
  };
  /* case de repos d'un battage tout d'une (numérotation du joueur e.by) : sur la pile
     adverse si elle est tenue par l'adversaire, sinon dame fictive là où s'arrêterait la dame */
  const rest = (e, v) => {
    const own = G.st.b[e.by][v], wp = W(v);
    if (!own && stackAt(wp)) return topSlot(wp);
    const p = slotXY(wp, Math.min(own, MAX_SHOWN - 1));
    if (own < MAX_SHOWN) hintGhost(gZ, p, HINT_PAL[skin(e.by)]);
    return p;
  };
  /* chemin de la dame jouée vers la dame (ou la flèche) visée, par les cases de repos vias */
  const path = (e, vias, to = slotXY(W(e.t), 0)) => [topSlot(W(e.from)), ...vias.map(v => rest(e, v)), to];

  for (const e of H.roll) {
    const pal = palOf(e), pts = '+' + e.pts;
    switch (e.kind) {
      case 'battre':
        add(hintArrow(gA, path(e, e.tout ? [e.via] : []), pal), pts, pal);
        break;
      case 'faux': {
        /* les deux chemins, chacun se reposant sur une case tenue par l'adversaire */
        const mids = [...new Set([e.from + e.d1, e.from + e.d2])].map(v => hintArrow(gA, path(e, [v]), pal));
        add(mids[0], t('faux') + ' ' + pts, pal);
        break;
      }
      case 'coin': {
        const c = W(ADV_COIN);
        e.from.forEach((p, i) => hintArrow(gA, [topSlot(W(p)), landing(c, i, pal)], pal, { bend: 35 * i }));
        add(slotXY(c, 3), t('coin') + ' ' + pts, pal);
        break;
      }
      case 'deuxtables':
      case 'contre-deuxtables':
        e.paths.forEach(([p, q], i) => hintArrow(gA, [topSlot(W(p)), landing(W(q), 0, pal)], pal, { bend: 25 * i }));
        add({ x: slotXY(W(COIN), 0).x, y: BH / 2 },
          t(e.kind === 'deuxtables' ? 'deuxTables' : 'contreDeuxTables') + ' ' + pts, pal);
        break;
      case 'mezeas':
      case 'contre-mezeas':
        add(hintZone(gZ, [W(COIN)], pal, true), t(e.kind === 'mezeas' ? 'mezeas' : 'contreMezeas') + ' ' + pts, pal);
        break;
      case 'six':
        add(hintZone(gZ, SIX_TABLES.map(W), pal, true), t('six') + ' ' + pts, pal);
        break;
      case 'plein':
        add(hintZone(gZ, JANS[e.jan].map(W), pal, true), t('plein', e.n) + ' ' + pts, pal);
        break;
      case 'conserve':
        add(hintZone(gZ, JANS[e.jan].map(W), pal, true), t('pleinConserve') + ' ' + pts, pal);
        break;
      case 'sortie':
        add(hintTray(gZ, H.me, pal, true), t('sortie') + ' ' + pts, pal);
        break;
      case 'rencontre':
        add({ x: MID_X, y: BH / 2 - 52 }, t('rencontre') + ' ' + pts, pal);
        break;
      case 'pile':
      case 'pile-conserve':
        add(hintZone(gZ, [W(COIN)], pal, true), t(e.kind === 'pile' ? 'pile' : 'pileConserve') + ' ' + pts, pal);
        break;
      case 'margot':
        add(hintArrow(gA, path(e, e.tout ? [e.via] : [], landing(W(e.t), 0, pal)), pal, { dashed: true }), t('margot') + ' ' + pts, pal);
        break;
      case 'nepeut': {
        /* le cadre englobe les dés, et le nom du doublet s'il y en a un */
        const lift = diceLift(), dbl = lift ? doubletY() + TXT(10, 14) - (BH / 2 + 32) : 0;
        hintFrame(gZ, MID_X - 70, BH / 2 - 32 - lift, 140, 64 + lift + dbl, pal, true);
        add({ x: MID_X, y: BH / 2 + TXT(48, 58) + dbl }, t('nePeut') + ' ' + pts, pal);
        break;
      }
    }
  }

  hintBadges(gB, badges);
}

/* Boutons au centre du tablier : « Lancer les dés » (à la place des dés), OK à droite des dés
   (fait partir les indicateurs, valide le coup), « Annuler » à droite du OK,
   (la prise du coin par puissance se joue en menant les deux dames sur son coin). Avec les écoles,
   les autres boutons se rangent dans la moitié gauche et à droite des dés (buttonRow). Tous portent le liseré bleu. */
const BOARD_CX = colX(5) + PW + BAR / 2;   // milieu du tablier : la bande entre les deux jans
const DICE_BOX = { x: MID_X, y: BH / 2, w: 120, h: 48 };          // emprise des dés (centre, taille)
/* Doublet : les dés montent un peu (DOUBLET_LIFT, sans toucher les jetons de Vert au-dessus) et leur nom
   s'écrit dessous, à DOUBLET_GAP du bas des dés ; il reste juste au-dessus des jetons de Blanc. */
const DOUBLET_LIFT = 10, DOUBLET_GAP = 8;
const DOUBLET_FS = () => TXT(17, 20);
const diceLift = () => { const d = shownDice(); return d && d[0] === d[1] ? DOUBLET_LIFT : 0; };
/* milieu du nom du doublet (hauteur de l'encre : environ les deux tiers de la taille du texte) */
const doubletY = () => BH / 2 + DICE_BOX.h / 2 - DOUBLET_LIFT + DOUBLET_GAP + DOUBLET_FS() * 0.34;
/* Écran tactile (même requête que la feuille de style) : boutons et textes plus grands,
   pas de touche Espace. Sinon (souris) : boutons plus petits, avec la mention « espace ». */
const MOBILE = window.matchMedia('(hover: none) and (pointer: coarse)');
/* taille d'un texte du tablier (unités du tablier) : à la souris, sur écran tactile. Les unités du tablier
   suivent la taille du tablier à l'écran, donc de l'écran : rien ne dépend de la densité de pixels. */
const TXT = (desk, touch) => MOBILE.matches ? touch : desk;
/* taille du texte des boutons du tablier (unités du tablier), « Lancer les dés » compris ;
   les popups du jeu l'adoptent à l'écran (une rangée qui manque de place la réduit encore) */
const BTN_SIZE = () => TXT(15, 27);
/* --btn-fs : taille, en pixels à l'écran, du texte des boutons du tablier (qui suit l'échelle du tablier) */
function syncBtnFont() {
  const r = $('board').getBoundingClientRect();
  if (!r.width || !r.height) return;
  const k = Math.min(r.width / BW, r.height / BH);
  document.documentElement.style.setProperty('--btn-fs', `${(k * BTN_SIZE()).toFixed(1)}px`);
}
/* emplacement des boutons (coin haut gauche, taille) */
function btnBoxes() {
  const m = MOBILE.matches, cy = BH / 2;
  const box = (x, w, h) => ({ x, y: cy - h / 2, w, h });
  const ok = m ? box(MID_X + 72, 100, 68) : box(MID_X + 80, 72, 48);
  return {
    roll: m ? box(BOARD_CX - 145, 290, 82) : box(BOARD_CX - 85, 170, 52),
    ok,
    undo: m ? box(ok.x + ok.w + 12, 160, 66) : box(ok.x + ok.w + 14, 104, 40),
  };
}
function svgButton(svg, b, o) {
  const { x, y, w, h } = b;
  const g = el('g', { class: 'svg-btn', role: 'button', 'aria-label': o.label }, svg);
  el('title', {}, g).textContent = o.title || o.label;
  el('rect', { x: x - 3.5, y: y - 3.5, width: w + 7, height: h + 7, rx: (h + 7) / 2, fill: LISERE }, g);
  const ink = o.dark ? IVORY : '#140e0a', sub = o.dark ? WOOD.label : '#4a3a28';
  el('rect', { class: 'btn-face', x, y, width: w, height: h, rx: h / 2, fill: o.dark ? 'url(#g-rim)' : 'url(#g-ivory)', stroke: '#000', 'stroke-width': 1.5 }, g);
  el('rect', { x: x + 3, y: y + 3, width: w - 6, height: h - 6, rx: (h - 6) / 2, fill: 'none', stroke: o.dark ? IVORY : '#8a7a5c', 'stroke-width': 0.8, opacity: 0.7, 'pointer-events': 'none' }, g);
  const fs = o.size || 16, cx = x + w / 2, base = y + h / 2 + fs * 0.35;
  if (o.sub) {
    text(cx, base - 6, o.label, { 'font-size': fs, 'font-weight': 'bold', fill: ink }, g);
    text(cx, base + 9, o.sub, { 'font-size': 11, 'font-style': 'italic', fill: sub }, g);
  } else {
    text(cx, base, o.label, { 'font-size': fs, 'font-weight': 'bold', fill: ink }, g);
  }
  g.addEventListener('click', o.onClick);
  return g;
}
/* largeur d'un texte du tablier (police de la page, en gras) */
function textWidth(str, size) {
  const svg = $('board');
  const n = text(-1000, -1000, str, { 'font-size': size, 'font-weight': 'bold' }, svg);
  let w = 0;
  try { w = n.getComputedTextLength(); } catch (e) { w = 0; }
  svg.removeChild(n);
  return w || str.length * size * 0.55;
}
/* Rangée de boutons entre x0 et x1, au milieu du tablier : la taille du texte diminue si la place
   manque. align : 'start' (contre x0) ou 'center'. Le premier bouton marqué primary porte « espace ».
   Un élément marqué texte n'est pas un bouton : simple texte, sans liseré ni clic. */
function buttonRow(svg, items, x0, x1, align) {
  if (!items.length) return;
  const m = MOBILE.matches, gap = 14;
  let size = BTN_SIZE();
  const widths = s => items.map(it => Math.max(textWidth(it.label, s) + (m ? 1.4 : 2.2) * s, !m ? 84 : items.length > 2 ? 70 : 110));
  let ws = widths(size);
  while (size > 11 && ws.reduce((a, b) => a + b, 0) + gap * (items.length - 1) > x1 - x0) ws = widths(--size);
  const total = ws.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  let x = align === 'center' ? (x0 + x1 - total) / 2 : x0;
  /* hauteur tirée de la taille normale, pas de la taille réduite : toutes les rangées gardent la même hauteur */
  const h = m ? Math.max(40, Math.round(BTN_SIZE() * 2.4)) : 40;
  items.forEach((it, i) => {
    const sub = !m && it.primary;
    const hh = sub ? 48 : h;
    if (it.texte) {
      centeredText(x + ws[i] / 2, BH / 2, it.label, { 'font-size': size, 'font-style': 'italic', fill: IVORY, 'pointer-events': 'none' }, svg);
      x += ws[i] + gap;
      return;
    }
    svgButton(svg, { x, y: BH / 2 - hh / 2, w: ws[i], h: hh },
      { label: it.label, sub: sub ? t('space') : undefined, size, dark: it.dark, title: it.title, onClick: it.onClick });
    x += ws[i] + gap;
  });
}
/* zones des rangées : moitié gauche du tablier, et à droite des dés */
/* ROW_AVIS : la moitié gauche, sans le jeton de bredouille qui attend sur le bord */
const ROW_AVIS = [TALON_X + JR + 10, colX(5) + PW - 6];
const ROW_LEFT = [colX(0) + 6, colX(5) + PW - 6], ROW_RIGHT = [MID_X + 74, colX(11) + PW - 4];
function drawButtons(svg) {
  const human = G.turn === G.human, m = MOBILE.matches, B = btnBoxes();
  if (G.phase === 'avis') { drawAvisBoutons(svg); return; }
  const avis = G.phase === 'confirm' || G.phase === 'after' ? avisItem() : null;   // ce qu'aurait joué l'IA (js/avis.js)
  if (G.phase === 'roll' && human && shownDice()) {
    /* les dés de l'ordinateur restent au centre : le bouton se range à leur droite, comme avec les écoles */
    buttonRow(svg, [{ label: t('roll'), primary: true, title: t('rollTitle'), onClick: rollDice }], ROW_RIGHT[0], ROW_RIGHT[1], 'start');
  } else if (G.phase === 'roll' && human) {
    svgButton(svg, B.roll, m ? { label: t('roll'), size: BTN_SIZE(), onClick: rollDice }
      : { label: t('roll'), sub: t('space'), size: BTN_SIZE(), title: t('rollTitle'), onClick: rollDice });
  }
  if (ecoleOn()) {
    const left = [], right = [];
    const ecoleBtn = { label: t('ecoleBtn'), title: t('ecoleBtnTitle'), onClick: startEcole };
    const voir = { label: t('voirPoints'), title: t('voirPointsTitle'), dark: true, onClick: voirPoints };
    const finir = { label: t('finirTour'), title: t('finirTourTitle'), primary: true, onClick: finirTour };
    if (human && G.phase === 'mark' && G.moves && G.moves.length === 0) right.push(finir);
    if (human && G.phase === 'move' && undoAllowed() && G.prefix.length > 0) right.push({ label: t('undo'), title: t('undoTitle'), dark: true, onClick: undoTurn });
    if (human && G.phase === 'after') {
      if (undoAllowed() && G.prefix.length > 0 && !G.ecoleUsed) left.push({ label: t('undo'), title: t('undoTitle'), dark: true, onClick: undoTurn });
      if (G.ecole === 'tous' && !G.ecoleUsed) left.push(ecoleBtn);
      if (avis) left.push(avis);
      right.push(finir, voir);
    }
    if (G.phase === 'aimark') {
      if (G.ecole === 'tous' && !G.ecoleUsed) left.push(ecoleBtn);
      right.push({ label: t('roll'), primary: true, title: t('rollTitle'), onClick: rollDice }, voir);
    }
    if (G.phase === 'ecole') right.push({ label: t('validerEcole'), primary: true, onClick: validateEcole });
    buttonRow(svg, left, (avis ? ROW_AVIS : ROW_LEFT)[0], ROW_LEFT[1], 'center');
    buttonRow(svg, right, ROW_RIGHT[0], ROW_RIGHT[1], 'start');
    if (G.okCallback) svgButton(svg, B.ok, m ? { label: 'OK', size: 34, onClick: pressOk }
      : { label: 'OK', sub: t('space'), size: 21, title: t('okTitle'), onClick: pressOk });
    return;
  }
  if (avis) buttonRow(svg, [avis], ROW_AVIS[0], ROW_AVIS[1], 'center');
  if (G.okCallback) {
    svgButton(svg, B.ok, m ? { label: 'OK', size: 34, onClick: pressOk }
      : { label: 'OK', sub: t('space'), size: 21, title: t('okTitle'), onClick: pressOk });
  }
  if (human && undoAllowed() && (G.phase === 'confirm' || G.phase === 'move' && G.prefix.length > 0)) {
    svgButton(svg, B.undo, { label: t('undo'), title: t('undoTitle'), size: BTN_SIZE(), dark: true, onClick: undoTurn });
  }
}
/* « Lancer les dés » : au tour du joueur, il lance ; après le coup de l'ordinateur (écoles), lancer
   clôt d'abord la marque du joueur (l'ordinateur peut alors le mettre à l'école), puis le tour passe. */
function rollDice() {
  if (G.phase === 'roll' && G.turn === G.human) startTurn();
  else if (G.phase === 'aimark') closeHumanMark(() => endTurn(true));
}

/* ---------- Sélection (tour de l'humain) ---------- */
/* Coups jouables dame par dame. La prise du coin par puissance se joue comme un autre coup :
   le joueur mène l'une puis l'autre des deux dames sur son coin, dans l'ordre qu'il veut. */
function humanSeqs() {
  const out = [];
  for (const mv of G.moves) {
    out.push(mv);
    if (mv.puissance && mv.steps[0].from !== mv.steps[1].from) out.push(Object.assign({}, mv, { steps: [mv.steps[1], mv.steps[0]] }));
  }
  return out;
}
function consistentSeqs() {
  return humanSeqs().filter(mv => mv.steps.length >= G.prefix.length
    && G.prefix.every((s, i) => mv.steps[i].from === s.from && mv.steps[i].to === s.to));
}
function nextSteps() {
  const n = G.prefix.length;
  return consistentSeqs().filter(mv => mv.steps.length > n).map(mv => mv.steps[n]);
}
/* Destinations de la dame en from (numérotation du joueur) -> pas à jouer : un dé,
   ou les dés restants tout d'une (la même dame enchaîne). On garde le chemin le plus court.
   La flèche de passage d'un jan adverse fermé (pas transit) n'est pas une destination. */
function pathsFrom(from) {
  const n = G.prefix.length, res = new Map();
  for (const mv of consistentSeqs()) {
    let pos = from;
    const path = [];
    for (const s of mv.steps.slice(n)) {
      if (s.from !== pos) break;
      path.push(s);
      pos = s.to;
      if (s.transit) continue;
      if (!res.has(pos) || res.get(pos).length > path.length) res.set(pos, path.slice());
      if (pos === OFF) break;
    }
  }
  return res;
}
function selectionInfo() {
  const info = { sources: new Set(), targets: new Set(), selected: null };
  /* pendant la marque, toutes les dames du joueur ont le liseré : rien ne trahit le remplissage */
  if (G.phase === 'mark' && G.turn === G.human) {
    for (let p = 1; p <= 24; p++) if (G.st.b[G.human][p]) info.sources.add(toWhite(G.human, p));
    return info;
  }
  if (G.phase !== 'move' || G.turn !== G.human) return info;
  const steps = nextSteps();
  if (G.touched && G.selected !== null) info.sources.add(toWhite(G.human, G.selected));   // dame touchée : seule jouable
  else for (const s of steps) info.sources.add(toWhite(G.human, s.from));
  if (G.selected !== null) {
    info.selected = toWhite(G.human, G.selected);
    for (const to of pathsFrom(G.selected).keys()) info.targets.add(toWhite(G.human, to));
  }
  return info;
}
/* depuisMarque : clic qui a clos la marque, où toutes les dames étaient sélectionnables (rien ne
   trahit les points) ; seule une telle dame peut se révéler non jouable et le dire. */
function onPointClick(wp, depuisMarque = false) {
  const p = fromWhite(G.human, wp);
  /* toucher une dame clôt la marque ; le clic compte ensuite comme d'habitude */
  if (G.phase === 'mark' && G.turn === G.human) {
    if (p === OFF || !G.st.b[G.human][p]) return;
    /* dame cliquée, dame jouée : la dame touchée est enregistrée avec la marque close */
    if (G.undoMode === 'touchee' && nextSteps().some(s => s.from === p)) { G.selected = p; G.touched = true; }
    closeHumanMark(() => {
      if (!G.moves.length) { showToast(t('dameNonJouable')); enterAfter(); return; }
      G.phase = 'move'; G.touched = false; G.selected = null;
      avisPreparer();
      onPointClick(wp, true);
      renderAll();
    });
    return;
  }
  if (G.phase !== 'move' || G.turn !== G.human) return;
  const steps = nextSteps();
  if (G.selected !== null) {
    const path = pathsFrom(G.selected).get(p);
    if (path) {
      for (const s of path) {
        applyStep(G.human, s);
        G.prefix.push(s);
        addDameTrail(G.human, s);
      }
      G.selected = null; G.touched = false;
      const seqs = consistentSeqs();
      if (seqs.length && seqs[0].steps.length === G.prefix.length) {
        awaitConfirm();
        return;
      }
      saveEtape({ k: 'jeu' });   // dame déplacée : recharger la page ne la ramène pas
      /* une seule dame jouable ensuite : la présélectionner */
      const nxt = nextSteps();
      const froms = new Set(nxt.map(x => x.from));
      if (froms.size === 1) G.selected = nxt[0].from;
      renderAll();
      return;
    }
    if (G.touched) return;   // dame cliquée, dame jouée : on ne la lâche plus
    if (p === G.selected) { G.selected = null; renderAll(); return; }
  }
  if (steps.some(s => s.from === p)) {
    G.selected = p;
    G.touched = G.undoMode === 'touchee';
    if (G.touched) saveEtape({ k: 'jeu' });   // dame cliquée : recharger la page ne la lâche pas
    renderAll();
    tutoSelection(p);
  } else if (p !== OFF && G.st.b[G.human][p] > 0) {
    /* hors de la marque, une dame non jouable n'est pas sélectionnable : pas de message */
    if (depuisMarque) showToast(t('dameNonJouable'));
    tutoSelection(p);
  }
}
/* Coup complet : il attend d'être validé (OK ou Espace) et peut encore être annulé.
   Sans annulation possible, il n'y a rien à valider : le coup est joué aussitôt, sauf si l'on veut
   voir ce qu'aurait joué l'IA (js/avis.js) : OK, sans « Annuler ».
   Avec les écoles, il attend toujours : École, Fin du coup, Points réels. */
function awaitConfirm() {
  if (ecoleOn()) { enterAfter(); return; }
  if (!undoAllowed()) {
    if (!avisActif()) { G.phase = 'anim'; renderAll(); endTurn(); return; }
    saveEtape({ k: 'jeu' });   // coup joué : recharger la page ne ramène pas la dernière dame
  }
  G.phase = 'confirm';
  avisPreparer();
  G.okCallback = () => { G.phase = 'anim'; renderAll(); endTurn(); };
  renderAll();
}
function undoTurn() {
  const ok = G.phase === 'move' || G.phase === 'confirm' || (G.phase === 'after' && !G.ecoleUsed);
  if (!ok || G.turn !== G.human || !undoAllowed()) return;
  G.okCallback = null;
  G.st.b[G.human] = Int8Array.from(G.turnStart.b[G.human]);
  G.st.off[G.human] = G.turnStart.off[G.human];
  G.prefix = []; G.selected = null; G.touched = false;
  G.trails = G.trails.filter(tr => !(tr.kind === 'dame' && tr.c === G.human));
  /* retour juste après le OK des points : les indicateurs ne reviennent pas */
  G.hintsOn = false;
  beginHumanMove();
}
/* ---------- Déroulement ---------- */
function applyStep(me, s) {
  const m = G.st.b[me];
  m[s.from]--;
  if (s.to === OFF) G.st.off[me]++; else m[s.to]++;
}

/* Pause sur les indicateurs de points : le jeu reprend (next) au bouton OK ou à la touche Espace. */
function waitOk(next) {
  G.phase = 'wait';
  G.okCallback = next;
  renderAll();
}
function pressOk() {
  const next = G.okCallback;
  if (!next || (G.phase !== 'wait' && G.phase !== 'confirm' && G.phase !== 'seen')) return;
  G.okCallback = null;
  G.hintsOn = false;
  next();
}
/* l'humain choisit son coup (s'il n'a qu'une dame jouable, elle est présélectionnée) */
function beginHumanMove() {
  G.phase = 'move'; G.touched = false;
  avisPreparer();
  saveEtape({ k: 'jeu' });   // marque faite : recharger la page reprend au coup (après une annulation, le tablier d'avant)
  const froms = new Set(nextSteps().map(x => x.from));
  if (froms.size === 1) G.selected = [...froms][0];
  renderAll();
}

function newGame() {
  appliquerReglages();
  G.partie = { mode: G.modePref, n: G.marquesPref, fiche: [], refaits: 0, primaute: WHITE };
  G.st = nouvelEtat();
  G.phase = 'init'; G.prefix = []; G.moves = null; G.selected = null;
  avisOublier();
  G.mark = null; G.decl = null; G.pick = null; G.aiClaim = null; G.trails = []; G.log = []; G.seenSwap = null; G.pause = null;
  journalNouveau();
  $('modal').classList.add('hidden');
  fermerPause();
  hideRecap();
  hideToast();
  hideFinale();
  hideMarque(); $('fiche').classList.add('hidden');
  let a, b;
  do { a = rnd(); b = rnd(); } while (a === b);
  G.dice = null; G.aiDice = null;
  G.turn = a > b ? WHITE : BLACK;   // primauté du premier marqué : au plus fort dé
  G.partie.primaute = G.turn;
  tutoDebut(() => {
    scheduleTurn();
    if (ecrire()) showToast(t('marqueDebut', 1, G.turn === G.human));
  });
}
/* tablier au départ d'une partie, ou d'un marqué de partie à écrire */
function nouvelEtat() {
  const st = newState();
  st.opts = G.opts;
  st.ecrire = ecrire();
  return st;
}

function scheduleTurn() {
  if (gameOver(G.st)) { endGame(); return; }
  G.phase = 'roll'; G.dice = null; G.moves = null; G.prefix = []; G.selected = null; G.touched = false;
  G.hints = null; G.hintsOn = false; G.okCallback = null;
  G.mark = null; G.decl = null; G.pick = null; G.pause = null;
  avisOublier();
  saveGame(G.pendingDice);
  renderAll();
  tutoReleve(() => { if (G.turn === G.ai) setTimeout(startTurn, 700); });
}

function startTurn() {
  const me = G.turn, st = G.st, opp = 1 - me;
  const [d1, d2] = G.pendingDice || [rnd(), rnd()];
  G.pendingDice = null;
  G.dice = [d1, d2]; G.aiDice = null;
  saveGame(G.dice);   // position d'avant le jet, et ses dés : recharger la page ne relance pas
  G.turnStart = cloneState(st);
  G.moves = genMoves(st, me, d1, d2);
  G.prefix = []; G.selected = null; G.trails = [];
  const events = rollEvents(st, me, d1, d2, G.moves);
  G.jetEv = events;   // pour la décision de tenir de la nouvelle IA
  noteLance(st, me, d1, d2);
  G.hints = buildHints(me, events);
  G.rollPts = [0, 0];
  for (const e of events) G.rollPts[e.who] += e.pts;
  G.log = []; G.aiClaim = null; G.ecoleUsed = false;
  journalOuvrir(me, events);
  if (ecoleOn()) { tutoJet(me, events, () => startTurnEcole(me)); return; }
  G.hintsOn = G.hints !== null;
  /* Tous les points se marquent au jet, avant de jouer. Celui qui a jeté marque le premier ;
     s'il gagne un trou, il tient ou s'en va aussitôt. S'il tient, l'adversaire marque
     ensuite ses points du jet ; s'il s'en va, ces points sont perdus. */
  const before = marqueSnap(st);
  applyEvents(st, events.filter(e => e.who === me));
  addMarkTrails(before, 'auto');
  if (gameOver(st)) { renderAll(); endGame(); return; }
  const delay = G.hints ? 300 : (G.moves.length ? 500 : 1000);   // après OK, on enchaîne vite
  let play;
  if (G.moves.length === 0) play = () => { G.phase = 'anim'; renderAll(); setTimeout(endTurn, delay); };
  else if (me === G.ai) play = () => { G.phase = 'anim'; renderAll(); setTimeout(aiPlay, delay); };
  else play = beginHumanMove;
  /* points de l'adversaire ; renvoie false si la partie est finie */
  const oppScores = () => {
    const b2 = marqueSnap(st);
    applyEvents(st, events.filter(e => e.who !== me));
    addMarkTrails(b2, 'auto');
    if (gameOver(st)) { renderAll(); endGame(); return false; }
    st.trouPending[1 - me] = 0;   // trou gagné sur le dé de l'adversaire : il ne peut pas s'en aller
    return true;
  };
  let next;
  if (st.trouPending[me]) next = () => decideTrou(me, () => { if (oppScores()) play(); });
  else {
    if (!oppScores()) return;
    next = play;
  }
  /* des points sont signalés : on attend le bouton OK (après les explications du tutoriel) */
  tutoJet(me, events, () => { if (G.hints) waitOk(next); else next(); });
}

/* Jet avec les écoles : pas d'indicateurs de points (« Points réels » les montre ensuite).
   Le joueur marque lui-même ses points ; l'ordinateur marque les siens (avec une erreur possible),
   tient ou s'en va, puis joue. */
function startTurnEcole(me) {
  const st = G.st, h = G.human, ai = G.ai;
  G.hintsOn = false;
  if (me === h) {
    G.mark = { c: h, kind: 'roll', S0: marqueSnap(st), T: G.rollPts[h], dt: 0, fichetDone: false };
    G.phase = 'mark';
    renderAll();
    return;
  }
  aiMarque(G.rollPts[ai]);
  saveEtape({ k: 'aiJeu' });
  G.phase = 'anim';
  renderAll();
  if (gameOver(st)) { endGame(); return; }
  aiApresMarque();
}
/* l'ordinateur a marqué son jet : il tient ou s'en va, puis joue */
function aiApresMarque() {
  const st = G.st, ai = G.ai;
  const play = () => { G.phase = 'anim'; renderAll(); setTimeout(G.moves.length ? aiPlay : enterAiMark, 800); };
  if (st.trouPending[ai]) decideTrou(ai, play); else play();
}

function aiPlay() {
  const me = G.turn, st = G.st;
  const [d1, d2] = G.dice;
  if (G.level === LEVEL_IA2) {
    /* calcul dans des workers : l'écran reste vivant ; on joue si la partie n'a pas changé entre-temps */
    IA2P.choisirCoup(st, me, d1, d2, G.moves).then(mv => { if (G.st === st && G.turn === me) aiJoue(me, mv); });
    return;
  }
  aiJoue(me, aiChooseMove(st, me, d1, d2, G.moves, G.level));
}
function aiJoue(me, mv) {
  if (mv.puissance) {
    for (const s of mv.steps) { applyStep(me, s); G.prefix.push(s); addDameTrail(me, s); }
    renderAll();
    setTimeout(aiDone, 700);
    return;
  }
  let i = 0;
  const stepFn = () => {
    if (i >= mv.steps.length) { aiDone(); return; }
    const s = mv.steps[i++];
    applyStep(me, s);
    G.prefix.push(s);
    addDameTrail(me, s);
    renderAll();
    setTimeout(stepFn, 600);
  };
  stepFn();
}
/* coup de l'ordinateur joué : avec les écoles, le joueur marque ses points du jet adverse */
function aiDone() {
  if (ecoleOn()) enterAiMark(); else endTurn();
}

/* rollNow : le joueur vient de cliquer sur les dés, son jet suit aussitôt */
function endTurn(rollNow) {
  journalFermer();   // tour terminé : inscrit au journal (js/journal.js)
  arreterEnfilade(false);
  G.hintsOn = false;
  G.mark = null; G.decl = null; G.pick = null;
  const me = G.turn, st = G.st;
  G.aiDice = me === G.ai ? G.dice : null;   // laissés au tablier jusqu'au jet du joueur
  renderAll();
  if (st.off[me] === 15) {
    st.releve++;
    resetRelevee(st);
    G.trails = [];
    G.turn = me;
    setTimeout(scheduleTurn, 800);
    return;
  }
  G.turn = 1 - me;
  scheduleTurn();
  if (rollNow === true && G.turn === G.human && G.phase === 'roll') startTurn();
}

/* S'en aller : nouvelle relevée que c commence, les points des deux joueurs sont remis à zéro.
   Avec les écoles, une pause d'abord (pauseEcole) : la position du jet va disparaître, le joueur
   peut encore voir les points réels, et mettre l'ordinateur à l'école quand c'est lui qui s'en va. */
function doAller(c, vu) {
  const st = G.st;
  if (ecoleOn() && !vu) {
    saveEtape({ k: 'pause', aller: c });
    pauseAller(c);
    ouvrirPause();
    renderAll();
    return;
  }
  G.pause = null; G.okCallback = null;
  journalFermer({ aller: c });   // avant que la relevée ne remette les dames au talon
  if (st.ecrire && marqueFini(st.trous)) { finMarque(c); return; }
  arreterEnfilade(true);
  st.releve++;
  st.points = [0, 0];
  st.bredouille = [false, false];
  resetRelevee(st);
  G.mark = null; G.decl = null; G.pick = null; G.trails = [];   // dames au talon : fantômes caducs
  G.turn = c;
  G.phase = 'anim';
  renderAll();
  setTimeout(scheduleTurn, 600);
}
/* Niveau « nouvelle IA » (bêta) : js/ia2.js choisit les coups et décide de tenir ou de s'en aller
   par simulation de la suite de la relevée. Les autres niveaux restent sur js/ai.js. */
const LEVEL_IA2 = 3;
/* L'ordinateur (c) vient de gagner un trou sur son jet : tenir ou s'en aller ? Renvoie une promesse
   (la nouvelle IA calcule dans des workers). */
function aiChoixTrou(st, c) {
  /* partie à écrire, dès six trous : s'en aller termine le marqué. La nouvelle IA pèse ce qu'elle a en
     main quand elle le gagnerait ainsi ; sinon, la règle de l'ancienne IA en tient compte. */
  const fin = st.ecrire && marqueFini(st.trous), refaits = G.partie.refaits;
  if (G.level === LEVEL_IA2 && G.dice && (!fin || ia2MarqueGagne(st, c))) {
    const [d1, d2] = G.dice;
    const ev = G.jetEv || (G.turnStart && rollEvents(G.turnStart, c, d1, d2, G.moves));
    if (ev) return fin ? IA2P.decisionMarque(st, c, d1, d2, G.moves, ev, refaits) : IA2P.decisionTrou(st, c, d1, d2, G.moves, ev);
  }
  return Promise.resolve(st.ecrire ? aiTrouDecisionEcrire(st, c, true, refaits) : aiTrouDecision(st, c, true));
}
/* Celui qui vient de gagner un trou tient (cb : le jeu continue) ou s'en va, avant de bouger ses
   dames. S'il s'en va, l'adversaire ne marque pas ses points du jet. */
function decideTrou(c, cb) {
  const st = G.st;
  st.trouPending[c] = 0;
  G.phase = 'anim';
  renderAll();
  const decide = choice => { if (choice === 'aller') doAller(c); else cb(); };
  if (c === G.ai) setTimeout(() => aiChoixTrou(st, c).then(choice => {
    if (G.st !== st) return;   // partie quittée pendant le calcul
    if (choice === 'aller' && !ecoleOn()) showToast(t('aiSenVa'));   // avec les écoles : pause de doAller
    decide(choice);
  }), 500);
  else showTrouModal(trouMsg(c), decide);
}

/* Texte de la fenêtre « tenir ou s'en aller », sous l'annonce des trous : dans un marqué où
   quelqu'un a six trous, s'en aller le termine, on dit ce qu'il rapporterait (ou coûterait) ;
   sinon, rien. */
function trouMsg(c) {
  const st = G.st;
  if (!st.ecrire || !marqueFini(st.trous)) return '';
  return issueText(resultatMarque(st.trous, st.affilee, G.partie.refaits), c);
}
/* issue du marqué pour le joueur c (refait, gagné ou perdu, avec le calcul des points) */
function issueText(r, c) {
  if (r.gagnant === null) return t('issueRefait', r.cons + 2);
  const calc = t('marqueCalcul', r.trous[r.gagnant], r.cons, r.mult, r.bred, r.trous[1 - r.gagnant], r.points);
  return t(r.gagnant === c ? 'issueGagne' : 'issuePerdu', calc);
}
/* Fenêtre « tenir ou s'en aller » : en titre, qui marque combien de trous (et l'enfilade) ;
   dessous, msg (points du marqué dans une partie à écrire), s'il y en a. */
function showTrouModal(msg, decide) {
  const st = G.st, items = [...tutoTrous(), 'tenir-aller'];
  if (st.ecrire && marqueFini(st.trous)) items.push('ecrire-fin');
  tutoMontrer(items, () => ouvrirTrouModal(msg, decide));
}
function ouvrirTrouModal(msg, decide) {
  const annonce = annonceTrous();
  $('modal-title').textContent = annonce;
  $('modal-title').hidden = !annonce;
  $('modal-text').textContent = msg;
  $('modal-text').hidden = !msg;
  $('modal').classList.remove('hidden');
  const close = choice => { $('modal').classList.add('hidden'); $('btn-aller').onclick = null; $('btn-tenir').onclick = null; decide(choice); };
  $('btn-aller').onclick = () => close('aller');
  $('btn-tenir').onclick = () => close('tenir');
}

/* ---------- Partie à écrire : fin d'un marqué ---------- */
/* c s'en va alors qu'un joueur a six trous : le marqué est terminé. On l'inscrit sur la fiche
   (un refait n'y est pas : il reporte la consolation), puis le résumé s'affiche. Le marqué suivant
   est enregistré tout de suite (recharger la page le commence) ; il est commencé par le gagnant
   (sur un refait, par qui avait la primauté). */
function finMarque(c) {
  const st = G.st, P = G.partie;
  const r = Object.assign(resultatMarque(st.trous, st.affilee, P.refaits), { refaits: P.refaits, aller: c, num: P.fiche.length + 1 });
  if (r.gagnant === null) P.refaits++;
  else { P.fiche.push(r); P.refaits = 0; P.primaute = r.gagnant; }
  const fini = P.fiche.length >= P.n;
  G.mark = null; G.decl = null; G.pick = null; G.trails = []; G.hintsOn = false; G.okCallback = null;
  G.phase = 'marque';
  let next = null;
  if (fini) clearGame();
  else { next = nouvelEtat(); saveGame(null, next, P.primaute); }
  G.marqueFin = { r, fini, next };
  renderAll();
  setTimeout(() => tutoMontrer(['ecrire-marque'], showMarque), c === G.ai ? 900 : 300);
}
function showMarque() {
  const F = G.marqueFin, P = G.partie;
  if (!F) return;
  const r = F.r, h = G.human, ai = G.ai, B = bilanPartie(P.fiche);
  const box = $('marque');
  box.classList.toggle('win', r.gagnant === h);
  box.classList.toggle('lose', r.gagnant === ai);
  $('marque-title').textContent = r.gagnant === null ? t('marqueRefait') : t(r.gagnant === h ? 'marqueGagne' : 'marquePerdu', r.num);
  const lines = [t(r.aller === h ? 'marqueAllerVous' : 'marqueAllerOrdi') + ' ' + t('marqueTrous', r.trous[h], r.trous[ai])];
  if (r.gagnant === null) lines.push(t('marqueRefaitTexte', r.cons + 2));
  const calc = r.gagnant === null ? '' : t('marqueCalcul', r.trous[r.gagnant], r.cons, r.mult, r.bred, r.trous[1 - r.gagnant], r.points);
  $('marque-text').textContent = lines.join(' ');
  $('marque-calc').textContent = calc;
  $('marque-calc').className = 'marque-calc' + (r.gagnant === h ? ' pour-vous' : r.gagnant === ai ? ' pour-ordi' : '');
  $('marque-calc').hidden = !calc;
  $('marque-totaux').textContent = t('marqueTotaux', B.I[h], B.I[ai], B.gagnes[h], B.gagnes[ai]) + ' ' + t('marqueReste', P.fiche.length, P.n);
  $('btn-marque-next').textContent = t(F.fini ? 'resultatPartie' : 'marqueSuivant');
  $('marque-modal').classList.remove('hidden');
  $('btn-marque-next').focus();
}
function hideMarque() { $('marque-modal').classList.add('hidden'); }
/* « Marqué suivant » (ou « Résultat de la partie ») */
function suiteMarque() {
  const F = G.marqueFin;
  hideMarque();
  if (!F) return;
  G.marqueFin = null;
  if (F.fini) { endPartie(); return; }
  G.st = F.next;
  G.turn = G.partie.primaute;
  G.trails = []; G.log = [];
  scheduleTurn();
  showToast(t('marqueDebut', G.partie.fiche.length + 1, G.turn === G.human));
}
/* Tous les marqués sont joués : paiement des marqués et résultat. */
function endPartie() {
  G.phase = 'over';
  clearGame();
  renderAll();
  const B = bilanPartie(G.partie.fiche), h = G.human, ai = G.ai;
  const won = B.arrondi > 0 && B.vainqueur === h, nul = B.arrondi === 0;
  const msg = nul ? t('ecrireNul', B.total[h], B.total[ai])
    : t(won ? 'ecrireGagne' : 'ecrirePerd', B.total[B.vainqueur], B.total[1 - B.vainqueur], B.arrondi);
  /* enjeu : un louis d'or par point du gain arrondi */
  const dette = nul ? t('detteNulle') : t(won ? 'detteOrdi' : 'detteVous', B.arrondi);
  setTimeout(() => showFinale(won, msg, nul ? t('egalite') : null, dette), 300);
}

/* ---------- Feuille de score (partie à écrire) ----------
   Comme la fiche de papier : un marqué gagné par ligne (refaits qui l'ont précédé, trous,
   points du gagnant), le marqué en cours, puis le paiement des marqués : total des points (I),
   queue des jetons (II), 4 points par marqué (III), queue des marqués (IV), résultat et gain arrondi.
   Tant que la partie n'est pas finie, le paiement est celui qu'on ferait si elle s'arrêtait. */
function showFiche() {
  const P = G.partie, h = G.human, ai = G.ai, B = bilanPartie(P.fiche);
  const over = P.fiche.length >= P.n;
  const tb = document.createElement('table');
  const row = (cells, cls, tag = 'td') => {
    const tr = document.createElement('tr');
    if (cls) tr.className = cls;
    for (const cv of cells) {
      const td = document.createElement(tag);
      if (cv && typeof cv === 'object') { td.textContent = cv.v; if (cv.cls) td.className = cv.cls; if (cv.span) td.colSpan = cv.span; if (cv.title) td.title = cv.title; }
      else td.textContent = cv === undefined || cv === null ? '' : cv;
      tr.appendChild(td);
    }
    tb.appendChild(tr);
    return tr;
  };
  const thead = row([t('ficheN'), t('ficheRefaits'), t('ficheTrous'), t('vous'), t('ordi')], 'head', 'th');
  thead.children[3].className = 'col-' + skin(h);
  thead.children[4].className = 'col-' + skin(ai);
  for (const m of P.fiche) {
    const pts = c => (m.gagnant === c ? { v: m.points, cls: 'pts' } : '');
    const tr = `${m.trous[h]} – ${m.trous[ai]}` + (m.bred ? ' · ' + t('ficheBred', m.bred) : '');
    row([m.num, m.refaits || '', { v: tr, cls: 'trous' }, pts(h), pts(ai)]);
  }
  if (!over && G.st && G.phase !== 'over') {
    const st = G.st, enJeu = G.phase === 'marque' && G.marqueFin;
    if (!enJeu) row([P.fiche.length + 1, P.refaits || '', { v: `${st.trous[h]} – ${st.trous[ai]}`, cls: 'trous' }, { v: t('ficheEnCours'), span: 2, cls: 'encours' }], 'encours');
  }
  if (!P.fiche.length) row([{ v: t('ficheVide'), span: 5, cls: 'vide' }]);
  const sum = (label, v, cls) => row([{ v: label, span: 3, cls: 'label' }, v[h], v[ai]], cls);
  sum(t('ficheTotal'), B.I, 'total');
  sum(t('ficheQueueJetons'), B.II.map(n => n || ''), 'sub');
  row([{ v: over ? t('fichePaiement') : t('fichePaiementProv'), span: 5, cls: 'section' }], 'section');
  sum(t('ficheMarques'), B.III, 'sub');
  sum(t('ficheQueueMarques'), B.IV.map(n => n || ''), 'sub');
  sum(t('ficheResultat'), B.total, 'total');
  const gain = v => [0, 1].map(c => (B.vainqueur === c ? v : ''));   // sous le gagnant, même arrondi à zéro
  sum(t('ficheGainBrut'), gain(B.brut), 'gain');
  sum(t('ficheGainArrondi'), gain(B.arrondi), 'gain final');
  $('fiche-sub').textContent = t('ficheEntete', P.n) + (P.refaits && !over ? ' · ' + t('ficheRefaits').toLowerCase() + ' : ' + P.refaits : '');
  const wrap = $('fiche-table');
  wrap.innerHTML = '';
  wrap.appendChild(tb);
  $('fiche').classList.remove('hidden');
}

/* ---------- Écoles : la marque à la main ---------- */
const aiSees = () => G.ecole === 'joueur' || Math.random() >= ECOLE_MISS[G.level];

/* L'ordinateur marque T points (avec une erreur possible dans le mode « joueur et ordinateur »). */
function aiMarque(T) {
  const st = G.st, ai = G.ai, before = marqueSnap(st);
  let m = T;
  if (G.ecole === 'tous') {
    /* sans points, l'erreur n'est plausible que si un jet proche en aurait donné */
    const proches = T === 0 ? pointsProches(G.turnStart, G.turn, ai, G.dice[0], G.dice[1]) : [];
    m = marqueOrdinateur(st.points[ai], T, ECOLE_MISS[G.level], Math.random, proches);
  }
  G.aiClaim = { S0: before, T, m, caught: false };
  addPoints(st, ai, m);
  addMarkTrails(before, 'ai');
}
/* le joueur marque ses points du jet de l'ordinateur */
function enterAiMark() {
  const st = G.st, h = G.human;
  G.mark = { c: h, kind: 'opp', S0: marqueSnap(st), T: G.rollPts[h], dt: 0, fichetDone: false };
  saveEtape({ k: 'aimark', ouverte: true });
  G.phase = 'aimark';
  renderAll();
  tutoMontrer([...tutoTrous(), 'ecole-marquer-adverse', 'points-reels', G.ecole === 'tous' ? 'ecole-ordi' : ''], () => {});
}
function enterAfter() {
  saveEtape({ k: 'after' });
  G.phase = 'after';
  G.selected = null;
  avisPreparer();
  renderAll();
  tutoMontrer([...tutoTrous(), 'points-reels', G.ecole === 'tous' ? 'ecole-ordi' : ''], () => {});
}

/* Jeton et fichet que le joueur peut déplacer (mov : 'jeton0', 'fichet1'…), et destinations de
   celui qui est sélectionné. Pendant sa marque : son jeton (en avant) et son fichet (une fois).
   En déclarant une école : en plus, le jeton de l'ordinateur (en arrière) et son fichet s'il l'a avancé. */
function markInfo() {
  const r = { mov: new Set(), targets: [] }, st = G.st, h = G.human, ai = G.ai, D = G.decl;
  if (!st) return r;
  if (G.mark && (G.phase === 'mark' || G.phase === 'aimark')) {
    if (st.points[h] < 10) r.mov.add('jeton' + h);
    if (!G.mark.fichetDone && st.trous[h] < trousMax()) r.mov.add('fichet' + h);
  } else if (G.phase === 'ecole' && D) {
    if (st.points[h] < 10) r.mov.add('jeton' + h);
    if (!D.fichetDone && st.trous[h] < trousMax()) r.mov.add('fichet' + h);
    if (D.S.points[ai] > 0) r.mov.add('jeton' + ai);
    if (D.aiTrousMin < D.S.trous[ai]) r.mov.add('fichet' + ai);
  }
  const p = G.pick;
  if (!p || !r.mov.has(p.kind + p.c)) return r;
  if (p.kind === 'jeton') {
    for (let v = 0; v <= 10; v += 2)
      if (p.c === h ? v > st.points[h] : v <= D.S.points[ai] && v !== st.points[ai]) r.targets.push(v);
  } else if (p.c === h) for (let n = st.trous[h] + 1; n <= Math.min(trousMax(), st.trous[h] + 6); n++) r.targets.push(n);
  else for (let n = D.aiTrousMin; n <= D.S.trous[ai]; n++) if (n !== st.trous[ai]) r.targets.push(n);
  return r;
}
/* trous qu'on peut atteindre : douze, sans limite dans un marqué de partie à écrire */
function trousMax() { return G.st && G.st.ecrire ? Infinity : TROUS_PARTIE; }
/* premier clic : sélection ; second clic sur le même : désélection (rien ne bouge) */
function pickMarker(kind, c) {
  G.pick = G.pick && G.pick.kind === kind && G.pick.c === c ? null : { kind, c };
  renderAll();
}
/* Pendant la déclaration d'une école, les déplacements sont provisoires : pas de fantôme, ceux de
   l'école sont posés à la validation. */
function moveMarker(kind, c, v) {
  G.pick = null;
  const before = marqueSnap(G.st), ecole = G.phase === 'ecole';
  if (kind === 'jeton') setJeton(c, v); else setFichet(c, v);
  if (!ecole) addMarkTrails(before, 'h');
  renderAll();
}
/* Le jeton de bredouille suit : marquer en partant de zéro met en bredouille, et ôte la bredouille
   à l'adversaire. Le jeton de l'ordinateur, reculé pour une école, ne change rien. */
function setJeton(c, v) {
  const st = G.st;
  if (c === G.human) {
    if (st.points[c] === 0) st.bredouille[c] = true;
    st.bredouille[1 - c] = false;
  }
  st.points[c] = v;
}
/* Fichet avancé par le joueur : son jeton revient au talon (il marquera son reste). Une erreur sur
   la seule bredouille est corrigée d'office. Sur son propre jet, il tient ou s'en va aussitôt ;
   sur le jet de l'ordinateur, il tient (les points de l'ordinateur sont effacés). */
function setFichet(c, n) {
  const st = G.st;
  if (c !== G.human) { st.trous[c] = n; pavillon(st); return; }
  const ecole = G.phase === 'ecole', M = ecole ? G.decl : G.mark;
  let dt = n - st.trous[c], note = '';
  if (!ecole) {
    const k = trousCorriges(M.S0, c, M.T, dt);
    if (k !== dt) { dt = k; note = t('bredouilleCorrigee', M.S0.trous[c] + k); G.log.push(t('recapBredouille')); }
  }
  if (dt > 0) noteTrou(st, c, st.trous[c]);
  st.trous[c] += dt;
  pavillon(st);
  st.points[c] = 0;
  st.bredouille[c] = true;
  st.bredouille[1 - c] = false;
  M.dt = dt; M.fichetDone = true;
  if (ecole) return;
  if (M.kind === 'opp') {
    st.points[1 - c] = 0;
    if (note) showToast(note);
    if (gameOver(st)) closeHumanMark(() => { G.phase = 'aimark'; renderAll(); });
    return;
  }
  if (gameOver(st)) { closeHumanMark(() => (G.moves.length ? beginHumanMove() : enterAfter())); return; }
  renderAll();
  showTrouModal([note, trouMsg(c)].filter(Boolean).join(' '), choice => {
    if (choice === 'aller') { humanAller(M); return; }
    const before = marqueSnap(st);
    st.points[1 - c] = 0;   // tenir : les points de l'adversaire sont effacés
    st.bredouille[1 - c] = false;
    addMarkTrails(before, 'h');
    renderAll();
  });
}

/* La marque du joueur est close (dame touchée, Fin du coup, dés lancés, Points réels…) :
   l'ordinateur la vérifie, puis, sur le jet du joueur, marque ses propres points. */
function closeHumanMark(next) {
  const M = G.mark, st = G.st;
  if (!M) { next(); return; }
  G.mark = null; G.pick = null;
  const msg = ecoleSurJoueur(M, pointsAnnonces(M.S0.points[M.c], M.dt, st.points[M.c]));
  saveEtape({ k: 'marquee', kind: M.kind, msg });
  const cont = () => {
    if (gameOver(st)) { renderAll(); endGame(); return; }
    afterHumanMark(M, next);
  };
  if (msg) showBulleEcole(msg, cont); else cont();
}
/* Suite de la marque close : trou gagné par l'ordinateur sur l'école (il tient ou s'en va), puis
   ses points du jet du joueur, sur lesquels il ne peut pas s'en aller. */
function afterHumanMark(M, next) {
  const st = G.st, ai = 1 - M.c;
  const go = () => {
    if (M.kind === 'roll') {
      aiMarque(G.rollPts[ai]);
      st.trouPending[ai] = 0;
    }
    saveEtape({ k: M.kind === 'roll' ? 'jeu' : 'aimark' });
    if (gameOver(st)) { renderAll(); endGame(); return; }
    next();
  };
  if (st.trouPending[ai]) decideTrou(ai, go); else go();
}
/* École de l'ordinateur sur la marque du joueur (C points annoncés, M.T réels) : par moins, il marque
   les points oubliés ; par trop, il ramène la marque du joueur à la juste valeur (les points qu'un
   faux trou lui avait effacés reviennent) et marque le surplus. Il ne fait jamais de fausse école.
   Renvoie le message de l'école (vide s'il n'y en a pas). */
function ecoleSurJoueur(M, C) {
  const st = G.st, c = M.c, ai = 1 - c, T = M.T;
  if (C === T) return '';
  const seen = aiSees(), pts = Math.abs(C - T);
  G.log.push(t('recapVous', C, T, seen));
  if (!seen) return '';
  const before = marqueSnap(st);
  if (C > T) marqueRestore(st, marqueApres(M.S0, c, T));
  addPoints(st, ai, pts);
  addMarkTrails(before, 'ai');
  return t(C > T ? 'toastEcoleTrop' : 'toastEcoleMoins', pts);
}
/* Le joueur s'en va : son reste est abandonné, il ne fait pas d'école par moins. Sur un trou marqué
   à tort (école par trop), l'ordinateur marque l'école ; si le joueur n'avait en fait aucun trou,
   le départ est annulé et le coup se joue. */
function humanAller(M) {
  const st = G.st, c = M.c, ai = 1 - c, T = M.T;
  G.mark = null; G.pick = null;
  const C = pointsAnnonces(M.S0.points[c], M.dt, 0);
  if (C > T) {
    const seen = aiSees(), pts = C - T;
    G.log.push(t('recapVous', C, T, seen));
    if (seen) {
      const before = marqueSnap(st), ref = marqueApres(M.S0, c, T);
      const legit = ref.trous[c] > M.S0.trous[c];
      if (legit) st.trous[c] = ref.trous[c]; else marqueRestore(st, ref);
      addPoints(st, ai, pts);
      addMarkTrails(before, 'ai');
      const over = () => { renderAll(); endGame(); };
      if (!legit) {
        saveEtape({ k: 'marquee', kind: 'roll', msg: t('toastAllerAnnule', pts) });
        showBulleEcole(t('toastAllerAnnule', pts), () => {
          if (gameOver(st)) { over(); return; }
          renderAll();
          afterHumanMark(M, () => (G.moves.length ? beginHumanMove() : enterAfter()));
        });
        return;
      }
      saveEtape({ k: 'pause', aller: c, msg: t('toastEcoleTrop', pts) });
      showBulleEcole(t('toastEcoleTrop', pts), () => (gameOver(st) ? over() : doAller(c)));
      return;
    }
  }
  doAller(c);
}

/* « Fin du coup » : sans dame jouable, il clôt la marque ; coup joué, le tour passe. */
function finirTour() {
  if (G.turn !== G.human) return;
  if (G.phase === 'mark' && G.moves && !G.moves.length) closeHumanMark(enterAfter);
  else if (G.phase === 'after') { G.phase = 'anim'; renderAll(); endTurn(); }
}

/* « École » : le joueur relève une erreur de l'ordinateur dans sa marque du jet. Après le coup de
   l'ordinateur, sa propre marque est d'abord close. */
function startEcole() {
  const back = G.phase;
  if (G.ecole !== 'tous' || G.ecoleUsed) return;
  if (!(back === 'after' && G.turn === G.human) && back !== 'aimark' && !(back === 'pause' && ecolePause())) return;
  if (back === 'pause') fermerPause();
  const go = () => {
    const st = G.st, ai = G.ai;
    G.ecoleUsed = true;
    const min = G.aiClaim ? Math.min(G.aiClaim.S0.trous[ai], st.trous[ai]) : st.trous[ai];
    G.decl = { S: marqueSnap(st), dt: 0, fichetDone: false, aiTrousMin: min, back };
    G.phase = 'ecole'; G.pick = null;
    renderAll();
  };
  if (back === 'aimark') closeHumanMark(go); else go();
}
/* Validation de l'école : la marque de l'ordinateur est remise à sa juste place (la reculer à tort
   n'est pas une faute) ; le joueur garde les points qu'il s'est marqués jusqu'à l'école réelle ;
   au-delà, fausse école : l'ordinateur, s'il la voit, le ramène à l'école réelle et marque le surplus. */
function validateEcole() {
  const D = G.decl, st = G.st, h = G.human, ai = G.ai;
  if (G.phase !== 'ecole' || !D) return;
  G.decl = null; G.pick = null;
  const E = pointsAnnonces(D.S.points[h], D.dt, st.points[h]);
  const aiTouched = st.points[ai] !== D.S.points[ai] || st.trous[ai] !== D.S.trous[ai];
  marqueRestore(st, D.S);
  G.phase = D.back;
  if (E <= 0 && !aiTouched) { G.ecoleUsed = false; retourEcole(D.back); return; }   // rien de marqué : pas d'école
  const cl = G.aiClaim, delta = cl ? cl.m - cl.T : 0, V = Math.abs(delta);
  if (cl && delta !== 0) cl.caught = true;
  if (delta > 0) st.points[ai] = Math.max(0, st.points[ai] - delta);   // surplus de l'ordinateur retiré
  let gain = E, fausse = 0;
  if (E > V && aiSees()) { fausse = E - V; gain = V; }
  if (gain > 0) addPoints(st, h, gain);
  if (fausse > 0) addPoints(st, ai, fausse);
  addMarkTrails(D.S, 'h', [h]);    // l'école marquée par le joueur (corrigée s'il y a fausse école)
  addMarkTrails(D.S, 'ai', [ai]);  // la marque de l'ordinateur remise à sa juste place
  G.log.push(t('recapEcole', E, V, fausse));
  const msgs = [];
  if (delta > 0) msgs.push(t('toastAiRecule', delta));
  if (fausse > 0) msgs.push(t('toastFausse', fausse));
  else if (gain > 0) msgs.push(t('toastEcoleGain', gain));
  if (!msgs.length) msgs.push(t(V === 0 ? 'toastPasErreur' : 'toastEcoleRien'));
  const msg = msgs.join(' '), P = D.back === 'pause' ? G.pause : null;
  if (fausse > 0) {
    saveEtape({ k: 'ecole', back: D.back, aller: P ? P.aller : undefined, pauseMsg: P ? P.msg : undefined, msg });
    showBulleEcole(msg, () => ecoleSuite(D));
    return;
  }
  if (P) P.msg = msg + ' ' + P.msg;   // dans la bulle de la pause
  else showToast(msg);
  saveEtape({ k: 'ecole', back: D.back, aller: P ? P.aller : undefined, pauseMsg: P ? P.msg : undefined, toast: P ? undefined : msg });
  ecoleSuite(D);
}
/* après l'école : fin de partie, ou trous gagnés par l'école (le joueur tient ou s'en va, puis
   l'ordinateur pour les siens) */
function ecoleSuite(D) {
  const st = G.st, h = G.human, ai = G.ai;
  if (gameOver(st)) { renderAll(); endGame(); return; }
  const after = () => {
    const back = () => retourEcole(D.back);
    /* pendant la pause où l'ordinateur s'en va, sa décision est déjà prise */
    if (D.back === 'pause') st.trouPending[ai] = 0;
    if (st.trouPending[ai]) decideTrou(ai, back); else back();
  };
  if (st.trouPending[h]) {
    st.trouPending[h] = 0;
    renderAll();
    showTrouModal(trouMsg(h), choice => (choice === 'aller' ? doAller(h) : after()));
  } else after();
}

/* École mise par l'ordinateur, ou fausse école : la bulle reste jusqu'à OK (ou Espace) ; le tablier
   revient à la position du jet avec ses indicateurs de points (flèches, cadres des jans…), pour voir
   ce que valait le jet. */
function showBulleEcole(msg, next) {
  const st = G.st, back = G.phase, swap = { b: st.b, off: st.off };
  hideToast();
  G.phase = 'bulle';
  st.b = [Int8Array.from(G.turnStart.b[0]), Int8Array.from(G.turnStart.b[1])];
  st.off = G.turnStart.off.slice();
  G.hintsOn = !!G.hints;
  $('bulle-text').textContent = msg;
  $('bulle').classList.remove('hidden');
  G.bulleOk = () => {
    G.bulleOk = null;
    $('bulle').classList.add('hidden');
    st.b = swap.b; st.off = swap.off;
    G.hintsOn = false;
    G.phase = back;
    next();
  };
  renderAll();
  $('btn-bulle-ok').focus();
  tutoMontrer(['ecole-erreur'], () => $('btn-bulle-ok').focus());
}
function closeBulleEcole() { if (G.bulleOk) G.bulleOk(); }
/* retour à la phase d'où l'école a été déclarée (la pause rouvre sa bulle) */
function retourEcole(back) {
  if (back === 'pause' && G.pause) saveEtape({ k: 'pause', aller: G.pause.aller });
  else if (back === 'after' || back === 'aimark') saveEtape({ k: back });
  G.phase = back;
  if (back === 'pause' && G.pause) ouvrirPause();
  renderAll();
}

/* Pause des écoles : le jeu allait avancer sans le joueur (l'ordinateur s'en va, la partie
   finit…). Une bulle dit ce qui se passe et attend OK (ou Espace) ; en attendant, le joueur peut voir
   les points réels du jet, et, si ecole, mettre l'ordinateur à l'école pour sa marque. next : la suite. */
function pauseEcole(msg, next, ecole) {
  hideToast();
  G.pause = { msg, next, ecole };
  G.phase = 'pause'; G.pick = null; G.okCallback = null;
  ouvrirPause();
  renderAll();
}
/* pause où c s'en va (msg : son texte, s'il a changé), sans l'ouvrir */
function pauseAller(c, msg) {
  hideToast();
  msg = msg || t(c === G.ai ? 'pauseAiSenVa' : 'pauseSenVa', G.st.trous[c] - G.turnStart.trous[c]);
  G.pause = { msg, next: () => doAller(c, true), ecole: c === G.ai, aller: c };
  G.phase = 'pause'; G.pick = null; G.okCallback = null;
}
/* la bulle de la pause porte ses boutons : École (si l'ordinateur peut être relevé), Points réels, OK */
function ouvrirPause() {
  $('bulle-text').textContent = G.pause.msg;
  $('btn-bulle-ecole').hidden = !ecolePause();
  $('btn-bulle-voir').hidden = false;
  $('bulle').classList.add('pause');
  $('bulle').classList.remove('hidden');
  G.bulleOk = continuerPause;
  $('btn-bulle-ok').focus();
}
function fermerPause() {
  $('bulle').classList.add('hidden');
  $('bulle').classList.remove('pause');
  $('btn-bulle-ecole').hidden = $('btn-bulle-voir').hidden = true;
  G.bulleOk = null;
}
function continuerPause() {
  const P = G.pause;
  if (!P || G.phase !== 'pause') return;
  G.pause = null;
  fermerPause();
  G.phase = 'anim';
  renderAll();
  P.next();
}
/* le bouton École est offert pendant la pause : l'ordinateur a marqué sur ce jet, et le joueur peut le relever */
const ecolePause = () => !!(G.pause && G.pause.ecole && G.ecole === 'tous' && !G.ecoleUsed && G.aiClaim);

/* « Points réels » : le tablier revient à la position du jet, avec les indicateurs de
   points et le récapitulatif des erreurs ; OK : le tour passe. Après le coup de l'ordinateur, la
   marque du joueur est d'abord close. */
function voirPoints() {
  const P = G.phase === 'pause' ? G.pause : null;   // depuis une pause : OK mène à sa suite
  const show = () => {
    const st = G.st;
    G.phase = 'seen';
    G.seenSwap = { b: st.b, off: st.off };
    st.b = [Int8Array.from(G.turnStart.b[0]), Int8Array.from(G.turnStart.b[1])];
    st.off = G.turnStart.off.slice();
    G.hintsOn = !!G.hints;
    showRecap();
    G.okCallback = () => {
      st.b = G.seenSwap.b; st.off = G.seenSwap.off; G.seenSwap = null;
      hideRecap();
      G.phase = 'anim';
      if (P) { G.pause = null; P.next(); } else endTurn();
    };
    renderAll();
  };
  if (G.phase === 'aimark') closeHumanMark(show);
  else if (G.phase === 'after' && G.turn === G.human) show();
  else if (P) { fermerPause(); show(); }
}
function showRecap() {
  const cl = G.aiClaim, errs = G.log.slice();
  if (cl && cl.m !== cl.T) errs.push(t('recapOrdi', cl.m, cl.T, cl.caught));
  if (!errs.length) errs.push(t('recapAucune'));
  const list = $('recap-list');
  list.innerHTML = '';
  for (const s of [t('recapReels', G.rollPts[G.human], G.rollPts[G.ai]), ...errs]) {
    const li = document.createElement('li');
    li.textContent = s;
    list.appendChild(li);
  }
  $('recap').classList.remove('hidden');
}
function hideRecap() { $('recap').classList.add('hidden'); }

/* Pop-up déplaçable au glisser-déposer (souris, doigt, stylet), pour dégager le tablier dessous :
   on la saisit par ses poignées (la boîte entière par défaut), hors boutons et liens. Le
   décalage passe par la propriété CSS translate, qui s'ajoute au transform du centrage ; la
   boîte reste dans la fenêtre, et revient à sa place chaque fois qu'elle est masquée (hidden). */
function deplacable(box, poignees = [box], cache = box) {
  let dx = 0, dy = 0, drag = null;
  const poser = () => { box.style.translate = dx || dy ? `${dx}px ${dy}px` : ''; };
  for (const p of poignees) {
    p.classList.add('deplacable');
    p.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button, a, input, select, label')) return;
      const r = box.getBoundingClientRect();
      drag = { id: e.pointerId, x: e.clientX - dx, y: e.clientY - dy, dx0: dx, dy0: dy, r };
      p.setPointerCapture(e.pointerId);
      p.classList.add('saisi');
      e.preventDefault();          // pas de sélection du texte
    });
    p.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { r, dx0, dy0 } = drag, W = window.innerWidth, H = window.innerHeight;
      /* bornes : la boîte dans la fenêtre (ou son coin haut gauche, si elle est plus grande) */
      const borne = (v, lo, hi) => Math.max(Math.min(lo, hi), Math.min(Math.max(lo, hi), v));
      dx = borne(e.clientX - drag.x, dx0 - r.left, dx0 + W - r.right);
      dy = borne(e.clientY - drag.y, dy0 - r.top, dy0 + H - r.bottom);
      poser();
    });
    const lacher = e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      p.classList.remove('saisi');
    };
    p.addEventListener('pointerup', lacher);
    p.addEventListener('pointercancel', lacher);
  }
  new MutationObserver(() => {
    if (cache.classList.contains('hidden') && (dx || dy)) { dx = dy = 0; drag = null; poser(); }
  }).observe(cache, { attributes: true, attributeFilter: ['class'] });
}

/* Petite bulle d'information, qui s'efface d'elle-même ; les messages qui se suivent s'empilent. */
let toastTimer = null, toastLines = [], toastEnd = 0;
function showToast(msg, ms = 3800) {
  if (!msg) return;
  const box = $('toast');
  toastLines.push(msg);
  box.textContent = toastLines.join('\n');
  box.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastEnd = Math.max(toastEnd, Date.now() + ms);   // un message court n'abrège pas ceux d'avant
  toastTimer = setTimeout(hideToast, toastEnd - Date.now());
}
function hideToast() {
  clearTimeout(toastTimer);
  toastLines = []; toastEnd = 0;
  $('toast').classList.add('hidden');
}

/* Fin de partie. Avec les écoles, une pause d'abord : le joueur peut voir les points réels du jet. */
function endGame() {
  if (ecoleOn() && G.turnStart && G.phase !== 'over') {
    const st = G.st, w = st.trous[WHITE] >= TROUS_PARTIE ? WHITE : BLACK;
    pauseEcole(t('pauseFin', w === G.human), finirPartie, false);
    return;
  }
  finirPartie();
}
function finirPartie() {
  journalFermer();
  G.phase = 'over';
  clearGame();
  const st = G.st;
  const w = st.trous[WHITE] >= TROUS_PARTIE ? WHITE : BLACK;
  renderAll();
  const won = w === G.human, score = t('score', st.trous[w], st.trous[1 - w], st.trous[1 - w] === 0 || st.affilee[w]);
  setTimeout(() => showFinale(won, t(won ? 'youWin' : 'aiWins', score)), 600);
}

/* ---------- Animation de fin de partie : confettis si l'on gagne, pluie grise si l'on perd ---------- */
/* msg : texte du résultat ; title : titre, s'il n'est ni « Victoire » ni « Défaite » (égalité) ;
   dette : ce que le perdant doit en louis d'or (partie à écrire) */
function showFinale(won, msg, title, dette) {
  const conf = $('confetti');
  conf.innerHTML = '';
  $('finale-title').textContent = title || t(won ? 'victory' : 'defeat');
  $('finale-text').textContent = msg;
  $('finale-dette').textContent = dette || '';
  $('finale-dette').classList.toggle('hidden', !dette);
  $('btn-finale-fiche').classList.toggle('hidden', !ecrire());
  const colors = ['#ffd23f', '#3ccf63', '#ff5b4b', '#4aa3ff', '#f3ecdf', '#c9a063', '#b05bd6'];
  const n = won ? 120 : 70;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.left = (Math.random() * 100) + '%';
    if (won) {
      p.style.background = colors[i % colors.length];
      p.style.setProperty('--dx', ((Math.random() - 0.5) * 300).toFixed(0) + 'px');
      p.style.setProperty('--rot', ((Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 900)).toFixed(0) + 'deg');
      p.style.animationDuration = (2.5 + Math.random() * 2.5).toFixed(2) + 's';
      p.style.animationDelay = (Math.random() * 1.2).toFixed(2) + 's';
    } else {
      p.className = 'drop';
      p.style.setProperty('--dx', '-40px');
      p.style.setProperty('--rot', '0deg');
      p.style.animationDuration = (1 + Math.random() * 0.8).toFixed(2) + 's';
      p.style.animationDelay = (Math.random() * 3).toFixed(2) + 's';
      p.style.animationIterationCount = '3';
    }
    conf.appendChild(p);
  }
  $('finale').className = 'finale ' + (won ? 'win' : 'lose');
}
function hideFinale() {
  $('finale').className = 'finale hidden';
  $('confetti').innerHTML = '';
}

function renderAll() {
  renderBoard();
  $('btn-fiche').classList.toggle('hidden', !ecrire());
  prevoirAnnonce();
}

/* ---------- Trous marqués : annonce et enfilade ----------
   Quand des trous sont marqués, un petit texte dit qui en marque combien : en titre de la fenêtre
   « tenir ou s'en aller » si elle s'ouvre, sinon en haut du tablier pendant trois secondes.
   Enfilade : cinq trous ou plus marqués par un joueur sans que l'autre en marque entre-temps, comptés
   à partir du premier trou marqué avec son grand jan plein, ou en le remplissant (grandPleinAuJet).
   Le compte s'arrête dès que trois flèches au moins de ce grand jan sont vides à la fin d'un tour,
   ou que la relevée finit. Elle n'est annoncée qu'une fois.
   st.enfilade : { c, n : trous de la série, dite : l'enfilade a été déclarée }. */
const ANNONCE_MS = 3000, ENFILADE_TROUS = 5, ENFILADE_VIDES = 3;
let annonceVu = { st: null, trous: [0, 0] }, annoncePrevue = false;
/* vu : trous déjà comptés pour l'enfilade ; aDire : joueur dont l'enfilade reste à annoncer */
let enfiladeVu = { st: null, trous: [0, 0], aDire: null };
/* Le grand jan de c est-il plein sur la position du jet, ou rempli par ce jet (remplir est alors
   obligatoire : tous les coups permis le font) ? Les trous se marquent avant de jouer. */
function grandPleinAuJet(c) {
  return isPlein(G.turnStart.b[c], 'grand')
    || (c === G.turn && !!G.moves && G.moves.some(mv => isPlein(mv.final, 'grand')));
}
/* Compte dans l'enfilade les trous marqués depuis le dernier appel. */
function compterEnfilade() {
  const st = G.st;
  if (enfiladeVu.st !== st) { enfiladeVu = { st, trous: st.trous.slice(), aDire: null }; return; }   // nouvelle partie, reprise
  for (const c of [G.ai, G.human]) {
    const d = st.trous[c] - enfiladeVu.trous[c];
    let e = st.enfilade;
    if (d < 0 && e && e.c === c) {   // marque rectifiée (école)
      e.n += d;
      if (e.n <= 0) st.enfilade = null;
    }
    if (d <= 0) continue;
    if (!e || e.c !== c) e = st.enfilade = grandPleinAuJet(c) ? { c, n: 0, dite: false } : null;
    if (!e) continue;
    e.n += d;
    if (e.n >= ENFILADE_TROUS && !e.dite) { e.dite = true; enfiladeVu.aDire = c; }
  }
  enfiladeVu.trous = st.trous.slice();
}
/* Fin d'un tour ou d'une relevée : l'enfilade s'arrête si le grand jan de son joueur est défait.
   (Pas pendant le coup, qui peut encore être annulé.) */
function arreterEnfilade(finReleve) {
  compterEnfilade();
  const st = G.st, e = st.enfilade;
  if (e && (finReleve || JANS.grand.filter(p => st.b[e.c][p] === 0).length >= ENFILADE_VIDES)) st.enfilade = null;
}
/* Texte des trous marqués depuis la dernière annonce ('' : aucun) ; met l'enfilade à jour. */
function annonceTrous() {
  const st = G.st;
  if (!st) return '';
  compterEnfilade();
  if (annonceVu.st !== st) { annonceVu = { st, trous: st.trous.slice() }; return ''; }   // nouvelle partie, reprise
  const msgs = [];
  for (const c of [G.ai, G.human]) {
    const d = st.trous[c] - annonceVu.trous[c];
    if (d <= 0) continue;
    msgs.push(t('trousMarques', c === G.human, d) + (enfiladeVu.aDire === c ? ' ' + t('enfilade') : ''));
  }
  enfiladeVu.aDire = null;
  annonceVu.trous = st.trous.slice();
  return msgs.join(' ');
}
/* L'annonce se fait une fois le tablier dessiné et la suite décidée (fenêtre ouverte ou non). */
function prevoirAnnonce() {
  if (annoncePrevue) return;
  annoncePrevue = true;
  queueMicrotask(() => { annoncePrevue = false; montrerAnnonce(); });
}
function montrerAnnonce() {
  const st = G.st;
  if (!st || G.phase === 'ecole') return;   // école en cours de déclaration : marque provisoire
  if (tutoVisible()) return;   // explication du tutoriel ouverte : l'annonce attend qu'elle se ferme
  if (!$('modal').classList.contains('hidden')) return;   // la fenêtre « tenir ou s'en aller » l'a faite
  if (st.trouPending[G.human]) return;   // elle va s'ouvrir (après OK, une bulle d'école…)
  const msg = annonceTrous();
  if (!msg || G.phase === 'over' || G.phase === 'marque') return;
  if (G.phase === 'bulle' || G.phase === 'pause') { $('bulle-text').textContent += ' ' + msg; return; }
  showToast(msg, ANNONCE_MS);
}

/* ---------- Plein écran ----------
   Absent quand le navigateur ne le permet pas (Safari sur iPhone). En plein écran,
   on tente de verrouiller l'écran en paysage, l'orientation du tablier. */
function setupFullscreen() {
  const btn = $('btn-fs'), root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  const current = () => document.fullscreenElement || document.webkitFullscreenElement;
  if (!request || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) { btn.classList.add('hidden'); return; }
  btn.addEventListener('click', async () => {
    try {
      if (current()) { await exit.call(document); return; }
      await request.call(root);
      if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape').catch(() => {});
    } catch (e) { /* refusé par le navigateur : on reste en fenêtre */ }
  });
  const sync = () => {
    const on = !!current();
    btn.dataset.i18nTitle = btn.dataset.i18nAria = on ? 'exitFullscreen' : 'fullscreen';
    btn.title = t(btn.dataset.i18nTitle);
    btn.setAttribute('aria-label', btn.title);
  };
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
}

/* ---------- Écran d'accueil : réglages de la partie, puis « Démarrer » ----------
   Affiché au lancement et à chaque nouvelle partie. Le dernier niveau choisi est retenu
   (présélectionné). Ouvert en cours de partie, il propose de la reprendre. */
const LEVEL_KEY = 'trictrac.level';
function savedLevel() {
  try { const v = parseInt(localStorage.getItem(LEVEL_KEY), 10); return v >= 0 && v <= 3 ? v : 1; }
  catch (e) { return 1; }
}
function showWelcome(canResume) {
  const lvl = String(savedLevel());
  $('btn-resume').classList.toggle('hidden', !canResume);
  tutoSyncWelcome();
  $('help').classList.add('hidden');
  hideFinale();
  $('welcome').classList.remove('hidden');
  selectLevel(lvl);
  $('btn-start').focus();
}
function selectLevel(lvl) {
  for (const b of document.querySelectorAll('.level-btn')) b.setAttribute('aria-pressed', String(b.dataset.level === String(lvl)));
  $('avis-option').classList.toggle('hidden', String(lvl) !== String(LEVEL_IA2));   // option de la nouvelle IA seulement
}
function selectedLevel() {
  const b = document.querySelector('.level-btn[aria-pressed="true"]');
  return b ? parseInt(b.dataset.level, 10) : savedLevel();
}
/* Couleur des dames du joueur : Blanc (par défaut) ou Vert. Il joue toujours en bas : seules
   les couleurs des deux camps sont échangées (skin). Retenue, et appliquée aussitôt. */
const COLOR_KEY = 'trictrac.couleur';
function savedColor() {
  try { return localStorage.getItem(COLOR_KEY) === 'vert' ? 'vert' : 'blanc'; }
  catch (e) { return 'blanc'; }
}
function setColor(color) {
  G.colorPref = color === 'vert' ? 'vert' : 'blanc';
  for (const b of document.querySelectorAll('.color-btn')) b.setAttribute('aria-pressed', String(b.dataset.color === G.colorPref));
  try { localStorage.setItem(COLOR_KEY, G.colorPref); } catch (e) { /* stockage indisponible */ }
  if (!partieEnCours()) { G.swap = G.colorPref === 'vert'; if (G.st) renderAll(); }   // tablier d'attente : aussitôt
}
/* Côté du talon du joueur : à gauche (par défaut) ou à droite. À droite, le tablier est vu en miroir
   (talons et coins échangés de côté, casiers et départ des fichets à droite). Simple affichage :
   retenu, et appliqué aussitôt, même en cours de partie. */
const TALON_KEY = 'trictrac.talon';
function savedTalon() {
  try { return localStorage.getItem(TALON_KEY) === 'droite' ? 'droite' : 'gauche'; }
  catch (e) { return 'gauche'; }
}
function setTalon(cote) {
  G.talonDroite = cote === 'droite';
  for (const b of document.querySelectorAll('.talon-btn')) b.setAttribute('aria-pressed', String((b.dataset.talon === 'droite') === G.talonDroite));
  try { localStorage.setItem(TALON_KEY, G.talonDroite ? 'droite' : 'gauche'); } catch (e) { /* stockage indisponible */ }
  if (G.st) renderBoard();
}
/* Règles optionnelles, retenues d'une partie à l'autre ; un changement s'applique à la partie suivante. */
const UNDO_KEY = 'trictrac.undo';
const UNDO_MODES = ['touchee', 'deplacee', 'libre'];
function savedUndoMode() {
  try { const v = localStorage.getItem(UNDO_KEY); return UNDO_MODES.includes(v) ? v : 'libre'; }
  catch (e) { return 'libre'; }
}
function setUndoMode(mode) {
  G.undoPref = UNDO_MODES.includes(mode) ? mode : 'libre';
  $('opt-undo').value = G.undoPref;
  $('opt-undo-desc').textContent = t('undoDesc')[G.undoPref];
  try { localStorage.setItem(UNDO_KEY, G.undoPref); } catch (e) { /* stockage indisponible */ }
}
/* Écoles : pas d'école (par défaut), écoles du joueur, ou du joueur et de l'ordinateur. */
const ECOLE_KEY = 'trictrac.ecoles';
function savedEcoleMode() {
  try { const v = localStorage.getItem(ECOLE_KEY); return ECOLE_MODES.includes(v) ? v : 'off'; }
  catch (e) { return 'off'; }
}
function setEcoleMode(mode) {
  G.ecolePref = ECOLE_MODES.includes(mode) ? mode : 'off';
  $('opt-ecole').value = G.ecolePref;
  $('opt-ecole-desc').textContent = t('ecoleDesc')[G.ecolePref];
  // sous les niveaux : plus l'ordinateur est fort, moins il se trompe (sans en donner la probabilité)
  for (const e of document.querySelectorAll('.level-ecole')) e.hidden = G.ecolePref !== 'tous';
  try { localStorage.setItem(ECOLE_KEY, G.ecolePref); } catch (e) { /* stockage indisponible */ }
}
/* Jans optionnels : cases à cocher de l'écran d'accueil (non joués par défaut). */
const OPTS_KEY = 'trictrac.jans';
function loadOpts() {
  try {
    const v = JSON.parse(localStorage.getItem(OPTS_KEY) || '{}');
    for (const k in DEFAULT_OPTS) G.optsPref[k] = v[k] === true;
  } catch (e) { /* stockage indisponible : options par défaut */ }
  for (const k in DEFAULT_OPTS) $('opt-' + k).checked = G.optsPref[k];
}
function setOpt(k, on) {
  G.optsPref[k] = on;
  try { localStorage.setItem(OPTS_KEY, JSON.stringify(G.optsPref)); } catch (e) { /* stockage indisponible */ }
}
/* Partie commencée et pas finie : les réglages changés attendent la partie suivante. */
const partieEnCours = () => !!G.st && G.phase !== 'init' && G.phase !== 'over';
/* Réglages de l'écran d'accueil appliqués à la nouvelle partie. */
function appliquerReglages() {
  G.undoMode = G.undoPref; G.ecole = G.ecolePref; G.swap = G.colorPref === 'vert';
  G.opts = Object.assign({}, G.optsPref); G.tuto = TUTO.on;
}
/* les réglages de la partie en cours diffèrent-ils de ceux de l'écran d'accueil ? */
function reglagesChanges() {
  return G.undoMode !== G.undoPref || G.ecole !== G.ecolePref || G.swap !== (G.colorPref === 'vert') ||
    G.tuto !== TUTO.on || Object.keys(DEFAULT_OPTS).some(k => !!G.opts[k] !== !!G.optsPref[k]);
}
/* Type de partie de l'écran d'accueil : en douze trous (par défaut) ou à écrire, en n marqués.
   Retenu, et appliqué à la prochaine partie (la partie en cours garde le sien). */
const MODE_KEY = 'trictrac.mode';
function loadModePref() {
  let v = {};
  try { v = JSON.parse(localStorage.getItem(MODE_KEY) || '{}') || {}; } catch (e) { /* stockage indisponible */ }
  setModePref(v.mode === 'ecrire' ? 'ecrire' : 'douze', MARQUES_CHOIX.includes(v.n) ? v.n : MARQUES_DEFAUT, false);
}
function setModePref(mode, n, remember = true) {
  G.modePref = mode; G.marquesPref = n;
  for (const b of document.querySelectorAll('.mode-btn')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  for (const b of document.querySelectorAll('.marques-btn')) b.setAttribute('aria-pressed', String(Number(b.dataset.n) === n));
  $('marques').classList.toggle('hidden', mode !== 'ecrire');
  updateWelcomeSub();
  if (remember) try { localStorage.setItem(MODE_KEY, JSON.stringify({ mode, n })); } catch (e) { /* stockage indisponible */ }
}
function updateWelcomeSub() {
  $('welcome-sub').textContent = G.modePref === 'ecrire' ? t('welcomeSubEcrire', G.marquesPref) : t('welcomeSub');
}
function startWithLevel(level) {
  try { localStorage.setItem(LEVEL_KEY, String(level)); } catch (e) { /* stockage indisponible */ }
  G.level = level;
  if (level === LEVEL_IA2) IA2P.prechauffer();
  $('welcome').classList.add('hidden');
  newGame();
}

/* ---------- Partie en cours : enregistrée pour la reprendre au retour sur le site ----------
   Elle est enregistrée au début de chaque tour : la position d'avant le jet, le joueur au trait
   et, une fois lancés, les dés. Au retour, le tour reprend à son début, avec les mêmes dés
   (recharger la page ne permet pas de relancer). Une partie finie est effacée.
   Avec les écoles, le tour est aussi enregistré en cours de route (saveEtape) : dès qu'une marque
   est close ou qu'une école est jugée, fermer l'appli ne permet plus de refaire sa marque. */
const GAME_KEY = 'trictrac.partie';
const serEtat = st => ({
  b: st.b.map(m => Array.from(m)), off: st.off, points: st.points, trous: st.trous,
  bredouille: st.bredouille, lances: st.lances, trouPending: st.trouPending,
  releve: st.releve, premiersJets: st.premiersJets, premierTrou: st.premierTrou,
  ecrire: st.ecrire, affilee: st.affilee, enfilade: st.enfilade,
});
function saveGame(dice, st = G.st, turn = G.turn, etape = null) {
  const data = {
    v: 1, level: G.level, turn, dice: dice || null, partie: G.partie, st: serEtat(st),
    reglages: { undo: G.undoMode, ecole: G.ecole, swap: G.swap, opts: G.opts, tuto: G.tuto },
  };
  if (etape) data.etape = etape;
  try { localStorage.setItem(GAME_KEY, JSON.stringify(data)); } catch (e) { /* stockage indisponible */ }
}
/* Étape du tour en cours (écoles) : la position d'avant le jet et les dés, plus la marque et le
   tablier du moment, les erreurs relevées, et où reprendre (k : 'aiJeu', 'marquee', 'jeu', 'after',
   'aimark', 'ecole', 'pause', avec leurs données). Sans les écoles, seule l'étape 'jeu' sert : la
   marque est faite, le coup du joueur est commencé (pas joués, dame touchée). */
function saveEtape(etape) {
  if (!G.turnStart || !G.dice) return;
  saveGame(G.dice, G.turnStart, G.turn, Object.assign({
    st: serEtat(G.st), aiClaim: G.aiClaim, log: G.log, ecoleUsed: G.ecoleUsed,
    prefix: G.prefix.map(s => ({ from: s.from, to: s.to, die: s.die })),
    touched: G.touched && G.selected !== null ? G.selected : undefined,
  }, etape));
}
function clearGame() {
  try { localStorage.removeItem(GAME_KEY); } catch (e) { /* stockage indisponible */ }
}
/* Partie enregistrée, relue et vérifiée ; null s'il n'y en a pas (ou si elle est illisible). */
function loadGame() {
  try {
    const d = JSON.parse(localStorage.getItem(GAME_KEY));
    if (!d || d.v !== 1 || (d.turn !== WHITE && d.turn !== BLACK)) return null;
    const die = n => Number.isInteger(n) && n >= 1 && n <= 6;
    if (d.dice !== null && !(pair(d.dice) && d.dice.every(die))) return null;
    const partie = loadPartie(d.partie), reglages = lireReglages(d.reglages);
    if (!partie || !reglages) return null;
    const st = lireEtat(d.st, partie, reglages.opts);
    if (!st) return null;
    const etape = d.etape ? lireEtape(d.etape, partie, reglages) : null;
    if (d.etape && (!etape || !d.dice)) return null;
    return { level: [0, 1, 2, 3].includes(d.level) ? d.level : 1, turn: d.turn, dice: d.dice, st, partie, etape, reglages };
  } catch (e) { return null; }
}
const pair = a => Array.isArray(a) && a.length === 2;
/* Réglages de la partie enregistrée (ceux de l'écran d'accueil si absents : ancienne sauvegarde) ;
   null s'ils sont illisibles. */
function lireReglages(r) {
  if (!r) return { undo: G.undoPref, ecole: G.ecolePref, swap: G.colorPref === 'vert', opts: Object.assign({}, G.optsPref), tuto: TUTO.on };
  if (!UNDO_MODES.includes(r.undo) || !ECOLE_MODES.includes(r.ecole) || !r.opts) return null;
  const opts = {};
  for (const k in DEFAULT_OPTS) opts[k] = r.opts[k] === true;
  return { undo: r.undo, ecole: r.ecole, swap: r.swap === true, opts, tuto: r.tuto !== false };
}
/* État de jeu enregistré (serEtat), relu et vérifié ; null s'il est illisible. */
function lireEtat(s, partie, opts) {
  const st = newState(opts);
  if (!s || !pair(s.b) || !s.b.every(m => Array.isArray(m) && m.length === 25)) return null;
  if (![s.off, s.points, s.trous, s.bredouille, s.lances, s.trouPending].every(pair)) return null;
  st.opts = opts;
  st.b = s.b.map(m => Int8Array.from(m));
  for (let c = 0; c < 2; c++) if (st.b[c].reduce((a, n) => a + n, 0) + s.off[c] !== 15) return null;
  st.off = s.off.slice(); st.points = s.points.slice(); st.trous = s.trous.slice();
  st.bredouille = s.bredouille.map(Boolean); st.lances = s.lances.map(a => a.slice());
  st.trouPending = s.trouPending.slice(); st.releve = s.releve;
  st.premiersJets = Array.isArray(s.premiersJets) ? s.premiersJets : [];
  st.premierTrou = s.premierTrou === WHITE || s.premierTrou === BLACK ? s.premierTrou : null;
  st.ecrire = partie.mode === 'ecrire';
  st.affilee = pair(s.affilee) ? s.affilee.map(Boolean) : st.trous.map((n, c) => n > 0 && st.trous[1 - c] === 0);
  const e = s.enfilade;   // sans « dite » : ancienne sauvegarde, comptée autrement
  st.enfilade = e && (e.c === WHITE || e.c === BLACK) && Number.isInteger(e.n) && e.n > 0 && typeof e.dite === 'boolean' ? { c: e.c, n: e.n, dite: e.dite } : null;
  return st;
}
/* Étape enregistrée par saveEtape, relue et vérifiée ; null si elle est illisible. */
const ETAPES = ['aiJeu', 'marquee', 'jeu', 'after', 'aimark', 'ecole', 'pause'];
function lireEtape(E, partie, reglages) {
  const side = c => c === WHITE || c === BLACK, str = x => x === undefined || typeof x === 'string';
  if (!ETAPES.includes(E.k) || (reglages.ecole === 'off' && E.k !== 'jeu')) return null;
  const pos = n => Number.isInteger(n) && n >= 0 && n <= OFF;
  const prefix = E.prefix === undefined ? [] : E.prefix;
  const die = n => Number.isInteger(n) && n >= 1 && n <= 6;
  if (!Array.isArray(prefix) || prefix.length > 4 || !prefix.every(s => s && pos(s.from) && pos(s.to) && (s.die === undefined || die(s.die)))) return null;
  if (E.touched !== undefined && !pos(E.touched)) return null;
  const st = lireEtat(E.st, partie, reglages.opts);
  if (!st || !Array.isArray(E.log) || !E.log.every(x => typeof x === 'string')) return null;
  const cl = E.aiClaim, snap = s => s && [s.points, s.trous, s.bredouille].every(pair);
  if (cl && !(snap(cl.S0) && Number.isInteger(cl.T) && Number.isInteger(cl.m))) return null;
  if (E.k === 'marquee' && !['roll', 'opp'].includes(E.kind)) return null;
  if (E.k === 'ecole' && !['after', 'aimark', 'pause'].includes(E.back)) return null;
  if ((E.k === 'pause' || E.back === 'pause') && !side(E.aller)) return null;
  if (![E.msg, E.toast, E.pauseMsg].every(str)) return null;
  return {
    k: E.k, st, log: E.log, ecoleUsed: !!E.ecoleUsed, ouverte: !!E.ouverte,
    prefix: prefix.map(s => ({ from: s.from, to: s.to, die: s.die })), touched: E.touched,
    aiClaim: cl ? { S0: cl.S0, T: cl.T, m: cl.m, caught: !!cl.caught } : null,
    kind: E.kind, back: E.back, aller: E.aller, msg: E.msg, toast: E.toast, pauseMsg: E.pauseMsg,
  };
}
/* Type de partie enregistré (partie en douze trous si absent : ancienne sauvegarde) ; null si illisible. */
function loadPartie(p) {
  if (!p) return { mode: 'douze', n: MARQUES_DEFAUT, fiche: [], refaits: 0, primaute: WHITE };
  const side = c => c === WHITE || c === BLACK;
  const num = n => Number.isInteger(n) && n >= 0;
  if (!['douze', 'ecrire'].includes(p.mode) || !MARQUES_CHOIX.includes(p.n) || !Array.isArray(p.fiche)) return null;
  if (!num(p.refaits) || !side(p.primaute)) return null;
  for (const m of p.fiche)
    if (!m || !side(m.gagnant) || !num(m.points) || !Array.isArray(m.trous) || m.trous.length !== 2 || !num(m.num)) return null;
  if (p.fiche.length >= p.n) return null;
  return { mode: p.mode, n: p.n, fiche: p.fiche, refaits: p.refaits, primaute: p.primaute };
}
/* Reprend la partie enregistrée (le tour à son début) ; false s'il n'y en a pas. */
function resumeGame() {
  const S = loadGame();
  if (!S || gameOver(S.st)) { clearGame(); return false; }
  const R = S.reglages;
  G.undoMode = R.undo; G.ecole = R.ecole; G.swap = R.swap; G.opts = R.opts; G.tuto = R.tuto;
  G.level = S.level; if (G.level === LEVEL_IA2) IA2P.prechauffer();
  G.st = S.st; G.turn = S.turn; G.partie = S.partie;
  G.prefix = []; G.trails = []; G.log = []; G.aiDice = null;
  if (S.etape) reprendreEtape(S);
  else {
    G.pendingDice = S.dice;
    scheduleTurn();
    if (S.dice && G.turn === G.human) startTurn();   // dés déjà lancés : le jet du joueur est rejoué
  }
  showToast(t('partieReprise'));
  return true;
}
/* Coup du joueur repris là où on l'a laissé : pas déjà joués (le tablier enregistré les montre),
   dame touchée qu'on ne peut plus lâcher. Un coup qui ne correspond à aucun coup jouable (sauvegarde
   abîmée) recommence. */
function reprendreCoup(E, jouer) {
  if (!E.prefix.length && E.touched === undefined) { jouer(); return; }
  G.prefix = E.prefix;
  const seqs = consistentSeqs();
  /* coup fini sans annulation possible, qui attendait OK (awaitConfirm) */
  if (!undoAllowed() && G.prefix.length && seqs.length && seqs[0].steps.length === G.prefix.length) { awaitConfirm(); return; }
  if (!seqs.length || seqs.every(mv => mv.steps.length <= G.prefix.length)) {
    const h = G.human;
    G.st.b[h] = Int8Array.from(G.turnStart.b[h]); G.st.off[h] = G.turnStart.off[h];
    G.prefix = [];
    jouer();
    return;
  }
  G.phase = 'move';
  const steps = nextSteps();
  G.touched = E.touched !== undefined && steps.some(s => s.from === E.touched);
  G.selected = G.touched ? E.touched : null;
  if (!G.touched) {
    const froms = new Set(steps.map(x => x.from));
    if (froms.size === 1) G.selected = [...froms][0];
  }
  renderAll();
}
/* Reprise d'un tour enregistré en cours de route (écoles) : le jet est refait sans hasard (mêmes
   dés, mêmes points réels), puis la marque, le tablier et les erreurs enregistrés le remplacent ;
   le tour continue de l'étape où on l'a laissé, avec la bulle d'école s'il y en avait une. */
function reprendreEtape(S) {
  const E = S.etape, me = G.turn, h = G.human, ai = G.ai, [d1, d2] = S.dice;
  G.turnStart = S.st; G.st = E.st;
  G.dice = S.dice; G.pendingDice = null;
  G.moves = genMoves(G.turnStart, me, d1, d2);
  const events = rollEvents(G.turnStart, me, d1, d2, G.moves);
  G.hints = buildHints(me, events);
  G.rollPts = [0, 0];
  for (const e of events) G.rollPts[e.who] += e.pts;
  journalOuvrir(me, events);
  G.aiClaim = E.aiClaim; G.log = E.log; G.ecoleUsed = E.ecoleUsed;
  G.selected = null; G.touched = false; G.hintsOn = false; G.okCallback = null;
  G.mark = null; G.decl = null; G.pick = null; G.pause = null;
  G.phase = 'anim';
  const st = G.st, over = () => gameOver(st) && (renderAll(), endGame(), true);
  const jouer = () => (G.moves.length ? beginHumanMove() : enterAfter());
  const bulle = (msg, next) => (msg ? showBulleEcole(msg, next) : next());
  switch (E.k) {
    case 'aiJeu': if (!over()) aiApresMarque(); break;
    case 'marquee':
      bulle(E.msg, () => {
        if (over()) return;
        if (E.touched !== undefined) { G.selected = E.touched; G.touched = true; }   // dame touchée en close la marque
        afterHumanMark({ c: h, kind: E.kind }, E.kind === 'roll' ? () => reprendreCoup(E, jouer) : () => { G.phase = 'aimark'; renderAll(); });
      });
      break;
    case 'jeu': if (!over()) reprendreCoup(E, jouer); break;
    case 'after': if (!over()) enterAfter(); break;
    case 'aimark':
      if (over()) break;
      if (E.ouverte) enterAiMark(); else { G.phase = 'aimark'; renderAll(); }
      break;
    case 'ecole': {
      if (E.back === 'pause') pauseAller(E.aller, E.pauseMsg);
      G.phase = E.back;   // la bulle de la pause rouvre au retour de l'école (retourEcole)
      if (E.toast) showToast(E.toast);
      bulle(E.msg, () => ecoleSuite({ back: E.back }));
      break;
    }
    case 'pause': bulle(E.msg, () => { if (!over()) doAller(E.aller); }); break;
  }
  renderAll();
}

/* Choix de la langue (écran d'accueil) : appliqué aussitôt, tablier compris, et retenu. */
function changeLang(lang) {
  setLang(lang);
  $('opt-undo-desc').textContent = t('undoDesc')[G.undoPref];
  $('opt-ecole-desc').textContent = t('ecoleDesc')[G.ecolePref];
  updateWelcomeSub();
  if (G.st) renderAll();
  if (avisDetailVisible()) avisEcrireDetail();
  if (!$('fiche').classList.contains('hidden')) showFiche();
  if (!$('marque-modal').classList.contains('hidden')) showMarque();
  journalLangue();
}

/* ---------- Démarrage ---------- */
document.addEventListener('DOMContentLoaded', () => {
  applyLang();
  for (const b of document.querySelectorAll('[data-set-lang]'))
    b.addEventListener('click', () => changeLang(b.dataset.setLang));
  const help = $('help');
  const closeHelp = () => help.classList.add('hidden');
  $('btn-help').addEventListener('click', () => help.classList.remove('hidden'));
  setupFullscreen();
  MOBILE.addEventListener('change', () => { if (G.st) renderBoard(); syncBtnFont(); });
  new ResizeObserver(syncBtnFont).observe($('board'));
  $('btn-help-close').addEventListener('click', closeHelp);
  help.addEventListener('click', e => { if (e.target === help) closeHelp(); });
  $('btn-restart').addEventListener('click', () => showWelcome(G.phase !== 'over' && G.phase !== 'init'));
  $('btn-replay').addEventListener('click', () => showWelcome(false));
  for (const b of document.querySelectorAll('.level-btn'))
    b.addEventListener('click', () => selectLevel(b.dataset.level));
  $('btn-start').addEventListener('click', () => startWithLevel(selectedLevel()));
  for (const b of document.querySelectorAll('.color-btn'))
    b.addEventListener('click', () => setColor(b.dataset.color));
  for (const b of document.querySelectorAll('.talon-btn'))
    b.addEventListener('click', () => setTalon(b.dataset.talon));
  for (const b of document.querySelectorAll('.mode-btn'))
    b.addEventListener('click', () => setModePref(b.dataset.mode, G.marquesPref));
  for (const b of document.querySelectorAll('.marques-btn'))
    b.addEventListener('click', () => setModePref('ecrire', Number(b.dataset.n)));
  /* feuille de score et résumé des marqués (partie à écrire) */
  const fiche = $('fiche'), closeFiche = () => fiche.classList.add('hidden');
  $('btn-fiche').addEventListener('click', showFiche);
  $('btn-fiche-close').addEventListener('click', closeFiche);
  fiche.addEventListener('click', e => { if (e.target === fiche) closeFiche(); });
  $('btn-marque-fiche').addEventListener('click', showFiche);
  $('btn-marque-next').addEventListener('click', suiteMarque);
  $('btn-finale-fiche').addEventListener('click', showFiche);
  $('btn-resume').addEventListener('click', () => {
    $('welcome').classList.add('hidden');
    if (reglagesChanges()) showToast(t('reglagesSuivante'));
  });
  $('btn-welcome-help').addEventListener('click', () => help.classList.remove('hidden'));
  $('btn-finale-close').addEventListener('click', hideFinale);
  $('btn-options').addEventListener('click', () => {
    const open = !$('options').classList.toggle('hidden');
    $('btn-options').setAttribute('aria-expanded', String(open));
  });
  $('btn-bulle-ok').addEventListener('click', closeBulleEcole);
  $('btn-bulle-voir').addEventListener('click', () => { if (G.phase === 'pause') voirPoints(); });
  $('btn-bulle-ecole').addEventListener('click', () => { if (G.phase === 'pause') startEcole(); });
  /* pop-up posées sur le tablier : déplaçables, pour voir les flèches et les dames dessous ;
     le tutoriel, dont le texte peut défiler, se saisit par son titre */
  deplacable($('recap'));
  deplacable($('bulle'));
  deplacable($('modal').querySelector('.modal-box'), undefined, $('modal'));
  const tutoBox = $('tuto').querySelector('.modal-box');
  deplacable(tutoBox, [$('tuto-kicker'), $('tuto-title')], $('tuto'));
  $('opt-undo').addEventListener('change', () => setUndoMode($('opt-undo').value));
  $('opt-ecole').addEventListener('change', () => setEcoleMode($('opt-ecole').value));
  for (const k in DEFAULT_OPTS) $('opt-' + k).addEventListener('change', e => setOpt(k, e.target.checked));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!fiche.classList.contains('hidden')) closeFiche();
    else if (!help.classList.contains('hidden') || !$('finale').classList.contains('hidden')) { closeHelp(); hideFinale(); }
    else if (avisAideVisible()) avisCacherAide();
    else if (avisDetailVisible()) avisCacherDetail();
    else avisFermer();
  });

  /* Espace : appuie sur OK quand il est affiché, sinon sur le bouton marqué « espace »
     (Fin du coup, Valider l'école), sinon lance les dés */
  const isSpace = e => e.code === 'Space' || e.key === ' ';
  const keyIgnored = e => e.ctrlKey || e.altKey || e.metaKey ||
    !$('modal').classList.contains('hidden') || !help.classList.contains('hidden') || tutoVisible() ||
    !$('finale').classList.contains('hidden') || !$('welcome').classList.contains('hidden') ||
    !fiche.classList.contains('hidden') || !$('marque-modal').classList.contains('hidden') || journalVisible() || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  document.addEventListener('keydown', e => {
    if (!isSpace(e) || keyIgnored(e)) return;
    e.preventDefault();          // pas de défilement de la page, ni de clic sur le bouton qui a le focus
    if (e.repeat) return;
    if (G.phase === 'avis') avisFermer();
    else if (G.phase === 'bulle' || G.phase === 'pause') closeBulleEcole();
    else if (G.okCallback) pressOk();
    else if (G.phase === 'after' || (G.phase === 'mark' && G.moves && !G.moves.length)) finirTour();
    else if (G.phase === 'ecole') validateEcole();
    else rollDice();
  });
  document.addEventListener('keyup', e => { if (isSpace(e) && !keyIgnored(e)) e.preventDefault(); });

  /* tablier en position de départ derrière l'écran d'accueil */
  G.level = savedLevel();
  setColor(savedColor());
  setTalon(savedTalon());
  setUndoMode(savedUndoMode());
  setEcoleMode(savedEcoleMode());
  loadOpts();
  loadModePref();
  tutoInit();
  avisInit();     // voir ce qu'aurait fait l'IA
  rapportInit();   // signaler un problème
  journalInit();   // journal de la dernière partie, relu avant qu'elle ne reprenne
  const demarrer = () => {
    if (resumeGame()) return;   // partie en cours : elle reprend là où on l'avait laissée
    appliquerReglages();
    G.st = nouvelEtat();
    renderAll();
    showWelcome(false);
  };
  if (!rapportDepuisLien(demarrer)) demarrer();   // lien d'un rapport : son coup d'abord
});
