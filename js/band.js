/* Acompañamiento por ritmos y voces añadidas: los dos parten de la melodía y de los acordes, compás por compás. */
import { Q, INSTR, uid, midiOf, walk, spell, keyAt, fixBar, accidentals, fullRest, makePart, writtenFifths, concertFifths, timeAt } from './model.js';
import { arrange, base, fromScore, range, phrases } from './arrange.js';
import { KINDS } from './audio-ai.js';
import { guessInstrument } from './instruments.js';
import { extractParts } from './edit.js';

const mod = (a, n = 12) => ((a % n) + n) % n, perOf = g => g.time.beats * 4 / g.time.beatType;
const TOP = ['tempo', 'reh', 'segno', 'coda', 'dacapo', 'dalsegno', 'fine', 'tocoda', 'sound'];
export const RHY = [['cumbia', 'Cumbia'], ['huayno', 'Huayno'], ['balada', 'Balada'], ['salsa', 'Salsa'], ['marcha', 'Marcha'], ['pop', 'Pop / rock'], ['bossa', 'Bossa nova'], ['swing', 'Swing']];
/** Bajo y acordes que suelen llevar ese ritmo. */
export const USUAL = { cumbia: ['Bajo eléctrico', 'Acordeón'], huayno: ['Bajo eléctrico', 'Charango'], balada: ['Bajo eléctrico', 'Piano'], salsa: ['Bajo eléctrico', 'Piano'], marcha: ['Tuba', 'Piano'], pop: ['Bajo eléctrico', 'Guitarra'], bossa: ['Bajo eléctrico', 'Guitarra'], swing: ['Bajo eléctrico', 'Piano'] };
/** Volumen medido para que cada instrumento quede unos 2 dB por debajo de la melodía. */
const VOL = { Piano: .22, 'Piano eléctrico': .95, Guitarra: .34, 'Guitarra eléctrica': .5, Charango: .38, 'Acordeón': 1, 'Órgano': .24, 'Bajo eléctrico': .6, Contrabajo: .3, Tuba: .6, 'Batería': .3 };

