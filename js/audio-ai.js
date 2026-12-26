/* Del audio a las notas: interpreta la salida del modelo Basic Pitch y deduce pulso, compás,
   tonalidad, acordes, melodía, bajo y batería. Todo son funciones puras. */
import { Q } from './model.js';
export const SR = 22050, HOP = 256, WIN = 43844, KEEP = 142, FPS = SR / HOP;

/** Activaciones (tiempo × 88 teclas) → notas {a, b, m, v} en cuadros. */
export function toNotes(N, O, T, { on = .55, fr = .23, min = 8, tol = 11 } = {}) {
  const K = 88, on2 = new Float32Array(O), df = new Float32Array(T * K); let mo = 0, md = 0;
  for (let i = 2 * K; i < T * K; i++) { const d = Math.min(N[i] - N[i - K], N[i] - N[i - 2 * K]); if (d > 0) { df[i] = d; if (d > md) md = d; } } for (const v of O) if (v > mo) mo = v;
  if (md > 0) for (let i = 0; i < T * K; i++) { const v = df[i] * mo / md; if (v > on2[i]) on2[i] = v; }
  const R = new Float32Array(N), out = [], pk = []; for (let t = 1; t < T - 1; t++) for (let k = 0; k < K; k++) { const i = t * K + k, v = on2[i]; if (v >= on && v > on2[i - K] && v >= on2[i + K]) pk.push(i); }
  const clear = (a, b, k) => { for (let t = a; t < b; t++) { const i = t * K + k; R[i] = 0; if (k < 87) R[i + 1] = 0; if (k) R[i - 1] = 0; } }, mean = (a, b, k) => { let s = 0; for (let t = a; t < b; t++) s += N[t * K + k]; return s / Math.max(1, b - a); };
  for (let q = pk.length - 1; q >= 0; q--) { const t = Math.floor(pk[q] / K), k = pk[q] % K; let i = t + 1, z = 0; while (i < T - 1 && z < tol) { if (R[i * K + k] < fr) z++; else z = 0; i++; } i -= z; if (i - t <= min) continue; const v = mean(t, i, k); clear(t, i, k); out.push({ a: t, b: i, m: k + 21, v }); }
  // Notas sin ataque claro: se rescatan las zonas de energía que quedan.
  const cand = []; for (let i = 0; i < T * K; i++) if (R[i] > fr) cand.push(i); cand.sort((a, b) => R[b] - R[a]);
  for (const c of cand) { if (R[c] <= fr) continue; const t = Math.floor(c / K), k = c % K; let i = t + 1, z = 0; while (i < T - 1 && z < tol) { if (R[i * K + k] < fr) z++; else z = 0; i++; } const e = i - 1 - z; i = t - 1; z = 0; while (i > 0 && z < tol) { if (R[i * K + k] < fr) z++; else z = 0; i--; } const s = i + 1 + z; clear(Math.max(0, s), Math.max(e, t + 1), k); if (e - s <= min * 1.4) continue; out.push({ a: s, b: e, m: k + 21, v: mean(s, e, k), soft: 1 }); }
  for (const n of out) { let o = 0; for (let t = Math.max(0, n.a - 2); t <= Math.min(T - 1, n.a + 2); t++) o = Math.max(o, O[t * K + n.m - 21]); n.o = o; }
  return out.sort((a, b) => a.a - b.a || a.m - b.m);
}
/** Quita armónicos: notas flojas una octava, una duodécima o dos octavas por encima de otra más fuerte. */
export function deharm(L, { har = .45, rep = .58, one = .25 } = {}) {
  // Los armónicos y las repeticiones aparentes tienen un ataque débil: el ataque decide, no el volumen.
  const keep = L.filter(n => { if (n.o == null) return true; const p = L.some(p => p !== n && p.a < n.a + 5 && p.a > n.a - 9 - (n.soft ? 60 : 200) && p.b > n.a + 4 && [12, 19, 24, 28, 31, 36].includes(n.m - p.m) && n.v < p.v * 1.35); return p ? n.o >= har : n.o >= one || n.v >= .5; }).sort((a, b) => a.a - b.a), last = {}, out = [];
  for (const n of keep) { const p = last[n.m]; if (p && n.a - p.b < 4 && n.o < rep) { p.b = Math.max(p.b, n.b); continue; } last[n.m] = n; out.push(n); } return out;
}

