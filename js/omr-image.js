// Análisis de la página: encuentra pentagramas (aunque estén torcidos o curvados), sistemas y barras.
// Todo son funciones puras sobre {g: Uint8 gris, w, h}.

export function normalize(img) {
  const { g, w, h } = img, r = Math.max(12, Math.round(w / 50)), W = w + 1;
  const I = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + s; } }
  const mean = (x, y) => { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1), c = Math.max(0, y - r), d = Math.min(h, y + r + 1); return (I[d * W + b] - I[c * W + b] - I[d * W + a] + I[c * W + a]) / ((b - a) * (d - c)); };
  // Fondo local: media de los píxeles más claros que la media de su vecindad.
  const st = 8, cw = Math.ceil(w / st), chh = Math.ceil(h / st), bg = new Float32Array(cw * chh);
  for (let cy = 0; cy < chh; cy++) for (let cx = 0; cx < cw; cx++) {
    const X = Math.min(w - 1, cx * st), Y = Math.min(h - 1, cy * st), m = mean(X, Y); let s = 0, n = 0;
    for (let y = Math.max(0, Y - r); y < Math.min(h, Y + r); y += 5) for (let x = Math.max(0, X - r); x < Math.min(w, X + r); x += 5) { const v = g[y * w + x]; if (v >= m) { s += v; n++; } }
    bg[cy * cw + cx] = n ? s / n : 255;
  }
  const out = new Uint8Array(w * h), bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(chh - 1.001, y / st), y0 = Math.max(0, fy | 0), ty = fy - y0, y1 = Math.min(chh - 1, y0 + 1);
    for (let x = 0; x < w; x++) {
      const fx = Math.min(cw - 1.001, x / st), x0 = Math.max(0, fx | 0), tx = fx - x0, x1 = Math.min(cw - 1, x0 + 1);
      const b = (bg[y0 * cw + x0] * (1 - tx) + bg[y0 * cw + x1] * tx) * (1 - ty) + (bg[y1 * cw + x0] * (1 - tx) + bg[y1 * cw + x1] * tx) * ty;
      const v = Math.min(255, g[y * w + x] * 255 / Math.max(40, b));
      out[y * w + x] = v; bin[y * w + x] = v < 165 ? 1 : 0;
    }
  }
  // Líneas finas y borrosas (fotos): píxeles claramente más oscuros que lo que tienen encima y debajo.
  for (const d of [3, 5]) for (let i = d * w; i < w * (h - d); i++) if (!bin[i] && out[i] < 232 && out[i] + 22 <= out[i - d * w] && out[i] + 22 <= out[i + d * w]) bin[i] = 1;
  return { g: out, bin, w, h };
}

/** Grosor y separación de las líneas, por histograma de series verticales. */
export function lineMetrics({ bin, w, h }) {
  const H = new Map(), T = new Float64Array(200), hs = new Float64Array(400); let best = 0, sp = 0;
  for (let x = 2; x < w; x += 3) {
    let y = 0; while (y < h && !bin[y * w + x]) y++;
    while (y < h) {
      let a = y; while (y < h && bin[y * w + x]) y++; const b = y - a;
      a = y; while (y < h && !bin[y * w + x]) y++; const c = y - a;
      if (y < h && b < 60 && c < 200 && b <= c * 0.8 && b + c >= 5) { hs[b + c]++; const k = (b + c) * 1000 + b; H.set(k, (H.get(k) || 0) + 1); }
    }
  }
  for (let i = 5; i < 398; i++) { const v = hs[i - 1] + hs[i] * 1.5 + hs[i + 1]; if (v > best) { best = v; sp = (hs[i - 1] * (i - 1) + hs[i] * i * 1.5 + hs[i + 1] * (i + 1)) / v; } }
  for (const [k, v] of H) if (Math.abs(Math.floor(k / 1000) - sp) < 1.6) T[k % 1000] += v;
  let th = 1; for (let i = 1; i < 60; i++) if (T[i] > T[th]) th = i;
  return { space: sp, thick: th, votes: best };
}

const med = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
/** y de la primera línea en la columna x. */
export const topAt = (s, x) => {
  const f = (x - s.xs / 2) / s.xs - s.i0, n = s.top.length;
  if (f <= 0) return s.top[0] + (n > 6 ? (s.top[0] - s.top[6]) / 6 * Math.min(4, -f) : 0);
  if (f >= n - 1) return s.top[n - 1];
  const i = f | 0; return s.top[i] * (1 - f + i) + s.top[i + 1] * (f - i);
};
const midY = s => s.top[s.top.length >> 1] + 2 * s.space;

