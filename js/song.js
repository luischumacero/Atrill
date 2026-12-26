/* Operaciones sobre una canción (la que sale del audio o de una partitura): tiempo, compás y ajuste rítmico. */
import { Q } from './model.js';
import { quantize, chords, even, settle, place, QOPT } from './audio-ai.js';
export const perOf = g => g.time.beats * 4 / g.time.beatType, barLen = g => perOf(g) * Q;
export const secOf = g => { const M = g.map; if (!M || M.length < 2) return t => t / Q * 60 / g.bpm; return t => { const b = t / Q, i = Math.max(0, Math.min(M.length - 2, Math.floor(b))); return M[i] + (b - i) * (M[i + 1] - M[i]); }; };
export const tickOf = g => { const M = g.map; if (!M || M.length < 2) return s => s * g.bpm / 60 * Q; return s => { let a = 0, b = M.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (M[m] <= s) a = m; else b = m - 1; } return (a + (s - M[a]) / Math.max(1e-6, M[a + 1] - M[a])) * Q; }; };
const fit = g => { g.bars = Math.max(1, Math.ceil(Math.max(Q, ...g.notes.map(n => n.t + n.d)) / barLen(g) - 1e-6)); return g; };
const extend = (g, sec) => { if (g.map) { const n = Math.ceil(g.bars * perOf(g)); g.map = Array.from({ length: n + 1 }, (_, b) => +sec(b * Q).toFixed(4)); } };
export const rechord = g => { g.chords = chords(g.notes, Math.ceil(g.bars * perOf(g)), g.key, perOf(g)); g.own = false; return g; };
/** Hace un cambio de rejilla conservando los acordes que corrigió la persona. */
function hold(g, f) {
  if (!g.own) return f(); const s = secOf(g), C = g.chords.map(c => ({ ...c, s: s(c.t) })), bpm = g.bpm; f(); const t = tickOf(g), k = g.map ? 1 : bpm / g.bpm, all = g.bars * barLen(g), L = [];
  for (const c of C) { const x = Math.max(0, Math.round(t(c.s * k) / Q) * Q); if (x >= all) break; if (L.length && L.at(-1).t === x) L.pop(); L.push({ t: x, r: c.r, k: c.k }); } if (L[0]) L[0].t = 0; L.forEach((c, i) => c.d = (L[i + 1]?.t ?? all) - c.t); g.chords = L;
}
/** Cuadra las notas con la rejilla actual; `only` limita el cambio a unas notas. */
export function square(g, q = {}, only) {
  g.q = { ...QOPT, ...g.q, ...q }; if (only?.size) { const o = { ...g.q, swing: g.swing, bpm: g.bpm }, C = g.notes.map(n => ({ ...n, k: n })); const R = new Map(even(quantize(C, o), { ...o, per: perOf(g) }).map(c => [c.k, c])); g.notes = g.notes.filter(n => !only.has(n) || R.has(n)); for (const n of only) { const c = R.get(n); if (c) { n.t = c.t; n.d = c.d; } } return g; }
  hold(g, () => settle(g)); return g;
}
/** Pasa la música a otra rejilla de tiempos (segundos por negra). */
export function regrid(g, grid) { const s = secOf(g); hold(g, () => place(g, { map: [...grid.map], time: { ...grid.time } }, s)); return g; }
/** Cambia cuánto dura el pulso: f=2 duplica el tempo, f=.5 lo reduce a la mitad. */
export function rescale(g, f, time = g.time) {
  const s0 = secOf(g); if (g.map) { const n = Math.ceil(g.bars * perOf(g) * f) + 1; return regrid(g, { map: Array.from({ length: n + 1 }, (_, b) => +s0(b * Q / f).toFixed(4)), time }); }
  hold(g, () => { for (const n of g.notes) { n.x = Math.round(n.x * f); n.y = Math.round(n.y * f); } g.bpm = Math.round(g.bpm * f); g.time = time; settle(g); }); return g;
}
export function meter(g, beats, beatType) { const six = g.time.beatType === 8, to6 = beatType === 8; return rescale(g, six === to6 ? 1 : to6 ? 1.5 : 1 / 1.5, { beats, beatType }); }
/** Corre toda la música k pulsos para que el primer tiempo caiga donde debe. */
export function shift(g, k) {
  const per = perOf(g), s0 = secOf(g); k = ((k % per) + per) % per; if (Math.min(...g.notes.map(n => n.t)) + k * Q >= per * Q) k -= per; const o = Math.round(k * Q); for (const n of g.notes) { n.t += o; n.x += o; n.y += o; } g.chords = g.chords.map(c => ({ ...c, t: c.t + o })).filter(c => c.t + c.d > 0).map(c => c.t < 0 ? { ...c, d: c.d + c.t, t: 0 } : c); if (g.chords[0]?.t > 0) g.chords[0] = { ...g.chords[0], d: g.chords[0].d + g.chords[0].t, t: 0 };
  if (g.groove) { const n = per * 4, h = {}; for (const i in g.groove) h[i] = g.groove[i].map(x => (((x + k * 4) % n) + n) % n).sort((a, b) => a - b); g.groove = h; } fit(g); extend(g, t => s0(t - o)); return g;
}
export const tidy = g => { const sec = secOf(g), b = g.bars; fit(g); if (g.bars !== b) extend(g, sec); g.notes.sort((a, c) => a.t - c.t || a.m - c.m); return g; };
/** Formas compactas para guardar dentro de la partitura. */
const R = 'mab', KS = ['major', 'minor', 'dominant', 'minor-seventh', 'major-seventh', 'diminished'];
export const pack = g => ({ ...g, hits: undefined, alts: undefined, br: undefined, notes: g.notes.map(n => [n.t, n.d, n.m, Math.round(n.v * 100), R.indexOf(n.r), n.x - n.t, n.y - n.t - n.d]), chords: g.chords.map(c => [c.t, c.d, c.r, KS.indexOf(c.k)]) });
export const unpack = g => ({ ...structuredClone(g), notes: g.notes.map(([t, d, m, v, r, x, y]) => ({ t, d, m, v: v / 100, r: R[r], x: t + x, y: t + d + y })), chords: g.chords.map(([t, d, r, k]) => ({ t, d, r, k: KS[k] })) });
