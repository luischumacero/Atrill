// De los símbolos leídos por el modelo a una partitura editable.
import { Q, uid, newMeas, newPart, fullRest, newEv, splitAt, splitDur, timeLen, fixBar, voiceLen, walk, parseClef, midiOf, INSTR, keyAt } from './model.js';
import { groupTup } from './midi.js';

const W = 4 * Q, VN = { upper: 1, upper2: 2, lower: 5, lower2: 6, '.': 1 };
const ALT = { '#': 1, '##': 2, b: -1, bb: -2, N: 0 };
const ARTM = { accent: 'accent', accentStrong: 'strong-accent', staccato: 'staccato', staccatissimo: 'staccatissimo', tenuto: 'tenuto', breathMark: 'breath-mark', trill: 'trill-mark', turn: 'turn', mordent: 'mordent' };
const isBar = r => /^(.*barline|repeat(Start|End|EndStart))$/.test(r);
const BASE = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd', 64: '64th', 128: '128th' };

function kern(r) {
  const m = /^(?:note|rest)_(\d+)(G?)(\.*)/.exec(r); let k = +m[1]; const dots = m[3].length;
  if (k === 0) return { type: 'whole', dots: 0, tup: null, full: true };
  let p = 1; while (p * 2 <= k) p *= 2;
  const g = (a, b) => b ? g(b, a % b) : a, q = g(k, p);
  return { type: BASE[Math.min(128, p)], dots, tup: k === p ? null : { a: k / q, n: p / q }, grace: !!m[2] };
}