/* ---------- Espectro ---------- */
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let l = 2; l <= n; l <<= 1) { const h = l >> 1, a = -2 * Math.PI / l; for (let k = 0; k < h; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); for (let i = k; i < n; i += l) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } } }
const BANDS = 40, mel = f => 2595 * Math.log10(1 + f / 700), imel = m => 700 * (10 ** (m / 2595) - 1);
/** Energía por bandas, cuadro a cuadro, y ruido (planitud) en la zona aguda. */
export function spectrum(x, on) {
  const n = 2048, T = Math.floor(x.length / HOP) + 1, E = new Float32Array(T * BANDS), low = new Float32Array(T), sn = new Float32Array(T), hi = new Float32Array(T), w = Float32Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n)), re = new Float64Array(n), im = new Float64Array(n), b0 = Array.from({ length: BANDS + 1 }, (_, i) => Math.max(1, Math.round(imel(mel(30) + (mel(10500) - mel(30)) * i / BANDS) * n / SR))), bin = f => Math.round(f * n / SR);
  // Dos cuadros reales por transformada compleja.
  for (let t = 0; t < T; t += 2) { for (let i = 0; i < n; i++) { const p = t * HOP - n / 2 + i; re[i] = (x[p] || 0) * w[i]; im[i] = (x[p + HOP] || 0) * w[i]; } fft(re, im); for (let q = 0; q < 2 && t + q < T; q++) { const P = k => { const j = n - k, a = q ? im[k] + im[j] : re[k] + re[j], b = q ? re[j] - re[k] : im[k] - im[j]; return (a * a + b * b) / 4; }; for (let b = 0; b < BANDS; b++) { let s = 0; const e = Math.max(b0[b] + 1, b0[b + 1]); for (let k = b0[b]; k < e; k++) s += P(k); E[(t + q) * BANDS + b] = Math.log1p(200 * Math.sqrt(s / (e - b0[b])) / 40); } const rg = (f, g) => { let s = 0; for (let k = bin(f); k < bin(g); k++) s += P(k); return Math.sqrt(s); }; low[t + q] = rg(35, 115); sn[t + q] = rg(1800, 5200); hi[t + q] = rg(7000, 10800); } if (t % 2000 === 0) on?.(t / T); }
  return { T, E, low, sn, hi };
}
const flux = (v, T) => { const o = new Float32Array(T); for (let t = 2; t < T; t++) o[t] = Math.max(0, v[t] - Math.max(v[t - 1] * .3 + v[t - 2] * .7, 0)); return o; };
const norm = (o, r = 200) => { const T = o.length, c = new Float64Array(T + 1); for (let i = 0; i < T; i++) c[i + 1] = c[i] + o[i]; const g = c[T] / T; return o.map((v, i) => { const a = Math.max(0, i - r), b = Math.min(T, i + r); return v / ((c[b] - c[a]) / (b - a) * .7 + g * .3 + 1e-9); }); };
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

/** Pulso: tempo por autocorrelación y seguimiento por programación dinámica. */
/** Fuerza de los ataques en cada cuadro. */
function strength(S, notes) {
  const { T, E } = S, f = new Float32Array(T); for (let t = 2; t < T; t++) { let s = 0; for (let b = 0; b < BANDS; b++) { const d = E[t * BANDS + b] - E[(t - 2) * BANDS + b]; if (d > 0) s += d; } f[t] = s; }
  for (const n of notes) if (!n.soft && n.a < T) f[Math.min(T - 1, n.a)] += 1.5 * n.v; const e = norm(f).map(v => Math.min(4, v)); const sm = e.map((v, i) => (e[i - 1] || 0) * .25 + v * .5 + (e[i + 1] || 0) * .25), mu = sm.reduce((a, b) => a + b, 0) / T; return sm.map(v => v - mu);
}
export function beats(S, notes) {
  const { T } = S, z = strength(S, notes);
  const M = Math.min(T >> 1, Math.ceil(FPS * 6)), ac = new Float64Array(M + 1); for (let l = 1; l <= M; l++) { let s = 0; for (let t = l; t < T; t++) s += z[t] * z[t - l]; ac[l] = s / (T - l); }
  const at = l => { const i = Math.floor(l), k = l - i; return i + 1 > M ? 0 : ac[i] * (1 - k) + ac[i + 1] * k; }; let best = [-1e9, 43]; const cand = [];
  for (let bpm = 48; bpm <= 200; bpm *= 1.004) { const P = 60 * FPS / bpm, c = at(P) + .6 * at(2 * P) + .4 * at(4 * P) + .25 * at(3 * P) + .3 * Math.max(at(P / 2), at(P / 3)), w = Math.exp(-.5 * (Math.log2(bpm / 112) / .75) ** 2), s = c * w; cand.push([s, P]); if (s > best[0]) best = [s, P]; }
  // El pulso más creíble es el que deja más ataques en el tiempo o en su mitad.
  const pk = cand.filter((c, i) => c[0] > (cand[i - 1]?.[0] ?? -1e9) && c[0] >= (cand[i + 1]?.[0] ?? -1e9)).sort((a, b) => b[0] - a[0]).slice(0, 7), top = Math.max(1e-9, best[0]); let win = null;
  for (const [v, P] of pk.length ? pk : [best]) { const g = track(z, T, P), B = g.at, on = notes.filter(n => !n.soft); let s2 = 0, w = 0; for (const n of on) { const x = pos(B, n.a / FPS), f = x - Math.floor(x), d = q => Math.exp(-.5 * (Math.min(Math.abs(f - q), Math.abs(f - q - 1)) / .055) ** 2), u = n.v * (n.m < 52 ? 1.5 : 1); s2 += u * Math.max(d(0), .72 * d(.5), .45 * Math.max(d(.25), d(.75)), .5 * Math.max(d(1 / 3), d(2 / 3))); w += u; } const c = s2 / (w || 1) + .3 * v / top - .12 * Math.log2(g.period * FPS / (60 * FPS / 108)) ** 2; if (!win || c > win.c) win = { ...g, c }; } return win;
}
function track(z, T, P) {
  const C = new Float32Array(T), B = new Int32Array(T).fill(-1), a0 = Math.round(P * .5), a1 = Math.round(P * 2); for (let t = 0; t < T; t++) { let m = 0, j = -1; for (let d = a0; d <= a1 && d <= t; d++) { const v = C[t - d] - 90 * Math.log(d / P) ** 2; if (j < 0 || v > m) { m = v; j = t - d; } } C[t] = z[t] + (j >= 0 && m > 0 ? m : 0); if (j >= 0 && m > 0) B[t] = j; }
  let t = T - 1, bm = -1e9; for (let i = Math.max(0, T - Math.round(P * 1.5)); i < T; i++) if (C[i] > bm) { bm = C[i]; t = i; } const L = []; while (t >= 0) { L.push(t); t = B[t]; } L.reverse();
  // Suaviza y completa el principio y el final con el pulso medio.
  const s = L.map((v, i) => i && i < L.length - 1 ? (L[i - 1] + 2 * v + L[i + 1]) / 4 : v), pm = med(s.slice(1).map((v, i) => v - s[i])) || P; while (s[0] > pm * .6) s.unshift(s[0] - pm); while (s.at(-1) < T - 1) s.push(s.at(-1) + pm); return { at: s.map(v => v / FPS), period: pm / FPS };
}
export const pos = (B, s) => { let lo = 0, hi = B.length - 2; if (s <= B[0]) return (s - B[0]) / (B[1] - B[0]); while (lo < hi) { const m = (lo + hi + 1) >> 1; B[m] <= s ? lo = m : hi = m - 1; } return lo + (s - B[lo]) / (B[lo + 1] - B[lo]); };

