import { newScore, INSTR, uid, newEv, fixBar, Q } from './model.js';
// Ejemplo: tema de la Novena de Beethoven, arreglado para cuarteto de metales.
const T = { w: ['whole', 0], h: ['half', 0], 'q.': ['quarter', 1], q: ['quarter', 0], e: ['eighth', 0], 'h.': ['half', 1] };
const A = 'E5q E5q F5q G5q|G5q F5q E5q D5q|C5q C5q D5q E5q|E5q. D5e D5h|E5q E5q F5q G5q|G5q F5q E5q D5q|C5q C5q D5q E5q|D5q. C5e C5h|D5q D5q E5q C5q|D5q E5e F5e E5q C5q|D5q E5e F5e E5q D5q|C5q D5q G4h|E5q E5q F5q G5q|G5q F5q E5q D5q|C5q C5q D5q E5q|D5q. C5e C5h';
const B = 'C5q C5q D5q E5q|E5q D5q C5q B4q|A4q A4q B4q C5q|C5q. B4e B4h|C5q C5q D5q E5q|E5q D5q C5q B4q|A4q A4q B4q C5q|B4q. G4e G4h|B4q B4q C5q G4q|B4q C5e D5e C5q G4q|B4q C5e D5e C5q B4q|A4q F#4q D4h|C5q C5q D5q E5q|E5q D5q C5q B4q|A4q A4q B4q C5q|B4q. G4e G4h';
const C = 'F3h F3q Bb3q|F3w|D4h F3h|F3q. F3e F3h|F3h F3q Bb3q|F3w|D4h F3h|Eb3q. D3e D3h|F3h F3h|F3h F3h|F3h F3h|D4q C4q C4h|F3h F3q Bb3q|F3w|D4h F3h|Eb3q. D3e D3h';
const D = 'Bb1h A1q Bb1q|Bb1q A1q Bb1q F1q|G1h F1q Bb1q|F2h F1h|Bb1h A1q Bb1q|Bb1q A1q Bb1q F1q|G1h F1q Bb1q|F2q. Bb1e Bb1h|F2h Bb1h|F2h Bb1h|F2h Bb1q F1q|G1q C2q F1h|Bb1h A1q Bb1q|Bb1q A1q Bb1q F1q|G1h F1q Bb1q|F2q. Bb1e Bb1h';
export function demo() {
  const by = n => INSTR.find(i => i.name === n), sc = newScore({ title: 'Himno a la alegría', composer: 'Ludwig van Beethoven', instruments: [{ ...by('Trompeta en Si♭'), name: 'Trompeta 1 en Si♭', abbr: 'Tpt. 1' }, { ...by('Trompeta en Si♭'), name: 'Trompeta 2 en Si♭', abbr: 'Tpt. 2' }, by('Trombón'), by('Tuba')], bars: 16, fifths: -2, tempo: 112 });
  sc.subtitle = 'De la Sinfonía n.º 9. Arreglo de ejemplo';
  [A, B, C, D].forEach((s, pi) => s.split('|').forEach((m, mi) => { const p = sc.parts[pi], b = p.bars[mi]; b.voices[1] = m.split(' ').map(t => { const x = /^([A-G])([#b]?)(\d)(.+)$/.exec(t), [ty, d] = T[x[4]]; return newEv(ty, d, [{ id: uid(), s: x[1], a: x[2] === '#' ? 1 : x[2] === 'b' ? -1 : 0, o: +x[3] }]); }); fixBar(sc, p, mi); }));
  const dyn = (mi, v) => sc.parts.forEach(p => p.bars[mi].dirs.push({ id: uid('d'), t: 0, staff: 1, place: 'below', k: 'dyn', v })); dyn(0, 'mf'); dyn(8, 'p'); dyn(12, 'f');
  sc.parts.forEach(p => { p.bars[11].dirs.push({ id: uid('d'), t: 0, staff: 1, place: 'below', k: 'wedge', v: 'crescendo', x: '1' }, { id: uid('d'), t: 4 * Q, staff: 1, place: 'below', k: 'wedge', v: 'stop', x: '1' }); });
  sc.meas[7].barR = { style: 'light-light' }; sc.parts[0].bars[8].dirs.push({ id: uid('d'), t: 0, staff: 1, place: 'above', k: 'reh', v: 'A' }); sc.groups = [{ start: 0, end: 3, symbol: 'bracket', barline: 'yes' }]; return sc;
}