/* ---------- Acordes ---------- */
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, ES = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' }, SUF = { major: '', minor: 'm', dominant: '7', 'minor-seventh': 'm7', 'major-seventh': 'maj7', diminished: 'dim' };
/** Lee un cifrado (Bb7, F#m, Sib, Lam7, C/E). Devuelve fundamental, tipo y lo que sigue a la nota. */
export function readChord(s) {
  s = s.trim().replace(/♭/g, 'b').replace(/♯/g, '#'); const e = /^(sol|do|re|mi|fa|la|si)(?![a-z]*\d*sus)/i.exec(s); if (e && !/^[A-G](?![a-z])/.test(s)) s = ES[e[1].toLowerCase()] + s.slice(e[1].length);
  const m = /^([A-G])([#b]{0,2})([^/\s]*)(?:\/(\S+))?$/.exec(s); if (!m) return null; const x = m[3], k = /^(dim|°|º|o7?$|m7b5|ø)/i.test(x) ? 'diminished' : /^(maj7|M7|Δ|maj9|7M)/.test(x) ? 'major-seventh' : /^(m|min|-)(?!aj)/.test(x) ? (/[79]|11|13/.test(x) ? 'minor-seventh' : 'minor') : /^(7|9|11|13)/.test(x) ? 'dominant' : /^(maj|M|6|sus|add|aug|\+|5|2|4|\(|$)/.test(x) ? 'major' : null;
  return k && { r: mod(PC[m[1]] + [...m[2]].reduce((a, c) => a + (c === '#' ? 1 : -1), 0)), k, x };
}
const rootName = (r, f) => { const s = spell(60 + mod(r), f); return s.s + (s.a > 0 ? '#' : s.a < 0 ? 'b' : ''); };
const label = (c, f, shift = 0) => rootName(c.r + shift, f) + (c.x ?? SUF[c.k]);
const mid = per => per === 3 ? 2 : per / 2;
/** Acordes escritos como texto, cuatro compases por línea. */
export function chordText(g) {
  const per = perOf(g), BL = per * Q, six = g.time.beatType === 8, f = g.key.fifths, L = [];
  for (let b = 0; b < g.bars; b++) {
    const a = b * BL, now = [...g.chords].reverse().find(c => c.t <= a + 1) || g.chords[0], at = new Map([[0, now]]); for (const c of g.chords) if (c.t > a + 1 && c.t < a + BL - 1) { const x = six ? 1.5 : Math.round((c.t - a) / Q); if (x < per) at.set(x, c); }
    const K = [...at].sort((x, y) => x[0] - y[0]), n = c => label(c, f); L.push(K.length === 1 ? n(now) : K.length === 2 && K[1][0] === (six ? 1.5 : mid(per)) ? n(K[0][1]) + ' ' + n(K[1][1]) : Array.from({ length: Math.ceil(per) }, (_, i) => at.has(i) ? n(at.get(i)) : '.').join(' '));
  }
  const o = []; for (let i = 0; i < L.length; i += 4) o.push(`${i + 1}: ` + L.slice(i, i + 4).join(' | ')); return o.join('\n');
}
/** Del texto a la lista de acordes; si algo no se entiende, dice en qué compás. */
export function parseChords(text, g) {
  const per = perOf(g), BL = per * Q, six = g.time.beatType === 8, B = text.split('\n').map(l => l.replace(/^\s*\d+\s*:/, '').trim().replace(/^\||\|$/g, '')).filter(Boolean).flatMap(l => l.split('|')).map(s => s.trim()), out = []; let last = null;
  if (B.length > g.bars) return { error: `Hay acordes para ${B.length} compases y la obra tiene ${g.bars}.` };
  const put = (t, c) => { if (last && c.r === last.r && c.k === last.k && c.x === last.x) return; out.push(last = { t, r: c.r, k: c.k, x: c.x }); };
  for (let b = 0; b < B.length; b++) {
    const T = B[b].split(/\s+/).filter(Boolean), n = T.length; if (!n || (n === 1 && /^[%.]$/.test(T[0]))) continue; const at = n === 1 ? [0] : n === 2 ? [0, six ? 1.5 : mid(per)] : n === Math.ceil(per) ? T.map((_, i) => i) : null; if (!at) return { error: `Compás ${b + 1}: escribe uno o dos acordes, o ${Math.ceil(per)} con puntos para alargar.` };
    for (let i = 0; i < n; i++) { if (/^[%.]$/.test(T[i])) continue; const c = readChord(T[i]); if (!c) return { error: `Compás ${b + 1}: no entiendo el acorde «${T[i]}».` }; put(b * BL + at[i] * Q, c); }
  }
  if (!out.length) return { error: 'Escribe al menos un acorde.' }; out[0].t = 0; out.forEach((c, i) => c.d = (out[i + 1]?.t ?? g.bars * BL) - c.t); return { chords: out };
}
/** Propone acordes para una melodía sola: funciones tonales, notas de paso y cadencias. */
export function harmonize(g, fifthsAt = () => g.key.fifths) {
  const per = perOf(g), BL = per * Q, half = per === 4 ? 2 * Q : BL, N = Math.ceil(g.bars * BL / half), M = g.notes.filter(n => n.r === 'm').sort((a, b) => a.t - b.t); if (!M.length) return g.chords; const end = M.at(-1), lastS = Math.floor(end.t / half), majT = f => mod(f * 7);
  const minor = mod(end.m - majT(fifthsAt(Math.floor(end.t / BL)))) === 9 ? true : mod(end.m - majT(fifthsAt(Math.floor(end.t / BL)))) === 0 ? false : g.key.minor;
  const DEG = minor ? [[0, 'minor', .28, 'T'], [5, 'minor', .1, 'S'], [7, 'major', .12, 'D'], [7, 'dominant', .1, 'D'], [8, 'major', .06, 'S'], [10, 'major', .04, 'P'], [3, 'major', .08, 'T'], [2, 'diminished', -.2, 'S'], [0, 'dominant', -.35, 'X5'], [10, 'dominant', -.3, 'X3']]
    : [[0, 'major', .28, 'T'], [5, 'major', .12, 'S'], [7, 'major', .14, 'D'], [7, 'dominant', .1, 'D'], [9, 'minor', .04, 'T'], [2, 'minor', .02, 'S'], [4, 'minor', -.22, 'T'], [2, 'dominant', -.35, 'X7'], [4, 'dominant', -.35, 'X9'], [0, 'dominant', -.35, 'X5']];
  const em = Array.from({ length: N }, (_, s) => { const a = s * half, z = a + half, t0 = majT(fifthsAt(Math.floor(a / BL))) + (minor ? 9 : 0), scale = new Set((minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11]).map(i => mod(i + t0))), L = M.filter(n => n.t < z && n.t + n.d > a).map((n, i, A) => { const t = Math.max(n.t, a), d = Math.min(n.t + n.d, z) - t, x = (t - a) % half, nx = M[M.indexOf(n) + 1], step = nx && Math.abs(nx.m - n.m) <= 2; return { pc: mod(n.m), w: Math.min(2, d / Q) * (x === 0 ? 1.5 : x % Q === 0 ? 1 : .55), pass: x !== 0 && d <= Q && step, out: !scale.has(mod(n.m)) }; }), W = L.reduce((q, n) => q + n.w, 0) || 1;
    return DEG.map(([dg, k, p, f]) => { const r = mod(dg + t0), set = KINDS[k].map(i => mod(i + r)); let v = p; for (const n of L) { const i = set.indexOf(n.pc); v += n.w / W * (i === 0 ? 1 : i === 1 || i === 2 ? .95 : i === 3 ? .55 : n.pass ? -.35 : -1); if (n.out && i >= 0) v += .6 * n.w / W; } if (s === lastS) v += dg === 0 && f === 'T' ? 1.5 : 0; if (!s) v += dg === 0 && f === 'T' ? .35 : 0; const bar = Math.floor(a / BL); if (bar % 4 === 3 && s < lastS && z % BL === 0) v += f === 'D' || f === 'T' && dg === 0 ? .15 : 0; if (s === lastS - 1) v += f === 'D' ? .2 : 0; return { r, k, f, dg, v }; }); });
  const go = (a, b, s) => { const same = a.r === b.r, midBar = s * half % BL !== 0; if (same) return a.k === b.k || (a.k === 'major' && b.k === 'dominant') ? (midBar ? .42 : .05) : -.1; let v = midBar ? -.12 : 0; if (a.f[0] === 'X') return b.dg === +a.f.slice(1) ? .5 : -.6; if (a.f === 'D') v += b.dg === 0 ? .28 : b.f === 'S' ? -.3 : b.dg === 9 || b.dg === 8 ? .05 : -.1; else if (a.f === 'S') v += b.f === 'D' ? .2 : b.dg === 0 ? .08 : 0; else if (b.dg === 4) v -= .1; if (a.f === 'P') v += b.dg === 3 ? .25 : b.dg === 0 ? .1 : -.05; return v; };
  let C = em[0].map(x => x.v); const bk = []; for (let s = 1; s < N; s++) { const K = [], D = em[s].map((x, i) => { let m = -1e9, p = 0; em[s - 1].forEach((y, j) => { const v = C[j] + go(y, x, s); if (v > m) { m = v; p = j; } }); K[i] = p; return m + x.v; }); C = D; bk.push(K); } let i = C.indexOf(Math.max(...C)); const seq = [i]; for (let s = bk.length - 1; s >= 0; s--) seq.unshift(i = bk[s][i]);
  const out = []; seq.forEach((q, s) => { const x = em[s][q], l = out.at(-1), empty = !M.some(n => n.t < (s + 1) * half && n.t + n.d > s * half); if (l && ((l.r === x.r && l.k === x.k) || empty)) l.d += half; else out.push({ t: s * half, d: half, r: x.r, k: x.k }); }); g.key = { ...g.key, minor, tonic: mod(majT(g.key.fifths) + (minor ? 9 : 0)) }; return out;
}

/* ---------- La obra como canción ---------- */
const sounding = p => p.bars.some(b => Object.values(b.voices).some(L => L.some(e => !e.rest && !e.grace)));
/** Partes que pueden llevar la melodía: con notas y no creadas por la app. */
export const melodies = sc => sc.parts.map((p, i) => [p, i]).filter(([p]) => !p.perc && p.auto !== 'acomp' && sounding(p));
const cf = (p, i) => writtenFifths(keyAt(p, i).fifths, p.tr && { c: -p.tr.c });
/** Lee la obra: notas de la melodía elegida y acordes (de los cifrados, de las otras partes o propuestos). */
export function songFor(sc, pi) {
  const own = sc.parts.map((p, i) => i).filter(i => !sc.parts[i].auto && (sounding(sc.parts[i]) || i === pi)), g = fromScore(extractParts(sc, own.length ? own : [pi])), P = sc.parts[pi], one = fromScore(extractParts(sc, [pi])), BL = perOf(g) * Q, off = i => i === 0 && sc.meas[0].len < BL ? BL - sc.meas[0].len : 0;
  const mel = [...one.notes].sort((a, b) => a.t - b.t || b.m - a.m).filter((n, i, L) => !i || n.t > L[i - 1].t + 1).map(n => ({ ...n, r: 'm' })); if (!mel.length) throw new Error('Ese instrumento todavía no tiene notas.'); g.notes = [...mel, ...g.notes.filter(n => n.r === 'b')]; const all = [...new Map(fromScore(extractParts(sc, own.length ? own : [pi])).notes.map(n => [n.t + '/' + n.m, n])).values()];
  const H = []; for (const p of sc.parts) { if (p.perc || p.auto === 'acomp') continue; p.bars.forEach((b, mi) => { for (const h of b.harm) { const c = readChord(h.text); if (c) H.push({ t: mi * BL + off(mi) + h.t, r: mod(c.r + (p.tr?.c || 0)), k: c.k, x: c.x }); } }); if (H.length) break; }
  if (H.length) { H.sort((a, b) => a.t - b.t); H[0].t = 0; g.chords = H.filter((c, i) => !i || c.t > H[i - 1].t).map((c, i, L) => ({ ...c, d: (L[i + 1]?.t ?? g.bars * BL) - c.t })); g.from = 'cifrados'; return g; }
  let t1 = 0, t2 = 0; for (let t = 0; t < g.bars * BL; t += Q / 2) { const n = new Set(all.filter(x => x.t <= t + 1 && x.t + x.d > t + 1).map(x => mod(x.m))).size; if (n) t1++; if (n > 1) t2++; } if (t2 > t1 * .3) { g.from = 'partes'; g.chords = calm(g); return g; }
  g.chords = harmonize(g, b => cf(P, Math.min(b, P.bars.length - 1))); g.from = 'melodía'; return g;
}
/** Quita los acordes de paso de un solo tiempo: al acompañar estorban. */
function calm(g) { const o = []; for (const c of g.chords) { const l = o.at(-1); if (l && (c.d <= Q || (l.r === c.r && l.k.slice(0, 3) === c.k.slice(0, 3)))) l.d += c.d; else o.push({ ...c }); } return o; }

/* ---------- Escribir en la partitura ---------- */
const uniq = (sc, name) => { if (!sc.parts.some(p => p.name === name)) return name; let k = 2; while (sc.parts.some(p => p.name === name + ' ' + k)) k++; return name + ' ' + k; };
/** Pone identificadores nuevos que no choquen con los de la obra. */
function fresh(sc, p) { const S = new Set(); for (const q of sc.parts) for (const b of q.bars) { for (const v in b.voices) for (const e of b.voices[v]) { S.add(e.id); for (const n of e.notes) S.add(n.id); } for (const d of [...b.dirs, ...b.harm]) S.add(d.id); } const id = k => { let x; do x = uid(k); while (S.has(x)); S.add(x); return x; }; for (const b of p.bars) { for (const v in b.voices) for (const e of b.voices[v]) { e.id = id('e'); for (const n of e.notes) n.id = id('n'); } for (const d of b.dirs) d.id = id('d'); for (const h of b.harm) h.id = id('h'); } while (sc.parts.some(q => q !== p && q.id === p.id)) p.id = uid('P'); return p; }
/** Quita partes conservando en la primera el tempo, los ensayos y los saltos. */
export function drop(sc, test) { const keep = sc.parts.filter((p, i) => !test(p, i)); if (!keep.length || keep.length === sc.parts.length) return; if (keep[0] !== sc.parts[0]) sc.parts[0].bars.forEach((b, i) => keep[0].bars[i].dirs.push(...b.dirs.filter(d => TOP.includes(d.k)))); const old = sc.parts; sc.parts = keep; sc.groups = sc.groups.map(q => { const L = keep.map((p, i) => [old.indexOf(p), i]).filter(([o]) => o >= q.start && o <= q.end); return L.length > 1 ? { ...q, start: L[0][1], end: L.at(-1)[1] } : null; }).filter(Boolean); }
const blank = (p, len) => { const v = {}; for (let s = 1; s <= p.staves; s++) v[(s - 1) * 4 + 1] = [fullRest(len, s)]; return v; };
/** Copia las armaduras de la melodía a otra parte, en su transposición. */
const keysFrom = (src, p) => p.bars.forEach((b, i) => { const k = src.bars[i]?.key; b.key = p.perc ? (i ? null : { fifths: 0 }) : k ? { ...k, fifths: writtenFifths(writtenFifths(k.fifths, src.tr && { c: -src.tr.c }), p.tr) } : null; });
function chordsOver(sc, pi, g, a, z) {
  const p = sc.parts[pi], BL = perOf(g) * Q; for (const q of sc.parts) if (!q.auto || q === p) for (let i = a; i <= z; i++) q.bars[i].harm = []; const lay = [...g.chords]; const now = [...g.chords].reverse().find(c => c.t <= a * BL); if (now && now.t < a * BL) lay.push({ ...now, t: a * BL });
  for (const c of lay) { const i = Math.floor(c.t / BL + 1e-6); if (i < a || i > z) continue; let t = c.t - i * BL; if (!i) t = Math.max(0, t - Math.max(0, BL - sc.meas[0].len)); if (t < sc.meas[i].len) p.bars[i].harm.push({ id: uid('h') + i.toString(36), t, staff: 1, text: label(c, keyAt(p, i).fifths, -(p.tr?.c || 0)) }); }
}
/** Escribe batería, bajo y acordes de un ritmo. a y z son el primer y el último compás. */
export function accompany(sc, pi, g, { style, bass, chord, drums, level = 1, a = 0, z = sc.meas.length - 1, write = true }) {
  const names = [], grid = [], P = phrases(g), add = (n, r) => { names.push(n); grid.push(P.map(() => r)); }; if (chord) add(chord, 'k'); if (bass) add(bass, 'b'); if (drums) add('Batería', 'd'); const BL = perOf(g) * Q, src = sc.parts[pi], mel = g.notes.filter(n => n.r === 'm'), end = mel.reduce((x, n) => n.t > x.t ? n : x), fb = Math.floor(end.t / BL), whole = a <= 0 && z >= sc.meas.length - 1;
  if (whole) drop(sc, p => p.auto === 'acomp'); const at = sc.parts.indexOf(src), done = []; z = Math.min(z, sc.meas.length - 1);
  if (names.length) { const cut = [...g.chords].reverse().find(c => c.t <= end.t + 1)?.t || 0, r = arrange(g, names, grid, { style, level, orn: 0, fin: Math.max(fb * BL, cut), finEnd: end.t + end.d });
    r.parts.forEach((p, i) => {
      p.auto = 'acomp'; p.autoIns = names[i]; p.vol = VOL[names[i]] ?? .5; while (p.bars.length < sc.meas.length) p.bars.push({ key: null, clefs: [], voices: {}, dirs: [], harm: [] }); p.bars.length = sc.meas.length; keysFrom(src, p); const from = Math.max(a, sc.meas[0].len < BL ? 1 : 0);
      p.bars.forEach((b, mi) => {
        const len = sc.meas[mi].len; if (mi < from || mi > Math.min(z, fb)) { b.voices = blank(p, len); b.dirs = []; b.harm = []; return; } b.dirs = b.dirs.filter(d => d.k === 'dyn' || d.k === 'wedge'); if (names[i] !== chord) b.harm = [];
        if (len < BL - 1) for (const v in b.voices) { let t = 0; b.voices[v] = b.voices[v].filter(e => { if (e.grace) return false; const ok = t + e.d <= len + 1; if (ok) t += e.d; else t = 1e12; return ok; }); if (!b.voices[v].length) delete b.voices[v]; }
        if (!p.perc) { const f = keyAt(p, mi).fifths; for (const v in b.voices) for (const e of b.voices[v]) for (const n of e.notes) Object.assign(n, spell(midiOf(n), f), { acc: null }); }
      });
      const B = p.bars[from]; if (B && from <= z && !B.dirs.some(d => d.k === 'dyn' && !d.t)) B.dirs.push({ id: uid('d'), t: 0, staff: 1, place: 'below', k: 'dyn', v: 'mp' });
      const old = !whole && sc.parts.find(q => q.auto === 'acomp' && q.autoIns === names[i]); fresh(sc, p); if (old) for (let m = a; m <= z; m++) { const c = old.bars[m].clefs, k = old.bars[m].key; old.bars[m] = { ...p.bars[m], clefs: c, key: k }; } else { p.name = uniq(sc, p.name); sc.parts.push(p); } const q = old || p; q.bars.forEach((_, m) => { if (!q.bars[m].voices[1]) q.bars[m].voices = { ...blank(q, sc.meas[m].len), ...q.bars[m].voices }; fixBar(sc, q, m); }); done.push(q.name);
    }); }
  if (write) chordsOver(sc, at, g, Math.max(0, a), z); return done;
}

/* ---------- Voces ---------- */
const IC = [3, 6, 3.5, 0, 0, 1.7, 2.2, 1.7, .35, .35, 3.6, 6], ORN = new Set(['trill-mark', 'mordent', 'inverted-mordent', 'turn', 'inverted-turn', 'delayed-turn', 'shake', 'wavy-line', 'schleifer', 'tremolo']);
/** Calcula una voz bajo (o sobre) las demás: consonancias, notas del acorde y poco movimiento. */
export function harmony(mel, up, above, R, chAt, scaleAt) {
  const dir = above ? 1 : -1, lead = up.at(-1) || mel.map(n => n.m), low = Math.max(R[0], R[2] - 4), hi = Math.min(R[1], R[3] + 4), K = mel.map((n, i) => {
    const c = chAt(n.t), pcs = KINDS[c.k].map(x => mod(x + c.r)), S = scaleAt(n.t).filter(x => pcs.includes(x) || !pcs.some(y => (mod(x - y) === 1 || mod(y - x) === 1) && !scaleAt(n.t).includes(y))), ok = new Set([...pcs, ...S]), strong = n.t % (2 * Q) < 1 ? 1 : n.t % Q < 1 ? .7 : .35, w = strong * (n.d >= Q ? 1.3 : .8), mc = pcs.includes(mod(n.m)), L = [];
    const have = [n.m, ...up.map(u => u[i])].map(x => mod(x)); for (let m = low; m <= hi; m++) { if (!ok.has(mod(m))) continue; const d = (m - lead[i]) * dir; if (d < 3) { if (!(up.length === 0 && d >= 0)) continue; } if (d < 1) continue; const dm = (m - n.m) * dir; let v = IC[mod(dm)] + (dm > 16 ? (dm - 16) * .25 : 0) + (dm > 9 && !up.length ? .5 + (dm - 9) * .15 : 0); for (const u of up) v += IC[mod((m - u[i]) * dir)] * .6; if (!pcs.includes(mod(m))) v += 3 * w * (mc ? 1 : .35); if (have.includes(mod(m))) v += 1.3; if (up.length && mc && w > .8 && !have.includes(pcs[1]) && mod(m) !== pcs[1]) v += .9; v += m < R[2] ? (R[2] - m) * .3 : m > R[3] ? (m - R[3]) * .3 : 0; L.push({ m, v }); }
    if (!L.length) { let b = null; for (let m = R[0]; m <= R[1]; m++) if (pcs.includes(mod(m)) && (m - lead[i]) * dir > 0 && (b == null || Math.abs(m - lead[i]) < Math.abs(b - lead[i]))) b = m; L.push({ m: b ?? Math.max(R[0], Math.min(R[1], lead[i] + 12 * dir)), v: 9 }); } return L; });
  const mv = d => d <= 2 ? 0 : d <= 4 ? .35 : d <= 7 ? 1 : 1.8 + (d - 7) * .15; let C = K[0]?.map(x => x.v) || []; const bk = []; for (let i = 1; i < K.length; i++) { const p = K[i - 1], T = [], rest = mel[i].t - mel[i - 1].t - mel[i - 1].d > Q; C = K[i].map((x, j) => { let b = 1e9, q = 0; p.forEach((y, k) => { let s = C[k] + mv(Math.abs(x.m - y.m)) * (rest ? .4 : 1); for (const u of [mel.map(n => n.m), ...up]) { const a = mod(y.m - u[i - 1]), z = mod(x.m - u[i]); if (a === z && (a === 0 || a === 7 || a === 5 && dir > 0) && u[i] !== u[i - 1]) s += a === 5 ? .6 : 2.2; } if (x.m === y.m && mel[i].m !== mel[i - 1].m) s += .3; if (s < b) { b = s; q = k; } }); T[j] = q; return b + x.v; }); bk.push(T); }
  let j = C.indexOf(Math.min(...C)); const o = [K.at(-1)?.[j]?.m]; for (let i = bk.length - 1; i >= 0; i--) { j = bk[i][j]; o.unshift(K[i][j].m); } return mel.length ? o : [];
}
/** Añade una o dos voces a la melodía. ins: instrumento de cada voz, o null para escribirlas en el mismo pentagrama. */
export function addVoices(sc, pi, g, { ins, n = ins?.length || 1, above = false, a = 0, z = sc.meas.length - 1, write = false }) {
  const src = sc.parts[pi], BL = perOf(g) * Q, whole = a <= 0 && z >= sc.meas.length - 1; if (whole) drop(sc, p => p.auto === 'voz' && p.autoOf === src.id && p !== src); for (let i = a; i <= z; i++) for (const e of src.bars[i].voices[1] || []) if (e.notes.some(x => x.auto)) e.notes = e.notes.filter(x => !x.auto);
  const c0 = src.tr?.c || 0, E = [], open = {}; for (let i = a; i <= z; i++) { const off = i === 0 && sc.meas[0].len < BL ? BL - sc.meas[0].len : 0; for (const [e, t] of walk(src.bars[i].voices[1] || [])) { if (e.rest || e.grace) continue; const top = e.notes.reduce((x, y) => midiOf(y) > midiOf(x) ? y : x), m = midiOf(top) + c0, l = E.at(-1); if (top.te && l && l.m === m && open.on) { l.d += e.d; l.ev.push(e); } else E.push({ t: i * BL + off + t, d: e.d, m, ev: [e] }); open.on = !!top.ts; } } if (!E.length) throw new Error('En esos compases la melodía no tiene notas.');
  const chAt = t => { let c = g.chords[0]; for (const x of g.chords) if (x.t <= t + 1) c = x; else break; return c; }, scaleAt = t => { const T = mod(cf(src, Math.min(src.bars.length - 1, Math.floor(t / BL))) * 7); return [0, 2, 4, 5, 7, 9, 11].map(i => mod(i + T)); }, me = guessInstrument(src.name), V = [], names = [];
  for (let k = 0; k < n; k++) V.push(harmony(E, V, above, range(ins ? { name: ins[k] } : me || { name: 'Piano' }), chAt, scaleAt)); const idx = new Map(); E.forEach((x, i) => x.ev.forEach(e => idx.set(e, i)));
  if (!ins) { for (const [e, i] of idx) { const top = e.notes.reduce((x, y) => midiOf(y) > midiOf(x) ? y : x), mi = Math.min(src.bars.length - 1, Math.floor(E[i].t / BL)); for (const v of V) { const m = v[i] - c0; if (!e.notes.some(x => midiOf(x) === m)) e.notes.push({ id: uid() + 'v', ...spell(m, keyAt(src, mi).fifths), auto: 1, ...(top.ts ? { ts: true } : {}), ...(top.te ? { te: true } : {}) }); } } for (let i = a; i <= z; i++) fixBar(sc, src, i, { beams: false }); names.push(src.name); }
  else V.forEach((v, k) => {
    const I = base(ins[k]), p = makePart(sc, I, concertFifths(sc)), c = I.tr?.c || 0; p.auto = 'voz'; p.autoOf = src.id; p.vol = Math.min(src.vol, .7); keysFrom(src, p); let sl = 0;
    p.bars.forEach((b, mi) => { if (mi < a || mi > z) return; const s = src.bars[mi], f = keyAt(p, mi).fifths, L = (s.voices[1] || []).filter(e => !e.grace).map(e => { const o = structuredClone(e); o.staff = 1; delete o.stem; delete o.raw; delete o.orn; delete o.arp; if (o.art) o.art = o.art.filter(x => !ORN.has(x)); if (I.fam !== 'Voces') delete o.lyr; o.slur = (o.slur || []).filter(q => q.k === 'start' ? ++sl : sl > 0 && sl--); if (!o.slur.length) delete o.slur; if (!e.rest) { const top = e.notes.reduce((x, y) => midiOf(y) > midiOf(x) ? y : x); o.notes = [{ id: uid(), ...spell(v[idx.get(e)] - c, f), ...(top.ts ? { ts: true } : {}), ...(top.te ? { te: true } : {}) }]; } return o; }); if (L.length) b.voices[1] = L; b.dirs = structuredClone(s.dirs.filter(d => d.k === 'dyn' || d.k === 'wedge')); });
    const ord = `${k + 2}.ª voz`; p.name = uniq(sc, `${I.name} (${ord})`); p.abbr = `${I.abbr} ${k + 2}.ª`; fresh(sc, p); const at = sc.parts.indexOf(src) + 1 + k; for (const q of sc.groups) { if (q.start >= at) q.start++; if (q.end >= at - 1) q.end++; } sc.parts.splice(at, 0, p); p.bars.forEach((_, i) => fixBar(sc, p, i, { beams: false })); names.push(p.name);
  });
  if (write) chordsOver(sc, sc.parts.indexOf(src), g, a, z); return names;
}
