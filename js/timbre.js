/* Reconoce qué instrumentos suenan en una grabación (red YAMNet de Google, Apache-2.0). */
const F0 = 125, F1 = 7500, MEL = 64, FR = 96, mel = f => 1127 * Math.log(1 + f / 700);
/** Espectrograma mel logarítmico como el de YAMNet, calculado a la frecuencia de muestreo que venga. */
export function logMel(x, sr) {
  const hop = sr * .01, W = Math.round(sr * .025), n = 2 ** Math.ceil(Math.log2(W)), T = Math.max(0, Math.floor((x.length - W) / hop) + 1), out = new Float32Array(T * MEL), re = new Float64Array(n), im = new Float64Array(n), half = n / 2;
  const win = Float64Array.from({ length: W }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / W)), rev = new Uint32Array(n), co = new Float64Array(half), si = new Float64Array(half); for (let i = 0; i < n; i++) rev[i] = rev[i >> 1] >> 1 | (i & 1 ? half : 0); for (let i = 0; i < half; i++) { co[i] = Math.cos(2 * Math.PI * i / n); si[i] = -Math.sin(2 * Math.PI * i / n); }
  // Triángulos mel. La escala compensa ventana y resolución distintas de las de 16 kHz y 512 puntos.
  const a = mel(F0), st = (mel(F1) - a) / (MEL + 1), k = 400 / W * (sr / n) / 31.25, tri = []; for (let b = 1; b < half; b++) { const p = (mel(b * sr / n) - a) / st, i = Math.floor(p); if (i < 0 || i > MEL) continue; if (i < MEL) tri.push([b, i, (p - i) * k]); if (i > 0) tri.push([b, i - 1, (1 - p + i) * k]); }
  const mag = new Float64Array(half);
  for (let t = 0; t < T; t++) {
    const s = Math.round(t * hop); re.fill(0); im.fill(0); for (let i = 0; i < W; i++) re[rev[i]] = x[s + i] * win[i];
    for (let len = 2; len <= n; len *= 2) { const h = len / 2, d = n / len; for (let i = 0; i < n; i += len) for (let j = 0; j < h; j++) { const c = co[j * d], w = si[j * d], p = i + j, q = p + h, u = re[q] * c - im[q] * w, v = re[q] * w + im[q] * c; re[q] = re[p] - u; im[q] = im[p] - v; re[p] += u; im[p] += v; } }
    for (let b = 0; b < half; b++) mag[b] = Math.hypot(re[b], im[b]); const o = t * MEL; for (const [b, i, w] of tri) out[o + i] += mag[b] * w; for (let i = 0; i < MEL; i++) out[o + i] = Math.log(out[o + i] + .001);
  }
  return { M: out, T };
}
/** Pasa la grabación por la red y devuelve una fila de puntajes por ventana. */
export async function listen(ort, ses, x, sr, on) {
  const { M, T } = logMel(x, sr), P = Math.max(0, Math.floor((T - FR) / 48) + 1), max = 240, step = Math.max(1, P / max), at = []; for (let p = 0; p < P; p += step) at.push(Math.floor(p) * 48); const rows = [];
  for (let i = 0; i < at.length; i += 16) { const L = at.slice(i, i + 16), d = new Float32Array(L.length * FR * MEL); L.forEach((t, j) => d.set(M.subarray(t * MEL, (t + FR) * MEL), j * FR * MEL)); const y = (await ses.run({ x: new ort.Tensor('float32', d, [L.length, 1, FR, MEL]) })).y, c = y.dims[1]; for (let j = 0; j < L.length; j++) rows.push(Float32Array.from(y.data.subarray(j * c, (j + 1) * c))); on?.((i + L.length) / at.length); }
  return rows;
}