/** Detecta pentagramas de tamaño normal y después los reducidos o ampliados que queden sin cubrir. */
export function findStaves(img) {
  const { space, thick, votes } = lineMetrics(img);
  if (!space || votes < img.w / 12) return { staves: [], space: 0, thick: 0 };
  const all = detect(img, space, thick), longest = Math.max(0, ...all.map(s => s.x1 - s.x0));
  for (const f of [0.76, 1.33]) for (const s of detect(img, space * f, thick)) {
    if (s.x1 - s.x0 < longest * 0.5) continue;
    const m = (s.x0 + s.x1) / 2, a = topAt(s, m), b = a + 4 * s.space;
    if (!all.some(o => { const c = topAt(o, m), d = c + 4 * o.space; return m > o.x0 && m < o.x1 && a < d + space * 0.4 && b > c - space * 0.4; })) all.push(s);
  }
  for (let i = all.length - 1; i >= 0; i--) { const s = all[i], m = (s.x0 + s.x1) / 2, a = topAt(s, m); if (all.some(o => { if (o === s || o.x1 - o.x0 <= s.x1 - s.x0 || m < o.x0 || m > o.x1) return false; const c = topAt(o, m); return a < c + 4 * o.space && a + 4 * s.space > c; })) all.splice(i, 1); }
  all.sort((a, b) => midY(a) - midY(b));
  return { staves: all, space, thick };
}
function detect(img, space, thick) {
  const { bin, w, h } = img;
  const maxT = Math.max(thick * 1.7 + 1, Math.min(space * 0.42, thick + 3)), sw = Math.max(6, Math.round(space * 1.1)), N = Math.floor(w / sw), strips = [];
  const thin = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) { let y = 0; while (y < h) { if (!bin[y * w + x]) { y++; continue; } const a = y; while (y < h && bin[y * w + x]) y++; if (y - a <= maxT) for (let k = a; k < y; k++) thin[k * w + x] = 1; } }
  for (let s = 0; s < N; s++) {
    const pr = new Float32Array(h), x0 = s * sw;
    for (let y = 0; y < h; y++) { let n = 0; const o = y * w; for (let x = x0; x < x0 + sw; x++) n += thin[o + x]; pr[y] = n; }
    const c = [], tri = y => pr[y - 1] + pr[y] + pr[y + 1]; // centros de línea
    for (let y = 1; y < h - 1; y++) {
      if (tri(y) < sw * 0.62) continue;
      const a = y; let m = 0, q = 0; while (y < h - 1 && tri(y) >= sw * 0.62) { m += pr[y] * y; q += pr[y]; y++; }
      if (q && y - a < maxT * 2 + 3) c.push([m / q, Math.min(1, q / sw / Math.max(1, thick))]);
    }
    // grupos de 5 líneas equidistantes (se tolera una ausente)
    const g = [];
    for (let i = 0; i < c.length; i++) for (const lead of [0, 1]) {
      const y0 = c[i][0] - lead * space; let hit = 0, off = 0, sum = 0; const ys = [];
      for (let k = 0; k < 5; k++) {
        const e = y0 + k * space + off; let b = -1, bd = space * 0.27;
        for (let j = 0; j < c.length; j++) { const d = Math.abs(c[j][0] - e); if (d < bd) { bd = d; b = j; } }
        if (b >= 0) { hit++; sum += c[b][1]; off += (c[b][0] - e) * 0.6; ys.push([k, c[b][0]]); }
      }
      if (hit < 4) continue;
      let mk = 0, my = 0, a = 0, d = 0; for (const [k, y] of ys) { mk += k; my += y; } mk /= hit; my /= hit;
      for (const [k, y] of ys) { a += (k - mk) * (y - my); d += (k - mk) ** 2; }
      const sl = a / d; if (Math.abs(sl - space) > space * 0.16) continue;
      g.push({ y: my - mk * sl, s: sl, v: hit + sum * 0.2, hit });
    }
    g.sort((a, b) => b.v - a.v); const keep = [];
    for (const a of g) if (!keep.some(b => Math.abs(b.y - a.y) < space * 3.2 && (b.v > a.v + 0.6 || Math.abs(b.y - a.y) < space * 0.5))) keep.push(a);
    strips.push(keep);
  }
  // Enlaza las franjas en pistas
  const tr = [];
  strips.forEach((g, s) => {
    const cand = [];
    for (const t of tr) {
      const l = t.p[t.p.length - 1], gap = s - l.i; if (gap > 14) continue;
      const back = t.p[Math.max(0, t.p.length - 8)], slope = l.i > back.i ? (l.y - back.y) / (l.i - back.i) : 0, py = l.y + Math.max(-0.12 * space, Math.min(0.12 * space, slope)) * gap;
      for (const c of g) { const d = Math.abs(c.y - py); if (d < space * (0.3 + 0.02 * gap)) cand.push([d + gap * 0.3 - t.p.length * 0.002, t, c]); }
    }
    cand.sort((a, b) => a[0] - b[0]); const ut = new Set(), uc = new Set();
    for (const [, t, c] of cand) if (!ut.has(t) && !uc.has(c)) { ut.add(t); uc.add(c); t.p.push({ i: s, ...c }); }
    for (const c of g) if (!uc.has(c)) tr.push({ p: [{ i: s, ...c }] });
  });
  const T = tr.filter(t => t.p.length >= 5).map(t => ({ ...t, n: t.p.reduce((a, b) => a + (b.hit === 5 ? 1 : 0.55), 0), a: t.p[0].i, b: t.p[t.p.length - 1].i }));
  const yAt = (t, i) => { const p = t.p; if (i <= p[0].i) return p[0].y; if (i >= p[p.length - 1].i) return p[p.length - 1].y; let k = 0; while (p[k + 1].i < i) k++; const u = (i - p[k].i) / (p[k + 1].i - p[k].i); return p[k].y * (1 - u) + p[k + 1].y * u; };
  T.sort((a, b) => b.n - a.n); const S = [];
  for (const t of T) {
    let drop = false;
    for (const u of S) {
      const lo = Math.max(t.a, u.a), hi = Math.min(t.b, u.b), m = lo <= hi ? (lo + hi) / 2 : (t.a > u.b ? u.b : u.a), dy = Math.abs(yAt(t, m) - yAt(u, m));
      if (lo <= hi && dy < space * 4.6) { drop = true; break; }
      if (lo > hi && dy < space * 0.7 && Math.min(Math.abs(t.a - u.b), Math.abs(u.a - t.b)) < 25) { u.p = [...u.p, ...t.p].sort((a, b) => a.i - b.i); u.a = Math.min(u.a, t.a); u.b = Math.max(u.b, t.b); u.n += t.n; drop = true; break; }
    }
    if (!drop) S.push(t);
  }
  const maxLen = Math.max(1, ...S.map(t => t.b - t.a));
  const staves = S.filter(t => (t.b - t.a) >= Math.max(7, maxLen * 0.12) && t.n >= (t.b - t.a) * 0.45).map(t => {
    const p = t.p, ys = p.map((q, i) => med(p.slice(Math.max(0, i - 2), i + 3).map(z => z.y))), ss = med(p.map(q => q.s)), top = []; let k = 0;
    for (let i = t.a; i <= t.b; i++) { while (k + 1 < p.length && p[k + 1].i <= i) k++; const n = Math.min(p.length - 1, k + 1), u = n > k ? (i - p[k].i) / (p[n].i - p[k].i) : 0; top.push(ys[k] * (1 - u) + ys[n] * u); }
    const st = { x0: t.a * sw, x1: (t.b + 1) * sw, xs: sw, i0: t.a, top, space: ss };
    // ajusta los extremos a las líneas reales
    const has = x => { if (x < 0 || x >= w) return false; let n = 0; const y0 = topAt(st, x); for (let k = 0; k < 5; k++) { const y = Math.round(y0 + k * ss); for (let d = -2; d <= 2; d++) if (y + d >= 0 && y + d < h && bin[(y + d) * w + x]) { n++; break; } } return n >= 4; };
    let miss = 0, x = st.x0 + sw; for (let q = x; q > 0 && miss < space * 0.8; q--) { if (has(q)) { x = q; miss = 0; } else miss++; } const a = x;
    miss = 0; x = st.x1 - sw; for (let q = x; q < w && miss < space * 0.8; q++) { if (has(q)) { x = q; miss = 0; } else miss++; }
    st.x0 = a; st.x1 = x; return st;
  }).filter(s => s.x1 - s.x0 > space * 9);
  return staves;
}