/** Convierte los símbolos de un renglón en una lista de compases. */
export function rowToMeasures(tokens) {
  const groups = []; let join = false;
  for (const t of tokens) { if (t.r === 'skip') continue; if (t.r === 'chord') { join = true; continue; } if (join && groups.length) groups[groups.length - 1].push(t); else groups.push([t]); join = false; }
  const out = [], fresh = () => ({ ev: {}, clefs: [], key: null, time: null, dirs: [], barL: null, barR: null, multi: 0, x0: null, x1: null, low: 1, cur: {}, on: -1, ends: [], n: 0 });
  let m = fresh(), oct = { 1: 0, 2: 0 }, shift = { 1: 0, 2: 0 }, volta = 0, lastVolta = -9, bx = null;
  const st = t => t.o?.startsWith('lower') ? 2 : 1;
  const now = () => { const e = m.ends.filter(x => x > m.on + 1); return e.length ? Math.min(...e) : Math.max(0, m.on); };
  const close = x => { m.x0 = bx; m.x1 = x ?? null; bx = x ?? bx; out.push(m); m = fresh(); };
  for (const g of groups) {
    const r = g[0].r;
    if (/^(note|rest)/.test(r)) {
      if (/M$/.test(r) || /m\?$/.test(r) || /^rest_\d+m$/.test(r)) { m.multi = /M$/.test(r) ? +r.slice(5, -1) : 1; m.n++; if (!/M$/.test(r)) m.low = Math.min(m.low, 0.2); continue; }
      const onset = Math.max(0, now()), by = {}; let adv = false;
      for (const t of g) if (/^(note|rest)/.test(t.r) && !/m\??$|M$/.test(t.r)) (by[VN[t.o] || 1] ||= []).push(t);
      for (const vs of Object.keys(by).map(Number).sort((a, b) => a - b)) {
        const lay = new Map(); for (const t of by[vs]) { const k = t.r.replace(/^(note|rest)_/, ''); const kk = (t.r[0] === 'n' ? 'n' : 'r') + k; (lay.get(kk) || lay.set(kk, []).get(kk)).push(t); }
        let v = vs, list = [...lay.values()].sort((a, b) => (/G/.test(b[0].r) ? 1 : 0) - (/G/.test(a[0].r) ? 1 : 0));
        if (list.some(l => l[0].r[0] === 'n')) list = list.filter(l => l[0].r[0] === 'n');
        for (const l of list) {
          const k = kern(l[0].r), staff = st(l[0]), note = l[0].r[0] === 'n';
          const ev = newEv(k.type, k.dots, note ? [] : null, staff, k.tup); m.n++;
          if (k.full && !note) ev.full = true;
          for (const t of l) {
            m.low = Math.min(m.low, t.c);
            if (note && /^[A-G]\d$/.test(t.p)) { const n = { id: uid(), s: t.p[0], o: +t.p[1] + oct[staff] + shift[staff], a: ALT[t.l] || 0, c: t.c }; if (!ev.notes.some(q => q.s === n.s && q.o === n.o)) ev.notes.push(n); }
            for (const a of (t.a || '').startsWith('dynamic') ? [] : (t.a || '').split('_')) { if (ARTM[a]) { if (!(ev.art ||= []).includes(ARTM[a])) ev.art.push(ARTM[a]); } else if (a === 'fermata') ev.ferm = 'upright'; else if (a === 'arpeggiate') ev.arp = true; else if (a === 'tremolo') ev.trem = { n: 3, k: 'single' }; }
            if (/slurStop/.test(t.s)) ev._stop = true; if (/slurStart/.test(t.s)) ev._start = true;
          }
          if (note && !ev.notes.length) { ev.rest = true; }
          const L = m.ev[v] ||= [];
          if (k.grace) { ev.grace = 'slash'; ev.d = 0; ev.tup = null; L.push(ev); continue; }
          let c = m.cur[v] || 0;
          if (c > onset + 2) { let q = v + 1; const lim = Math.ceil(v / 4) * 4; while (q <= lim && (m.cur[q] || 0) > onset + 2) q++; if (q <= lim) { const LL = m.ev[q] ||= []; fill(LL, m.cur[q] || 0, onset, staff); LL.push(ev); m.cur[q] = onset + ev.d; m.ends.push(onset + ev.d); adv = true; continue; } }
          if (c < onset - 2) { fill(L, c, onset, staff, v % 4 === 1); c = onset; }
          L.push(ev); m.cur[v] = c + ev.d; m.ends.push(c + ev.d); adv = true;
        }
      }
      if (adv) m.on = onset;
    } else if (/^clef/.test(r)) for (const t of g) {
      if (!/^clef/.test(t.r)) continue; const q = /^clef_([GFCTAB]+)(\d)(?:_8(v[ab]))?/.exec(t.r), o = q[3] === 'va' ? 1 : q[3] === 'vb' ? -1 : 0, s = st(t);
      if (q[1].length > 1) continue; oct[s] = o; m.clefs.push({ staff: s, t: m.n ? Math.max(0, now()) : 0, sign: q[1], line: +q[2], oct: o });
    } else if (/^keySig/.test(r)) m.key = { fifths: +r.split('_')[1] };
    else if (/^timeSig/.test(r)) { const q = /^timeSignature(\d*)\/(\d+)/.exec(r); m.time = { beats: +q[1] || 0, beatType: +q[2] }; }
    else if (/^dynamic/.test(r)) for (const t of g) { const v = t.r.split('_')[1]; if (v && v !== 'empty') m.dirs.push({ id: uid('d'), t: Math.max(0, now()), staff: st(t), place: 'below', k: 'dyn', v }); }
    else if (/^octaveShift/.test(r)) for (const t of g) { const s = st(t), on = /va$/.test(t.r) ? 1 : /vb$/.test(t.r) ? -1 : 0; if (shift[s] && !on) m.dirs.push({ id: uid('d'), t: Math.max(0, now()), staff: s, k: 'oct', v: 'stop', x: '8' }); if (on) m.dirs.push({ id: uid('d'), t: Math.max(0, now()), staff: s, place: on > 0 ? 'above' : 'below', k: 'oct', v: on > 0 ? 'down' : 'up', x: '8' }); shift[s] = on; }
    else if (isBar(r)) {
      const end = r === 'repeatEnd' || r === 'repeatEndStart', x = g[0].x;
      const right = end ? { repeat: 'backward' } : r === 'doublebarline' ? { style: 'light-light' } : r === 'bolddoublebarline' ? { style: 'light-heavy' } : null;
      const tgt = m.n ? m : out[out.length - 1];
      if (right && tgt) tgt.barR = { ...(tgt.barR || {}), ...right };
      if (m.n) close(x);
      if (r === 'repeatStart' || r === 'repeatEndStart') m.barL = { ...(m.barL || {}), repeat: 'forward' };
    } else if (r === 'voltaStart') { const i = out.length; volta = lastVolta === i - 1 ? volta + 1 : 1; m.barL = { ...(m.barL || {}), ending: { type: 'start', n: String(volta) } }; }
    else if (/^volta/.test(r)) { const q = m.n ? m : out[out.length - 1]; lastVolta = m.n ? out.length : out.length - 1; if (q) q.barR = { ...(q.barR || {}), ending: { type: r === 'voltaStop' ? 'stop' : 'discontinue', n: String(volta || 1) } }; }
  }
  if (m.n) close(null);
  for (const q of out) q.len = Math.max(0, ...Object.values(q.ev).map(voiceLen));
  // Ligadura de unión si las alturas coinciden; si no, de expresión.
  for (const v of [1, 2, 3, 5, 6, 7]) {
    const seq = out.flatMap(q => q.ev[v] || []); const open = []; let num = 0;
    seq.forEach((e, i) => {
      if (e._stop && open.length) { const s = open.pop(); if (s !== e) { const pv = seq[i - 1], same = pv === s && s.notes.length && e.notes.length && s.notes.some(n => e.notes.some(k => midiOf(k) === midiOf(n))); if (same) for (const n of s.notes) { const k = e.notes.find(k => midiOf(k) === midiOf(n)); if (k) { n.ts = true; k.te = true; } } else { const n = String(num++ % 6 + 1); (s.slur ||= []).push({ k: 'start', n }); (e.slur ||= []).push({ k: 'stop', n }); } } }
      if (e._start) open.push(e); delete e._start; delete e._stop;
    });
  }
  return out;
}
function fill(L, a, b, staff, show) { for (const p of splitAt(a, b - a, null)) L.push({ ...newEv(p.type, p.dots, null, staff), hide: !show }); }

