import { guessInstrument } from './instruments.js';
import { writtenFifths, parseClef, Q, uid, INSTR, newMeas, newPart, fullRest, newEv, splitAt, spell, timeLen, fixBar, tempoDir, midiOf, walk, unfold, voiceLen, timeAt } from './model.js';

/* ---------- Lectura ---------- */
export function readMidi(buf) {
  const d = new DataView(buf); let p = 0;
  const str = n => { let s = ''; while (n--) s += String.fromCharCode(d.getUint8(p++)); return s; };
  if (str(4) === 'RIFF') { p = 0; const u = new Uint8Array(buf); for (let i = 0; i < u.length - 4; i++) if (u[i] === 77 && u[i + 1] === 84 && u[i + 2] === 104 && u[i + 3] === 100) { p = i + 4; break; } }
  p -= 4; if (str(4) !== 'MThd') throw new Error('No es un archivo MIDI válido.');
  const hl = d.getUint32(p); p += 4; const fmt = d.getUint16(p), nt = d.getUint16(p + 2); let ppq = d.getUint16(p + 4); p += hl;
  if (ppq & 0x8000) ppq = 480;
  const out = { fmt, tempos: [], times: [], keys: [], tracks: [] }, k = Q / ppq;
  const vl = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 127); } while (b & 128); return v; };
  for (let ti = 0; ti < nt && p < d.byteLength - 8; ti++) {
    const id = str(4), len = d.getUint32(p); p += 4; const end = Math.min(p + len, d.byteLength);
    if (id !== 'MTrk') { p = end; ti--; continue; }
    let t = 0, st = 0; const tr = { name: '', notes: [], prog: {}, vol: {}, lyr: [] }, on = {};
    while (p < end) {
      t += vl(); let b = d.getUint8(p);
      if (b & 128) { st = b; p++; } else b = st;
      if (b === 0xff) {
        const ty = d.getUint8(p++), l = vl(), q = p;
        if (ty === 0x51) out.tempos.push({ t: t * k, us: (d.getUint8(q) << 16) | (d.getUint8(q + 1) << 8) | d.getUint8(q + 2) });
        else if (ty === 0x58) out.times.push({ t: t * k, beats: d.getUint8(q), beatType: 1 << d.getUint8(q + 1) });
        else if (ty === 0x59) out.keys.push({ t: t * k, fifths: d.getInt8(q), minor: d.getUint8(q + 1) });
        else if (ty === 3 || ty === 5) { const s = new TextDecoder().decode(new Uint8Array(buf, q, l)); if (ty === 3) tr.name ||= s.replace(/\0/g, '').trim(); else tr.lyr.push({ t: t * k, s }); }
        p = q + l; st = 0;
      } else if (b === 0xf0 || b === 0xf7) { p += vl(); st = 0; }
      else {
        const c = b & 15, h = b >> 4, a = d.getUint8(p++), v = h === 12 || h === 13 ? 0 : d.getUint8(p++), key = c * 128 + a;
        if (h === 9 && v) (on[key] ||= []).push({ t: t * k, m: a, vel: v, c });
        else if (h === 8 || h === 9) { const n = on[key]?.shift(); if (n) { n.d = Math.max(1, t * k - n.t); tr.notes.push(n); } }
        else if (h === 12) tr.prog[c] ??= a + 1; else if (h === 11 && a === 7) tr.vol[c] ??= v / 127;
      }
    }
    for (const q in on) for (const n of on[q]) { n.d = Math.max(1, t * k - n.t); tr.notes.push(n); }
    p = end; out.tracks.push(tr);
  }
  return out;
}

const PROF = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], PMIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const FIF = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
export function guessKey(hist) {
  let best = [-1, 0]; const m = hist.reduce((a, b) => a + b, 0) / 12;
  for (let r = 0; r < 12; r++) for (const [P, mn] of [[PROF, 0], [PMIN, 1]]) {
    const pm = P.reduce((a, b) => a + b) / 12; let s = 0, x = 0, y = 0;
    for (let i = 0; i < 12; i++) { const a = hist[(i + r) % 12] - m, b = P[i] - pm; s += a * b; x += a * a; y += b * b; }
    const c = s / Math.sqrt(x * y || 1); if (c > best[0]) best = [c, FIF[(r + (mn ? 3 : 0)) % 12]];
  }
  return best[1];
}

