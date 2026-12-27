/* Digitaciones: qué se aprieta para cada nota escrita, con alternativas, y su dibujo.
   Maderas: tablas propias contrastadas con dos fuentes públicas. Metales: calculadas con la serie armónica. */
import { midiOf } from './model.js';
import { guessInstrument } from './instruments.js';
import { family, label, FING, METHODS } from './guide.js';

/* Cada nota: «izquierda|derecha llaves», y las alternativas tras «/». */
const FL = `123|123 T C; 123|123 T Cs; 123|123 T; 123|123 T Eb; 123|12- T Eb; 123|1-- T Eb; 123|--3 T Eb / 123|-2- T Eb; 123|--- T Eb; 123|--- T Gs Eb; 12-|--- T Eb; 1--|1-- T Eb / 1--|--- Tb Eb; 1--|--- T Eb;
 1--|--- Eb; ---|--- Eb; -23|123 T; -23|123 T Eb; 123|12- T Eb; 123|1-- T Eb; 123|--3 T Eb / 123|-2- T Eb; 123|--- T Eb; 123|--- T Gs Eb; 12-|--- T Eb; 1--|1-- T Eb / 1--|--- Tb Eb; 1--|--- T Eb;
 1--|--- Eb; ---|--- Eb; -23|--- T Eb; 123|123 T Gs Eb; 12-|12- T Eb; 1-3|1-- T Eb; 1-3|--3 T Eb / 1-3|--3 T Cs; 123|--- Eb; -23|--- Gs Eb / -23|-23 Gs Eb; -2-|1-- T Eb / -2-|1-- T Cs; ---|1-- T t1; 1-3|--- T t2; 123|1-- Gs`;
const SX0 = `123|123; 123|123 Eb; 123|12-; 123|1--; 123|-2- / 123|1-- aF; 123|---; 123|--- Gs; 12-|---; 12-|--- sB / 1--|--- bis / 1--|1-- / 1--|-2-; 1--|---; -2-|--- / 1--|--- sC`;
const oct = (s, k) => s.split(';').map(x => x.split('/').map(o => o.trim() + ' ' + k).join(' / ')).join('; ');
const SX = `123|123 lBb; 123|123 lB; 123|123 C; 123|123 lCs; ${SX0}; ---|---; ${oct(SX0, 'O')}; ---|--- O; ---|--- O pD; ---|--- O pD pE; ---|--- O pD pE sE / -23|--- O X; ---|--- O pD pE pF sE / -2-|--- O X; ---|--- O pD pE pF sE hF / -2-|--- O X sB`;
const CL0 = `123|123 T; 123|123 T rAb; 123|12- T; 123|1-- T; 123|-2- T / 123|1-- T sr; 123|--- T; 123|--- T lCs; 12-|--- T; 12-|--- T s4 / 1--|1-- T / 12-|--- T sl; 1--|--- T; ---|--- T`, CLP = `123|123 T lE rF / 123|123 T rE; 123|123 T rF / 123|123 T lF; 123|123 T lFs rF / 123|123 T rFs`;
const CL = `${CLP}; ${CL0}; 1--|--- / ---|--- T s3 s4; ---|---; ---|--- tG; ---|--- tA; ---|--- tA R / ---|--- tA s4; ${oct(CLP, 'R')}; ${oct(CL0, 'R')}; -23|12- T R / ---|--- T R s3 s4; -23|1-- T R rAb; -23|1-- T R sr rAb / -23|-2- T R rAb; -23|--- T R rAb; -23|--- T R lCs rAb / 123|123 T R lCs; -2-|--- T R rAb / 123|123 T R rAb; -2-|12- T R rAb`;
const table = (from, s) => Object.fromEntries(s.split(';').map((x, i) => [from + i, x.split('/').map(o => { const [h, ...k] = o.trim().split(/\s+/); return { h: h.replace('|', ''), k }; })]));
export const WOOD = { flauta: table(60, FL), saxo: table(58, SX), clarinete: table(52, CL) };