/** Tresillos sin cifra: si sobra tiempo y encaja reduciendo grupos de tres, se aplica. */
function hiddenTriplets(evs, len) {
  const ex = voiceLen(evs) - len; if (ex < 10) return false;
  const gs = []; let i = 0; while (i + 2 < evs.length) { const a = evs.slice(i, i + 3); if (a.every(e => !e.tup && !e.grace && !e.dots && e.type === a[0].type && ['eighth', '16th', '32nd'].includes(e.type)) && a.some(e => !e.rest)) { gs.push(a); i += 3; } else i++; }
  const save = gs.map(g => g[0].d); const need = []; let s = 0; for (let k = 0; k < gs.length; k++) { if (s >= ex - 5) break; need.push(gs[k]); s += save[k]; }
  if (Math.abs(s - ex) > 5) return false;
  for (const g of need) for (const e of g) { e.tup = { a: 3, n: 2 }; e.d = Math.round(e.d * 2 / 3); } return true;
}

const mode = a => { const c = new Map(); let b = a[0], n = 0; for (const x of a) { const k = (c.get(x) || 0) + 1; c.set(x, k); if (k > n) { n = k; b = x; } } return b; };

/**
 * pages: [{ systems: [{ rows: [{ grand, tokens, name }], box }] }]
 * mode: 'part' (cada renglón continúa al anterior) o 'score' (renglones simultáneos)
 */
