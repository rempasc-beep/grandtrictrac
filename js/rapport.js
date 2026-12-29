'use strict';
/* ============================================================
   Signaler un problème : bug, ou coup bizarre de l'IA.
   Bouton du tablier (drapeau) ou « Signaler ce coup » de la visionneuse du journal : le joueur choisit
   le coup, écrit un mot s'il veut, et envoie. Le rapport part vers un petit script Google
   (tools/signalement/Code.gs), qui en fait une issue GitHub : ni compte ni serveur. Sans réseau, il
   attend dans le navigateur et repart tout seul.
   Le lien de l'issue (#rapport=…) rouvre le coup dans la visionneuse ; node tools/rapport.js le rejoue
   avec les règles et les IA actuelles.
   ============================================================ */
/* Adresse de l'application web du script (…/exec). Vide : le signalement n'est pas proposé. */
const RAPPORT_URL = '';

/* ---------- Coup d'un rapport : écriture compacte (js/journal.js en garde une plus longue) ---------- */
/* dames d'un camp : un chiffre hexadécimal par flèche, de 0 (inutilisé) à 24 */
const rHex = m => Array.from(m, n => Math.max(0, Math.min(15, n)).toString(16)).join('');
function rEtat(s) {
  const e = {
    b: s.b.map(rHex), off: s.off.slice(), points: s.points.slice(), trous: s.trous.slice(),
    bred: s.bredouille.map(Number), affilee: s.affilee.map(Number), premier: s.premierTrou === 0 || s.premierTrou === 1 ? s.premierTrou : null,
  };
  /* dés des premiers jets (jan de six tables, jan de rencontre) : absents d'un journal d'avant les rapports */
  if (s.lances && s.premiersJets) { e.lances = s.lances.map(a => a.slice()); e.jets = s.premiersJets.map(j => [j.by, ...j.dice]); }
  return e;
}
/* e : tour du journal ; meta : JOURNAL.meta */
function rCoup(e, meta) {
  const c = {
    n: e.n, qui: e.who, des: e.dice.slice(), avant: rEtat(e.s0), apres: rEtat(e.s1),
    pas: e.steps.map(s => [s.from, s.to, s.die || 0]), pts: e.ev.map(x => [x.who, x.by, x.kind, x.pts]),
    releve: e.releve, mq: e.mq, rf: e.rf, ecole: e.ecole, mode: meta.mode, swap: !!meta.swap,
    niveau: meta.niveau === undefined ? null : meta.niveau, opts: Object.keys(meta.opts || {}).filter(k => meta.opts[k]),
  };
  if (e.aller !== undefined) c.aller = e.aller;
  if (e.errs && e.errs.length) c.errs = e.errs.slice(0, 6).map(s => s.slice(0, 200));
  if (e.enCours) c.enCours = true;
  return c;
}

/* <coupValide> : même texte ici et dans tools/signalement/Code.gs (tests/rapport.test.js le vérifie).
   Forme du coup seulement : une position impossible est peut-être justement le bug signalé. */
