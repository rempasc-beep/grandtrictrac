'use strict';
/* Exemples chiffrés de la nouvelle IA (js/ia2.js) : valeur des points, pointImportance,
   bilan d'un jet avec bredouille et points effacés, et score d'un coup.
   node tools/ia2-exemples.js */
Object.assign(globalThis, require('../js/rules.js'));
const { IA2_K: K, ia2ValeurPoints: V, pointImportance, ia2BilanJet } = require('../js/ia2.js');
const f = x => (x >= 0 ? ' ' : '') + x.toFixed(2);

console.log('Constantes :', K, '\n');
console.log('Valeur des points V(p) :');
console.log('  ' + [0, 2, 4, 6, 8, 10, 11].map(p => `V(${p}) = ${V(p).toFixed(2)}`).join('   '), '\n');

console.log('pointImportance(avant, gagnés, bredouille, tient) :');
const cas = [
  [0, 2, false, true, 'premiers points'],
  [4, 2, false, true, ''],
  [8, 2, false, true, ''],
  [10, 2, false, true, 'trou tout juste'],
  [10, 2, true, true, 'trou en bredouille'],
  [10, 4, false, true, 'trou, 2 de reste'],
  [8, 12, false, true, 'trou, 8 de reste (tient)'],
  [8, 12, false, false, 'trou, 8 de reste (s\'en va)'],
  [10, 14, false, true, 'deux trous d\'un coup (le second en bredouille), 0 de reste'],
];
for (const [a, g, b, t, txt] of cas) {
  const r = pointImportance(a, g, b, t);
  console.log(`  ${String(a).padStart(2)} + ${String(g).padStart(2)}${b ? ' bred.' : '      '}${t ? '       ' : ' s\'en va'} → ${f(r.valeur)}   (${r.trous} trou(s), reste ${r.reste})  ${txt}`);
}

console.log('\nBilan d\'un jet (l\'adversaire 1 jette ; importance pour 0, pour 1 ; différence 0 − 1) :');
const bil = [
  [[0, 0], [false, false], [0, 4], 'il prend la bredouille en premier'],
  [[6, 0], [true, false], [0, 4], 'il la prend en second (nous avions 6 en bredouille)'],
  [[6, 4], [true, false], [0, 4], 'il nous débredouille (il avait marqué avant nous)'],
  [[6, 10], [false, true], [0, 4], 'il fait le trou en bredouille, nos 6 points sont effacés'],
  [[6, 10], [false, true], [2, 4], 'idem, mais nous marquons 2 (à faux) après son trou'],
  [[10, 2], [true, false], [2, 0], 'jan qui ne peut : il nous donne 2 points, nous faisons le trou'],
];
for (const [points, bredouille, gains, txt] of bil) {
  const d = ia2BilanJet({ points, bredouille }, 1, gains);
  console.log(`  points ${points} bred. ${bredouille.map(b => (b ? 'o' : 'n')).join('')} gains ${gains} → [${f(d[0])}, ${f(d[1])}]  diff ${f(d[0] - d[1])}   ${txt}`);
}