/** ¿Hay una línea vertical continua que una dos pentagramas? Devuelve las x en las que ocurre. */
export function connections(img, a, b) {
  const { bin, w, h } = img, x0 = Math.max(1, Math.round(Math.min(a.x0, b.x0) - a.space * 1.2)), x1 = Math.min(w - 2, Math.round(Math.max(a.x1, b.x1) + a.space)), hits = []; let run = 0;
  for (let x = x0; x <= x1; x++) {
    const ya = topAt(a, x) + 4 * a.space, yb = topAt(b, x); let n = 0, t = 0, mm = 0;
    // Prueba varias inclinaciones: en una foto las verticales no lo son del todo.
    for (const sl of [0, .012, -.012, .025, -.025, .04, -.04]) { let q = 0, k = 0, mis = 0, big = 0; for (let y = Math.round(ya + 2); y < yb - 2; y++) { k++; const o = y * w + Math.max(1, Math.min(w - 2, Math.round(x + sl * (y - ya)))); if (y >= 0 && y < h && (bin[o] || bin[o - 1] || bin[o + 1])) { q++; mis = 0; } else big = Math.max(big, ++mis); } if (!t || q / k > n / t) { n = q; t = k; mm = big; } if (n > .97 * t) break; }
    if (t > 4 && n / t > 0.93 && mm < a.space * 0.5) { run++; if (run === 1) hits.push(x); if (run > a.space * 1.2) { hits.pop(); run = -1e9; } } else run = 0;
  }
  return hits;
}

