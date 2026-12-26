/* Interpretación: ajustes de audio de la obra y el "músico" que decide cuándo, cuánto y cómo suena cada nota. */
import { Q } from './model.js';
/** Cuánto se suelta cada aspecto, de 0 (exacto) a 1. */
export const HUMAN = {
  exacta: { n: 'Exacta', t: 'Como la escribe la computadora: sin ninguna variación', time: 0, dyn: 0, tune: 0, vib: 0, rub: 0 },
  natural: { n: 'Natural', t: 'Músicos precisos, con fraseo y respiración', time: .4, dyn: .5, tune: .35, vib: .4, rub: 0 },
  expresiva: { n: 'Expresiva', t: 'Más fraseo, más vibrato y el tempo respira al final de cada frase', time: .55, dyn: .8, tune: .5, vib: .7, rub: .5 },
  libre: { n: 'Muy libre', t: 'Como en vivo: cada músico toca a su manera', time: 1, dyn: 1, tune: .85, vib: .85, rub: .35 },
};
export const HKEYS = [['fast', 'Notas rápidas', 'Corcheas y semicorcheas: suaves a la izquierda, marcadas a la derecha'], ['time', 'Tiempo', 'Cuánto se adelantan o atrasan las notas'], ['dyn', 'Fraseo', 'Acentos, frases que crecen y descansan'], ['tune', 'Afinación', 'Pequeñas diferencias de afinación y entradas desde abajo'], ['vib', 'Vibrato', 'Vibrato en las notas largas'], ['rub', 'Rubato', 'El tempo respira al final de las frases y se frena al terminar'], ['swing', 'Swing', 'Corcheas desiguales, como en el jazz']];
/** Carácter general. `touch` elige tomas más suaves o más fuertes; lo demás es color. */
export const KINDS = {
  natural: { n: 'Natural', t: 'Las grabaciones tal como son', room: 'sala', wet: .5, low: 0, high: 0 },
  intimo: { n: 'Íntimo', t: 'Cerca y suave, en un cuarto pequeño', room: 'estudio', wet: .45, low: .2, high: -.2, touch: -.3, width: .6, trim: -1 },
  calido: { n: 'Cálido', t: 'Más cuerpo y menos filo', room: 'sala', wet: .45, low: .4, high: -.45, touch: -.12, drive: .25, trim: -5 },
  brillante: { n: 'Brillante', t: 'Más presencia y ataque', room: 'sala', wet: .35, low: -.15, high: .55, touch: .18, trim: 1 },
  concierto: { n: 'Concierto', t: 'Teatro grande, escenario ancho', room: 'teatro', wet: .7, low: .1, high: 0, width: 1.25, trim: -1 },
  vivo: { n: 'Banda en vivo', t: 'Con fuerza y pegada, como en una tarima', room: 'estudio', wet: .4, low: .35, high: .3, touch: .22, drive: .18, comp: 1, trim: -1.5 },
  antiguo: { n: 'Disco antiguo', t: 'Como un disco de vinilo viejo', room: 'estudio', wet: .3, low: 0, high: 0, drive: .5, old: 1, width: 0, trim: -5.5 },
};
export const ROOMS = { estudio: 'Estudio', sala: 'Sala', teatro: 'Teatro', iglesia: 'Iglesia' };
export const KITS = { obra: ['Los de la partitura', 'Cada parte con su instrumento'], piano: ['Todo en piano', 'Toda la obra en piano'], cuerdas: ['Todo en cuerdas', 'Toda la obra en cuerdas'], coro: ['Todo en coro', 'Toda la obra con voces'], sinte: ['Sintetizador', 'Sonido electrónico'], ocho: ['8 bits', 'Como un videojuego antiguo'] };
const pre = o => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'n' && k !== 't'));
const BASE = { fast: .3, human: 'natural', ...pre(HUMAN.natural), kind: 'natural', ...pre(KINDS.natural), kit: 'obra' };
/** Ajustes completos de una obra; los que falten son los normales. */
export function audioOf(sc) { const a = sc?.audio || {}, k = KINDS[a.kind] || KINDS.natural; return { ...BASE, touch: 0, trim: 0, drive: 0, comp: 0, old: 0, width: 1, ...pre(k), ...a, kind: KINDS[a.kind] ? a.kind : 'natural', kit: KITS[a.kit] ? a.kit : 'obra', room: ROOMS[a.room] ? a.room : k.room, swing: a.swing ?? (sc?.swing ? .84 : 0) }; }
export const setHuman = (a, k) => ({ ...a, human: k, ...pre(HUMAN[k]) });
export const setKind = (a, k) => { const { room, wet, low, high } = KINDS[k]; return { ...a, kind: k, room, wet, low, high }; };

