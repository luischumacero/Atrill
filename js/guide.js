/* Numeración: nombre de la nota para las maderas, pistones para los metales y posiciones de la vara para el trombón. */
import { midiOf, INSTR } from './model.js';
import { guessInstrument } from './instruments.js';
const row = (from, s) => Object.fromEntries(s.split(' ').map((x, i) => [from + i, x]).filter(x => x[1] !== '.'));
/** Pistones según la nota escrita para trompeta en Si♭, desde el fa♯ grave (54). */
const V3 = row(54, '1-2-3 1-3 2-3 1-2 1 2 0 1-2-3 1-3 2-3 1-2 1 2 0 2-3 1-2 1 2 0 1-2 1 2 0 1 2 0 2-3 1-2 1 2 0 1-2 1 2 0 1 2 0');
const V4 = { ...V3, ...row(48, '0 1-2-3-4 1-3-4 2-3-4 1-2-4 1-4 2-4 4'), 61: '2-4', 62: '4' };
/** Corno, según la nota escrita en Fa. La T es la palanca del pulgar (lado de Si♭). */
const HF = row(48, '0 1-2-3 1-3 2-3 1-2 1 2 0 2-3 1-2 1 2 0 1-2 1 2 0 1 2 0 2-3 1-2 1 2 0 1-2 1 2 0 1 2 0 2-3 1-2 1 2 0');
const HD = { ...HF, ...row(68, 'T2-3 T1-2 T1 T2 T0 T2-3 T1-2 T1 T2 T0 T2 T0 T2-3 T1-2 T1 T2 T0') };
/** Vara del trombón, según la nota que suena desde el mi grave (40). */
const SL = row(40, '7 6 5 4 3 2 1 7 6 5 4 3 2 1 5 4 3 2 1 4 3 2 1 3 2 1 3 2 3 2 1 2 1 2 1 3 2 1');
const SF = { ...SL, ...row(36, 'T6 T5 T4 T3 T2 T1'), 47: 'T2', 48: 'T1' };
/** tabla y de dónde sale la nota: escrita (w) o la que suena más un intervalo. */
export const FING = { pist: [V3, 'w'], bomb: [V3, 14], bomb4: [V4, 14], cornod: [HD, 7], cornof: [HF, 7], vara: [SL, 0], varaf: [SF, 0], tuba: [V3, 26], tuba4: [V4, 26], tubac: [V4, 24], tubae: [V4, 21], tubaf: [V4, 19] };
export const METHODS = { nombre: 'Nombre de la nota', pist: 'Trompeta, fliscorno o melófono, 3 pistones', bomb: 'Bombardino o barítono, 3 pistones', bomb4: 'Bombardino o barítono, 4 pistones', cornod: 'Corno doble Fa y Si♭', cornof: 'Corno simple en Fa', vara: 'Trombón', varaf: 'Trombón con transpositor en Fa', tuba: 'Tuba en Si♭, 3 pistones', tuba4: 'Tuba en Si♭, 4 pistones', tubac: 'Tuba en Do', tubae: 'Tuba en Mi♭', tubaf: 'Tuba en Fa', nada: 'Nada' };
export const SHOW = { no: ['Ninguna', 'Ocultar la numeración'], auto: ['Automática', 'Maderas con el nombre de la nota y metales con sus posiciones'], metal: ['Solo metales', 'Pistones y posiciones de la vara'], madera: ['Solo maderas', 'Nombre de la nota en las maderas'], todo: ['Nombres en todos', 'El nombre de la nota en todos los instrumentos'] };
export const SIZES = { s: 3.3, m: 4.2, l: 5.4 };
export const guideSet = sc => ({ m: 'no', lang: 'do', pos: 'below', size: 'm', rep: 'all', by: {}, ...sc?.guide });
/** Tamaño de letra para el grabador. */
export const lyrSize = sc => { const G = guideSet(sc); return G.m === 'no' ? 4.5 : SIZES[G.size] || 4.2; };
/** Qué le toca a un instrumento cuando nadie lo ha elegido a mano. */
export function family(p) {
  if (p.perc) return null; const i = guessInstrument(p.name), n = i?.name || '', g = p.prog; if (/^Trompeta|^Fliscorno|^Mel/.test(n)) return ['metal', 'pist']; if (/^Corno en/.test(n)) return ['metal', 'cornod']; if (/^Tromb/.test(n)) return ['metal', 'vara']; if (/^Bombardino/.test(n)) return ['metal', 'bomb']; if (/^Tuba/.test(n)) return ['metal', 'tuba'];
  if (i) return i.fam === 'Madera' ? ['madera', 'nombre'] : null; if (g === 58) return ['metal', 'vara']; if (g === 59) return ['metal', 'tuba']; if (g === 61) return ['metal', 'cornod']; if (g === 57 || g === 60) return ['metal', 'pist']; return g >= 65 && g <= 80 ? ['madera', 'nombre'] : null;
}
export function methodOf(p, G) { if (p.perc || G.m === 'no') return null; const own = G.by?.[p.id]; if (own) return own === 'nada' ? null : own; if (G.m === 'todo') return 'nombre'; const f = family(p); return f && (G.m === 'auto' || G.m === f[0]) ? f[1] : null; }
const DO = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' }, AC = { '-2': '♭♭', '-1': '♭', 0: '', 1: '♯', 2: '×' };
export function label(p, n, how, lang) { if (how === 'nombre') return (lang === 'c' ? n.s : DO[n.s]) + (AC[n.a || 0] ?? ''); const [T, k] = FING[how], w = midiOf(n); if (n.fg?.[0] === w && n.fg[1] === how) return n.fg[2]; return T[k === 'w' ? w : w + (p.tr?.c || 0) + k] || ''; }
/** Etiquetas de cada nota o acorde: id del evento → { L: de arriba abajo, pos }. */
export function guideMap(sc) {
  const G = guideSet(sc), M = new Map(); if (G.m === 'no') return M;
  for (const p of sc.parts) { const how = methodOf(p, G); if (!how) continue; for (const b of p.bars) for (const v in b.voices) { let last = ''; const side = (v - 1) % 4 ? (G.pos === 'below' ? 'above' : 'below') : G.pos;
    for (const e of b.voices[v]) { if (e.rest) { last = ''; continue; } if (e.grace || e.notes.every(n => n.te)) continue; const N = [...e.notes].sort((a, c) => midiOf(c) - midiOf(a)).slice(0, 4), L = N.map(n => label(p, n, how, G.lang)).filter(Boolean), k = L.join(); if (!L.length || (G.rep === 'change' && k === last)) { last = k; continue; } last = k; M.set(e.id, { L, pos: side }); } } }
  return M;
}