/** Agrupa pentagramas en sistemas. */
export function findSystems(img, staves) {
  const sys = []; let cur = null;
  staves.forEach((s, i) => {
    const p = staves[i - 1]; let con = null;
    if (p && Math.min(p.x1, s.x1) - Math.max(p.x0, s.x0) > 0.5 * (s.x1 - s.x0)) con = connections(img, p, s);
    if (con && con.some(x => x < Math.max(p.x0, s.x0) + s.space * 1.6)) { cur.staves.push(i); cur.through.push(con.filter(x => x > Math.max(p.x0, s.x0) + s.space * 3).length); } else sys.push(cur = { staves: [i], through: [] });
  });
  for (const y of sys) y.rows = pairRows(img, staves, y);
  // Si un sistema mostró la llave del piano, los demás del mismo tamaño también la tienen.
  for (const y of sys) { const m = sys.find(z => z.staves.length === y.staves.length && z.rows.length < y.rows.length); if (m) { let k = 0; y.rows = m.rows.map(r => r.map(() => y.staves[k++])); } }
  return sys;
}
/** Reúne en un solo renglón los dos pentagramas de un piano (llave a la izquierda y barras comunes). */
function pairRows(img, staves, y) {
  const rows = [], n = y.staves.length;
  for (let k = 0; k < n; k++) {
    const t = y.through, alone = k + 1 < n && t[k] > 0 && !(t[k - 1] > 0) && !(t[k + 1] > 0);
    if (alone && (n === 2 || hasBrace(img, staves[y.staves[k]], staves[y.staves[k + 1]]))) { rows.push([y.staves[k], y.staves[k + 1]]); k++; } else rows.push([y.staves[k]]);
  }
  return rows;
}
function hasBrace(img, a, b) {
  const { bin, w } = img, u = a.space, x1 = Math.round(Math.min(a.x0, b.x0) - 0.35 * u), x0 = Math.max(0, Math.round(x1 - 3.2 * u)), y0 = topAt(a, a.x0), y1 = topAt(b, b.x0) + 4 * b.space;
  const left = f => { const y = Math.round(y0 + (y1 - y0) * f); for (let x = x0; x <= x1; x++) for (let d = -1; d <= 1; d++) if (bin[(y + d) * w + x]) return x; return null; };
  let ink = 0; for (let i = 1; i < 20; i++) if (left(i / 20) != null) ink++;
  const m = left(0.5), q = left(0.25), r = left(0.75);
  return ink >= 16 && m != null && q != null && r != null && Math.min(q, r) - m > 0.15 * u;
}

