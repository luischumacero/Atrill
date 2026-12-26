// tablas contra digitaciones conocidas
import * as G from '../js/guide.js';
let ok = 0, bad = 0;
const T = (name, tr, how, list) => {
  for (const x of list.split(' ')) {
    const [, s, a, o, f] = /^([A-G])(#|b)?(\d)=(.*)$/.exec(x);
    const r = G.label({ name, tr: tr == null ? null : { c: tr } }, { s, a: a === '#' ? 1 : a ? -1 : 0, o: +o }, how, 'do');
    if (r === f) ok++; else { bad++; console.log('MAL', name, x, 'da', r); }
  }
};
T('Trompeta', -2, 'pist', 'F#3=1-2-3 G3=1-3 A3=1-2 Bb3=1 B3=2 C4=0 C#4=1-2-3 D4=1-3 Eb4=2-3 E4=1-2 F4=1 F#4=2 G4=0 Ab4=2-3 A4=1-2 Bb4=1 B4=2 C5=0 C#5=1-2 D5=1 Eb5=2 E5=0 F5=1 F#5=2 G5=0 Ab5=2-3 A5=1-2 Bb5=1 B5=2 C6=0 D6=1 E6=0');
T('Bombardino', null, 'bomb', 'Bb2=0 A2=2 Ab2=1 G2=1-2 F2=1-3 E2=1-2-3 C3=1-3 D3=1-2 Eb3=1 E3=2 F3=0 G3=1-2 Ab3=1 A3=2 Bb3=0 C4=1 D4=0 Eb4=1 F4=0');
T('Bombardino 4', null, 'bomb4', 'C3=4 B2=2-4 F2=4 E2=2-4 Eb2=1-4 D2=1-2-4 Bb2=0');
T('Bombardino en sol', -14, 'bomb', 'C4=0 D4=1-3 G4=0 E4=1-2');
T('Tuba', null, 'tuba', 'Bb1=0 A1=2 Ab1=1 G1=1-2 F1=1-3 E1=1-2-3 C2=1-3 D2=1-2 Eb2=1 F2=0 G2=1-2 Ab2=1 Bb2=0 C3=1 D3=0');
T('Tuba en Do', null, 'tubac', 'C2=0 B1=2 Bb1=1 G2=0 F2=1 E2=1-2 C3=0 G1=4');
T('Tuba en Mib', null, 'tubae', 'Eb2=0 Bb2=0 D2=2 Ab2=1 Eb3=0');
T('Tuba en Fa', null, 'tubaf', 'F2=0 C3=0 E2=2 Bb2=1 F3=0');
T('Corno doble', -7, 'cornod', 'C4=0 D4=1 E4=0 F4=1 G4=0 Ab4=T2-3 A4=T1-2 Bb4=T1 B4=T2 C5=T0 D5=T1-2 E5=T2 F5=T0 G5=T0 G3=0 F#3=2 C3=0');
T('Corno simple', -7, 'cornof', 'A4=1-2 C5=0 D5=1 Eb5=2 G5=0');
T('Trombón', null, 'vara', 'E2=7 F2=6 G2=4 A2=2 Bb2=1 B2=7 C3=6 D3=4 Eb3=3 F3=1 F#3=5 G3=4 Ab3=3 A3=2 Bb3=1 B3=4 C4=3 C#4=2 D4=1 Eb4=3 E4=2 F4=1 G4=2 Ab4=3 A4=2 Bb4=1 C5=1');
T('Trombón Fa', null, 'varaf', 'F2=T1 E2=T2 Eb2=T3 C3=T1 B2=T2 Bb2=1');
T('Flauta', null, 'nombre', 'C5=Do F#5=Fa♯ Bb4=Si♭');
const nm = ['Flauta', 'Clarinete en Si♭', 'Saxo alto', 'Corno inglés', 'Corno en Fa', 'Trompeta en Si♭ 2', 'Horn in F', 'Trombone 1', 'Euphonium', 'Tuba', 'Violín', 'Piano', 'Zampoña / quena'];
console.log(nm.map(n => n + ':' + (G.family({ name: n, prog: 1 })?.[1] || '-')).join(' · '));
console.log('ok', ok, 'mal', bad);
