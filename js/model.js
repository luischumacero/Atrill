// Modelo de la partitura. El tiempo se mide en ticks: Q ticks = una negra.
export const Q = 10080;
export const TYPES = { long: 16 * Q, breve: 8 * Q, whole: 4 * Q, half: 2 * Q, quarter: Q, eighth: Q / 2, '16th': Q / 4, '32nd': Q / 8, '64th': Q / 16, '128th': Q / 32 };
export const TYPE_LIST = Object.keys(TYPES);
export const STEPS = 'CDEFGAB';
const SEMI = [0, 2, 4, 5, 7, 9, 11];

let seq = 1;
export const uid = (p = 'n') => p + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, '0');

export const midiOf = n => (n.o + 1) * 12 + SEMI[STEPS.indexOf(n.s)] + (n.a || 0);
export const diatonic = n => n.o * 7 + STEPS.indexOf(n.s);
export const fromDiatonic = d => ({ s: STEPS[((d % 7) + 7) % 7], o: Math.floor(d / 7) });

export const nominal = (type, dots = 0) => { let d = TYPES[type] || Q, x = d; for (let i = 0; i < dots; i++) { x /= 2; d += x; } return d; };
export const durOf = (type, dots, tup) => { const d = nominal(type, dots); return tup ? Math.round(d * tup.n / tup.a) : d; };

/** Descompone una duración en figuras escribibles (con puntillo), de mayor a menor. */
export function splitDur(d) {
  const out = [];
  for (const t of TYPE_LIST) {
    if (t === 'long' || t === 'breve') continue;
    for (const dots of [2, 1, 0]) {
      if (dots === 2 && (t === '64th' || t === '128th')) continue;
      const v = nominal(t, dots);
      while (d >= v - 0.5 && (dots < 2 || Math.abs(d - v) < 1)) { out.push({ type: t, dots, d: v }); d -= v; }
    }
  }
  return out;
}
/** Igual, pero respetando los tiempos del compás a partir de t. */
export function splitAt(t, d, time) {
  const out = [], comp = time && time.beatType >= 8 && time.beats % 3 === 0;
  const beat = comp ? Q * 1.5 : Q * 4 / (time ? time.beatType : 4);
  while (d > 0.5) {
    const off = t % beat;
    let chunk = d;
    if (off > 0.5) chunk = Math.min(d, beat - off);
    else if (d > beat) {
      let k = Math.floor(d / beat);
      if (!comp && k >= 2) { const pos = Math.round(t / beat); if (pos % 2 === 1) k = 1; else if (k === 3 && pos % 4 === 0) k = 3; else if (k > 4) k = 4; }
      chunk = Math.min(d, k * beat);
    }
    const parts = splitDur(chunk);
    if (!parts.length) { out.push({ type: '128th', dots: 0, d: Math.round(d) }); break; }
    out.push(...parts); t += chunk; d -= chunk;
  }
  return out;
}

export const newNote = (s, o, a = 0) => ({ id: uid(), s, o, a });
export const newEv = (type, dots, notes, staff = 1, tup = null) => ({
  id: uid('e'), type, dots, tup: tup ? { ...tup } : null, d: durOf(type, dots, tup), rest: !notes, notes: notes || [], staff,
});
export const fullRest = (len, staff = 1) => ({ id: uid('e'), type: 'whole', dots: 0, tup: null, d: len, rest: true, full: true, notes: [], staff });

export const newBar = (staves = 1, len = 4 * Q) => {
  const v = {};
  for (let s = 1; s <= staves; s++) v[(s - 1) * 4 + 1] = [fullRest(len, s)];
  return { key: null, clefs: [], voices: v, dirs: [], harm: [] };
};
export const newMeas = () => ({ id: uid('m'), time: null, len: 4 * Q, barR: null, barL: null, sys: false, page: false });