function coupValide(c) {
  const ent = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
  const camp = x => x === 0 || x === 1, bool = x => typeof x === 'boolean', de = n => ent(n, 1, 6);
  const liste = (a, max, f) => Array.isArray(a) && a.length <= max && a.every(f);
  const deux = (a, f) => liste(a, 2, f) && a.length === 2;
  const cles = (o, noms) => !!o && typeof o === 'object' && Object.keys(o).every(k => noms.includes(k));
  const etat = s => cles(s, ['b', 'off', 'points', 'trous', 'bred', 'affilee', 'premier', 'lances', 'jets']) &&
    deux(s.b, m => typeof m === 'string' && /^[0-9a-f]{25}$/.test(m)) && deux(s.off, n => ent(n, 0, 99)) &&
    deux(s.points, n => ent(n, -99, 99)) && deux(s.trous, n => ent(n, -99, 999)) && deux(s.bred, camp) && deux(s.affilee, camp) &&
    (s.premier === null || camp(s.premier)) && (s.lances === undefined || deux(s.lances, l => liste(l, 6, de))) &&
    (s.jets === undefined || liste(s.jets, 2, j => liste(j, 3, n => ent(n, 0, 6)) && j.length === 3 && camp(j[0]) && de(j[1]) && de(j[2])));
  return cles(c, ['n', 'qui', 'des', 'avant', 'apres', 'pas', 'pts', 'releve', 'mq', 'rf', 'ecole', 'mode', 'swap', 'niveau', 'opts', 'aller', 'errs', 'enCours']) &&
    ent(c.n, 1, 99999) && camp(c.qui) && deux(c.des, de) && etat(c.avant) && etat(c.apres) &&
    liste(c.pas, 4, p => liste(p, 3, n => ent(n, 0, 25)) && p.length === 3) &&
    liste(c.pts, 80, p => Array.isArray(p) && p.length === 4 && camp(p[0]) && camp(p[1]) && /^[a-z-]{1,24}$/.test(p[2]) && ent(p[3], 0, 99)) &&
    ent(c.releve, 0, 9999) && ent(c.mq, 0, 99) && ent(c.rf, 0, 999) && ['off', 'joueur', 'tous'].includes(c.ecole) &&
    ['douze', 'ecrire'].includes(c.mode) && bool(c.swap) && (c.niveau === null || ent(c.niveau, 0, 3)) &&
    liste(c.opts, 3, o => ['rencontre', 'pile', 'margot'].includes(o)) && (c.aller === undefined || camp(c.aller)) &&
    (c.errs === undefined || liste(c.errs, 6, s => typeof s === 'string' && s.length <= 200)) && (c.enCours === undefined || bool(c.enCours));
}
/* </coupValide> */

/* État de jeu (js/rules.js) d'une position du rapport. */
function rVersEtat(s, c) {
  const st = newState(Object.fromEntries(c.opts.map(o => [o, true])));
  st.b = s.b.map(m => Int8Array.from(m, ch => parseInt(ch, 16)));
  st.off = s.off.slice(); st.points = s.points.slice(); st.trous = s.trous.slice();
  st.bredouille = s.bred.map(Boolean); st.affilee = s.affilee.map(Boolean); st.premierTrou = s.premier;
  st.lances = s.lances ? s.lances.map(a => a.slice()) : [[], []];
  st.premiersJets = s.jets ? s.jets.map(([by, a, b]) => ({ by, dice: [a, b] })) : [];
  st.releve = c.releve; st.ecrire = c.mode === 'ecrire';
  return st;
}
/* Événements du jet, recalculés avec les règles actuelles (le rapport n'en garde que les points). */
function rEvenements(c) {
  const st = rVersEtat(c.avant, c), [d1, d2] = c.des;
  return rollEvents(st, c.qui, d1, d2, genMoves(st, c.qui, d1, d2));
}

/* Lien d'un coup : JSON en base64 « pour URL » (fait par le script, lu par la page). */
function rDecoder(b64) {
  try {
    const brut = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
    const c = JSON.parse(new TextDecoder().decode(Uint8Array.from(brut, ch => ch.charCodeAt(0))));
    return coupValide(c) ? c : null;
  } catch (e) { return null; }
}

/* Coups de la partie, en abrégé, pour retrouver ce qui a précédé : « 12V53:1>6,1>4; » (n°, B ou V,
   dés, pas dans la numérotation du joueur ; « ! » : un départ). Les derniers seulement. */
function rHistoire(list, max = 150) {
  return list.slice(-max).map(e => `${e.n}${e.who ? 'V' : 'B'}${e.dice.join('')}:${e.steps.map(s => s.from + '>' + s.to).join(',')}${e.aller !== undefined ? '!' : ''}`).join(';');
}

if (typeof module !== 'undefined') module.exports = { rCoup, coupValide, rVersEtat, rEvenements, rDecoder, rHistoire };

