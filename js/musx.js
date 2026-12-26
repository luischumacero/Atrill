// Lector de Finale (.musx): zip → score.dat ofuscado → gzip → EnigmaXML.
// La descripción del formato procede del proyecto abierto musxdom (MIT, R. Patterson).
import { Q, uid, newMeas, newPart, fullRest, newEv, keyAlter, fromDiatonic, fixBar, timeLen, tempoDir, splitAt, voiceLen, splitDur, nominal, TYPES, INSTR, walk, midiOf, diatonic } from './model.js';
import { guessInstrument } from './instruments.js';

export async function readMusx(buf) {
  const zip = await JSZip.loadAsync(buf), f = zip.file('score.dat');
  if (!f) throw new Error('El .musx no contiene score.dat.');
  const b = await f.async('uint8array'); let s = 0;
  for (let i = 0; i < b.length; i++) { if (i % 0x20000 === 0) s = 0x28006D45; s = (Math.imul(s, 0x41c64e6d) + 0x3039) >>> 0; const u = s >>> 16; b[i] ^= (u + Math.floor(u / 255)) & 255; }
  const xml = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return enigmaToScore(xml);
}

const E2T = Q / 1024;
const SM = { 0xe520: 'p', 0xe521: 'm', 0xe522: 'f', 0xe523: 'r', 0xe524: 's', 0xe525: 'z', 0xe526: 'n', 0xe527: 'pppppp', 0xe528: 'ppppp', 0xe529: 'pppp', 0xe52a: 'ppp', 0xe52b: 'pp', 0xe52c: 'mp', 0xe52d: 'mf', 0xe52e: 'pf', 0xe52f: 'ff', 0xe530: 'fff', 0xe531: 'ffff', 0xe532: 'fffff', 0xe534: 'fp', 0xe535: 'fz', 0xe536: 'sf', 0xe537: 'sfp', 0xe538: 'sfpp', 0xe539: 'sfz', 0xe53a: 'sfzp', 0xe53b: 'sffz' };
const DESC = [[/^pianissississimo/, 'pppp'], [/^pianississimo/, 'ppp'], [/^pianissimo/, 'pp'], [/^mezzo piano/, 'mp'], [/^piano/, 'p'], [/^mezzo forte/, 'mf'], [/^fortissississimo/, 'ffff'], [/^fortississimo/, 'fff'], [/^fortissimo/, 'ff'], [/^forte piano/, 'fp'], [/^forzando/, 'fz'], [/^sforzato/, 'sfz'], [/^sforzando/, 'sf'], [/^forte/, 'f']];
const ART = { 0xe4a0: 'accent', 0xe4a1: 'accent', 0xe4a2: 'staccato', 0xe4a3: 'staccato', 0xe4a4: 'tenuto', 0xe4a5: 'tenuto', 0xe4a6: 'staccatissimo', 0xe4a7: 'staccatissimo', 0xe4a8: 'staccatissimo', 0xe4a9: 'staccatissimo', 0xe4ac: 'strong-accent', 0xe4ad: 'strong-accent', 0xe4b0: 'accent staccato', 0xe4b1: 'accent staccato', 0xe4b2: 'tenuto staccato', 0xe4b3: 'tenuto staccato', 0xe4b4: 'accent tenuto', 0xe4b5: 'accent tenuto', 0xe4c0: 'F', 0xe4c1: 'F', 0xe4ce: 'breath-mark', 0xe566: 'trill-mark', 0xe567: 'turn', 0xe568: 'inverted-turn', 0xe56c: 'inverted-mordent', 0xe56d: 'mordent', 46: 'staccato', 62: 'accent', 94: 'strong-accent', 45: 'tenuto', 95: 'tenuto', 85: 'F', 117: 'F', 217: 'trill-mark', 96: 'trill-mark' };
const CLEFS = [['G', 2], ['C', 3], ['C', 4], ['F', 4], ['percussion', 0], ['G', 2, -1], ['F', 4, -1], ['F', 3], ['G', 1], ['C', 5], ['C', 2], ['C', 1], ['percussion', 0], ['G', 2, 1], ['F', 4, 1], ['G', 2], ['G', 2], ['G', 2]];
const TON = [[[0, 4, 1, 5, 2, 6, 3, 0], [0, 3, 6, 2, 5, 1, 4, 0]], [[5, 2, 6, 3, 0, 4, 1, 5], [5, 1, 4, 0, 3, 6, 2, 5]]];