export const INSTR = [
  // nombre, abreviatura, programa GM (1-128), clave, transposición [diat, crom], pentagramas, familia
  ['Flautín', 'Fltn.', 73, 'G2', [7, 12], 1, 'Madera'], ['Flauta', 'Fl.', 74, 'G2', null, 1, 'Madera'], ['Oboe', 'Ob.', 69, 'G2', null, 1, 'Madera'],
  ['Corno inglés', 'C. ing.', 70, 'G2', [-4, -7], 1, 'Madera'], ['Clarinete en Si♭', 'Cl.', 72, 'G2', [-1, -2], 1, 'Madera'], ['Clarinete en Mi♭', 'Cl. Mi♭', 72, 'G2', [2, 3], 1, 'Madera'],
  ['Clarinete bajo', 'Cl. b.', 72, 'G2', [-8, -14], 1, 'Madera'], ['Fagot', 'Fg.', 71, 'F4', null, 1, 'Madera'],
  ['Saxo soprano', 'Sx. S.', 65, 'G2', [-1, -2], 1, 'Madera'], ['Saxo alto', 'Sx. A.', 66, 'G2', [-5, -9], 1, 'Madera'], ['Saxo tenor', 'Sx. T.', 67, 'G2', [-8, -14], 1, 'Madera'], ['Saxo barítono', 'Sx. B.', 68, 'G2', [-12, -21], 1, 'Madera'],
  ['Flauta dulce', 'Fl. d.', 75, 'G2', null, 1, 'Madera'], ['Zampoña / quena', 'Zmp.', 76, 'G2', null, 1, 'Madera'],
  ['Trompeta en Si♭', 'Tpt.', 57, 'G2', [-1, -2], 1, 'Metal'], ['Trompeta en Do', 'Tpt. Do', 57, 'G2', null, 1, 'Metal'], ['Trompeta con sordina', 'Tpt. s.', 60, 'G2', [-1, -2], 1, 'Metal'], ['Fliscorno', 'Flisc.', 57, 'G2', [-1, -2], 1, 'Metal'],
  ['Corno en Fa', 'Cor.', 61, 'G2', [-4, -7], 1, 'Metal'], ['Melófono en Fa', 'Mel.', 61, 'G2', [-4, -7], 1, 'Metal'], ['Trombón', 'Tbn.', 58, 'F4', null, 1, 'Metal'], ['Bombardino (clave de fa)', 'Bomb.', 58, 'F4', null, 1, 'Metal'], ['Bombardino en Si♭ (clave de sol)', 'Bomb.', 58, 'G2', [-8, -14], 1, 'Metal'], ['Tuba', 'Tba.', 59, 'F4', null, 1, 'Metal'],
  ['Timbales', 'Timb.', 48, 'F4', null, 1, 'Percusión'], ['Batería', 'Bat.', 1, 'perc', null, 1, 'Percusión'], ['Glockenspiel', 'Glk.', 10, 'G2', [14, 24], 1, 'Percusión'], ['Xilófono', 'Xil.', 14, 'G2', [7, 12], 1, 'Percusión'], ['Marimba', 'Mar.', 13, 'G2', null, 2, 'Percusión'], ['Vibráfono', 'Vib.', 12, 'G2', null, 1, 'Percusión'],
  ['Voz', 'V.', 53, 'G2', null, 1, 'Voces'], ['Soprano', 'S.', 53, 'G2', null, 1, 'Voces'], ['Contralto', 'C.', 53, 'G2', null, 1, 'Voces'], ['Tenor', 'T.', 53, 'G2-8', null, 1, 'Voces'], ['Bajo (voz)', 'B.', 53, 'F4', null, 1, 'Voces'],
  ['Piano', 'Pno.', 1, 'G2', null, 2, 'Teclado y cuerda pulsada'], ['Piano eléctrico', 'P. el.', 5, 'G2', null, 2, 'Teclado y cuerda pulsada'], ['Órgano', 'Órg.', 20, 'G2', null, 2, 'Teclado y cuerda pulsada'], ['Acordeón', 'Acord.', 22, 'G2', null, 2, 'Teclado y cuerda pulsada'],
  ['Guitarra', 'Guit.', 25, 'G2-8', null, 1, 'Teclado y cuerda pulsada'], ['Guitarra eléctrica', 'G. el.', 28, 'G2-8', null, 1, 'Teclado y cuerda pulsada'], ['Bajo eléctrico', 'B. el.', 34, 'F4-8', null, 1, 'Teclado y cuerda pulsada'], ['Charango', 'Char.', 25, 'G2', null, 1, 'Teclado y cuerda pulsada'], ['Arpa', 'Arp.', 47, 'G2', null, 2, 'Teclado y cuerda pulsada'],
  ['Violín', 'Vln.', 41, 'G2', null, 1, 'Cuerda'], ['Viola', 'Vla.', 42, 'C3', null, 1, 'Cuerda'], ['Violonchelo', 'Vc.', 43, 'F4', null, 1, 'Cuerda'], ['Contrabajo', 'Cb.', 44, 'F4', [-7, -12], 1, 'Cuerda'], ['Cuerdas', 'Cdas.', 49, 'G2', null, 1, 'Cuerda'],
].map(([name, abbr, prog, clef, tr, staves, fam]) => ({ name, abbr, prog, clef, tr: tr && { d: tr[0], c: tr[1] }, staves, fam, perc: clef === 'perc' }));