/* ---------- Fenêtre et envoi (dans la page) ---------- */
const RAPPORT = {
  choix: [],        // coups proposés, figés à l'ouverture : { nom, c : coup du rapport }
  fige: null,       // reste du rapport, figé à l'ouverture (la partie continue derrière)
  erreurs: [],      // dernières erreurs JavaScript de la page
  dernier: 0,       // heure du dernier envoi réussi
  occupe: false,    // un envoi est en cours
  file: null,       // rapports à envoyer (gardés dans le navigateur)
};
const RAPPORT_KEY = 'trictrac.rapports';
const RAPPORT_DELAI = 30 * 1000, RAPPORT_GARDE = 30 * 24 * 3600 * 1000, RAPPORT_FILE = 5;
const COUPS_PROPOSES = 40;

if (typeof window !== 'undefined') {
  const noter = s => { RAPPORT.erreurs = [...RAPPORT.erreurs, String(s).slice(0, 500)].slice(-3); };
  window.addEventListener('error', e => { if (e.message) noter((e.error && e.error.stack) || `${e.message} (${e.filename}:${e.lineno})`); });
  window.addEventListener('unhandledrejection', e => noter((e.reason && e.reason.stack) || e.reason));
}

const rapportVisible = () => !$('rapport').classList.contains('hidden');

