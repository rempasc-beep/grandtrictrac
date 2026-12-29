'use strict';
/* Signalements : coup d'un rapport (js/rapport.js), script Google (tools/signalement/Code.gs, exécuté
   ici avec de faux services Google et un faux GitHub), outil qui rejoue le coup (tools/rapport.js). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
require('./aide.js');
Object.assign(globalThis, require('../js/rapport.js'));
const { lireRapport, analyser } = require('../tools/rapport.js');

const lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const json = o => JSON.parse(JSON.stringify(o));   // objets venus du script : autre contexte JavaScript

/* ---------- Parties jouées comme dans le jeu (js/ui.js, js/journal.js) ---------- */
const snap = st => ({ b: st.b.map(m => Array.from(m)), off: st.off.slice(), points: st.points.slice(), trous: st.trous.slice(),
  bredouille: st.bredouille.slice(), premierTrou: st.premierTrou, affilee: st.affilee.slice() });
const META = { mode: 'douze', swap: false, ecole: 'off', niveau: 1, opts: { rencontre: true, pile: false, margot: true } };
function partie(graine, max = 400) {
  const hasard = ia2Hasard(graine), de = () => 1 + Math.floor(hasard() * 6), st = newState(META.opts), list = [];
  let me = 0;
  while (!gameOver(st) && list.length < max) {
    const d1 = de(), d2 = de(), s0 = Object.assign(snap(st), { lances: st.lances.map(a => a.slice()), premiersJets: st.premiersJets });
    const releve = st.releve, moves = genMoves(st, me, d1, d2), ev = rollEvents(st, me, d1, d2, moves);
    noteLance(st, me, d1, d2);
    applyEvents(st, ev);
    st.trouPending = [0, 0];
    const mv = moves.length ? aiChooseMove(st, me, d1, d2, moves, 1) : null;
    if (mv) { st.b[me] = Int8Array.from(mv.final); st.off[me] = mv.off; }
    list.push({ n: list.length + 1, who: me, dice: [d1, d2], s0, s1: snap(st), ev, releve, mq: 0, rf: 0, ecole: 'off', steps: mv ? mv.steps : [] });
    if (st.off[me] === 15) { st.releve++; resetRelevee(st); } else me = 1 - me;
  }
  return list;
}
const PARTIE = partie(5);
const rapport = (plus = {}) => Object.assign({
  v: 1, id: '0123456789abcdef', type: 'ia', commentaire: 'Pourquoi ce coup ?', coup: rCoup(PARTIE[20], META), partie: '{"v":1}', histoire: rHistoire(PARTIE),
  erreurs: [], app: { version: '2026-12-29T10:00Z', langue: 'fr', navigateur: 'Test', ecran: '800x600', avis: false },
}, plus);

test('chaque coup d\'une partie se relit : mêmes points, coup légal, même choix de l\'IA', () => {
  assert.ok(PARTIE.length > 40);
  for (const e of PARTIE) {
    const c = json(rCoup(e, META));
    assert.ok(coupValide(c), `coup ${e.n}`);
    const avant = rVersEtat(c.avant, c);
    assert.deepStrictEqual(avant.b.map(m => Array.from(m)), e.s0.b);
    const r = analyser(c, () => {});
    assert.ok(r.pareils, `points du coup ${e.n}`);
    if (e.steps.length) {
      assert.strictEqual(r.legal, true, `coup ${e.n} légal`);
      assert.deepStrictEqual(Array.from(r.ia.final), e.s1.b[e.who], `choix de l'IA au coup ${e.n}`);
    }
  }
});

test('nouvelle IA : le rapport donne le coup et la décision de tenir', () => {
  const e = PARTIE.find(x => x.steps.length && x.s0.trous[x.who] < 10 &&
    dedupeMoves(genMoves(rVersEtat(rCoup(x, META).avant, rCoup(x, META)), x.who, ...x.dice)).length > 1 && x.ev.filter(v => v.who === x.who).reduce((a, v) => a + v.pts, x.s0.points[x.who]) >= 12);
  assert.ok(e);
  const lignes = [], r = analyser(rCoup(e, Object.assign({}, META, { niveau: 3 })), s => lignes.push(s));
  assert.ok(['tenir', 'aller'].includes(r.decision));
  assert.ok(r.ia && lignes.join('\n').includes('Meilleurs scores'));
});

test('partie gagnée à la marque : pas de coup illégal', () => {
  const e = PARTIE[PARTIE.length - 1], fin = Object.assign({}, e, { steps: [], s1: Object.assign({}, e.s1, { b: e.s0.b, off: e.s0.off, trous: [12, 3] }) });
  assert.strictEqual(analyser(rCoup(fin, META), () => {}).legal, null);
});

test('coupValide refuse ce qui n\'a pas la forme d\'un coup, et accepte une position impossible', () => {
  const c = () => json(rCoup(PARTIE[20], META));
  const non = f => { const x = c(); f(x); assert.ok(!coupValide(x), f.toString()); };
  non(x => { x.des = [0, 7]; }); non(x => { x.avant.b[0] = 'x'.repeat(25); }); non(x => { x.pas = [[1, 99, 2]]; });
  non(x => { x.texte = 'bonjour'; }); non(x => { x.pts = [[0, 0, '<script>', 2]]; }); non(x => { x.errs = ['a'.repeat(201)]; });
  non(x => { x.avant.lien = 'http://x'; }); non(x => { x.niveau = 9; }); non(x => { delete x.apres; });
  assert.ok(!coupValide(null));
  const x = c(); x.avant.b[0] = '0' + 'f'.repeat(24);
  assert.ok(coupValide(x));
});