/* Posición de cada clase de YAMNet en la salida del modelo, que solo conserva voz, música e instrumentos. */
const IDS = [24, 25, 26, 27, 28, 29, 30, 31, 132, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 187, 188, 189, 190, 191, 192, 193, 194, 203, 204, 205], at = id => IDS.indexOf(id);
/** Instrumento de Atril, clases que lo delatan, y cuánto puntaje hace falta en la mezcla y en la melodía aislada. */
const MAP = [
  ['Trompeta en Si♭', [182], .06, .03], ['Trombón', [183], .06, .2], ['Corno en Fa', [181], .08, .12], ['Saxo alto', [192], .05, .045], ['Clarinete en Si♭', [193], .04, .065], ['Flauta', [191], .03, .045],
  ['Violín', [186], .055, .3], ['Violonchelo', [188], .06, .3], ['Acordeón', [204], .06, .5], ['Voz', [24, 29, 30], .06, .12], ['Coro', [25], .08, 9],
  ['Piano', [148], .05, 9], ['Piano eléctrico', [149], .05, 9], ['Órgano', [150, 151, 152], .07, 9], ['Guitarra', [138, 141, 135], .055, 9], ['Guitarra eléctrica', [136], .05, 9], ['Charango', [144, 146, 142], .1, 9], ['Arpa', [194], .06, 9],
  ['Marimba', [175], .07, 9], ['Glockenspiel', [176], .08, 9], ['Vibráfono', [177], .07, 9], ['Bajo eléctrico', [137], .035, 9], ['Contrabajo', [189], .05, 9], ['Batería', [157, 158, 159, 160, 163], .03, 9],
], BASS = ['Bajo eléctrico', 'Contrabajo'], RHY = ['Piano', 'Piano eléctrico', 'Órgano', 'Guitarra', 'Guitarra eléctrica', 'Charango', 'Arpa', 'Marimba', 'Vibráfono', 'Glockenspiel'];
const mean = (R, ids) => { let s = 0; for (const r of R) { let m = 0; for (const i of ids) m = Math.max(m, r[at(i)]); s += m; } return s / Math.max(1, R.length); };
/** Reúne la escucha de la mezcla (`full`) y la de la melodía aislada (`mel`) en una lista de instrumentos probables. */
export function guess(full, mel, { drums, low } = {}) {
  const S = MAP.map(([n, ids, a, b]) => { const f = mean(full, ids) / a, m = mean(mel, ids) / b; return { n, f, m, s: Math.max(f, m) }; }), by = n => S.find(x => x.n === n);
  // Piano y piano eléctrico se confunden: queda uno solo. Lo mismo con las guitarras.
  const one = (a, b, k) => { const x = by(a), y = by(b); if (y.f > x.f * k) x.s = 0; else y.s = 0; }; one('Piano', 'Piano eléctrico', 1.6); one('Guitarra', 'Guitarra eléctrica', 1.6); if (by('Órgano').f < by('Piano').f) by('Órgano').s = 0;
  if (by('Charango').f > 1 && by('Charango').f < 2.2) by('Charango').s = 0; const strings = mean(full, [184, 185]) / .05 > 1 && mean(full, [179]) > .03;
  // Si un viento solo se nota en la melodía aislada, se queda el más claro: entre ellos se confunden.
  const top = Math.max(...S.map(x => x.m)); for (const x of S) if (x.f < 1 && x.m < top) x.s = 0;
  let L = S.filter(x => x.s >= 1).sort((a, b) => b.s - a.s).slice(0, 6); if (drums && !L.some(x => x.n === 'Batería') && mean(full, [156, 157, 158, 159, 166, 167]) > .008) L.push({ n: 'Batería', s: 1.5 });
  const song = L.filter(x => !BASS.includes(x.n) && !RHY.includes(x.n) && x.n !== 'Batería'), lead = song.sort((a, b) => (b.m + b.f * .3) - (a.m + a.f * .3))[0]?.n || null;
  return { list: L.map(x => ({ n: x.n, sure: x.s >= 2 })), lead, strings, low: !!low };
}
/** Deja en la grabación solo los armónicos de unas notas {a, b en segundos, m}. */
export function isolate(x, sr, L) {
  const n = 2048, h = 512, half = n / 2, y = new Float32Array(x.length), w = Float64Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n)), rev = new Uint32Array(n), co = new Float64Array(half), si = new Float64Array(half); for (let i = 0; i < n; i++) rev[i] = rev[i >> 1] >> 1 | (i & 1 ? half : 0); for (let i = 0; i < half; i++) { co[i] = Math.cos(2 * Math.PI * i / n); si[i] = Math.sin(2 * Math.PI * i / n); }
  const fft = (re, im, g) => { for (let i = 0; i < n; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let l = 2; l <= n; l *= 2) { const q = l / 2, d = n / l; for (let i = 0; i < n; i += l) for (let j = 0; j < q; j++) { const c = co[j * d], s = g * si[j * d], a = i + j, b = a + q, u = re[b] * c - im[b] * s, v = re[b] * s + im[b] * c; re[b] = re[a] - u; im[b] = im[a] - v; re[a] += u; im[a] += v; } } };
  const N = [...L].sort((a, b) => a.a - b.a), re = new Float64Array(n), im = new Float64Array(n), mk = new Float32Array(half + 1); let on = [], p = 0;
  for (let s = 0; s + n <= x.length; s += h) {
    const t = (s + half) / sr; while (p < N.length && N[p].a <= t) on.push(N[p++]); on = on.filter(q => q.b >= t); if (!on.length) continue;
    for (let i = 0; i < n; i++) { re[i] = x[s + i] * w[i]; im[i] = 0; } fft(re, im, -1); mk.fill(0);
    for (const q of on) { const f = 440 * 2 ** ((q.m - 69) / 12); for (let k = 1; k * f < 9000; k++) { const c = k * f * n / sr, d = Math.max(1.6, c * .012); for (let b = Math.max(0, Math.ceil(c - d - 1)); b <= c + d + 1 && b <= half; b++) mk[b] = Math.max(mk[b], Math.min(1, d + 1 - Math.abs(b - c))); } }
    for (let i = 0; i <= half; i++) { re[i] *= mk[i]; im[i] *= mk[i]; if (i && i < half) { re[n - i] *= mk[i]; im[n - i] *= mk[i]; } } fft(re, im, 1); for (let i = 0; i < n; i++) y[s + i] += re[i] * w[i] / n / 1.5;
  } return y;
}
/** Todo el proceso. `g` es la canción ya analizada, con la melodía marcada; se escuchan como mucho dos minutos. */
export async function hear(ort, ses, x, sr, g, secOf, on) {
  const M = g.notes.filter(n => n.r === 'm').map(n => ({ a: secOf(n.x) - .02, b: secOf(n.y) + .05, m: n.m })), max = 120 * sr, s = x.length > max ? Math.floor((x.length - max) * .3) : 0, y = x.subarray(s, s + max), t = s / sr;
  const full = await listen(ort, ses, y, sr, p => on?.(p * .5)), mel = M.length ? await listen(ort, ses, isolate(y, sr, M.map(n => ({ ...n, a: n.a - t, b: n.b - t })).filter(n => n.b > 0)), sr, p => on?.(.5 + p * .5)) : [];
  return guess(full, mel, { drums: !!g.groove, low: g.notes.filter(n => n.r === 'b').length > g.bars });
}