export function buildScore(pages, opts) {
  const sys = [];
  pages.forEach((pg, pi) => pg.systems.forEach((s, si) => { const rows = s.rows.map(r => ({ ...r, ms: rowToMeasures(r.tokens) })).filter(r => r.ms.length); if (!rows.length) return; if (opts.mode === 'part' && rows.length > 1) rows.forEach(r => sys.push({ rows: [r], box: r.box || s.box, page: pi, first: !si })); else sys.push({ rows, box: s.box, page: pi, first: !si }); }));
  if (!sys.length) throw new Error('No se pudo leer ninguna nota en las páginas.');
  // Reparte los renglones entre las partes de la partitura completa
  const big = sys.reduce((a, b) => b.rows.length > a.rows.length ? b : a), np = big.rows.length, sigOf = r => (r.grand ? 'P' : '') + (r.ms[0]?.clefs[0] ? r.ms[0].clefs[0].sign + r.ms[0].clefs[0].line : '?'), ref = big.rows.map(sigOf);
  for (const s of sys) s.map = align(s.rows.map(sigOf), ref);
  const sc = { title: opts.title || '', subtitle: '', composer: opts.composer || '', lyricist: '', copyright: '', parts: [], meas: [], groups: [], src: {}, warn: {} };
  const grand = i => sys.some(s => s.map.some((p, k) => p === i && s.rows[k].grand));
  for (let i = 0; i < np; i++) { const nm = opts.names?.[i], ins = nm?.ins || (grand(i) ? INSTR.find(x => x.name === 'Piano') : { name: '', prog: ref[i].startsWith('F') ? 43 : 74 }); sc.parts.push(newPart({ ...ins, name: nm?.name || ins.name || (np > 1 ? 'Parte ' + (i + 1) : 'Instrumento'), abbr: nm?.ins?.abbr || '', tr: nm?.ins?.tr || null, staves: grand(i) ? 2 : 1, perc: false }, { bars: [] })); }

  // Compás: usa las cifras leídas o, si faltan, la duración más frecuente
  let time = null; const st = sc.parts.map(() => ({ clef: {}, key: null }));
  const lensFrom = (a) => { const l = []; for (let k = a; k < sys.length && l.length < 40; k++) for (const r of sys[k].rows) for (const m of r.ms) if (!m.multi && m.len) l.push(m.len); return l; };
  sys.forEach((s, si) => {
    const cnt = r => r.ms.length, n = mode(s.rows.flatMap(r => r.bars && r.bars === cnt(r) ? [cnt(r), cnt(r)] : [cnt(r)])), hidden = [];
    for (let j = 0; j < n; j++) {
      const rows = s.rows.map(r => r.ms[j]), M = newMeas(), tm = rows.map(m => m?.time).filter(Boolean); let warn = '';
      if (tm.length) { let t = tm.find(t => t.beats) || tm[0]; t = { ...t }; if (!t.beats) { const l = mode(lensFrom(si)); t.beats = Math.max(1, Math.round((l || W) / (W / t.beatType))); if (![1, 2, 3, 4, 5, 6, 7, 9, 12].includes(t.beats)) t.beats = t.beatType === 8 ? 6 : 4; } if (!time || t.beats !== time.beats || t.beatType !== time.beatType) { M.time = t; time = t; } }
      if (!time) { const l = mode(lensFrom(si)) || W; time = { beats: Math.max(1, Math.round(l / Q)), beatType: 4 }; if (Math.abs(l % Q) > 5) time = { beats: Math.round(l / (Q / 2)), beatType: 8 }; M.time = { ...time }; warn = 'No se vio la indicación de compás; se dedujo de las figuras.'; }
      const nom = timeLen(time), first = !sc.meas.length, act = rows.filter(m => m && !m.multi && !Object.values(m.ev).every(v => v.every(e => e.rest && e.full))); M.len = nom;
      for (const m of act) for (const v in m.ev) if (Math.abs(voiceLen(m.ev[v]) - nom) > 5) hiddenTriplets(m.ev[v], nom);
      for (const m of act) m.len = Math.max(0, ...Object.values(m.ev).map(voiceLen));
      const lens = act.map(m => m.len), L = lens.length ? mode(lens) : nom, bl = rows.map(m => m?.barL).filter(Boolean), br = rows.map(m => m?.barR).filter(Boolean), rep = br.some(b => b.repeat) || bl.some(b => b.repeat) || sc.meas.at(-1)?.barR?.repeat || br.some(b => b.style === 'light-heavy');
      if (lens.length && L < nom - 5 && lens.every(x => Math.abs(x - L) < 5 || x < L) && (first || rep)) { M.len = L; M.implicit = true; }
      else if (lens.some(x => Math.abs(x - nom) > 5)) warn = lens.some(x => x > nom + 5) ? 'Sobran tiempos en este compás.' : 'Faltan tiempos en este compás.';
      const pick = (a, f) => { const x = a.map(f).filter(Boolean); return x.length * 2 >= rows.filter(Boolean).length || x.length > 1 ? x[0] : null; };
      const mk = (a) => { const o = {}; for (const f of ['repeat', 'style', 'ending']) { const x = f === 'ending' ? a.map(b => b.ending).find(Boolean) : pick(a, b => b[f]); if (x) o[f] = x; } return Object.keys(o).length ? o : null; };
      M.barL = mk(bl); M.barR = mk(br); if (j === 0 && si && opts.breaks) { M.sys = true; if (s.first && s.page) M.page = true; }
      const multi = Math.max(0, ...rows.map(m => m?.multi || 0)), low = Math.min(1, ...rows.map(m => m ? m.low : 0.3)); if (!warn && low < 0.45) warn = low === 0.2 ? 'Silencio de varios compases sin cifra legible.' : 'Lectura dudosa.';
      if (rows.some((m, k) => !m || cnt(s.rows[k]) !== n)) warn = 'Los renglones no tienen el mismo número de compases.';
      sc.meas.push(M);
      const box = s.box && { page: s.page, ...s.box }; if (box) { const r = s.rows.find(r => r.ms[j]?.x1 != null && r.pageX) || s.rows.find(r => r.pageX); if (r) { const a = r.ms[j]?.x0, b = r.ms[j]?.x1; if (a != null) box.mx0 = r.pageX(a); if (b != null) box.mx1 = r.pageX(b); if (box.mx1 <= box.mx0) { delete box.mx0; delete box.mx1; } } sc.src[M.id] = box; }
      if (warn) sc.warn[M.id] = warn;
      sc.parts.forEach((p, pi) => {
        const ri = s.map.indexOf(pi), m = ri >= 0 ? rows[ri] : null, b = { key: null, clefs: [], voices: {}, dirs: m ? m.dirs : [], harm: [] };
        if (m) {
          for (const c of m.clefs) { if (c.staff > p.staves) continue; const k = c.sign + c.line + c.oct; if (st[pi].clef[c.staff] !== k) { st[pi].clef[c.staff] = k; b.clefs.push(c); } }
          if (m.key && st[pi].key !== m.key.fifths) { st[pi].key = m.key.fifths; b.key = m.key; }
          if (!m.multi) for (const v in m.ev) { const evs = trim(m.ev[v], M.len); if (evs.length) b.voices[v] = groupTup(evs); }
        }
        if (first && !b.key) b.key = { fifths: st[pi].key || 0 };
        p.bars.push(b); fixBar(sc, p, sc.meas.length - 1);
      });
      for (let q = 1; q < multi; q++) { const X = newMeas(); X.len = nom; if (q === multi - 1 && M.barR) { X.barR = M.barR; M.barR = null; } sc.meas.push(X); if (sc.src[M.id]) sc.src[X.id] = sc.src[M.id]; sc.parts.forEach(p => { p.bars.push({ key: null, clefs: [], voices: {}, dirs: [], harm: [] }); fixBar(sc, p, sc.meas.length - 1); }); }
    }
  });
  let on = null; for (const m of sc.meas) { if (m.barL?.ending) on = m.barL.ending.n; if (m.barR?.ending) { if (!on) delete m.barR.ending; else m.barR.ending.n = on; on = null; } }
  if (!sc.meas.at(-1).barR) sc.meas.at(-1).barR = { style: 'light-heavy' };
  sc.parts.forEach(p => p.bars.forEach(b => Object.values(b.voices).flat().forEach(e => e.notes.forEach(n => delete n.c))));
  return sc;
}
function trim(evs, len) { const o = []; let t = 0; for (const e of evs) { if (e.grace) { o.push(e); continue; } if (t >= len - 2) break; if (t + e.d > len + 5) { for (const p of splitAt(t, len - t, null)) { o.push({ ...e, id: uid('e'), notes: e.notes.map(n => ({ ...n, id: uid() })), type: p.type, dots: p.dots, tup: null, d: p.d }); break; } break; } o.push(e); t += e.d; } return o; }
function align(a, ref) {
  if (a.length === ref.length) return a.map((_, i) => i);
  const n = a.length, m = ref.length, D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(1e9)); for (let j = 0; j <= m; j++) D[0][j] = 0;
  for (let i = 1; i <= n; i++) for (let j = i; j <= m; j++) D[i][j] = Math.min(D[i][j - 1], D[i - 1][j - 1] + (a[i - 1] === ref[j - 1] ? 0 : a[i - 1][0] === 'P' || ref[j - 1][0] === 'P' ? 3 : 1));
  const o = []; let i = n, j = m; while (i > 0) { if (j > i && D[i][j] === D[i][j - 1]) j--; else { o[i - 1] = j - 1; i--; j--; } } return o;
}