/* ---------- Metales ---------- */
const DOWN = { 1: 2, 2: 1, 3: 3, 4: 5 }, COMBO = n => { const o = [['0', 0]]; for (let b = 1; b < 1 << n; b++) { const p = []; for (let i = 0; i < n; i++) if (b >> i & 1) p.push(i + 1); o.push([p.join('-'), p.reduce((a, x) => a + DOWN[x], 0)]); } return o; }, C3 = COMBO(3), C4 = COMBO(4);
const PART = [48, 60, 67, 72, 76, 79, 84, 86, 88, 91];
/** Pistones que dan una nota escrita como en trompeta; la primera es la de siempre. */
function valves(w, four, usual) {
  const L = []; for (const p of PART) for (const [v, d] of four ? C4 : C3) if (p - d === w && v !== usual && !L.includes(v) && !(p === 48 && !four)) L.push(v); const n = v => v === '0' ? 0 : v.split('-').length;
  return [usual, ...L.filter(v => !(v === '3-4' || v === '1-2-3-4')).sort((a, b) => n(a) - n(b)).slice(0, 3)];
}
/** Posiciones de la vara para una nota que suena. La serie del 7.º armónico suena baja: se acorta. */
function slide(m, usual, trig) {
  const L = [], add = (v, s) => { if (v !== usual && !L.some(x => x.v === v)) L.push({ v, short: s }); };
  for (const [p, s] of [[46], [53], [58], [62], [65], [68, 1], [70], [72], [74], [77]]) { const k = p - m + 1; if (k >= (s ? 2 : 1) && k <= 7) add(String(k), s); } if (trig) for (const p of [41, 48, 53, 57, 60, 65]) { const k = p - m + 1; if (k >= 1 && k <= 3) add('T' + k); }
  return [{ v: usual, short: /^[2-7]$/.test(usual) && m === 69 - +usual && m > 66 }, ...L.sort((a, b) => a.v.replace('T', '') - b.v.replace('T', '')).slice(0, 3)];
}

