// Ejecuta el modelo neuronal (codificador + decodificador) sobre un pentagrama recortado.
import { CW, CH, barlines, numberCrop } from './omr-image.js';
import { VOCAB } from './omr-vocab.js';
const { rhythm: R, pitch: P, lift: L, articulation: A, slur: SL, position: PO } = VOCAB;

const argmax = t => { const d = t.data; let b = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[b]) b = i; return b; };
const sure = t => { const d = t.data; let m = -Infinity, s = 0; for (const v of d) m = Math.max(m, v); for (const v of d) s += Math.exp(v - m); return 1 / s; };
const soft = (d, o, n) => { let m = -Infinity, b = 0, s = 0; for (let i = 0; i < n; i++) if (d[o + i] > m) { m = d[o + i]; b = i; } for (let i = 0; i < n; i++) s += Math.exp(d[o + i] - m); return [b, 1 / s]; };
const digits = t => { const n = t.dims[1], k = t.dims[2]; let v = '', p = 1; for (let i = 0; i < n; i++) { const [b, q] = soft(t.data, i * k, k); p *= q; if (b) v += b - 1; else if (v) return [0, 0]; } return [v && v[0] !== '0' ? +v : 0, p]; };
const isBar = t => /^(.*barline|repeat(Start|End|EndStart))$/.test(t.r), timed = t => /^(note|rest)/.test(t.r) && !/G/.test(t.r);

export async function makeReader(ort, files) {
  const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const enc = await ort.InferenceSession.create(files.enc, o), dec = await ort.InferenceSession.create(files.dec, o), num = await ort.InferenceSession.create(files.num, o);
  const I = v => new ort.Tensor('int64', BigInt64Array.of(BigInt(v)), [1, 1]);

  async function read(crop, onStep) {
    const x = new Float32Array(CW * CH); for (let i = 0; i < x.length; i++) x[i] = (crop.px[i] / 255 - 0.7931) / 0.1738;
    const ctx = (await enc.run({ input: new ort.Tensor('float32', x, [1, 1, CH, CW]) })).output, small = new ort.Tensor('float32', ctx.data.slice(0, 512), [1, 1, 512]);
    let cache = Array.from({ length: 32 }, () => new ort.Tensor('float32', new Float32Array(0), [1, 8, 0, 64])), cur = [1, 0, 0, 0, 0]; const out = [];
    for (let s = 0; s < 600; s++) {
      const f = { rhythms: I(cur[0]), pitchs: I(cur[1]), lifts: I(cur[2]), articulations: I(cur[3]), slurs: I(cur[4]), context: s ? small : ctx, cache_len: new ort.Tensor('int64', BigInt64Array.of(BigInt(s)), [1]) };
      cache.forEach((c, i) => f['cache_in' + i] = c);
      const r = await dec.run(f); cache = cache.map((_, i) => r['cache_out' + i]);
      cur = [argmax(r.out_rhythms), argmax(r.out_pitchs), argmax(r.out_lifts), argmax(r.out_articulations), argmax(r.out_slurs)];
      if (R[cur[0]] === 'EOS') break;
      out.push({ r: R[cur[0]], p: P[cur[1]], l: L[cur[2]], a: A[cur[3]], s: SL[cur[4]], o: PO[argmax(r.out_positions)], x: r.attention.data[0], y: r.attention.data[1], c: Math.min(sure(r.out_rhythms), P[cur[1]].length > 1 ? sure(r.out_pitchs) : 1) });
      onStep?.(s);
    }
    crop.bars = barlines(crop); await numbers(crop, out);
    return out;
  }

  const look = async (c, x) => {
    const r = await num.run({ crops: new ort.Tensor('float32', numberCrop(c, x), [1, 1, 80, 48]) }), [d, q] = soft(r.denominator.data, 0, 7), n = digits(r.numerator), k = digits(r.count);
    return { n: n[0], d: [0, 1, 2, 4, 8, 16, 32][d], p: n[1] * q, k: k[0], kp: k[1] };
  };
  /** El modelo principal no lee cifras: aquí se completan el compás (6/8) y los silencios largos (12). */
  async function numbers(c, out) {
    for (const t of out) if (t.r.startsWith('timeSignature/') && t.x === t.x) { const r = await look(c, t.x); if (r.n && [2, 4, 8, 16].includes(r.d) && r.p > 0.6) t.r = `timeSignature${r.n}/${r.d}`; }
    if (c.grand) { c.iv = []; c.nm = 0; return; }
    let ms = [[]];
    for (const t of out) if (isBar(t)) { if (ms[ms.length - 1].some(timed)) ms.push([]); } else ms[ms.length - 1].push(t);
    ms = ms.filter(m => m.some(timed));
    const iv = [], end = c.rw - 2 * c.unit; let p = c.unit * 2;
    for (const b of c.bars) { if (b - p > c.unit * 2) iv.push([p, b]); p = b; } if (end - p > c.unit * 3) iv.push([p, end]);
    c.iv = iv; c.nm = ms.length;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i], tm = m.filter(timed); if (!tm.every(t => t.r.startsWith('rest'))) continue;
      const mr = tm.find(t => /^rest_\d+m$/.test(t.r)) || tm.find(t => /^rest_[012]$/.test(t.r)); if (!mr) continue;
      const box = iv.length === ms.length ? iv[i] : iv.find(([q, z]) => mr.x >= q && mr.x <= z);
      if (!box) { if (/m$/.test(mr.r)) mr.r = 'rest_1m?'; continue; }
      const lead = Math.max(box[0], ...m.filter(t => /^(clef|key|time)/.test(t.r) && t.x > box[0] && t.x < box[1]).map(t => t.x + 1.5 * c.unit)), r = await look(c, (lead + box[1]) / 2);
      if (r.k && r.kp > 0.6) { mr.r = r.k === 1 ? 'rest_0' : `rest_${r.k}M`; for (const t of tm) if (t !== mr) t.r = 'skip'; } else if (/m$/.test(mr.r)) mr.r = 'rest_1m?';
    }
  }
  return { read };
}