/* ---------- Script Google ---------- */
function google(proprietes = {}, statut = 201) {
  const props = Object.assign({ GITHUB_TOKEN: 'jeton' }, proprietes), envois = [];
  const etat = { props, envois, statut, verrou: 0 };
  const ctx = vm.createContext({
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperties: o => { Object.assign(props, o); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { etat.verrou++; return true; }, releaseLock: () => { etat.verrou--; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ s, setMimeType() { return this; } }) },
    Utilities: { Charset: { UTF_8: 'utf8' }, base64EncodeWebSafe: s => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_') },
    UrlFetchApp: { fetch: (url, o) => { envois.push({ url, o, issue: JSON.parse(o.payload) }); return { getResponseCode: () => etat.statut }; } },
  });
  vm.runInContext(lire('tools/signalement/Code.gs'), ctx);
  etat.poster = r => json(JSON.parse(ctx.doPost({ postData: { contents: typeof r === 'string' ? r : JSON.stringify(r) } }).s));
  etat.ctx = ctx;
  return etat;
}

test('même coupValide dans la page et dans le script', () => {
  const bloc = s => /\/\* <coupValide>.*?\/\* <\/coupValide> \*\//s.exec(s)[0];
  assert.strictEqual(bloc(lire('tools/signalement/Code.gs')), bloc(lire('js/rapport.js')));
});

test('un rapport devient une issue, relue par l\'outil et par le lien', () => {
  const g = google(), r = rapport({ coup: rCoup(Object.assign({}, PARTIE[20], { ecole: 'joueur', errs: ['École oubliée : 4 → 2'] }), META) });
  assert.deepStrictEqual(g.poster(r), { ok: true });
  assert.strictEqual(g.verrou, 0);
  const { url, o, issue } = g.envois[0];
  assert.strictEqual(url, 'https://api.github.com/repos/rempasc-beep/grandtrictrac/issues');
  assert.strictEqual(o.headers.Authorization, 'Bearer jeton');
  assert.deepStrictEqual(issue.labels, ['signalement', 'ia']);
  assert.strictEqual(issue.title, '[IA] Pourquoi ce coup ?');
  assert.deepStrictEqual(lireRapport(issue.body), json(r));
  const lien = /#rapport=([\w-]+)\)/.exec(issue.body)[1];
  assert.deepStrictEqual(rDecoder(lien), json(r.coup));
  assert.ok(issue.body.length < 65536);
});

test('le message du joueur reste du texte brut', () => {
  const g = google(), commentaire = '~~~~\n@quelquun ![x](http://x) ```json\n{"v":1}\n```\n</details>';
  assert.ok(g.poster(rapport({ commentaire })).ok);
  const { body } = g.envois[0].issue;
  assert.strictEqual(body.match(/^~~~~/gm).length, 2);   // l'ouverture et la fermeture du bloc, rien d'autre
  assert.ok(body.indexOf('@quelquun') < body.lastIndexOf('\n~~~~\n'));
});

test('doubles, plafond du jour, interrupteur, panne de GitHub', () => {
  const id = n => n.toString(16).padStart(16, '0');
  const g = google({ PLAFOND: '3' });
  assert.ok(g.poster(rapport({ id: id(1) })).ok);
  assert.ok(g.poster(rapport({ id: id(1) })).ok);
  assert.strictEqual(g.envois.length, 1);
  assert.ok(g.poster(rapport({ id: id(2) })).ok);
  g.statut = 500;
  assert.strictEqual(g.poster(rapport({ id: id(3) })).err, 'github');   // pas compté, peut repartir
  g.statut = 201;
  assert.ok(g.poster(rapport({ id: id(3) })).ok);
  assert.strictEqual(g.poster(rapport({ id: id(4) })).err, 'plafond');
  g.props.COMPTEUR = '2000-01-01|3';   // le lendemain
  assert.ok(g.poster(rapport({ id: id(4) })).ok);
  g.props.ACTIF = 'non';
  assert.strictEqual(g.poster(rapport({ id: id(5) })).err, 'ferme');
  const sans = google();
  for (let i = 1; i <= 25; i++) sans.poster(rapport({ id: id(i) }));
  assert.strictEqual(sans.envois.length, 20);
});

test('rapports mal formés refusés sans toucher GitHub ni le plafond', () => {
  const g = google();
  for (const r of ['', 'non', '{}', 'null', '[]', 'x'.repeat(50000), rapport({ v: 2 }), rapport({ id: 'x' }), rapport({ type: 'pub' }), rapport({ commentaire: 'a'.repeat(1001) }),
    rapport({ coup: { n: 1 } }), rapport({ histoire: 'achetez ici' }), rapport({ erreurs: ['a', 'b', 'c', 'd'] }), rapport({ app: null }), rapport({ coup: null, commentaire: '' })])
    assert.strictEqual(g.poster(r).err, 'invalide', JSON.stringify(r).slice(0, 80));
  assert.strictEqual(g.envois.length, 0);
  assert.strictEqual(g.props.COMPTEUR, undefined);
  assert.ok(g.poster(rapport({ coup: null, partie: null })).ok);   // sans coup, un message suffit
});

test('fonction essai : issue créée, ou erreur parlante', () => {
  const g = google();
  g.ctx.essai();
  assert.strictEqual(g.envois.length, 1);
  g.statut = 401;
  assert.throws(() => g.ctx.essai(), /jeton/);
});