/* ---------- Armonía ---------- */
export const KINDS = { major: [0, 4, 7], minor: [0, 3, 7], dominant: [0, 4, 7, 10], 'minor-seventh': [0, 3, 7, 10], 'major-seventh': [0, 4, 7, 11], diminished: [0, 3, 6] };
const KP = { major: .03, minor: .03, dominant: -.03, 'minor-seventh': -.04, 'major-seventh': -.06, diminished: -.07 };
const PROF = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], PMIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17], FIF = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
export function findKey(h) { let best = [-9]; const m = h.reduce((a, b) => a + b, 0) / 12; for (let r = 0; r < 12; r++) for (const [P, mn] of [[PROF, 0], [PMIN, 1]]) { const pm = P.reduce((a, b) => a + b) / 12; let s = 0, x = 0, y = 0; for (let i = 0; i < 12; i++) { const a = h[(i + r) % 12] - m, b = P[i] - pm; s += a * b; x += a * a; y += b * b; } const c = s / Math.sqrt(x * y || 1); if (c > best[0]) best = [c, FIF[(r + (mn ? 3 : 0)) % 12], r, !!mn]; } return { fifths: best[1], tonic: best[2], minor: best[3] }; }
/** Acordes por pulso (Viterbi) a partir de las notas en ticks. */
export function chords(notes, nb, key, per = 4) {
  const H = Array.from({ length: nb }, () => new Float32Array(12)), L = Array.from({ length: nb }, () => new Float32Array(12)), scale = new Set((key.minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11]).map(i => (i + key.tonic) % 12));
  for (const n of notes) for (let b = Math.max(0, Math.floor(n.t / Q)); b < nb && b * Q < n.t + n.d; b++) { const o = (Math.min((b + 1) * Q, n.t + n.d) - Math.max(b * Q, n.t)) / Q; if (o <= 0) continue; H[b][n.m % 12] += Math.min(1, o * 1.4) * n.v * (n.m > 84 ? .4 : 1); if (n.m < 55) L[b][n.m % 12] += o * n.v * (n.m < 48 ? 1.4 : 1); }
  const St = []; for (let r = 0; r < 12; r++) for (const k in KINDS) St.push({ r, k, set: new Set(KINDS[k].map(i => (i + r) % 12)), p: KP[k] + ([...KINDS[k]].every(i => scale.has((i + r) % 12)) ? .07 : k === 'major-seventh' ? -.12 : 0) });
  const em = H.map((h, b) => { const h2 = h.map((v, i) => v + .5 * ((H[b - 1]?.[i] || 0) * (b % per ? .5 : 0) + (H[b + 1]?.[i] || 0) * ((b + 1) % per ? .5 : 0))), s = h2.reduce((a, c) => a + c, 0), l = L[b].reduce((a, c) => a + c, 0); return St.map(q => { if (s < .05) return 0; let v = 0; h2.forEach((x, i) => v += q.set.has(i) ? x * (i === q.r ? 1.15 : 1) : -.75 * x); return v / s * .9 / Math.sqrt(q.set.size / 3) + (l ? .45 * L[b][q.r] / l : 0) + q.p; }); });
  let C = em[0]?.slice() || []; const bk = []; for (let b = 1; b < nb; b++) { const cost = b % per === 0 ? .32 : per === 4 && b % 4 === 2 ? .55 : 1.1; let m = 0; C.forEach((v, i) => { if (v > C[m]) m = i; }); const N = [], K = []; for (let i = 0; i < St.length; i++) { if (C[i] >= C[m] - cost) { N.push(C[i] + em[b][i]); K.push(i); } else { N.push(C[m] - cost + em[b][i]); K.push(m); } } C = N; bk.push(K); }
  let i = C.indexOf(Math.max(...C)); const seq = [i]; for (let b = bk.length - 1; b >= 0; b--) seq.unshift(i = bk[b][i]); const out = []; seq.forEach((s, b) => { const q = St[s], silent = H[b].reduce((a, c) => a + c, 0) < .05; const l = out.at(-1); if (l && l.r === q.r && l.k === q.k) l.d += Q; else if (silent && l) l.d += Q; else out.push({ t: b * Q, d: Q, r: q.r, k: q.k }); }); return out;
}

