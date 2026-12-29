/* ============================================================
   Signalements du Grand Trictrac : script Google (Apps Script) qui reçoit les rapports du jeu
   (js/rapport.js) et en fait des issues GitHub. Installation : LISEZMOI.md, dans ce dossier.

   Propriétés du script (Paramètres du projet) :
     GITHUB_TOKEN   jeton GitHub limité au dépôt, permission « Issues : Read and write »
     ACTIF          facultatif : « non » coupe les signalements, sans redéployer
     PLAFOND        facultatif : signalements par jour (20 par défaut)
   COMPTEUR et RECENTS sont tenues par le script.
   ============================================================ */
const DEPOT = 'rempasc-beep/grandtrictrac';
const PAGE = 'https://rempasc-beep.github.io/grandtrictrac/';
const PLAFOND_DEFAUT = 20, TAILLE_MAX = 40000;
const NIVEAUX = ['facile', 'normal', 'fort', 'nouvelle IA'], ECOLES = { off: 'non', joueur: 'du joueur', tous: 'des deux' };

/* Rapport envoyé par le jeu. Réponse : { ok: true }, ou { ok: false, err } ; le jeu garde le rapport et le
   renvoie plus tard, sauf pour « invalide ». */
function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('ACTIF') === 'non') return reponse({ ok: false, err: 'ferme' });
  const r = lireRapport(e && e.postData && e.postData.contents);
  if (!r) return reponse({ ok: false, err: 'invalide' });
  /* un rapport à la fois : le compteur et la liste des doubles restent justes */
  const verrou = LockService.getScriptLock();
  if (!verrou.tryLock(20000)) return reponse({ ok: false, err: 'occupe' });
  try {
    const recents = JSON.parse(props.getProperty('RECENTS') || '[]');
    if (recents.includes(r.id)) return reponse({ ok: true });   // déjà reçu : le jeu n'avait pas eu la réponse
    const jour = new Date().toISOString().slice(0, 10), [j, n] = (props.getProperty('COMPTEUR') || '').split('|');
    const compte = j === jour ? Number(n) : 0;
    if (compte >= Number(props.getProperty('PLAFOND') || PLAFOND_DEFAUT)) return reponse({ ok: false, err: 'plafond' });
    const statut = creerIssue(r, props.getProperty('GITHUB_TOKEN'));
    if (statut !== 201) { console.error('GitHub a répondu ' + statut); return reponse({ ok: false, err: 'github' }); }
    props.setProperties({ COMPTEUR: jour + '|' + (compte + 1), RECENTS: JSON.stringify([r.id].concat(recents).slice(0, 60)) });
    return reponse({ ok: true });
  } catch (err) {
    console.error(err);
    return reponse({ ok: false, err: 'erreur' });
  } finally { verrou.releaseLock(); }
}

/* L'adresse du script ouverte dans un navigateur : dit s'il est prêt. */
function doGet() {
  const props = PropertiesService.getScriptProperties();
  return reponse({ service: 'signalements du Grand Trictrac', jeton: !!props.getProperty('GITHUB_TOKEN'), actif: props.getProperty('ACTIF') !== 'non' });
}