export function enigmaToScore(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml'), root = doc.documentElement;
  const sec = n => [...root.children].find(c => c.tagName === n), oth = {}, det = {};
  const load = (el, o) => { for (const c of el?.children || []) { if (c.getAttribute('part') && c.getAttribute('part') !== '0') continue; (o[c.tagName] ||= []).push(c); } };
  load(sec('others'), oth); load(sec('details'), det);
  const kid = (e, t) => { for (const c of e?.children || []) if (c.tagName === t) return c; return null; }, tx = (e, t) => kid(e, t)?.textContent.trim() ?? '', num = (e, t, d = 0) => { const v = kid(e, t)?.textContent.trim(); return v ? +v : d; }, has = (e, t) => !!kid(e, t);
  const by = (l, a = 'cmper') => { const m = new Map(); for (const e of l || []) { const k = e.getAttribute(a); if (!m.has(k)) m.set(k, e); } return m; };
  const texts = {}; for (const c of sec('texts')?.children || []) (texts[c.tagName] ||= {})[c.getAttribute('number') || c.getAttribute('type')] = c.textContent;
  const info = t => texts.fileInfo?.[t] || '', blocks = by(oth.textBlock);
  const strip = s => (s || '').replace(/\^(title|composer|subtitle|arranger|copyright|lyricist)\(\)/g, (_, k) => info(k)).replace(/\^flat\(\)/g, '♭').replace(/\^sharp\(\)/g, '♯').replace(/\^natural\(\)/g, '♮').replace(/\^\^/g, '\u0001').replace(/\^\w+(\([^()]*\))?/g, '').replace(/\u0001/g, '^').trim();
  const block = id => { const b = blocks.get(String(id)); return b ? [texts[tx(b, 'textTag') === 'expression' ? 'expression' : 'blockText'] || {}, num(b, 'textID')] : [{}, 0]; };
  const blockText = id => { const [o, n] = block(id); return strip(o[n]); };

  const sc = { title: info('title'), subtitle: info('subtitle'), composer: info('composer') || info('arranger'), lyricist: info('lyricist'), copyright: info('copyright'), parts: [], meas: [], groups: [] };
  const specs = (oth.measSpec || []).sort((a, b) => a.getAttribute('cmper') - b.getAttribute('cmper'));
  if (!specs.length) throw new Error('No se encontraron compases en el archivo de Finale.');
  const keys = []; let ptime = '';
  const tsig = (b, d) => d % 3 === 0 && d >= 192 ? { beats: b * 3, beatType: Math.round(4096 / (d / 3)) } : { beats: b, beatType: Math.max(1, Math.round(4096 / d)) };
  const passes = by(oth.repeatPassList), ends = by(oth.repeatEndingStart); let endOpen = 0;
  specs.forEach((e, i) => {
    const m = newMeas(), k = num(kid(e, 'keySig'), 'key'), fifths = (k & 0xff) << 24 >> 24, minor = ((k >> 8) & 0xff) === 1 ? 1 : 0;
    keys.push({ fifths: Math.max(-7, Math.min(7, fifths)), minor });
    let b = num(e, 'beats', 4), d = num(e, 'divbeat', 1024); if (d < 64) { b = 4; d = 1024; }
    m.len = Math.round(b * d * E2T); let t = tsig(b, d);
    if (has(e, 'useDisplayTimesig')) { const db = num(e, 'dispBeats', 4), dd = num(e, 'dispDivbeat', 1024); if (dd >= 64) { if (db * dd > b * d) m.implicit = true; t = tsig(db, dd); } }
    const s = t.beats + '/' + t.beatType; if (s !== ptime) { m.time = t; ptime = s; }
    const bl = tx(e, 'barline'), st = { double: 'light-light', final: 'light-heavy', solid: 'heavy', dash: 'dashed', partial: 'short', tick: 'tick', none: 'none' }[bl];
    if (st) m.barR = { style: st };
    if (has(e, 'forRepBar')) m.barL = { repeat: 'forward' };
    if (has(e, 'bacRepBar')) m.barR = { repeat: 'backward' };
    const num1 = String(i + 1);
    if (ends.has(num1)) { const acts = [...(passes.get(num1)?.children || [])].filter(x => x.tagName === 'act').map(x => x.textContent), n = acts.join(',') || '1'; m.barL = { ...(m.barL || {}), ending: { type: 'start', n } }; endOpen = { n, till: num(ends.get(num1), 'nextEnd') }; }
    if (endOpen && (has(e, 'bacRepBar') || (endOpen.till && i + 2 >= endOpen.till))) { m.barR = { ...(m.barR || {}), ending: { type: has(e, 'bacRepBar') ? 'stop' : 'discontinue', n: endOpen.n } }; endOpen = 0; }
    sc.meas.push(m);
  });

  // Entradas (notas) y sus detalles
  const ents = new Map(); for (const e of [...(sec('entries')?.children || [])]) ents.set(e.getAttribute('entnum'), e);
  const grp = (l, a = 'entnum') => { const m = new Map(); for (const e of l || []) { const k = e.getAttribute(a); m.has(k) ? m.get(k).push(e) : m.set(k, [e]); } return m; };
  const tups = grp(det.tupletDef), arts = grp(det.articAssign), adefs = by(oth.articDef), frames = grp(oth.frameSpec, 'cmper'), alters = grp(det.noteAlter), crosses = grp(det.crossStaff);
  const lyrT = {}, lyrics = new Map();
  for (const [tag, src, off] of [['lyrDataVerse', 'verse', 0], ['lyrDataChorus', 'chorus', 0], ['lyrDataSection', 'section', 0]]) for (const e of det[tag] || []) {
    const n = num(e, 'lyricNumber', 1), k = src + n;
    if (!lyrT[k]) { lyrT[k] = []; const s = strip(texts[src]?.[n]).replace(/\s+/g, ' '); let w = ''; const parts = s.split(' '); for (const p of parts) { const sy = p.split(/(?<=\S)-(?=\S|$)/).filter(x => x !== ''); sy.forEach((x, j) => lyrT[k].push({ text: x.replace(/_+$/, ''), syl: sy.length === 1 ? 'single' : j === 0 ? 'begin' : j === sy.length - 1 ? 'end' : 'middle', ext: /_$/.test(x) })); } }
    const y = lyrT[k][num(e, 'syll', 1) - 1]; if (y) { const id = e.getAttribute('entnum'); (lyrics.get(id) || lyrics.set(id, []).get(id)).push({ n, ...y }); }
  }
  const hold = new Map(); for (const g of det.gfhold || []) hold.set(g.getAttribute('cmper1') + ':' + g.getAttribute('cmper2'), g);
  const clefL = grp(oth.clefEnum, 'cmper'), staffs = by(oth.staffSpec);
  const order = (oth.instUsed || []).filter(e => +e.getAttribute('cmper') === 0).sort((a, b) => a.getAttribute('inci') - b.getAttribute('inci')).map(e => tx(e, 'inst')).filter((s, i, a) => staffs.has(s) && a.indexOf(s) === i);
  if (!order.length) order.push(...staffs.keys());
  const multi = [...(oth.multiStaffInstGroup || []), ...(det.multiStaffInstGroup || [])].map(g => [...g.children].filter(c => /^staffNum/.test(c.tagName)).map(c => c.textContent.trim()));
  const evOf = new Map(), partOf = {}, used = new Set();

  for (const s of order) {
    if (used.has(s)) continue;
    const grpS = (multi.find(g => g.includes(s) && g.length <= 4) || [s]).filter(x => order.includes(x)); grpS.forEach(x => used.add(x));
    const sp = staffs.get(grpS[0]), trEl = kid(sp, 'transposition'), ks = kid(trEl, 'keysig'), ch = kid(trEl, 'chromatic');
    let iv = 0, adj = 0, tr = null, chrom = false;
    if (ks) { iv = num(ks, 'interval'); adj = num(ks, 'adjust'); if (iv || adj) { let c = ((adj * 7) % 12 + 12) % 12; c += 12 * Math.round((iv * 12 / 7 - c) / 12); tr = { d: -iv, c: -c }; } }
    else if (ch) { const di = num(ch, 'diatonic'), al = num(ch, 'alteration'), base = [0, 2, 4, 5, 7, 9, 11], o = Math.floor(di / 7); iv = di; chrom = base[di - o * 7] + 12 * o + al; if (di || chrom) tr = { d: -di, c: -chrom }; }
    const nm = blockText(num(sp, 'fullName')).replace(/\s+/g, ' ') || 'Parte ' + (sc.parts.length + 1), g = guessInstrument(nm);
    const p = newPart({ name: nm, abbr: blockText(num(sp, 'abbrvName')).replace(/\s+/g, ' '), prog: g?.prog || 1, staves: grpS.length, tr });
    p.bars = sc.meas.map(() => ({ key: null, clefs: [], voices: {}, dirs: [], harm: [] }));
    grpS.forEach((sid, si) => {
      const st = si + 1, spec = staffs.get(sid); partOf[sid] = { p, st }; let lastClef = -1; if (has(spec, 'noteFont') && false) p.perc = true;
      const dflt = tr && kid(spec, 'transposedClef') ? num(spec, 'transposedClef') : num(spec, 'defaultClef');
      sc.meas.forEach((m, mi) => {
        const b = p.bars[mi], h = hold.get(sid + ':' + (mi + 1)), K = keys[mi]; let wf = K.fifths + (ks ? adj : 0); if (chrom !== false && tr) { wf = K.fifths + ((((chrom * 7) % 12) + 12) % 12); } while (wf > 7) wf -= 12; while (wf < -7) wf += 12;
        if (si === 0 && (mi === 0 || K.fifths !== keys[mi - 1].fifths || K.minor !== keys[mi - 1].minor)) b.key = { fifths: wf, ...(K.minor ? { mode: 'minor' } : {}) };
        const setC = (c, t) => { if (c === lastClef) return; lastClef = c; const d = CLEFS[c] || CLEFS[0]; b.clefs.push({ staff: st, t, sign: d[0], line: d[1], oct: d[2] || 0 }); if (d[0] === 'percussion') p.perc = true; };
        if (h && kid(h, 'clefListID')) for (const c of clefL.get(tx(h, 'clefListID')) || []) setC(num(c, 'clef'), Math.round(num(c, 'xEduPos') * E2T));
        else if (h && kid(h, 'clefID')) setC(num(h, 'clefID'), 0); else if (mi === 0) setC(dflt, 0);
        const minorI = K.minor, al = K.fifths, ton = TON[minorI][al < 0 ? 1 : 0][Math.abs(al)];
        let vn = (st - 1) * 4 + 1;
        for (let L = 1; L <= 4 && h; L++) {
          const fr = tx(h, 'frame' + L); if (!fr) continue;
          const evs = [], v2 = []; let t = 0, t2 = 0, launch = 0; const stack = [];
          // Finale permite grupos que no completan su cuenta: se rellenan con silencios ocultos y se cierran.
          const fillTup = L => { const x = stack.pop(); if (!x) return; const g = gcd(x.a, x.n); for (const q of splitDur(x.left * E2T)) { const e = { ...newEv(q.type, q.dots, null, st, { a: x.a / g, n: x.n / g }), hide: true }; L.push(e); if (L === v2) t2 += e.d; else t += e.d; } const l = L.filter(e => !e.grace).at(-1); if (l?.tup) l.tup.e = (l.tup.e || 0) + 1; };
          for (const fs of frames.get(fr) || []) {
            const start = tx(fs, 'startEntry'), stop = tx(fs, 'endEntry'), at = num(fs, 'startTime') * E2T;
            if (!start) continue; if (at > t + 1) { for (const x of splitAt(t, at - t, null)) evs.push({ ...newEv(x.type, x.dots, null, st), hide: true, gap: true }); t = at; }
            let id = start, guard = 0;
            while (id && id !== '0' && ents.has(id) && guard++ < 5000) {
              const e = ents.get(id), isV2 = has(e, 'v2'), gr = has(e, 'graceNote');
              if (has(e, 'controller') && !isV2) launch = t;
              const target = isV2 ? v2 : evs;
              if (isV2 && !v2.length && launch > 0) for (const x of splitAt(0, launch, null)) v2.push({ ...newEv(x.type, x.dots, null, st), hide: true, gap: true });
              if (isV2 && t2 < launch) { if (t2 > 0 && launch - t2 > 1) for (const x of splitAt(t2, launch - t2, null)) v2.push({ ...newEv(x.type, x.dots, null, st), hide: true, gap: true }); t2 = launch; }
              const du = num(e, 'dura', 1024), dd = splitDur(du * E2T)[0] || { type: 'quarter', dots: 0 };
              if (du >= 8192) { dd.type = 'breve'; dd.dots = 0; }
              let started = 0; if (!gr) for (const tp of tups.get(id) || []) { const a = num(tp, 'symbolicNum'), n = num(tp, 'refNum'), sd = num(tp, 'symbolicDur'), rd = num(tp, 'refDur'); if (a && n && sd) { if (stack.length === 1 && n * rd > stack[0].left + .5) fillTup(target); stack.push({ a: a * sd / rd, n, left: a * sd, A: a, sd, rd }); started++; } }
              let ra = 1, rn = 1; for (const x of stack) { ra *= x.a; rn *= x.n; }
              const g0 = gcd(ra, rn), ev = newEv(dd.type, dd.dots, null, st, ra !== rn && !gr ? { a: ra / g0, n: rn / g0 } : null);
              ev.d = gr ? 0 : Math.round(du * E2T * rn / ra); if (gr) ev.grace = has(e, 'slashGrace') ? 'slash' : 'plain';
              if (ev.tup && started) ev.tup.s = started;
              if (stack.length && !gr) { let c = 0, amt = du; for (let q = stack.length - 1; q >= 0; q--) { const x = stack[q]; x.left -= amt; amt = amt * x.n * x.rd / (x.A * x.sd); if (x.left <= 0.5) { stack.splice(q, 1); c++; } } if (c && ev.tup) ev.tup.e = c; }
              if (has(e, 'isNote')) {
                ev.rest = false;
                for (const n of [...e.children].filter(c => c.tagName === 'note')) {
                  const w = fromDiatonic(28 + ton + num(n, 'harmLev') + iv);
                  let a = keyAlter(w.s, wf) + num(n, 'harmAlt'); a = Math.max(-2, Math.min(2, a));
                  const N = { id: uid(), s: w.s, o: w.o, a }; if (has(n, 'tieStart')) N.ts = true; if (has(n, 'tieEnd')) N.te = true; if ((alters.get(id) || []).some(q => num(q, 'noteID') === +n.getAttribute('id') && has(q, 'enharmonic'))) respell(N); if (has(n, 'parenAcci')) N.acc = { v: a, par: 1, force: 1 };
                  ev.notes.push(N);
                }
                if (!ev.notes.length) ev.rest = true; const cr = crosses.get(id); if (cr && cr.length >= ev.notes.length && grpS.length > 1) { const q = grpS.indexOf(tx(cr[0], 'instrument')); if (q >= 0) ev.staff = q + 1; }
              }
              if (has(e, 'isHidden') || has(e, 'ignore') && ev.rest) ev.hide = true;
              for (const a of arts.get(id) || []) { const d = adefs.get(tx(a, 'articDef')), q = ART[num(d, 'charMain')]; if (q === 'F') ev.ferm = 'upright'; else if (q) for (const x of q.split(' ')) (ev.art ||= []).push(x); }
              if (lyrics.has(id)) ev.lyr = lyrics.get(id).map(x => ({ ...x }));
              evOf.set(id, ev); target.push(ev); if (!gr) isV2 ? t2 += ev.d : t += ev.d;
              if (id === stop) break; id = e.getAttribute('next');
            }
          }
          if (stack.length === 1 && stack[0].left < 8192) fillTup(t2 && !t ? v2 : evs);
          if (evs.length && vn <= st * 4) { b.voices[vn] = evs; vn++; }
          if (v2.length && vn <= st * 4) { b.voices[vn] = v2; vn++; }
        }
        const v0 = (st - 1) * 4 + 1; if (!b.voices[v0]) b.voices[v0] = [fullRest(m.len, st)];
      });
    });
    sc.parts.push(p);
  }

  // Ligaduras de expresión, reguladores y octavas
  let sn = 0;
  for (const s of oth.smartShape || []) {
    const ty = tx(s, 'shapeType'), a = kid(kid(s, 'startTermSeg'), 'endPt'), z = kid(kid(s, 'endTermSeg'), 'endPt');
    if (/^slur/.test(ty)) { const x = evOf.get(tx(a, 'entryNum')), y = evOf.get(tx(z, 'entryNum')); if (x && y && x !== y) { const n = String((sn++ % 6) + 1); (x.slur ||= []).push({ k: 'start', n }); (y.slur ||= []).push({ k: 'stop', n }); } }
    else if (/^(cresc|decresc|octaveUp|octaveDown|twoOctave)/.test(ty)) {
      const A = partOf[tx(a, 'inst')], mA = sc.meas[num(a, 'meas') - 1], mZ = sc.meas[num(z, 'meas') - 1]; if (!A || !mA || !mZ) continue;
      const oct = /ctave/.test(ty), n = oct ? (/two/.test(ty) ? '15' : '8') : '1', put = (e, k) => A.p.bars[num(e, 'meas') - 1].dirs.push({ id: uid('d'), t: Math.min(sc.meas[num(e, 'meas') - 1].len, Math.round(num(e, 'edu') * E2T)), staff: A.st, place: oct && /Up/.test(ty) ? 'above' : 'below', k: oct ? 'oct' : 'wedge', v: k, x: n });
      if (oct) {
        const up = /Up/.test(ty), k = (up ? 1 : -1) * (n === '15' ? 2 : 1), a0 = [num(a, 'meas') - 1, num(a, 'edu') * E2T], z0 = [num(z, 'meas') - 1, num(z, 'edu') * E2T];
        for (let i = a0[0]; i <= z0[0]; i++) for (const v in A.p.bars[i].voices) for (const [e, t] of walk(A.p.bars[i].voices[v])) if (e.staff === A.st && (i > a0[0] || t >= a0[1] - 2) && (i < z0[0] || t <= z0[1] + 2)) for (const q of e.notes) q.o += k;
        put(a, up ? 'down' : 'up'); put(z, 'stop'); continue;
      }
      put(a, ty === 'cresc' ? 'crescendo' : 'diminuendo'); put(z, 'stop');
    }
  }
  // Expresiones de texto: dinámicas, tempo, ensayo
  const defs = by(oth.textExprDef); let reh = 0;
  for (const e of (oth.measExprAssign || []).sort((a, b) => a.getAttribute('cmper') - b.getAttribute('cmper'))) {
    const mi = e.getAttribute('cmper') - 1, D = defs.get(tx(e, 'textExprID')); if (!D || !sc.meas[mi]) continue;
    const sa = num(e, 'staffAssign'), W = partOf[sa] || { p: sc.parts[0], st: 1 }, cat = num(D, 'categoryID'), t = Math.min(sc.meas[mi].len - 1, Math.round(num(e, 'horzEduOff') * E2T));
    const tb = blocks.get(tx(D, 'textIDKey')), rawT = texts.expression?.[num(tb, 'textID')] || '', val = num(D, 'value');
    let s = strip(rawT.replace(/\^value\(\)/g, val)), dyn = [...s].map(c => SM[c.codePointAt(0)] || '').join('');
    const desc = tx(D, 'descStr').toLowerCase(); if (!dyn && cat === 1) dyn = (DESC.find(([r]) => r.test(desc)) || [])[1] || (/^[pmfszr]+$/.test(s) ? s : '');
    const base = { id: uid('d'), t, staff: W.st, place: cat === 1 ? 'below' : 'above' }, dirs = W.p.bars[mi].dirs;
    if (dyn && (cat === 1 || !s.replace(/[\ue000-\uf8ff]/g, '').trim())) { dirs.push({ ...base, k: 'dyn', v: dyn }); continue; }
    if (cat === 6 || has(D, 'rehearsalMarkStyle')) { const st = tx(D, 'rehearsalMarkStyle'); dirs.push({ ...base, k: 'reh', v: st && st !== 'none' && !s.replace(/\W/g, '') ? (/number/i.test(st) ? String(++reh) : /meas/i.test(st) ? String(mi + 1) : String.fromCharCode(65 + reh++ % 26)) : s || String.fromCharCode(65 + reh++ % 26) }); continue; }
    if (tx(D, 'playType') === 'time' && val) { const u = splitDur(num(D, 'auxdata1', 1024) * E2T)[0]; const words = s.replace(/[\ue000-\uf8ff¥]/g, '').replace(/[(\s]*[qhex]?\.*\s*=\s*\d+.*$/i, '').trim(); if (/=/.test(s)) dirs.push({ ...base, k: 'tempo', v: { bpm: val, unit: u.type, dots: u.dots, words } }); else dirs.push({ ...base, k: 'words', v: s || words, x: 'b', tempo: val * nominal(u.type, u.dots) / Q }); continue; }
    s = s.replace(/[\ue000-\uf8ff]/g, '').trim(); if (s) dirs.push({ ...base, k: 'words', v: s, x: cat === 4 || cat === 3 ? 'i' : cat === 2 ? 'b' : '' });
  }
  // Cifrado
  const suf = grp(oth.chordSuffix, 'cmper');
  for (const c of det.chordAssign || []) {
    const W = partOf[c.getAttribute('cmper1')], mi = c.getAttribute('cmper2') - 1; if (!W || !sc.meas[mi]) continue;
    const K = keys[mi], ton = 0 * K.minor + TON[0][K.fifths < 0 ? 1 : 0][Math.abs(K.fifths)], nm = (deg, al) => { const w = fromDiatonic(28 + ton + deg + (W.p.tr ? -W.p.tr.d : 0)); let k = W.p.bars.slice(0, mi + 1).reverse().find(b => b.key)?.key.fifths || 0; const a = keyAlter(w.s, k) + al; return w.s + (a > 0 ? '#'.repeat(a) : 'b'.repeat(-a)); };
    const sx = (suf.get(tx(c, 'suffix')) || []).map(e => has(e, 'isNumber') ? tx(e, 'suffix') || '0' : ({ 0xe870: 'dim', 0xe871: 'm7b5', 0xe872: 'aug', 0xe873: 'maj7', 0xe874: 'm', 0xe875: '(', 0xe876: ')' })[+tx(e, 'suffix')] ?? String.fromCharCode(num(e, 'suffix', 32))).join('');
    W.p.bars[mi].harm.push({ id: uid('h'), t: Math.round(num(c, 'horzEdu') * E2T), staff: W.st, text: nm(num(c, 'rootScaleNum'), num(c, 'rootAlter')) + (has(c, 'showSuffix') ? sx : '') + (has(c, 'showAltBass') ? '/' + nm(num(c, 'bassScaleNum'), num(c, 'bassAlter')) : '') });
  }
  const ixS = s => { const w = partOf[s]; return w ? sc.parts.indexOf(w.p) : -1; };
  for (const g of det.staffGroup || []) if (+g.getAttribute('cmper1') === 0) { const a = ixS(tx(g, 'startInst')), b = ixS(tx(g, 'endInst')), id = num(kid(g, 'bracket'), 'id'); if (a >= 0 && b > a && !sc.groups.some(x => x.start === a && x.end === b)) sc.groups.push({ start: a, end: b, symbol: id === 3 ? 'brace' : id ? 'bracket' : 'none', name: '', barline: /group/.test(tx(g, 'groupBarlineStyle')) ? 'yes' : 'no' }); }
  sc.parts.forEach(p => p.perc && p.bars.forEach(b => Object.values(b.voices).flat().forEach(e => e.notes.forEach(n => { n.a = 0; n.un = true; }))));
  sc.parts.forEach(p => p.bars.forEach((_, mi) => fixBar(sc, p, mi)));
  return sc;
}
function respell(n) { const m = midiOf(n); for (const d of [-1, 1, -2, 2]) { const w = fromDiatonic(diatonic(n) + d), a = m - midiOf({ ...w, a: 0 }); if (Math.abs(a) <= 1) { Object.assign(n, w, { a }); return; } } }
const gcd = (a, b) => b > 1e-6 ? gcd(b, a % b) : a;