/* ---------- Voces ---------- */
/** Mejor línea de una sola voz: elige notas sin solaparse que suenan fuerte y se mueven con naturalidad. */
export function line(N, score, jump = .02, maxOv = .35) {
  const L = N.map((n, i) => ({ n, i, w: score(n) })).filter(x => x.w > 0).sort((a, b) => a.n.t - b.n.t || b.n.m - a.n.m), D = [], P = []; let bestAll = -1, bi = -1;
  L.forEach((x, j) => { let m = 0, p = -1; for (let q = j - 1; q >= 0 && q > j - 60; q--) { const y = L[q].n; if (y.t >= x.n.t) continue; const ov = y.t + y.d - x.n.t; if (ov > 0 && ov > y.d * (1 - maxOv) && x.n.t - y.t < Q / 5) continue; const lost = ov > 0 ? L[q].w * ov / y.d * .8 : 0, gap = Math.max(0, x.n.t - y.t - y.d) / Q, iv = Math.abs(x.n.m - y.m), c = D[q] - lost - (iv > 2 ? (iv - 2) * jump : 0) / (1 + gap * .5) - (iv > 12 ? .15 : 0); if (c > m) { m = c; p = q; } } D[j] = m + x.w; P[j] = p; if (D[j] > bestAll) { bestAll = D[j]; bi = j; } });
  const o = []; while (bi >= 0) { o.unshift(L[bi].n); bi = P[bi]; } return o;
}
export function roles(notes) {
  for (const n of notes) n.r = 'a'; if (!notes.length) return notes;
  const above = n => { let s = 0; for (const p of notes) if (p !== n && p.m > n.m + 2 && p.t < n.t + n.d * .6 && p.t + p.d > n.t + n.d * .3) s = Math.max(s, p.v / n.v); return s; }, below = n => notes.some(p => p !== n && p.m < n.m - 2 && p.t < n.t + n.d * .6 && p.t + p.d > n.t + n.d * .3 && p.v > n.v * .5);
  const lo = med(notes.map(n => n.m)), mel = line(notes, n => n.m < 50 && n.m < lo ? 0 : (n.v - .12) * Math.min(1.6, .35 + n.d / Q) * (n.m > 91 ? .4 : n.m < 57 ? .45 : 1) * (1 / (1 + 1.5 * Math.max(0, above(n) - .45))) + .02); const set = new Set(mel);
  const bas = line(notes.filter(n => !set.has(n)), n => n.m > 57 || below(n) ? 0 : n.v * Math.min(1.5, .4 + n.d / Q) * (n.m > 52 ? .5 : 1), .012); for (const n of mel) n.r = 'm'; for (const n of bas) n.r = 'b'; return notes;
}