/** opts: grid (4 = semicorchea, 8 = fusa, 2 = corchea), triplets, split (piano en dos pentagramas) */
export function midiToScore(mid, opts = {}, name = '') {
  const grid = opts.grid || 4, trip = opts.triplets !== false;
  let groups = [];
  for (const tr of mid.tracks) {
    const by = {}; for (const n of tr.notes) (by[n.c] ||= []).push(n);
    for (const c in by) groups.push({ name: tr.name, ins: tr.ins, low: tr.low, c: +c, prog: tr.prog[c] || mid.tracks.find(x => x.prog[c])?.prog[c] || 1, vol: tr.vol[c], notes: by[c].sort((a, b) => a.t - b.t || a.m - b.m) });
  }
  for (const tr of mid.tracks) if (tr.ins && !tr.notes.length) groups.push({ name: tr.name, ins: tr.ins, low: tr.low, c: tr.ins.perc ? 9 : 0, prog: tr.prog[tr.ins.perc ? 9 : 0] || 1, notes: [] });
  if (mid.tracks.some(t => t.ins)) groups.sort((a, b) => mid.tracks.findIndex(t => t.ins === a.ins && t.name === a.name) - mid.tracks.findIndex(t => t.ins === b.ins && t.name === b.name));
  if (!groups.length) throw new Error('El MIDI no contiene notas.');
  const isKb = g => g.c !== 9 && (g.prog <= 8 || (g.prog >= 17 && g.prog <= 24));
  const avg = g => g.notes.reduce((s, n) => s + n.m, 0) / g.notes.length;
  for (let i = 0; i + 1 < groups.length; i++) { const a = groups[i], b = groups[i + 1]; if (!a.ins && isKb(a) && isKb(b) && a.prog === b.prog && !a.low && avg(a) - avg(b) > 7) { a.low = b.notes; a.name = a.name.replace(/\b(right|rh|derecha|m\.?d\.?|treble|staff|1)\b/gi, '').trim() || 'Piano'; groups.splice(i + 1, 1); } }
  const all = groups.flatMap(g => [...g.notes, ...(g.low || [])]), end = Math.max(...all.map(n => n.t + n.d));
  // Rejilla por pulso: binaria o ternaria, según el error medio de los ataques.
  const nb = Math.ceil(end / Q) + 2, err2 = new Float64Array(nb), err3 = new Float64Array(nb), cnt = new Uint16Array(nb);
  for (const n of all) { const b = Math.floor((n.t + Q / 16) / Q), x = (n.t / Q - b); cnt[b]++; err2[b] += Math.abs(x * grid - Math.round(x * grid)) / grid; err3[b] += Math.abs(x * 3 - Math.round(x * 3)) / 3; }
  const tri = b => trip && cnt[b] && err3[b] + 0.015 * cnt[b] < err2[b] && err2[b] / cnt[b] > 0.02;
  const triple = Array.from({ length: nb }, (_, b) => !!tri(b));
  const qz = t => { let b = Math.floor((t + Q / 16) / Q); const g = triple[b] ? 3 : grid; return Math.round(t * g / Q) * Q / g; };
  const sc = { title: (mid.tracks[0] && !mid.tracks[0].notes.length && mid.tracks[0].name) || name, subtitle: '', composer: '', lyricist: '', copyright: '', parts: [], meas: [], groups: [] };
  const times = [...mid.times].sort((a, b) => a.t - b.t); if (!times.length || times[0].t > Q) times.unshift({ t: 0, beats: 4, beatType: 4 });
  const starts = []; let t = 0, ti = -1;
  const total = Math.max(...all.map(n => qz(n.t) + Math.max(Q / 8, qz(n.t + n.d) - qz(n.t))));
  do {
    const m = newMeas(); while (ti + 1 < times.length && times[ti + 1].t <= t + 2) { ti++; const x = times[ti], pr = times[ti - 1]; if (!pr || pr.beats !== x.beats || pr.beatType !== x.beatType) m.time = { beats: x.beats, beatType: x.beatType }; }
    m.len = timeLen(times[Math.max(0, ti)]); starts.push(t); sc.meas.push(m); t += m.len;
  } while (t < total - 2 && sc.meas.length < 5000);
  sc.meas.at(-1).barR = { style: 'light-heavy' };
  const hist = new Array(12).fill(0); for (const g of groups) if (g.c !== 9) for (const n of [...g.notes, ...(g.low || [])]) hist[n.m % 12] += Math.min(n.d, 2 * Q);
  const ks = mid.keys.filter(k => Math.abs(k.fifths) < 8), key0 = ks.length && !(ks.length === 1 && ks[0].fifths === 0) ? ks : [{ t: 0, fifths: guessKey(hist) }];
  const barOf = x => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; starts[m] <= x + 1 ? lo = m : hi = m - 1; } return lo; };
  groups.forEach((g, gi) => {
    const perc = g.c === 9, ins = INSTR.find(x => x.prog === g.prog && !x.perc && !x.tr) || INSTR.find(x => x.prog === g.prog) || { name: 'Pista ' + (gi + 1), abbr: '' };
    const lo = Math.min(...g.notes.map(n => n.m)), hi = Math.max(...g.notes.map(n => n.m));
    let sets = [g.notes];
    if (g.low) sets = [g.notes, g.low]; else if (isKb(g) && opts.split !== false && lo < 55 && hi > 64) sets = [g.notes.filter(n => n.m >= 60), g.notes.filter(n => n.m < 60)];
    const p = newPart({ name: g.name || (perc ? 'Batería' : ins.name), abbr: '', prog: g.prog, perc, staves: sets.length });
    // Los instrumentos transpositores se escriben en su tono habitual; suenan igual.
    const gi2 = g.ins || (!perc && sets.length === 1 ? guessInstrument(g.name) : null), tr = gi2?.tr || null, wk = f => writtenFifths(f, tr); if (gi2) { p.abbr = gi2.abbr; p.tr = tr ? { ...tr } : null; }
    if (g.vol) p.vol = g.vol;
    p.bars = sc.meas.map(() => ({ key: null, clefs: [], voices: {}, dirs: [], harm: [] }));
    sets.forEach((ns, si) => {
      const st = si + 1, v = si * 4 + 1, mean = ns.length ? ns.reduce((s, n) => s + n.m, 0) / ns.length : 60;
      p.bars[0].clefs.push({ staff: st, t: 0, ...(perc ? { sign: 'percussion', line: 0, oct: 0 } : si && g.ins ? { sign: 'F', line: 4, oct: 0 } : gi2 && !gi2.perc ? parseClef(gi2.clef) : mean < 57 ? { sign: 'F', line: 4, oct: 0 } : { sign: 'G', line: 2, oct: 0 }) });
      const ch = []; for (const n of ns) { const a = qz(n.t); let c = ch.at(-1); if (!c || a > c.t + 1) ch.push(c = { t: a, e: a, ms: [], vel: 0 }); if (!c.ms.includes(n.m)) c.ms.push(n.m); c.e = Math.max(c.e, n.t + n.d); c.vel = Math.max(c.vel, n.vel); for (const k of ['art', 'sl', 'gr', 'arp']) if (n[k]) c[k] = n[k]; }
      const seg = sc.meas.map(() => []), E2 = starts.at(-1) + sc.meas.at(-1).len;
      ch.forEach((c, i) => {
        const nx = ch[i + 1]?.t ?? Infinity; let e = Math.max(c.t + Q / (triple[Math.floor(c.t / Q + 0.01)] ? 3 : grid), qz(c.e)); if (e > nx) e = nx;
        const gap = nx - e; if (gap > 0 && gap <= Math.min(Q / 2, (e - c.t) * 1.01)) e = nx; if (perc) e = Math.min(nx, c.t + Q);
        c.e = Math.min(e, E2); // nada puede durar más que la obra
      });
      // Reparte en compases y, dentro de cada uno, en figuras.
      const put = (a, b, ms, c) => {
        let first = true, ev0 = null;
        while (a < b - 1) {
          const mi = barOf(a), end = Math.min(b, starts[mi] + sc.meas[mi].len), x = a - starts[mi]; let stop = end;
          const bt = Math.floor(a / Q + 0.001);
          if (triple[bt]) stop = Math.min(end, (bt + 1) * Q); else for (let q = bt + 1; q * Q < end - 1; q++) if (triple[q] && (a > q * Q || ms ? end - q * Q < Q - 1 || true : true)) { stop = q * Q; break; }
          const full3 = triple[bt] && stop - a >= Q - 2;
          const parts = triple[bt] && !full3 ? [{ type: Math.abs(stop - a - Q / 3) < 3 ? 'eighth' : 'quarter', dots: 0, d: stop - a, tup: { a: 3, n: 2 } }] : ms && Math.abs(stop - a - 1.5 * Q) < 2 && x % Q < 2 ? [{ type: 'quarter', dots: 1, d: 1.5 * Q }] : splitAt(x, stop - a, times[0] && timeAt(sc, mi));
          for (const f of parts) { const ev = newEv(f.type, f.dots, ms ? ms.map(m => mk(m, mi, !first)) : null, st, f.tup || null); ev.d = Math.round(f.d); seg[mi].push(ev); if (ms && !first) { const pv = put.last; pv.notes.forEach(n => n.ts = true); } if (ms) { put.last = ev; if (first && c) { ev0 = ev; if (c.art) ev.art = [...c.art]; if (c.arp) ev.arp = true; if (c.gr) seg[mi].splice(seg[mi].length - 1, 0, { ...newEv('eighth', 0, [mk(c.gr, mi)], st), d: 0, grace: 'slash' }); } } first = false; }
          a = stop;
        }
        if (c?.sl) for (const k of c.sl) { const e = k === 'stop' ? put.last : ev0; (e.slur ||= []).push({ k, n: '1' }); }
      };
      const keyAt = mi => { let k = key0[0].fifths; for (const x of key0) if (x.t <= starts[mi] + 2) k = x.fifths; return wk(k); };
      const mk = (m, mi, tie) => { const s = perc ? drumPos(m) : spell(m - (tr?.c || 0), keyAt(mi)); return { id: uid(), s: s.s, o: s.o, a: s.a || 0, ...(tie ? { te: true } : {}), ...(perc ? { un: true, midi: m, ...(s.head ? { head: s.head } : {}) } : {}) }; };
      let pos = 0; for (const c of ch) { if (c.t > pos + 1) put(pos, c.t, null); put(c.t, c.e, c.ms.sort((a, b) => a - b), c); pos = c.e; }
      if (pos < E2 - 1) put(pos, E2, null);
      seg.forEach((evs, mi) => { p.bars[mi].voices[v] = evs.length && evs.some(e => !e.rest) ? groupTup(evs) : [fullRest(sc.meas[mi].len, st)]; });
    });
    for (const k of key0) { const mi = barOf(k.t); if (!perc) p.bars[mi].key = { fifths: wk(k.fifths) }; }
    if (!p.bars[0].key) p.bars[0].key = { fifths: 0 };
    sc.parts.push(p);
  });
  let lastB = 0; const tp = mid.tempos.length ? mid.tempos : [{ t: 0, us: 6e5 }];
  tp.forEach((x, i) => { const bpm = Math.round(6e7 / x.us), mi = barOf(x.t); if (Math.abs(bpm - lastB) < (i ? 4 : 0.1)) return; lastB = bpm; const dd = { ...tempoDir(bpm), t: Math.min(sc.meas[mi].len - 1, Math.max(0, Math.round(x.t - starts[mi]))) }; if (i > 0 && tp.length > 12) { dd.k = 'sound'; dd.v = { tempo: bpm }; } sc.parts[0].bars[mi].dirs.push(dd); });
  sc.parts.forEach(p => p.bars.forEach((_, mi) => fixBar(sc, p, mi)));
  return sc;
}
/** Marca inicio y final de cada grupo irregular consecutivo. */
export function groupTup(evs) {
  let acc = 0, st = null;
  for (const e of evs) {
    if (!e.tup) { if (st) st = null; acc = 0; continue; }
    if (e.grace) continue;
    delete e.tup.s; delete e.tup.e;
    if (!st) { st = e; e.tup.s = 1; acc = 0; e.tup._u = 1; }
    acc += e.d; const unit = Q * (e.tup.n / e.tup.a) * e.tup.a; // cierra al completar un múltiplo de corchea×n
    const span = Math.round(acc / (Q / 2)) * (Q / 2);
    if (Math.abs(acc - span) < 4 && span >= Q / 2 && (span % Q === 0 || smallAll(evs, st, e))) { e.tup.e = 1; st = null; acc = 0; }
  }
  for (const e of evs) if (e.tup) delete e.tup._u;
  return evs;
}
const smallAll = (evs, a, b) => { let on = false; for (const e of evs) { if (e === a) on = true; if (on && !['16th', '32nd', '64th'].includes(e.type)) return false; if (e === b) return true; } return true; };