export function parseClef(c) {
  if (c === 'perc') return { sign: 'percussion', line: 0, oct: 0 };
  const m = /^([GFC])(\d)([+-]8)?$/.exec(c) || ['', 'G', '2'];
  return { sign: m[1], line: +m[2], oct: m[3] ? (m[3] === '+8' ? 1 : -1) : 0 };
}
export const newPart = (ins, extra = {}) => ({
  id: uid('P'), name: ins.name, abbr: ins.abbr || '', prog: ins.prog || 1, perc: !!ins.perc, tr: ins.tr ? { ...ins.tr } : null, staves: ins.staves || 1,
  vol: 0.8, pan: 0, mute: false, solo: false, bars: [], ...extra,
});

export function newScore({ title = '', composer = '', instruments = [INSTR[1]], bars = 16, time = { beats: 4, beatType: 4 }, fifths = 0, tempo = 100 } = {}) {
  const sc = { title, subtitle: '', composer, lyricist: '', copyright: '', parts: [], meas: [], groups: [] };
  const len = time.beats * 4 * Q / time.beatType;
  for (let i = 0; i < bars; i++) { const m = newMeas(); m.len = len; if (!i) m.time = { ...time }; if (i === bars - 1) m.barR = { style: 'light-heavy' }; sc.meas.push(m); }
  for (const ins of instruments) sc.parts.push(makePart(sc, ins, fifths));
  if (tempo && sc.parts[0]) sc.parts[0].bars[0].dirs.push(tempoDir(tempo));
  return sc;
}
export const tempoDir = (bpm, unit = 'quarter', dots = 0) => ({ id: uid('d'), t: 0, staff: 1, place: 'above', k: 'tempo', v: { bpm, unit, dots } });

export function makePart(sc, ins, concertFifths = 0) {
  const p = newPart(ins);
  p.bars = sc.meas.map(m => newBar(p.staves, m.len));
  if (!p.bars.length) return p;
  p.bars[0].key = { fifths: writtenFifths(concertFifths, p.tr) };
  p.bars[0].clefs.push({ staff: 1, t: 0, ...parseClef(ins.clef) });
  for (let s = 2; s <= p.staves; s++) p.bars[0].clefs.push({ staff: s, t: 0, sign: 'F', line: 4, oct: 0 });
  return p;
}
export function writtenFifths(f, tr) {
  if (!tr) return f;
  // Escrita = sonido - transposición; cada semitono equivale a 7 quintas.
  let r = f + ((((-tr.c * 7) % 12) + 12) % 12);
  while (r > 6) r -= 12; while (r < -6) r += 12;
  return r;
}
export function concertFifths(sc) {
  for (const p of sc.parts) { const k = p.bars[0]?.key; if (k && !p.perc) return writtenFifths(k.fifths, p.tr && { c: -p.tr.c }); }
  return 0;
}