/* ---------- Pulso y compás ---------- */
// Pesos ajustados con 150 piezas de compás conocido.
const WT = [-1.5444, 0.4421, -2.4247, -0.2244, -0.3043, -0.5919, 0.5297, 2.7049, -2.1087, 0.685, 0.7544, 0.7366, 2.0728, -0.4565, 0.9404, -1.7031, 1.3092, 1.423, 0.551, 0.3169, 0.9161, 0.3293, -0.6426, 0.2124, 6.2474, 3.1945, 1.2011];
const BU = [3, 4, 6, 8, 9, 12, 18, 24], U = 6;
/** Todas las lecturas posibles (cuánto dura el tiempo, cuántos hay por compás y dónde cae el 1) con lo que se oye en cada una. */
export function readings(raw, bt, hits) {
  const B = bt.at, u = s => pos(B, s) * U, N = raw.map(n => ({ c: Math.round(u(n.a / FPS)), e: u(n.b / FPS), m: n.m, v: Math.min(1, n.v), d: (n.b - n.a) / FPS, s: n.a / FPS })).sort((a, b) => a.c - b.c), c0 = Math.min(...N.map(n => n.c)), C = Math.max(...N.map(n => n.c)) - c0 + 1, ch = Array.from({ length: 5 }, () => new Float32Array(C)), act = new Uint8Array(C), sp = bt.period / U;
  for (const n of N) { const c = n.c - c0; act[c] = 1; ch[0][c] += n.v; let low = n.m < 58; if (low) for (const q of N) if (q !== n && q.m < n.m && q.c <= n.c + 1 && q.e > n.c + 1 && q.c >= n.c - 40) { low = false; break; } if (low) ch[1][c] += n.v * Math.min(1.6, .3 + n.d / .8); else ch[2][c] += n.v * Math.min(1.6, n.d / .8); }
  const W = Math.max(4, Math.round(1.1 / sp)), chr = Array.from({ length: C + W + 1 }, () => new Float32Array(12)); for (const n of N) for (let c = n.c - c0; c < Math.min(C + W, Math.max(n.c - c0 + 1, Math.min(n.e - c0, n.c - c0 + W * 2))); c++) chr[c][n.m % 12] += n.v;
  for (let c = 1; c < C; c++) if (act[c]) { const a = new Float32Array(12), b = new Float32Array(12); for (let k = 0; k < W; k++) for (let i = 0; i < 12; i++) { if (c - 1 - k >= 0) a[i] += chr[c - 1 - k][i]; b[i] += chr[c + k][i]; } let s = 0, x = 0, y = 0; for (let i = 0; i < 12; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } ch[3][c] = x && y ? 1 - s / Math.sqrt(x * y) : 0; }
  // La armonía cambia en un punto: solo cuenta el máximo de su zona.
  { const h = ch[3], o = h.slice(); for (let c = 0; c < C; c++) for (let k = Math.max(0, c - (W >> 1)); k <= Math.min(C - 1, c + (W >> 1)); k++) if (o[k] > o[c] || (o[k] === o[c] && k < c)) { h[c] = o[c] * .25; break; } }
  for (const q of hits || []) { const c = Math.round(u(q.s)) - c0; if (c >= 0 && c < C && act[c]) ch[4][c] += q.k === 36 ? 1 : 0; }
  const A = []; for (let c = 0; c < C; c++) if (act[c]) A.push(c); for (const h of ch) { let m = 0; for (const c of A) m += h[c]; m = m / A.length || 1; for (let c = 0; c < C; c++) h[c] = Math.min(4, h[c] / m); }
  const first = A[0], out = [], mean = (h, L) => { let s = 0; for (const c of L) s += h[c]; return L.length ? s / L.length : 0; };
  for (const b of BU) { const bpm = 60 / (sp * b); if (bpm < 43 || bpm > 200) continue; for (let p = 0; p < b; p++) {
    const on = [], isB = new Uint8Array(C); let none = 0; for (let c = p; c < C; c += b) { isB[c] = 1; on.push(c); if (!act[c]) none++; } if (on.length < 4) continue; const offs = A.filter(c => !isB[c]), oE = ch.map(h => mean(h, on)), fE = ch.map((h, k) => offs.length ? mean(h, offs) : 1), t = Math.log2(bpm / 90), tern = offs.filter(c => { const r = ((c - p) % b + b) % b; return b % 3 === 0 && (r === b / 3 || r === 2 * b / 3); }).length / Math.max(1, A.length), half = offs.filter(c => ((c - p) % b + b) % b === b / 2).length / Math.max(1, A.length), odd = offs.length / A.length - tern - half;
    for (const m of [4, 3]) for (let q = 0; q < m; q++) { const L = Array.from({ length: m }, () => []); on.forEach((c, i) => L[(i - q + 4 * m) % m].push(c)); const bar = L[0], rest = L.slice(1).flat(), len = sp * b * m, l = Math.log2(len / 3); if (bar.length < 2) continue;
      const f = [none / on.length, t, t * t, l, l * l, m === 3 ? 1 : 0, tern, half, odd, bar.filter(c => !act[c]).length / bar.length]; for (let k = 0; k < 5; k++) f.push(oE[k] - fE[k]); for (let k = 0; k < 5; k++) f.push(mean(ch[k], bar) - mean(ch[k], rest)); for (let k = 0; k < 4; k++) f.push(m === 4 ? mean(ch[k], L[2]) - (mean(ch[k], L[1]) + mean(ch[k], L[3])) / 2 : 0); const H = ch[3], tot = A.reduce((a, c) => a + (H[c] > 1 ? H[c] : 0), 0) || 1; f.push(bar.reduce((a, c) => a + (H[c] > 1 ? H[c] : 0), 0) / tot); const fr = ((first - p) / b - q) % m; f.push(Math.abs(fr) < 1e-6 ? 1 : 0); f.push(bar.filter(c => H[c] > 1).length / bar.length);
      out.push({ b, m, p: p + q * b + c0, bpm, f }); }
  } } return out;
}