export const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** Dónde empiezan las frases: letras de ensayo, dobles barras y, si no, cada cuatro compases. */
function phrases(sc, bars) {
  const S = [0]; let last = 0; bars.forEach((b, i) => { if (!i) return; const m = sc.meas[b.mi], p = sc.meas[bars[i - 1].mi], cut = sc.parts[0]?.bars[b.mi]?.dirs?.some(d => d.k === 'reh') || !!p?.barR?.style || !!m?.repStart; if (cut && i - last > 1 || i - last >= 4) { S.push(i); last = i; } });
  if (S.length > 1 && bars.length - S.at(-1) < 2) S.pop(); return S.map((a, i) => ({ t: bars[a].t, e: bars[(S[i + 1] ?? bars.length) - 1].t + bars[(S[i + 1] ?? bars.length) - 1].len }));
}
/** Cuánto cambia el tempo en cada instante cuando la interpretación respira. */
export function breathe(sc, bars, T, rub) {
  const P = phrases(sc, bars), k = rub * (sc.parts.some(p => p.perc) ? .3 : 1), end = bars.at(-1).t + bars.at(-1).len, rit = Math.min(end * .2, Math.max(2 * Q, bars.at(-1).len * 1.5)); let i = 0;
  return t => { while (i < P.length - 1 && P[i].e <= t) i++; while (i > 0 && P[i].t > t) i--; const p = P[i], L = p.e - p.t, x = (t - p.t) / L, tail = Math.max(0, 1 - (p.e - t) / Math.min(2 * Q, L * .3)); let f = 1 + k * (.05 * Math.sin(Math.PI * Math.min(1, x * 1.15)) - .17 * tail); if (t > end - rit) f *= 1 - k * .35 * (1 - (end - t) / rit); return f; };
}