function rapportInit() {
  const box = $('rapport');
  $('btn-rapport').classList.toggle('hidden', !RAPPORT_URL);
  for (const p of document.querySelectorAll('.rapport-aide')) p.hidden = !RAPPORT_URL;
  $('btn-rapport').addEventListener('click', () => rapportOuvrir());
  $('btn-rapport-close').addEventListener('click', rapportFermer);
  $('btn-rapport-fin').addEventListener('click', rapportFermer);
  box.addEventListener('click', e => { if (e.target === box) rapportFermer(); });
  for (const b of document.querySelectorAll('[data-rtype]')) b.addEventListener('click', () => rapportType(b.dataset.rtype, true));
  $('btn-rapport-copier').addEventListener('click', rapportCopier);
  $('btn-rapport-envoyer').addEventListener('click', rapportEnvoyer);
  /* clavier : il ne va ni au jeu ni au journal, ouvert derrière */
  document.addEventListener('keydown', e => {
    if (!rapportVisible()) return;
    if (e.key === 'Escape') { rapportFermer(); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);
  if (!RAPPORT_URL) return;
  try {
    const f = JSON.parse(localStorage.getItem(RAPPORT_KEY));
    if (Array.isArray(f)) RAPPORT.file = f.filter(x => x && x.r && Date.now() - x.t < RAPPORT_GARDE);
  } catch (e) { /* file illisible : vide */ }
  RAPPORT.file = RAPPORT.file || [];
  setTimeout(rapportVider, 5000);
  window.addEventListener('online', rapportVider);
}

/* i : tour du journal à signaler (visionneuse) ; absent, le coup en cours ou le dernier */
function rapportOuvrir(i) {
  const nom = e => `${jNom(e.who)} ${e.dice.join('–')}`, meta = JOURNAL.meta;
  RAPPORT.choix = [];
  if (JOURNAL.cur && G.dice) {
    const e = rEnCours();
    RAPPORT.choix.push({ qui: e.who, i: null, nom: `${t('rapportEnCours')} · ${nom(e)}`, c: rCoup(e, meta) });
  }
  const L = JOURNAL.list, debut = Math.max(0, Math.min(i === undefined ? L.length : i, L.length - COUPS_PROPOSES));
  for (let k = L.length - 1; k >= debut; k--)
    RAPPORT.choix.push({ qui: L[k].who, i: k, nom: `${t('journalTour', L[k].n)} · ${nom(L[k])}`, c: rCoup(L[k], meta) });
  let partie = null;
  try { partie = localStorage.getItem(GAME_KEY); } catch (e) { /* stockage indisponible */ }
  RAPPORT.fige = {
    partie: partie && partie.length <= 6000 ? partie : null, histoire: rHistoire(L), erreurs: RAPPORT.erreurs.slice(),
    app: {
      version: new Date(document.lastModified).toISOString().slice(0, 16) + 'Z',   // mise en ligne de la page (en-tête Last-Modified)
      langue: LANG, navigateur: navigator.userAgent.slice(0, 300), ecran: `${innerWidth}x${innerHeight}`, avis: AVIS.on,
    },
  };
  const sel = $('rapport-coup');
  sel.innerHTML = '';
  RAPPORT.choix.forEach((x, k) => sel.append(new Option(x.nom, k)));
  $('rapport-coup-ligne').classList.toggle('hidden', !RAPPORT.choix.length);
  const vise = i === undefined ? 0 : RAPPORT.choix.findIndex(x => x.i === i);
  sel.value = String(vise);
  $('rapport-texte').value = '';
  rapportDire('');
  $('rapport-form').classList.remove('hidden');
  $('rapport-fin').classList.add('hidden');
  $('btn-rapport-envoyer').disabled = false;
  /* depuis la visionneuse, un coup de l'ordinateur : c'est sans doute lui qui étonne */
  rapportType(i !== undefined && RAPPORT.choix[vise].qui === G.ai ? 'ia' : 'bug');
  $('rapport').classList.remove('hidden');
  if (!MOBILE.matches) $('rapport-texte').focus();   // au doigt, le clavier cacherait la fenêtre
}
function rapportFermer() { $('rapport').classList.add('hidden'); }

/* tour en cours, comme journalFermer l'inscrirait : les dames sont celles du jet, plus les pas joués
   (le tablier peut montrer autre chose : « Points réels », comparaison avec l'IA) */
function rEnCours() {
  const e = Object.assign({}, JOURNAL.cur, { enCours: true, n: JOURNAL.list.length + 1, s1: jSnap(G.st) });
  e.steps = G.prefix.map(s => ({ from: s.from, to: s.to, die: s.die }));
  e.s1.b = e.s0.b.map(m => m.slice()); e.s1.off = e.s0.off.slice();
  for (const s of e.steps) {
    e.s1.b[e.who][s.from]--;
    if (s.to === OFF) e.s1.off[e.who]++; else e.s1.b[e.who][s.to]++;
  }
  if (e.ecole !== 'off') e.errs = G.log.slice();
  return e;
}

/* choisi : par le joueur ; « coup de l'IA » vise alors le dernier coup de l'ordinateur */
function rapportType(type, choisi) {
  RAPPORT.type = type;
  for (const b of document.querySelectorAll('[data-rtype]')) b.setAttribute('aria-pressed', String(b.dataset.rtype === type));
  const sel = $('rapport-coup'), cur = RAPPORT.choix[sel.value];
  if (!choisi || type !== 'ia' || !cur || cur.qui === G.ai) return;
  const k = RAPPORT.choix.findIndex(x => x.qui === G.ai);
  if (k >= 0) sel.value = String(k);
}
function rapportDire(msg) { $('rapport-etat').textContent = msg; }

function rapportFaire() {
  const x = RAPPORT.choix[$('rapport-coup').value];
  return Object.assign({
    v: 1, id: Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2, '0')).join(''),
    type: RAPPORT.type, commentaire: $('rapport-texte').value.trim().slice(0, 1000), coup: x && coupValide(x.c) ? x.c : null,
  }, RAPPORT.fige);
}
async function rapportCopier() {
  try { await navigator.clipboard.writeText(JSON.stringify(rapportFaire())); rapportDire(t('rapportCopie')); }
  catch (e) { rapportDire(t('rapportCopieNon')); }
}