const DR = { 35: ['F', 4], 36: ['F', 4], 37: ['C', 5, 'x'], 38: ['C', 5], 40: ['C', 5], 39: ['C', 5, 'x'], 41: ['A', 4], 43: ['A', 4], 45: ['B', 4], 47: ['D', 5], 48: ['E', 5], 50: ['E', 5], 42: ['G', 5, 'x'], 44: ['D', 4, 'x'], 46: ['G', 5, 'circle-x'], 49: ['A', 5, 'x'], 57: ['A', 5, 'x'], 51: ['F', 5, 'x'], 59: ['F', 5, 'x'], 53: ['F', 5, 'diamond'], 56: ['E', 5, 'triangle'], 54: ['B', 5, 'x'], 60: ['D', 5, 'triangle'], 61: ['B', 4, 'triangle'], 62: ['C', 5, 'diamond'], 63: ['C', 5, 'triangle'], 64: ['A', 4, 'diamond'], 69: ['G', 5, 'diamond'], 70: ['A', 5, 'diamond'], 75: ['D', 5, 'x'], 81: ['B', 5, 'triangle'] };
export const drumPos = m => { const d = DR[m] || ['B', 4]; return { s: d[0], o: d[1], head: d[2] }; };
export const drumMidi = n => { if (n.midi != null) return n.midi; for (const k in DR) if (DR[k][0] === n.s && DR[k][1] === n.o && !!DR[k][2] === !!(n.head && n.head !== 'normal')) return +k; for (const k in DR) if (DR[k][0] === n.s && DR[k][1] === n.o) return +k; return 38; };