/* ---------- Rejilla ---------- */
/** Opciones del ajuste rítmico: figura más corta, tresillos y duraciones. */
export const QOPT = { grid: 4, tri: 'auto', len: 'even' };
const beatsIn = L => { const m = new Map(); for (const n of L) { const b = Math.floor(n.x / Q + .1); m.has(b) ? m.get(b).push(n) : m.set(b, [n]); } return m; };
/** Lleva los ataques a la rejilla, pulso a pulso: corcheas, semicorcheas o tresillos. `bpm` sirve para juntar lo que suena a la vez. */
export function quantize(notes, { grid = 4, tri: T3 = 'auto', swing = false, bpm = 110 } = {}) {
  // Un acorde nunca se toca exactamente a la vez: los ataques casi simultáneos comparten posición.
  const S = [...notes].sort((a, b) => a.x - b.x), tol = Math.min(Q * .13, .05 * bpm / 60 * Q); for (let i = 0; i < S.length;) { let j = i, w = 0, s = 0; while (j < S.length && S[j].x - S[i].x <= tol) { w += S[j].v + .05; s += S[j].x * (S[j].v + .05); j++; } for (let k = i; k < j; k++) S[k].c = s / w; i = j; }
  const err = (L, g) => { let e = 0, w = 0; for (const n of L) { const f = n.c / Q; e += n.v * Math.abs(f * g - Math.round(f * g)) / g; w += n.v; } return e / (w || 1); }, by = beatsIn(S), tri = {}, g2 = Math.max(2, grid); let c3 = 0, c2 = 0; const E = {};
  for (const [b, L] of by) { const off = L.filter(n => { const f = n.c / Q - b; return f > .12 && f < .88; }); if (!off.length) continue; const e3 = err(off, 3), e2 = err(off, g2), st = new Set(off.map(n => Math.round((n.c / Q - b) * 3))).size; E[b] = [e3, e2, st]; if (e3 + .02 < e2) c3++; else if (e2 + .02 < e3) c2++; }
  const many = c3 > 5 && c3 > c2 * 1.5; for (const b in E) { const [e3, e2, st] = E[b]; tri[b] = T3 === 'yes' ? e3 <= e2 + .05 : T3 === 'no' || swing ? false : many ? e3 < e2 + .01 : st > 1 && e3 + .035 < e2; }
  const q = x => { const b = Math.floor(x / Q + .1), f = x / Q - b; if (tri[b]) return Math.round((b + Math.round(f * 3) / 3) * Q); if (swing && grid > 1) return b * Q + (f < .3 ? 0 : f < .84 ? .5 : 1) * Q; return b * Q + Math.round(f * grid) * Q / grid; };
  for (const n of notes) { n.t = Math.max(0, q(n.c)); const e = q(n.y), u = tri[Math.floor(n.t / Q + .01)] ? Q / 3 : Q / (swing ? Math.min(2, grid) : grid); n.d = Math.max(Math.round(u), e - n.t); delete n.c; }
  // Una sola nota por altura y ataque; las repetidas no se solapan.
  const seen = new Map(), out = []; for (const n of [...notes].sort((a, b) => a.t - b.t || b.v - a.v)) { const p = seen.get(n.m); if (p && p.t === n.t) { p.y = Math.max(p.y, n.y); p.d = Math.max(p.d, n.d); p.v = Math.max(p.v, n.v); continue; } if (p && p.t + p.d > n.t) p.d = n.t - p.t; seen.set(n.m, n); out.push(n); } return out;
}
/** Empareja las duraciones de cada capa: sin huecos ni solapes de más, y con finales en puntos naturales del compás. */
export function even(notes, { grid = 4, len = 'even', per = 4 } = {}) {
  if (len === 'raw') return notes; const third = t => { const f = t % (Q / 4); return f > 40 && f < Q / 4 - 40; };
  for (const r of 'mab') {
    const L = notes.filter(n => n.r === r).sort((a, b) => a.t - b.t), G = []; for (const n of L) { const g = G.at(-1); g && g[0].t === n.t ? g.push(n) : G.push([n]); }
    // El final natural más cercano: primero el pulso, luego su mitad, luego lo demás.
    const end = (t, d) => { const u = third(t) || third(t + d) ? Q / 3 : Q / grid; let b = [1e9, t + d]; for (let e = Math.ceil((t + u * .5) / u) * u; e <= t + d * 1.4 + Q; e += u) { if (e <= t) continue; const f = (e / Q) % 1, c = Math.abs(e - t - d) / Q + (f < .01 || f > .99 ? 0 : Math.abs(f - .5) < .01 ? .1 : .2); if (c < b[0]) b = [c, e]; } return Math.round(b[1]) - t; };
    G.forEach((g, i) => {
      const t = g[0].t, nx = G[i + 1]?.[0].t ?? Infinity, io = nx - t, ds = g.map(n => n.d).sort((a, b) => a - b), md = ds[ds.length >> 1];
      for (const n of g) {
        let d = Math.abs(n.d - md) <= Math.max(Q * .5, md * .45) ? md : n.d; const top = (Math.floor(t / (per * Q)) + 1) * per * Q - t;
        if (len === 'fill') { n.d = Math.min(io, Math.max(top, Q)); continue; }
        if (r === 'm' || r === 'b') { if (io < 1e8 && (d >= io || io - d <= Math.max(Q * .26, io * .4))) d = io; else d = end(t, d); if (io < 1e8) d = Math.min(d, io); }
        else if (d >= Math.max(2 * Q, 3 * io) || d >= 1e8) d = end(t, d); else if (io < 1e8 && (d >= io * .55 || io <= Q / 2)) d = io > 4 * Q ? end(t, d) : io; else d = end(t, d);
        n.d = Math.max(Math.round(Q / 12), d);
      }
    });
  }
  const last = new Map(); for (const n of [...notes].sort((a, b) => a.t - b.t)) { const p = last.get(n.m); if (p && p.t + p.d > n.t) p.d = n.t - p.t; last.set(n.m, n); } return notes;
}