/** Contexto vigente (tonalidad, compás, clave) en el compás m. */
export function timeAt(sc, m) { for (let i = m; i >= 0; i--) if (sc.meas[i]?.time) return sc.meas[i].time; return { beats: 4, beatType: 4 }; }
export function keyAt(part, m) { for (let i = m; i >= 0; i--) if (part.bars[i]?.key) return part.bars[i].key; return { fifths: 0 }; }
export function clefAt(part, m, staff = 1, t = Infinity) {
  for (let i = m; i >= 0; i--) {
    const c = (part.bars[i]?.clefs || []).filter(c => c.staff === staff && (i < m || c.t <= t)).sort((a, b) => a.t - b.t).pop();
    if (c) return c;
  }
  return { sign: 'G', line: 2, oct: 0 };
}
export const timeLen = t => Math.round(t.beats * 4 * Q / t.beatType);
/** Paso diatónico de la línea inferior del pentagrama. */
export function clefBase(c) {
  const ref = c.sign === 'F' ? 3 * 7 + 3 : c.sign === 'C' ? 4 * 7 : 4 * 7 + 4;
  return ref - ((c.line || 2) - 1) * 2 + (c.oct || 0) * 7;
}
export function keyAlter(step, fifths) {
  const i = 'FCGDAEB'.indexOf(step);
  if (fifths > 0) return i < fifths ? 1 : 0;
  if (fifths < 0) return 6 - i < -fifths ? -1 : 0;
  return 0;
}
export function spell(midi, fifths = 0) {
  const pc = ((midi % 12) + 12) % 12;
  let best = null;
  for (let i = 0; i < 7; i++) for (const a of [0, 1, -1]) {
    if (((SEMI[i] + a + 12) % 12) !== pc) continue;
    const line = 'FCGDAEB'.indexOf(STEPS[i]) + 7 * a - 1; // posición en el círculo de quintas (C = 0)
    const cost = Math.abs(line - fifths - 2);
    if (!best || cost < best.cost) best = { s: STEPS[i], a, cost };
  }
  return { s: best.s, a: best.a, o: Math.round((midi - best.a - SEMI[STEPS.indexOf(best.s)]) / 12) - 1 };
}

export const voiceStaff = v => Math.floor((v - 1) / 4) + 1;
/** Suma de duraciones de una voz (sin adornos). */
export const voiceLen = evs => evs.reduce((s, e) => s + (e.grace ? 0 : e.d), 0);
export function* walk(evs) { let t = 0; for (let i = 0; i < evs.length; i++) { yield [evs[i], t, i]; if (!evs[i].grace) t += evs[i].d; } }

/** Localiza una nota, evento o indicación por id. */
export function buildIndex(sc) {
  const ix = new Map();
  sc.parts.forEach((p, pi) => p.bars.forEach((b, mi) => {
    for (const v in b.voices) for (const [ev, t, i] of walk(b.voices[v])) {
      const r = { k: 'ev', pi, mi, v: +v, i, t, ev, part: p, bar: b };
      ix.set(ev.id, r);
      for (const n of ev.notes) ix.set(n.id, { ...r, k: 'note', n });
    }
    for (const d of b.dirs) ix.set(d.id, { k: 'dir', pi, mi, t: d.t, d, part: p, bar: b });
    for (const h of b.harm) ix.set(h.id, { k: 'harm', pi, mi, t: h.t, h, part: p, bar: b });
  }));
  sc.meas.forEach((m, mi) => ix.set(m.id, { k: 'meas', mi, m }));
  return ix;
}

/** Vigas automáticas por pulso. */
export function autobeam(evs, time) {
  const comp = time.beatType >= 8 && time.beats % 3 === 0;
  let unit = comp ? Q * 12 / time.beatType : Q * 4 / time.beatType;
  if (!comp && time.beatType === 4 && time.beats % 2 === 0) unit = Q * 2;
  if (!comp && time.beatType === 2) unit = Q * 2;
  if (!comp && time.beatType === 8) unit = Q * 1.5;
  const small = evs.some(e => !e.rest && TYPES[e.type] < Q / 2 || e.tup);
  const u = small && !comp && unit > Q ? Q : unit;
  let g = [], cell = -1;
  const flush = () => { if (g.length > 1) g.forEach((e, i) => e.beam = i === 0 ? 'begin' : i === g.length - 1 ? 'end' : 'continue'); g = []; };
  for (const [e, t] of walk(evs)) {
    if (e.grace) continue;
    delete e.beam;
    const c = Math.floor((t + 0.5) / u);
    if (c !== cell) { flush(); cell = c; }
    if (e.rest || TYPES[e.type] >= Q) flush(); else g.push(e);
  }
  flush();
  let gr = [];
  const fg = () => { if (gr.length > 1) gr.forEach((e, i) => e.beam = i === 0 ? 'begin' : i === gr.length - 1 ? 'end' : 'continue'); gr = []; };
  for (const e of evs) { if (e.grace && TYPES[e.type] < Q) { delete e.beam; gr.push(e); } else fg(); }
  fg();
}