/* ---------- Escritura ---------- */
export function writeMidi(sc, timeline) {
  const PPQ = 480, k = PPQ / Q, tracks = [];
  const vl = n => { const o = [n & 127]; while (n >>= 7) o.unshift((n & 127) | 128); return o; };
  const track = evs => { evs.sort((a, b) => a[0] - b[0] || a[2] - b[2]); const o = []; let t = 0; for (const [at, b] of evs) { const x = Math.max(t, Math.round(at * k)); o.push(...vl(x - t), ...b); t = x; } o.push(0, 255, 47, 0); return o; };
  const text = (ty, s) => { const b = [...new TextEncoder().encode(s)]; return [255, ty, ...vl(b.length), ...b]; };
  const meta = [[0, text(3, sc.title || 'Atril'), 0]];
  for (const x of timeline.tempos) { const us = Math.round(6e7 / x.bpm); meta.push([x.t, [255, 81, 3, us >> 16 & 255, us >> 8 & 255, us & 255], 0]); }
  let lt = ''; for (const b of timeline.bars) { const x = timeAt(sc, b.mi), s = x.beats + '/' + x.beatType; if (s !== lt) { lt = s; meta.push([b.t, [255, 88, 4, x.beats, Math.log2(x.beatType), 24, 8], 0]); } }
  tracks.push(track(meta));
  sc.parts.forEach((p, i) => {
    const c = p.perc ? 9 : (i % 15) + (i % 15 >= 9 ? 1 : 0), e = [[0, text(3, p.name), 0], [0, [192 | c, p.prog - 1], 0], [0, [176 | c, 7, Math.round(p.vol * 127)], 0], [0, [176 | c, 10, Math.round(64 + p.pan * 63)], 0]];
    for (const n of timeline.notes) if (n.pi === i) e.push([n.t, [144 | c, n.m, Math.max(1, Math.min(127, Math.round(n.vel * 127)))], 2], [n.t + n.d * 0.98, [128 | c, n.m, 0], 1]);
    tracks.push(track(e));
  });
  const be = (n, w) => Array.from({ length: w }, (_, i) => n >> (8 * (w - 1 - i)) & 255), out = [77, 84, 104, 100, ...be(6, 4), ...be(1, 2), ...be(tracks.length, 2), ...be(PPQ, 2)];
  const chunks = [new Uint8Array(out)]; for (const t of tracks) chunks.push(new Uint8Array([77, 84, 114, 107, ...be(t.length, 4)]), Uint8Array.from(t));
  return new Blob(chunks, { type: 'audio/midi' });
}