/** ¿Hay batería? Los platillos dejan ruido por encima de 7 kHz que los demás instrumentos apenas tienen. */
export const bright = S => { let a = 0, b = 0; for (let t = 0; t < S.T; t++) { a += S.hi[t]; b += S.sn[t] + S.low[t]; } return a / (b + 1e-9); };
export function drumHits(S, B) {
  const pick = (v, k) => { const f = norm(flux(v, S.T), 260), o = []; for (let t = 3; t < S.T - 3; t++) if (f[t] > k && f[t] >= f[t - 1] && f[t] > f[t + 1] && f[t] >= f[t - 2] && f[t] >= f[t + 2]) o.push([t / FPS, f[t]]); return o; };
  const o = []; for (const [k, v, th] of [[36, S.low, 3.2], [38, S.sn, 3.4], [42, S.hi, 2.6]]) for (const [s, a] of pick(v, th)) o.push({ k, s, x: pos(B, s) * Q, a }); return o;
}
export function groove(hits, bars, per) {
  const n = per * 4, g = {}; if (bars < 2) return null; let reg = 0; for (const k of [36, 38, 42]) { const c = new Float32Array(n); const seen = new Set(); for (const h of hits) if (h.k === k) { const s = Math.round(h.x / Q * 4), b = Math.floor(s / n); if (s < 0 || seen.has(s)) continue; seen.add(s); c[s % n] += 1; } const p = [...c].map(v => v / bars); g[k] = p; const mx = Math.max(...p); if (mx > .45) reg++; }
  const pat = {}; for (const k in g) pat[k] = g[k].map((v, i) => v > (+k === 42 ? .42 : .45) ? i : -1).filter(i => i >= 0);
  // Con platillos regulares y la caja en 2 y 4, lo demás que suena a caja es de otros instrumentos.
  const ev = [0, 2, 4, 6, 8, 10, 12, 14].filter(i => pat[42].includes(i)).length, bb = per === 4 && ev >= 6 && pat[42].every(i => i % 2 === 0) && pat[38].includes(4) && pat[38].includes(12) && !pat[36].includes(4) && !pat[36].includes(12); if (bb) pat[38] = [4, 12];
  const K = new Set(pat[36]), sh = pat[38].filter(i => K.has(i)).length / Math.max(1, new Set([...pat[36], ...pat[38]]).size); // en un piano, las tres bandas marcan lo mismo
  return { pat, bb, on: sh <= .5 && reg >= 2 && pat[38].length > 0 && pat[38].length <= n / 3 && pat[42].length >= per / 2 };
}