/** Recalcula qué alteraciones se imprimen en un compás. */
export function accidentals(part, mi) {
  const bar = part.bars[mi], fifths = keyAt(part, mi).fifths, all = [];
  if (part.perc) return;
  const state = {};
  for (const v in bar.voices) for (const [e, t] of walk(bar.voices[v])) for (const n of e.notes) all.push([t, e.staff, n]);
  all.sort((a, b) => a[0] - b[0]);
  for (const [, st, n] of all) {
    const k = st + n.s + n.o, cur = k in state ? state[k] : keyAlter(n.s, fifths);
    if (n.te && n.a !== cur) { state[k] = n.a; if (!n.acc?.force) n.acc = null; continue; }
    if (n.a !== cur) { n.acc = { v: n.a, ...(n.acc?.par ? { par: 1 } : {}) }; state[k] = n.a; }
    else if (!n.acc?.force && !n.acc?.par) n.acc = null;
  }
}

/** Reordena y completa las voces de un compás para que sumen exactamente su duración. */
export function fixBar(sc, part, mi, { beams = true } = {}) {
  const bar = part.bars[mi], len = sc.meas[mi].len, time = timeAt(sc, mi);
  for (let s = 1; s <= part.staves; s++) {
    const v = (s - 1) * 4 + 1;
    if (!bar.voices[v]?.length) bar.voices[v] = [fullRest(len, s)];
  }
  for (const v in bar.voices) {
    const st = voiceStaff(+v), evs = bar.voices[v], first = (v - 1) % 4 === 0;
    if (!first && evs.every(e => e.rest)) { delete bar.voices[v]; continue; }
    if (evs.every(e => e.rest && !e.ferm && !e.hide)) { bar.voices[v] = [Object.assign(fullRest(len, evs[0]?.staff || st), { id: evs[0]?.id || uid('e') })]; continue; }
    for (const e of evs) if (e.full) { e.full = false; const p = splitDur(e.d)[0]; if (p) { e.type = p.type; e.dots = p.dots; } }
    const sum = voiceLen(evs);
    if (sum < len - 1) for (const p of splitAt(sum, len - sum, time)) evs.push({ ...newEv(p.type, p.dots, null, st), hide: !first });
    if (beams) autobeam(evs, time);
  }
  accidentals(part, mi);
}

export function partView(sc, ids) {
  const parts = sc.parts.filter(p => ids.includes(p.id));
  return { ...sc, parts, groups: [] };
}

/** Desarrolla repeticiones y casillas; devuelve los índices de compás en orden de ejecución. */
export function unfold(sc) {
  const M = sc.meas, out = []; let i = 0, start = 0, pass = 1, guard = 0, jumped = false;
  const find = k => { for (let m = 0; m < M.length; m++) for (const p of sc.parts) if (p.bars[m]?.dirs.some(d => d.k === k)) return m; return -1; };
  const has = (m, k) => sc.parts.some(p => p.bars[m]?.dirs.some(d => d.k === k));
  const endingAt = []; let cur = null;
  M.forEach((m, k) => { if (m.barL?.ending?.type === 'start') cur = m.barL.ending.n; endingAt[k] = cur; if (m.barR?.ending && m.barR.ending.type !== 'start') cur = null; });
  while (i < M.length && guard++ < 20000) {
    const m = M[i];
    if (m.barL?.repeat === 'forward' && start !== i) { start = i; pass = 1; }
    const en = endingAt[i];
    if (en && !jumped && !String(en).split(/[ ,]+/).includes(String(pass))) { i++; continue; }
    if (en && jumped && m.barL?.ending && M[i].barR?.repeat === 'backward') { let k = i; while (k < M.length && endingAt[k] === en) k++; if (endingAt[k]) { i = k; continue; } }
    out.push(i);
    if (has(i, 'fine') && jumped) break;
    if (!jumped && (has(i, 'dacapo') || has(i, 'dalsegno'))) { const s = has(i, 'dalsegno') ? find('segno') : 0; i = Math.max(0, s); jumped = true; start = i; pass = 1; continue; }
    if (jumped && has(i, 'tocoda')) { const c = find('coda'); if (c > i) { i = c; continue; } }
    if (m.barR?.repeat === 'backward' && !jumped) {
      const times = m.barR.times || 2;
      if (pass < times) { pass++; i = start; continue; }
      const nextEnd = endingAt[i + 1]; if (nextEnd) { i++; continue; }
      start = i + 1; pass = 1;
    }
    i++;
    if (en && !endingAt[i]) { start = i; pass = 1; }
  }
  return out;
}