/* À lancer une fois depuis l'éditeur : demande les autorisations et crée une issue d'essai. */
function essai() {
  const statut = creerIssue({ v: 1, id: '0'.repeat(16), type: 'bug', commentaire: "Essai du script : à fermer.", coup: null, partie: null, histoire: '',
    erreurs: [], app: { version: '', langue: 'fr', navigateur: '', ecran: '', avis: false } }, PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN'));
  if (statut === 201) console.log("C'est bon : l'issue d'essai est créée.");
  else if (statut === 401) throw new Error('GitHub refuse le jeton (401) : GITHUB_TOKEN absent, mal copié ou expiré.');
  else if (statut === 403 || statut === 404) throw new Error('Le jeton ne donne pas accès aux issues de ' + DEPOT + ' (' + statut + ') : dépôt ou permission à revoir.');
  else throw new Error('GitHub a répondu ' + statut + '.');
}

function reponse(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* Relit un rapport : null s'il n'a pas la forme attendue. Seuls les champs connus sont gardés. */
function lireRapport(texte) {
  if (typeof texte !== 'string' || texte.length > TAILLE_MAX) return null;
  let r;
  try { r = JSON.parse(texte); } catch (err) { return null; }
  const str = (s, max) => typeof s === 'string' && s.length <= max;
  if (!r || typeof r !== 'object' || r.v !== 1 || !/^[0-9a-f]{16}$/.test(r.id) || !['ia', 'bug'].includes(r.type) || !str(r.commentaire, 1000)) return null;
  if (r.coup !== null && !coupValide(r.coup)) return null;
  if (r.partie !== null && !str(r.partie, 6000)) return null;
  if (!str(r.histoire, 8000) || !/^[0-9BV:>,;!]*$/.test(r.histoire)) return null;
  if (!Array.isArray(r.erreurs) || r.erreurs.length > 3 || !r.erreurs.every(s => str(s, 500))) return null;
  const a = r.app;
  if (!a || ![a.version, a.langue, a.ecran].every(s => str(s, 40)) || !str(a.navigateur, 300) || typeof a.avis !== 'boolean') return null;
  if (!r.coup && !r.commentaire && !r.erreurs.length) return null;   // rien à lire
  return { v: 1, id: r.id, type: r.type, commentaire: r.commentaire, coup: r.coup, partie: r.partie, histoire: r.histoire, erreurs: r.erreurs,
    app: { version: a.version, langue: a.langue, navigateur: a.navigateur, ecran: a.ecran, avis: a.avis } };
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

/* Crée l'issue ; renvoie le code de réponse de GitHub (201 : créée). */
function creerIssue(r, jeton) {
  return UrlFetchApp.fetch('https://api.github.com/repos/' + DEPOT + '/issues', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + jeton, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ title: titreIssue(r), body: texteIssue(r), labels: ['signalement', r.type === 'ia' ? 'ia' : 'bug'] }),
  }).getResponseCode();
}

function resumeCoup(c) {
  return `coup ${c.n}${c.enCours ? ' (en cours)' : ''}, ${c.qui ? 'ordinateur' : 'joueur'}, ${c.des.join('-')}`;
}
function titreIssue(r) {
  const mot = r.commentaire.replace(/\s+/g, ' ').trim();
  return `[${r.type === 'ia' ? 'IA' : 'Bug'}] ` + (mot ? mot.slice(0, 80) + (mot.length > 80 ? '…' : '') : r.coup ? resumeCoup(r.coup) : 'signalement');
}
/* Ce que le joueur a écrit reste dans un bloc de texte brut : ni mention, ni lien, ni mise en forme. Les
   données sont sur une ligne de JSON, que tools/rapport.js relit. */
function texteIssue(r) {
  const c = r.coup, L = [`**${r.type === 'ia' ? "Coup bizarre de l'ordinateur" : 'Bug'}**, signalé depuis le jeu.`, ''];
  if (r.commentaire) L.push('Message du joueur :', '', '~~~~text', r.commentaire.replace(/~~~/g, '~ ~ ~'), '~~~~', '');
  if (c) {
    const pas = c.pas.map(p => p[0] + '→' + (p[1] === 25 ? 'sortie' : p[1])).join(', ');
    const lien = PAGE + '#rapport=' + Utilities.base64EncodeWebSafe(JSON.stringify(c), Utilities.Charset.UTF_8).replace(/=+$/, '');
    L.push(`- **${resumeCoup(c)}**, niveau ${c.niveau === null ? 'inconnu' : NIVEAUX[c.niveau]}, partie ${c.mode === 'ecrire' ? 'à écrire' : 'en douze trous'}, écoles : ${ECOLES[c.ecole]}`,
      `- Dames jouées (numérotation de celui qui joue) : ${pas || 'aucune'}${c.aller !== undefined ? ` ; ${c.aller ? "l'ordinateur" : 'le joueur'} s'en va` : ''}`,
      `- [Revoir ce coup sur le tablier](${lien})`, '');
  }
  if (r.erreurs.length) L.push('Erreurs JavaScript de la page : voir les données.', '');
  L.push('<details><summary>Données du rapport (node tools/rapport.js)</summary>', '', '```json', JSON.stringify(r), '```', '', '</details>');
  return L.join('\n');
}