export const CW = 1280, CH = 256;
/** Recorta y endereza un renglón (uno o dos pentagramas) en el lienzo de 1280×256 que espera el modelo. */
export function cropStaff(img, staves, idx) {
  const ids = [].concat(idx), { g, w, h } = img, s = staves[ids[0]], z = staves[ids[ids.length - 1]], u = s.space, xm = (s.x0 + s.x1) / 2, over = o => Math.min(o.x1, s.x1) - Math.max(o.x0, s.x0) > 0;
  const pv = staves.filter((o, k) => !ids.includes(k) && midY(o) < midY(s) && over(o)).pop(), nx = staves.find((o, k) => !ids.includes(k) && midY(o) > midY(z) && over(o));
  const a = Math.min(4, pv ? (topAt(s, xm) - topAt(pv, xm) - 4 * pv.space) / u : 99), b = Math.min(4, nx ? (topAt(nx, xm) - topAt(z, xm)) / u - 4 * z.space / u : 99);
  const body = (topAt(z, xm) + 4 * z.space - topAt(s, xm)) / u;
  const X0 = Math.min(s.x0, z.x0) - 2 * u, X1 = Math.max(s.x1, z.x1) + 2 * u, H = (body + a + b) * u, sc = Math.min(CH / H, CW / (X1 - X0)), rh = Math.floor(H * sc), rw = Math.floor((X1 - X0) * sc), oy = (CH - rh) >> 1;
  const out = new Float32Array(CW * CH).fill(255), n = Math.max(1, Math.min(4, Math.round(1 / sc)));
  for (let X = 0; X < rw; X++) {
    const acc = new Float32Array(rh);
    for (let q = 0; q < n; q++) {
      const x = X0 + (X + (q + 0.5) / n) / sc - 0.5, xi = Math.floor(x), fx = x - xi;
      if (xi < 0 || xi + 1 >= w) { for (let Y = 0; Y < rh; Y++) acc[Y] += 255 * n; continue; }
      const t0 = topAt(s, x), k = ids.length > 1 ? (topAt(z, x) + 4 * z.space - t0) / (body * u) : 1;
      for (let Y = 0; Y < rh; Y++) for (let r = 0; r < n; r++) {
        const y = t0 + ((Y + (r + 0.5) / n) / sc - a * u) * k - 0.5, yi = Math.floor(y), fy = y - yi;
        if (yi < 0 || yi + 1 >= h) { acc[Y] += 255; continue; }
        const o = yi * w + xi; acc[Y] += (g[o] * (1 - fx) + g[o + 1] * fx) * (1 - fy) + (g[o + w] * (1 - fx) + g[o + w + 1] * fx) * fy;
      }
    }
    for (let Y = 0; Y < rh; Y++) out[(Y + oy) * CW + X] = acc[Y] / (n * n);
  }
  return { px: out, sc, X0, a, oy, grand: ids.length > 1, top: oy + a * u * sc, unit: u * sc, rw };
}

/** Barras de compás dentro del recorte. */
export function barlines(c) {
  const { px, top, unit: u, rw } = c, y0 = Math.round(top), y1 = Math.round(top + 4 * u), dark = (x, y) => px[y * CW + x] < 150, res = []; let run = [];
  const full = x => { let n = 0; for (let y = y0; y <= y1; y++) if (dark(x, y) || (x > 0 && dark(x - 1, y)) || dark(x + 1, y)) n++; return n / (y1 - y0 + 1) > 0.96; };
  const over = x => { let a = 0, b = 0; for (let y = Math.round(y0 - u); y < y0 - u * 0.3; y++) if (y >= 0 && dark(x, y)) a++; for (let y = Math.round(y1 + u * 0.3); y < y1 + u; y++) if (y < CH && dark(x, y)) b++; return (a > u * 0.35 ? 1 : 0) + (b > u * 0.35 ? 1 : 0); };
  const side = (x, d) => { let n = 0, t = 0; const X = Math.round(x + d * u * 0.55); for (let k = 0; k < 4; k++) for (let y = Math.round(y0 + (k + 0.3) * u); y < y0 + (k + 0.7) * u; y++) { t++; if (X >= 0 && X < CW && dark(X, y)) n++; } return n / t; };
  for (let x = Math.round(u * 1.2); x < rw; x++) {
    if (full(x)) { run.push(x); continue; }
    if (!run.length) continue;
    const a = run[0], b = run[run.length - 1], m = (a + b) / 2; run = [];
    if (b - a < u * 1.1 && side(a, -1) < 0.3 && side(b, 1) < 0.3 && over(Math.round(m)) !== 1) { if (res.length && m - res[res.length - 1] < u * 1.3) res[res.length - 1] = m; else res.push(m); }
  }
  return res;
}

/** Recorte de 48×80 para el lector de cifras. */
export function numberCrop(c, x) {
  const out = new Float32Array(48 * 80), k = c.unit / 8, n = 3;
  for (let Y = 0; Y < 80; Y++) for (let X = 0; X < 48; X++) {
    let s = 0;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const sx = Math.round(x + (X + (a + 0.5) / n - 24) * k - 0.5), sy = Math.round(c.top + (Y + (b + 0.5) / n - 40) * k - 0.5); s += sx < 0 || sy < 0 || sx >= CW || sy >= CH ? 255 : c.px[sy * CW + sx]; }
    out[Y * 48 + X] = s / (n * n) / 255;
  }
  return out;
}