const STRUM = /guitar/, KEYS = /piano|harp|vibra|marimba|accord|organ/, BLOW = /trump|tromb|horn|tuba|flute|piccolo|oboe|clarinet|bassoon|recorder|sax|choir/, BOW = /violin|viola|cello|string|contrabass/, LAZY = /sax|muted|trombone/;
/** Escribe en cada nota su retraso, fuerza, afinación, alargue y vibrato. Siempre da lo mismo para la misma obra. */
export function perform(sc, tl, A, folder) {
  const by = sc.parts.map(() => []); for (const n of tl.notes) by[n.pi]?.push(n); const { time: T, dyn: D, tune: U, vib: V } = A, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  by.forEach((L, pi) => {
    if (!L.length) return; const p = sc.parts[pi], f = p.perc ? 'drums' : folder(p), R = rng(7919 * (pi + 1)), g = () => (R() + R() + R() - 1.5) * 2; L.sort((a, b) => a.t - b.t || a.m - b.m);
    const pr = rng(31 * (pi + 3)), lean = (pr() - .5) * 13 + (LAZY.test(f) ? 4 : 0) - (/bass$|bass_/.test(f) ? 2 : 0), off = (pr() - .5) * 16, solo = tl.notes.length === L.length;
    // Grupos de notas que empiezan juntas y frases separadas por silencios, o cada cuatro compases.
    const G = []; for (const n of L) { const q = G.at(-1); if (q && Math.abs(n.t - q.t) < 3) q.n.push(n); else G.push({ t: n.t, n: [n] }); } let bi = 0; const B = tl.bars, at = t => { while (bi < B.length - 1 && B[bi + 1].t <= t + 2) bi++; while (bi > 0 && B[bi].t > t + 2) bi--; return bi; };
    let s = 0, end = 0, b0 = 0; const cut = (a, b) => { const top = G.slice(a, b).map(q => q.n.at(-1).m), mean = top.reduce((x, y) => x + y, 0) / top.length, t0 = G[a].t, L = Math.max(1, G[b - 1].t - t0); for (let i = a; i < b; i++) { G[i].x = b - a < 3 ? .5 : (G[i].t - t0) / L; G[i].up = clamp((G[i].n.at(-1).m - mean) / 12, -1, 1); G[i].last = i === b - 1; G[i].one = i === a; } };
    G.forEach((q, i) => { const b = at(q.t); if (i && (q.t - end > Q * .45 || (b - b0 >= 4 && q.t - B[b].t < 3))) { cut(s, i); s = i; b0 = b; } if (!i) b0 = b; end = Math.max(end, ...q.n.map(n => n.t + n.d)); }); cut(s, G.length);
    let dr = 0, vd = 0, prev = null;
    // Cuanto más seguidas van las notas, más ligeras se tocan.
    G.forEach((q, i) => { const s = q.n[0].s, gap = Math.min(i ? s - G[i - 1].n[0].s : 9, 9), nx = G[i + 1] ? G[i + 1].n[0].s - s : 9; q.soft = (1 - A.fast) * clamp((.34 - Math.min(nx, i && nx > 1 ? gap : nx)) / .2, 0, 1) * (p.perc ? .6 : 1); });
    for (const q of G) {
      const b = B[at(q.t)], x = b ? q.t - b.t : 0, beats = b ? b.len / Q : 4, on = Math.abs(x / Q - Math.round(x / Q)) < .02, one = x < 3, mid = beats % 2 === 0 && beats > 3 && Math.abs(x - b.len / 2) < 3; dr = .8 * dr + .6 * g(); vd = .7 * vd + .7 * g();
      const met = one ? .05 : mid ? .025 : on ? 0 : -.045, arch = p.perc ? 0 : .11 * Math.sin(Math.PI * Math.min(1, q.x * 1.05)) - .055 - (q.last ? .05 : 0), rnd = .035 * vd;
      // La batería sostiene el pulso: se mueve mucho menos y retrasa apenas la caja.
      let j = T * (p.perc ? dr * 4 + (x > 3 && !one ? 1 : 0) : dr * 13 + g() * 6 + (solo ? 0 : lean) + (one ? -1 : 0)); const m = q.n.length, step = m < 2 || p.perc ? 0 : STRUM.test(f) ? 13 : KEYS.test(f) ? 4.5 : BOW.test(f) || BLOW.test(f) ? 2 : 3; if (m > 2) j -= T * step * (m - 1) * .4;
      q.n.forEach((n, i) => {
        const v0 = n.vel, top = i === m - 1, vo = m > 1 && !p.perc ? (top ? .03 : -.045) : 0, kit = p.perc ? (n.m === 42 || n.m === 44 ? (on ? .03 : -.09) : n.m === 38 || n.m === 40 ? .02 : 0) : 0, shape = D * 1.5 * (met + arch + .05 * q.up + vo + kit);
        n.soft = q.soft; n.crisp = A.fast >= .65; n.lv = clamp(v0 + shape, .06, 1); n.hv = clamp(v0 + shape - .16 * q.soft + D * (rnd + .02 * g()), .06, 1); n.jt = clamp((j + T * step * i + T * (m > 1 ? g() * 1.5 : 0)) / 1000, -.055, .065); n.ct = p.perc ? 0 : U * (off + g() * 5); n.dl = 0; n.sc = 0; n.vb = 0;
        const d = n.e - n.s; if (!p.perc) { if (!n.lnk && !n.stc) n.dl = clamp(D * d * (.035 * g() - (q.last && BLOW.test(f) ? .08 : 0)), -.07, .06); if (d > .28 && !n.leg && !/french|organ|accord/.test(f) && (BLOW.test(f) || BOW.test(f)) && (q.one || R() < .3)) n.sc = U * (10 + 22 * R()); if (d > .5) n.vb = V * (.75 + .5 * R()); }
      });
      // Dos notas ligadas no dejan un hueco aunque la segunda llegue tarde.
      if (prev) for (const n of prev.n) if (n.lnk || n.leg) n.dl += Math.max(0, q.n[0].jt - n.jt); prev = q;
    }
  });
}