async function rapportEnvoyer() {
  if (Date.now() - RAPPORT.dernier < RAPPORT_DELAI) { rapportDire(t('rapportAttendre')); return; }
  const r = rapportFaire();
  if (!r.coup && !r.commentaire) { rapportDire(t('rapportVide')); return; }
  $('btn-rapport-envoyer').disabled = true;
  rapportDire(t('rapportEnvoi'));
  RAPPORT.file = [...RAPPORT.file, { t: Date.now(), r }].slice(-RAPPORT_FILE);
  rapportGarder();
  const rep = await rapportPoster(r);
  rapportSuite(r, rep);
  if (rep && rep.ok) RAPPORT.dernier = Date.now();
  $('rapport-message').textContent = t(rep && rep.ok ? 'rapportMerci' : rep && rep.err === 'invalide' ? 'rapportRefuse' : 'rapportPlusTard');
  $('rapport-form').classList.add('hidden');
  $('rapport-fin').classList.remove('hidden');
  $('btn-rapport-fin').focus();
}
/* Envoie un rapport ; renvoie la réponse du script, ou null (pas de réseau, script muet). Sans en-tête
   Content-Type : la requête reste « simple », Apps Script ne répond pas aux requêtes préalables (CORS). */
async function rapportPoster(r) {
  const ctl = new AbortController(), minuteur = setTimeout(() => ctl.abort(), 30000);
  try {
    const rep = await fetch(RAPPORT_URL, { method: 'POST', body: JSON.stringify(r), signal: ctl.signal });
    const j = await rep.json();
    return j && typeof j === 'object' ? j : null;
  } catch (e) { return null; } finally { clearTimeout(minuteur); }
}
/* envoyé, ou refusé pour de bon : il quitte la file ; sinon il attend (le script écarte les doubles par id) */
function rapportSuite(r, rep) {
  if (!rep || !(rep.ok || rep.err === 'invalide')) return false;
  RAPPORT.file = RAPPORT.file.filter(x => x.r.id !== r.id);
  rapportGarder();
  return true;
}
function rapportGarder() {
  try { localStorage.setItem(RAPPORT_KEY, JSON.stringify(RAPPORT.file)); } catch (e) { /* stockage indisponible : la file reste en mémoire */ }
}
/* rapports restés en attente : renvoyés l'un après l'autre, jusqu'au premier échec */
async function rapportVider() {
  if (RAPPORT.occupe || rapportVisible()) return;
  RAPPORT.occupe = true;
  try { for (const { r } of RAPPORT.file.slice()) if (!rapportSuite(r, await rapportPoster(r))) break; }
  finally { RAPPORT.occupe = false; }
}

/* ---------- Lien d'un rapport ---------- */
/* Page ouverte par un lien #rapport=… : le coup dans la visionneuse du journal, puis suite() (le jeu
   démarre) à sa fermeture. Le journal de la partie est mis de côté. Renvoie false si le lien ne dit rien. */
function rapportDepuisLien(suite) {
  window.addEventListener('hashchange', () => { if (location.hash.startsWith('#rapport=')) location.reload(); });
  const m = /^#rapport=([\w-]+)$/.exec(location.hash), c = m && rDecoder(m[1]);
  if (!c) return false;
  const garde = { list: JOURNAL.list, meta: JOURNAL.meta };
  JOURNAL.retour = () => {
    Object.assign(JOURNAL, garde, { retour: null });
    history.replaceState(null, '', location.pathname + location.search);
    suite();
  };
  try {
    JOURNAL.list = [rVersJournal(c)];
    JOURNAL.meta = { mode: c.mode, swap: c.swap, ecole: c.ecole };
    journalMontrer();
    jVoir(0);
  } catch (e) { journalCacher(); }   // coup que les règles ne savent pas relire : le jeu démarre
  return true;
}
/* tour du journal d'un coup de rapport */
function rVersJournal(c) {
  const e = {
    n: c.n, who: c.qui, dice: c.des, s0: jSnap(rVersEtat(c.avant, c)), s1: jSnap(rVersEtat(c.apres, c)), ev: rEvenements(c), pts: [0, 0],
    releve: c.releve, mq: c.mq, rf: c.rf, ecole: c.ecole, steps: c.pas.map(([from, to, die]) => ({ from, to, die })), errs: c.ecole === 'off' ? undefined : c.errs || [],
  };
  for (const x of e.ev) e.pts[x.who] += x.pts;
  e.mt = jMarqueTrails(e.s0, e.s1);
  if (c.aller !== undefined) e.aller = c.aller;
  return e;
}