const NAME = { flauta: 'flauta', saxo: 'saxofón', clarinete: 'clarinete' };
/** Qué dibujo le toca a un instrumento: { k: 'flauta'|'saxo'|'clarinete'|'pist'|'vara', how }. */
export function kindOf(p, G) {
  if (!p || p.perc) return null; const own = G?.by?.[p.id], how = FING[own] ? own : family(p)?.[1]; if (how && FING[how]) return { k: /^vara/.test(how) ? 'vara' : 'pist', how };
  const n = guessInstrument(p.name)?.name || (p.prog === 73 ? 'Flautín' : p.prog === 74 ? 'Flauta' : p.prog >= 65 && p.prog <= 68 ? 'Saxo' : p.prog === 72 ? 'Clarinete' : ''); return /^Flaut(ín|a$)/.test(n) ? { k: 'flauta', pic: n === 'Flautín' } : /^Saxo/.test(n) ? { k: 'saxo' } : /^Clarinete/.test(n) ? { k: 'clarinete' } : null;
}
/** Digitaciones de una nota escrita, la normal primero. Vacío si queda fuera del registro. */
export function fingerings(p, n, K) {
  const w = midiOf(n); if (WOOD[K.k]) return K.pic && w < 62 ? [] : WOOD[K.k][w] || []; const u = label(p, { ...n, fg: null }, K.how, 'do'); if (!u) return []; const [, off] = FING[K.how];
  if (K.k === 'vara') return slide(w + (p.tr?.c || 0), u, K.how === 'varaf'); if (/^corno/.test(K.how)) return [{ v: u }]; const four = /4$|[cef]$/.test(K.how) && K.how !== 'pist'; return valves(off === 'w' ? w : w + (p.tr?.c || 0) + off, four, u).map(v => ({ v }));
}
const KEY = {
  flauta: { T: 'pulgar', Tb: 'pulgar en la palanca de Si♭', Gs: 'llave de Sol♯', Eb: 'llave de Mi♭', Cs: 'Do♯ grave', C: 'Do grave', t1: 'primera llave de trino', t2: 'segunda llave de trino' },
  saxo: { O: 'octava', X: 'Fa frontal', bis: 'llave bis', pD: 'palma de Re', pE: 'palma de Mi♭', pF: 'palma de Fa', sE: 'lateral de Mi', sC: 'lateral de Do', sB: 'lateral de Si♭', hF: 'Fa♯ agudo', aF: 'Fa♯ auxiliar', Gs: 'Sol♯', lCs: 'Do♯ grave', lB: 'Si grave', lBb: 'Si♭ grave', Eb: 'Mi♭', C: 'Do grave' },
  clarinete: { T: 'pulgar', R: 'registro', tA: 'llave de La', tG: 'llave de Sol♯', s3: 'lateral 2', s4: 'lateral 1', sl: 'llavecita de Mi♭ (izquierda)', sr: 'llavecita de Si♮ (derecha)', lE: 'Mi/Si izquierda', lF: 'Fa/Do izquierda', lFs: 'Fa♯/Do♯ izquierda', lCs: 'Do♯/Sol♯', rE: 'Mi/Si derecha', rF: 'Fa/Do derecha', rFs: 'Fa♯/Do♯ derecha', rAb: 'La♭/Mi♭' },
};
const SHARP = { '1-3': 1, '1-2-3': 1 };
/** La misma digitación en palabras. */
export function say(K, o) {
  if (WOOD[K.k]) { const d = s => [...s].filter(c => c !== '-').join(' '), L = d(o.h.slice(0, 3)), R = d(o.h.slice(3)); const t = [L && 'izquierda ' + L, R && 'derecha ' + R, ...o.k.map(x => KEY[K.k][x])].filter(Boolean).join(', '); return t ? t[0].toUpperCase() + t.slice(1) + '.' : 'Todo abierto.'; }
  if (K.k === 'vara') { const T = o.v[0] === 'T', n = o.v.replace('T', ''); return `${n}.ª posición${T ? ' con el transpositor' : ''}${o.short ? ', un poco más corta' : ''}.`; }
  const T = o.v[0] === 'T', v = o.v.replace('T', ''); return (v === '0' ? 'Al aire, sin pistones' : v.includes('-') ? 'Pistones ' + v.split('-').join(' y ').replace(/ y (?=.* y )/g, ', ') : `${v}.º pistón`) + (T ? ' con el pulgar' : '') + '.' + (SHARP[v] ? ' Suele quedar alta: alarga la bomba.' : '');
}
export const short = (K, o) => WOOD[K.k] ? '' : o.v.replace('T', 'T ');