/** Une todo: devuelve la canción en ticks, lista para el piano roll. */
/** Segundos de una posición (en pulsos seguidos) y mapa de segundos por negra de una lectura. */
const secB = (B, x) => { const i = Math.max(0, Math.min(B.length - 2, Math.floor(x))); return B[i] + (x - i) * (B[i + 1] - B[i]); };
export function gridOf(bt, r, first, end, six) {
  const B = bt.at, L = r.b * r.m; let c = r.p; while (secB(B, c / U) > first + .06) c -= L; while (secB(B, (c + L) / U) <= first + .06) c += L; const st = six ? r.b / 1.5 : r.b, map = []; let k = 0; do { map.push(+secB(B, (c + k * st) / U).toFixed(4)); k++; } while (map.at(-1) < end || (map.length - 1) % (six ? 3 : r.m)); return { map, time: six ? { beats: 6, beatType: 8 } : { beats: r.m, beatType: 4 } };
}
/** Pone las notas en una rejilla nueva y rehace todo lo que depende de ella. Las posiciones exactas no se pierden. */
export function place(g, { map, time }, sec) {
  const at = s => pos(map, s) * Q, per = time.beats * 4 / time.beatType, D = map.slice(1).map((v, i) => v - map[i]); let o = 0; for (const n of g.notes) { n.x = at(sec(n.x)); n.y = Math.max(n.x + 1, at(sec(n.y))); } const lo = Math.min(...g.notes.map(n => n.x)); while (lo + o < -Q / 6) { o += per * Q; const p = med(D); map = [...Array.from({ length: per }, (_, i) => +(map[0] - (per - i) * p).toFixed(4)), ...map]; } if (o) for (const n of g.notes) { n.x += o; n.y += o; }
  g.map = map; g.time = time; g.bpm = Math.round(60 / med(D)); return settle(g);
}
/** Ajuste rítmico, papeles, acordes y batería de una canción que ya tiene su rejilla. */
export function settle(g) {
  const per = g.time.beats * 4 / g.time.beatType, o = { ...QOPT, ...g.q }; g.q = o;
  const F = g.notes.map(n => n.x / Q - Math.floor(n.x / Q + .08)), cnt = (a, b) => F.filter(f => f > a && f < b).length, all = cnt(.38, .82), third = cnt(.585, .74); g.swing = o.tri === 'auto' && g.time.beatType === 4 && all > 24 && third > cnt(.4, .56) * 1.8 && third > all * .55 && cnt(.27, .4) < third * .3;
  g.notes = quantize(g.notes, { ...o, swing: g.swing, bpm: g.bpm }); if (g.notes.some(n => !n.r)) roles(g.notes); even(g.notes, { ...o, per });
  // La cola de la última nota no abre un compás nuevo para ella sola.
  { const BL = per * Q, x = Math.max(...g.notes.map(n => n.t)), end = (Math.floor(x / BL + 1e-6) + 1) * BL; if (o.len !== 'raw' && g.notes.every(n => n.t + n.d - end < Q)) for (const n of g.notes) if (n.t + n.d > end) n.d = end - n.t; }
  g.bars = Math.max(1, Math.ceil(Math.max(Q, ...g.notes.map(n => n.t + n.d)) / Q / per - 1e-6)); const M = g.map; if (M) { const p = med(M.slice(1).map((v, i) => v - M[i])); while (M.length <= g.bars * per) M.push(+(M.at(-1) + p).toFixed(4)); M.length = g.bars * per + 1; }
  if (!g.key) { const h = new Array(12).fill(0); for (const n of g.notes) h[n.m % 12] += Math.min(n.d, 2 * Q) * n.v; g.key = findKey(h); } g.chords = chords(g.notes, Math.ceil(g.bars * per), g.key, per);
  if (g.hits && M) { const k = g.time.beatType === 8 ? null : groove(g.hits.map(h => ({ k: h.k, x: pos(M, h.s) * Q })).filter(h => h.x >= 0), g.bars, per); g.groove = k?.on && g.br > (k.bb ? .045 : .055) ? k.pat : null; } return g;
}
/** Ordena las lecturas del compás de más a menos creíble. */
export function rank(raw, bt, hits, only) { const R = readings(raw, bt, hits).filter(r => !only || (r.m === only.m && r.b === U && (only.p == null || (((r.p - only.p) % (U * r.m)) + U * r.m) % (U * r.m) === 0))); for (const r of R) r.s = r.f.reduce((a, v, i) => a + v * WT[i], 0); return R.sort((a, b) => b.s - a.s); }
export function analyze(x, N, O, T, S, opt = {}) {
  const raw = deharm(toNotes(N, O, T, opt), opt); if (raw.length < 3) throw new Error('No encontré notas claras en este audio.'); const bt = beats(S, raw), hits = drumHits(S, bt.at).map(h => ({ k: h.k, s: +h.s.toFixed(3) })), R = rank(raw, bt, hits), end = Math.max(...raw.map(n => n.b)) / FPS, first = Math.min(...raw.filter(n => n.v > .3 || raw.length < 12).map(n => n.a)) / FPS;
  if (!R.length) R.push({ b: U, m: 4, p: Math.round(pos(bt.at, first)) * U, bpm: 60 / bt.period, s: 0 }); const alts = [], seen = new Set(); for (const r of R) { const k = r.b + '/' + r.m; if (seen.has(k) || alts.length > 3) continue; seen.add(k); alts.push(gridOf(bt, r, first, end)); }
  // La misma marcha en 6/8, cuando el pulso se divide en tres.
  const r0 = R[0], tern = r0.f ? r0.f[6] : 0; if (tern > .3 && r0.m === 4) alts.splice(2, 0, gridOf(bt, { ...r0, m: 2 }, first, end, true));
  const g = { notes: raw.filter(n => n.b / FPS > first - .05 && n.a / FPS > first - .12).map(n => ({ x: n.a / FPS, y: n.b / FPS, m: n.m, v: +Math.min(1, n.v).toFixed(2) })), hits, br: bright(S), alts, q: { ...QOPT, ...opt.q } }; for (const a of alts) a.bpm = Math.round(60 / med(a.map.slice(1).map((v, i) => v - a.map[i])) / (a.time.beatType === 8 ? 1.5 : 1));
  place(g, opt.keep || alts[0], s => s); for (const n of g.notes) { n.x = Math.round(n.x); n.y = Math.round(n.y); } return g;
}
/** Vuelve a seguir el pulso cerca de un tempo dado; `taps` son los segundos en que la persona marcó, empezando en el 1. */
export function follow(S, raw, hits, { bpm, beats: nb = 4, taps }) {
  const { T } = S, z = strength(S, raw), P0 = 60 * FPS / bpm; let best = [-1e9, P0]; for (let k = .94; k <= 1.06; k += .004) { const P = P0 * k; let s = 0; for (const h of [1, 2, 4]) { const l = Math.round(P * h); let a = 0; for (let t = l; t < T; t++) a += z[t] * z[t - l]; s += a / Math.max(1, T - l); } s *= 1 - Math.abs(k - 1) * 4; if (s > best[0]) best = [s, P]; }
  const bt = track(z, T, best[1]); let p = null; if (taps?.length > 2) { let a = 0, b = 0; for (const s of taps) { const f = pos(bt.at, s) * 2 * Math.PI; a += Math.cos(f); b += Math.sin(f); } const f = Math.atan2(b, a) / (2 * Math.PI); if (Math.abs(f) > .2) { const h = Math.abs(f) > .42 ? .5 : Math.round(f * 6) / 6; bt.at = bt.at.slice(0, -1).map((_, i) => secB(bt.at, i + h)); } p = Math.round(pos(bt.at, taps[0])) * U; }
  const m = nb === 3 ? 3 : 4, r = p != null ? { b: U, m: nb, p } : { ...(rank(raw, bt, hits, { m })[0] || { p: 0 }), b: U, m: nb }; return { bt, r };
}
