'use strict';
/* Références propres au portage C++ (cpp/tests/reference/*.json), calculées par le JavaScript :
   ce que tests/reference ne couvre pas déjà.
   - pow.json : empreinte de Math.pow sur des entrées tirées au hasard (le C++ refait les mêmes) ;
   - constantes.json : IA2_K (le C++ doit avoir les mêmes noms et les mêmes valeurs par défaut) ;
   - ancienne.json : ancienne IA aux niveaux 0 (hasard de graine fixe) et 2, valeur à deux plis,
     décisions de tenir (aiTrouDecision, aiTrouDecisionEcrire), sur les positions de
     tests/reference/regles.json ;
   - matchs.json : lignes affichées par node tools/match.js pour quelques matchs entiers (sans les
     temps), que le C++ doit refaire à l'identique avec match --comme-js.
   node cpp/tests/generer-reference.js [pow|constantes|ancienne|matchs ...]
   À refaire quand le JavaScript change (après avoir refait tests/reference), puis reporter le
   changement dans cpp/src et relancer les tests C++. Les matchs prennent quelques minutes. */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const A = require('../../tests/aide.js');   // met les règles et les IA dans globalThis

const DOSSIER = path.join(__dirname, 'reference');
const RACINE = path.join(__dirname, '..', '..');

/* JSON à une ligne par élément (comme tests/aide.js), pour des diffs lisibles. */
function ecrire(nom, donnees) {
  const ligne = v => JSON.stringify(v);
  const texte = Array.isArray(donnees)
    ? '[\n' + donnees.map(ligne).join(',\n') + '\n]'
    : '{\n' + Object.entries(donnees).map(([k, v]) => JSON.stringify(k) + ': ' + (Array.isArray(v) ? '[\n' + v.map(ligne).join(',\n') + '\n]' : ligne(v))).join(',\n') + '\n}';
  fs.mkdirSync(DOSSIER, { recursive: true });
  fs.writeFileSync(path.join(DOSSIER, nom + '.json'), texte + '\n');
  console.log(`${nom}.json écrit`);
}

/* Entrées de Math.pow : x dans [0, 1] (comme P/12 et p/12) ou plus large, exposants usuels
   (COURBURE, FILL_ALPHA, entiers) ou quelconques. Le C++ tire les mêmes (tests.cpp). */
const POW_N = 300000, POW_GRAINE = 2024;
function empreintePow() {
  const h = ia2Hasard(POW_GRAINE);
  const ys = [2, 3, 1.5, 2.5, 0.5, 1, 4, 1.7];
  const f = new Float64Array(1), octets = new Uint8Array(f.buffer);
  let e = 0x811c9dc5;
  for (let i = 0; i < POW_N; i++) {
    let x, y;
    switch (i % 6) {
      case 0: x = h(); y = ys[i % 8]; break;
      case 1: x = h(); y = 0.5 + 3.5 * h(); break;
      case 2: x = Math.floor(h() * 1200) / 100 / 12; y = ys[(i >> 3) % 8]; break;
      case 3: x = h(); y = 1 + Math.floor(h() * 12); break;
      case 4: x = h() * 100; y = -10 + 20 * h(); break;
      default: x = Math.floor(h() * 13) / 12; y = 0.25 + 5 * h(); break;
    }
    f[0] = Math.pow(x, y);
    for (const o of octets) { e ^= o; e = Math.imul(e, 0x01000193) >>> 0; }
  }
  return { n: POW_N, graine: POW_GRAINE, empreinte: e };
}

const choix = s => (s === 'aller' ? 'aller' : 'tenir');

/* Ancienne IA sur les positions de la référence des règles. */
function ancienne() {
  const original = Math.random;
  const res = A.lireReference('regles').map((p, i) => {
    const st = A.etatDepuisJson(p.etat), me = p.me, [d1, d2] = p.d;
    const moves = genMoves(st, me, d1, d2);
    Math.random = ia2Hasard(i + 1);
    const n0 = moves.length ? aiChooseMove(st, me, d1, d2, moves, 0) : null;
    Math.random = original;
    const n2 = moves.length ? aiChooseMove(st, me, d1, d2, moves, 2) : null;
    const st2 = cloneState(st);
    st2.trous = [(i * 5) % 13, (i * 7) % 13];
    st2.affilee = [i % 2 === 0, i % 3 === 0];
    return {
      nom: p.nom, etat: p.etat, me, d: p.d,
      attendu: {
        niveau0: A.texteCoup(n0),
        niveau2: A.texteCoup(n2),
        deuxPlis: n2 && n2.off !== 15 ? twoPly(applyMoveSim(st, me, n2), me) : null,
        plyValue: [plyValue(st, 0), plyValue(st, 1)],
        trou: [choix(aiTrouDecision(st, me, true)), choix(aiTrouDecision(st, me, false))],
        ecrire: choix(aiTrouDecisionEcrire(st2, me, i % 2 === 0, i % 3)),
      },
    };
  });
  Math.random = original;
  return res;
}

/* Matchs entiers : les lignes de node tools/match.js, sans les temps. */
const MATCHS = [
  ['4', 'ancienne:0', 'ancienne:1', '3'],
  ['2', 'nouvelle', 'ancienne:2', '1'],
  ['2', 'nouvelle:POIDS_PLEINS=2,COURBURE=1.5,M_TENIR=5', 'ancienne:2+tenir', '4'],
  ['2', 'nouvelle:DECISION_TENIR=0,N_SURVIE=2', 'nouvelle:VALEUR_RANG_2=0.5,M_TENIR=4,GRAINE_TENIR=7', '5'],
];
function matchs() {
  return MATCHS.map(args => {
    const t0 = Date.now();
    const sortie = execFileSync(process.execPath, [path.join(RACINE, 'tools', 'match.js'), ...args], { encoding: 'utf8' });
    const l = sortie.split(/\r?\n/);
    console.log(`  ${args.join(' ')} : ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    return { args, lignes: [l[0], l[1], l[3].replace(/, \d+ ms par décision/g, '')] };
  });
}

const demandes = process.argv.slice(2);
const faire = nom => !demandes.length || demandes.includes(nom);
if (faire('pow')) ecrire('pow', empreintePow());
if (faire('constantes')) ecrire('constantes', IA2_K);
if (faire('ancienne')) ecrire('ancienne', ancienne());
if (faire('matchs')) ecrire('matchs', matchs());