/* ---------- Dibujos ---------- */
/* Llaves de cada madera: forma, centro y medidas. Vista de frente; el pulgar y las llaves de atrás van a la izquierda. */
const H = [[50, 58], [50, 80], [50, 102], [50, 132], [50, 154], [50, 176]];
const LAY = {
  flauta: { T: ['e', 22, 62, 6, 9], Tb: ['e', 22, 42, 5, 7], Gs: ['p', 74, 112, 18, 8], t1: ['c', 29, 143, 4.5], t2: ['c', 29, 165, 4.5], Eb: ['p', 72, 192, 20, 8], Cs: ['p', 60, 206, 16, 8], C: ['p', 80, 206, 16, 8] },
  saxo: { O: ['e', 20, 58, 6, 10], X: ['e', 50, 40, 7, 4.5], bis: ['c', 64, 69, 4], pD: ['p', 82, 46, 8, 13], pE: ['p', 82, 62, 8, 13], pF: ['p', 82, 78, 8, 13], Gs: ['p', 80, 100, 22, 7], lCs: ['p', 74, 110, 10, 8], lB: ['p', 86, 110, 10, 8], lBb: ['p', 80, 120, 22, 7], sE: ['p', 20, 122, 8, 13], sC: ['p', 20, 138, 8, 13], sB: ['p', 20, 154, 8, 13], hF: ['p', 20, 174, 8, 13], aF: ['e', 66, 165, 4, 6], Eb: ['p', 56, 197, 22, 8], C: ['p', 56, 208, 22, 8] },
  clarinete: { R: ['p', 20, 40, 7, 16], T: ['c', 20, 60, 7.5], tA: ['p', 50, 36, 8, 16], tG: ['p', 68, 46, 8, 16], sl: ['p', 66, 91, 12, 5], lCs: ['p', 76, 104, 18, 7], lF: ['p', 76, 113, 18, 7], lE: ['p', 71, 122.5, 9, 9], lFs: ['p', 82, 122.5, 9, 9], s1: ['p', 22, 86, 14, 6], s2: ['p', 22, 95, 14, 6], s3: ['p', 22, 104, 14, 6], s4: ['p', 22, 113, 14, 6], sr: ['p', 66, 165, 12, 5], rAb: ['p', 48, 197, 18, 8], rFs: ['p', 69, 197, 18, 8], rF: ['p', 48, 208, 18, 8], rE: ['p', 69, 208, 18, 8] },
};
const shape = ([t, x, y, w, h], on) => { const c = on ? ' class="on"' : ''; return t === 'c' ? `<circle cx="${x}" cy="${y}" r="${w}"${c}/>` : t === 'e' ? `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}"${c}/>` : `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}"${c}/>`; };
export function draw(K, o) {
  if (WOOD[K.k]) { const L = LAY[K.k], foot = K.pic ? ['C', 'Cs'] : []; return `<svg class="fgd wood" viewBox="6 24 90 194" aria-hidden="true"><path class="ln" d="M50 48V186M38 117h24"/>${H.map(([x, y], i) => shape(['c', x, y, 9], o.h[i] !== '-')).join('')}${Object.keys(L).filter(k => !foot.includes(k)).map(k => shape(L[k], o.k.includes(k))).join('')}</svg>`; }
  const T = o.v[0] === 'T', v = o.v.replace('T', '');
  if (K.k === 'vara') { const x = 58 + (v - 1) * 19, trig = K.how === 'varaf'; return `<svg class="fgd slide" viewBox="0 0 200 84" aria-hidden="true"><path class="ln" d="M4 26H52M4 48H52"/><path class="ln in" d="M52 26H${x + 8}M52 48H${x + 8}"/><path class="tube" d="M${x - 48} 26H${x + 6}a11 11 0 010 22H${x - 48}"/><path class="ln" d="M${x - 40} 22v30"/>${trig ? shape(['e', 14, 37, 6, 5], T) : ''}${[1, 2, 3, 4, 5, 6, 7].map(i => `<text x="${58 + (i - 1) * 19 + 11}" y="76"${+v === i ? ' class="on"' : ''}>${i}</text>`).join('')}</svg>`; }
  const n = /4$|[cef]$/.test(K.how) && !/^corno|^pist$/.test(K.how) ? 4 : 3, P = v === '0' ? [] : v.split('-').map(Number), W = n * 34 + 10, cor = /^cornod/.test(K.how);
  return `<svg class="fgd valv" viewBox="${cor ? -30 : 0} 0 ${W + (cor ? 30 : 0)} 100" aria-hidden="true">${cor ? shape(['e', -14, 60, 8, 12], T) + '<text x="-14" y="92">T</text>' : ''}${Array.from({ length: n }, (_, i) => { const on = P.includes(i + 1), x = 22 + i * 34, y = on ? 30 : 12; return `<path class="ln" d="M${x} ${y + 6}V44"/><rect class="case" x="${x - 12}" y="42" width="24" height="54" rx="4"/><rect x="${x - 11}" y="${y}" width="22" height="9" rx="4.5"${on ? ' class="on"' : ''}/><text x="${x}" y="75"${on ? ' class="on"' : ''}>${i + 1}</text>`; }).join('')}</svg>`;
}
/** Registro completo que se puede dibujar, en notas escritas. */
export function span(p, K) { if (WOOD[K.k]) { const k = Object.keys(WOOD[K.k]).map(Number); return [K.pic ? 62 : k[0], k.at(-1)]; } const [T, off] = FING[K.how], k = Object.keys(T).map(Number), d = off === 'w' ? 0 : (p.tr?.c || 0) + off, hi = K.k === 'vara' ? 77 : 84; return [k[0] - d, Math.min(hi, k.at(-1)) - d]; }
export const about = K => WOOD[K.k] ? NAME[K.k] : METHODS[K.how].replace(/^./, c => c.toLowerCase());
