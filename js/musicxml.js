import { guideMap } from './guide.js';
import { Q, TYPES, uid, newMeas, voiceStaff, walk, timeLen, fullRest, nominal, autobeam, clefAt } from './model.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const txt = (el, tag) => el?.querySelector(tag)?.textContent.trim() ?? '';
const kid = (el, tag) => { for (const c of el?.children || []) if (c.tagName === tag) return c; return null; };
const kids = (el, tag) => [...(el?.children || [])].filter(c => c.tagName === tag);
const kt = (el, tag) => kid(el, tag)?.textContent.trim() ?? '';
const xs = new XMLSerializer();
const raw = el => xs.serializeToString(el).replace(/ xmlns="[^"]*"/g, '');

const ARTS = new Set(['staccato', 'accent', 'tenuto', 'strong-accent', 'staccatissimo', 'detached-legato', 'breath-mark', 'caesura', 'scoop', 'falloff', 'doit', 'plop', 'stress', 'unstress']);
const ORNS = new Set(['trill-mark', 'mordent', 'inverted-mordent', 'turn', 'inverted-turn', 'shake']);

/* ---------- Importar ---------- */
export function parseMusicXML(text) {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('El XML está dañado o incompleto.');
  let root = doc.documentElement;
  if (root.tagName === 'score-timewise') root = timewise(doc, root);
  if (root.tagName !== 'score-partwise') throw new Error('Este XML no es una partitura MusicXML.');
  const credit = type => { const c = kids(root, 'credit').find(c => kt(c, 'credit-type') === type); return c ? kids(c, 'credit-words').map(w => w.textContent).join(' ').trim() : ''; };
  const id = kid(root, 'identification'), cr = t => kids(id, 'creator').find(c => c.getAttribute('type') === t)?.textContent.trim() || '';
  const sc = {
    title: kt(kid(root, 'work'), 'work-title') || kt(root, 'movement-title') || credit('title'), subtitle: credit('subtitle'),
    composer: cr('composer') || credit('composer'), lyricist: cr('lyricist') || credit('lyricist'), copyright: kt(id, 'rights'), parts: [], meas: [], groups: [],
  };
  if (!sc.title) { const c = kids(root, 'credit').find(c => kid(c, 'credit-words')); if (c) sc.title = kt(c, 'credit-words'); }
  const list = kid(root, 'part-list'), open = {}; let n = 0; const info = {};
  for (const c of list?.children || []) {
    if (c.tagName === 'part-group') {
      const num = c.getAttribute('number') || '1';
      if (c.getAttribute('type') === 'start') open[num] = { start: n, symbol: kt(c, 'group-symbol') || 'none', name: kt(c, 'group-name'), barline: kt(c, 'group-barline') || 'no' };
      else if (open[num]) { sc.groups.push({ ...open[num], end: n - 1 }); delete open[num]; }
    } else if (c.tagName === 'score-part') { info[c.getAttribute('id')] = c; n++; }
  }
  for (const pe of kids(root, 'part')) sc.parts.push(readPart(sc, pe, info[pe.getAttribute('id')]));
  const N = sc.meas.length;
  // Duración de cada compás: la nominal, salvo anacrusas y compases partidos.
  let time = { beats: 4, beatType: 4 };
  sc.meas.forEach((m, i) => {
    if (m.time) time = m.time;
    const real = Math.max(0, ...sc.parts.map(p => p.bars[i]?._len || 0)), nom = timeLen(time);
    m.len = real || nom;
  });
  for (const p of sc.parts) {
    while (p.bars.length < N) p.bars.push({ key: null, clefs: [], voices: {}, dirs: [], harm: [] });
    p.bars.forEach((b, i) => {
      delete b._len;
      const len = sc.meas[i].len;
      for (let s = 1; s <= p.staves; s++) if (!Object.values(b.voices).some(v => v.some(e => e.staff === s))) { let v = (s - 1) * 4 + 1; while (b.voices[v]) v++; b.voices[v] = [fullRest(len, s)]; }
      for (const v in b.voices) for (const e of b.voices[v]) if (e.full) e.d = len;
    });
    normVoices(p);
  }
  return sc;
}

/** Garantiza que la voz 1-4 sea del pentagrama 1, 5-8 del 2, etc. */
function normVoices(p) {
  for (const b of p.bars) {
    const out = {}, used = {};
    for (const v of Object.keys(b.voices).map(Number).sort((a, c) => a - c)) {
      const evs = b.voices[v], cnt = {}; for (const e of evs) if (!e.hide) cnt[e.staff] = (cnt[e.staff] || 0) + 1;
      const st = +(Object.entries(cnt).sort((a, c) => c[1] - a[1])[0]?.[0] || evs[0]?.staff || 1);
      let k = (st - 1) * 4 + 1; while (out[k]) k++;
      if (k > st * 4) continue;
      out[k] = evs; used[st] = 1;
    }
    b.voices = out;
  }
}

function timewise(doc, root) {
  const out = doc.createElement('score-partwise');
  for (const c of [...root.children]) if (c.tagName !== 'measure') out.appendChild(c.cloneNode(true));
  const parts = {};
  for (const m of kids(root, 'measure')) for (const p of kids(m, 'part')) {
    const id = p.getAttribute('id'); if (!parts[id]) { parts[id] = doc.createElement('part'); parts[id].setAttribute('id', id); out.appendChild(parts[id]); }
    const me = doc.createElement('measure'); for (const a of m.attributes) me.setAttribute(a.name, a.value);
    for (const c of [...p.childNodes]) me.appendChild(c.cloneNode(true)); parts[id].appendChild(me);
  }
  return out;
}

function readPart(sc, pe, inf) {
  const p = { id: uid('P'), name: kt(inf, 'part-name') || 'Parte', abbr: kt(inf, 'part-abbreviation'), prog: +txt(inf, 'midi-program') || 1, perc: false, tr: null, staves: 1, vol: 0.8, pan: 0, mute: false, solo: false, bars: [] };
  if (/^(musicxml|mxl|part[- ]?name)?$/i.test(p.name.trim())) p.name = 'Parte ' + (sc.parts.length + 1);
  const mi = inf?.querySelector('midi-instrument'); if (txt(mi, 'midi-channel') === '10') p.perc = true;
  if (txt(mi, 'volume')) p.vol = Math.min(1, +txt(mi, 'volume') / 100) || 0.8;
  if (txt(mi, 'pan')) p.pan = Math.max(-1, Math.min(1, +txt(mi, 'pan') / 90)) || 0;
  const unp = {}; inf?.querySelectorAll('midi-instrument').forEach(x => { const u = txt(x, 'midi-unpitched'); if (u) unp[x.getAttribute('id')] = +u - 1; });
  let div = 1;
  kids(pe, 'measure').forEach((me, i) => {
    let M = sc.meas[i]; if (!M) { M = newMeas(); sc.meas.push(M); }
    if (me.getAttribute('implicit') === 'yes') M.implicit = true;
    const b = { key: null, clefs: [], voices: {}, dirs: [], harm: [], _len: 0 }, pos = {};
    let t = 0, last = null;
    const V = v => b.voices[v] || (pos[v] = 0, b.voices[v] = []);
    for (const el of me.children) {
      switch (el.tagName) {
        case 'attributes': {
          const d = +kt(el, 'divisions'); if (d) div = d;
          const ks = kids(el, 'key')[0];
          if (ks && kid(ks, 'fifths')) b.key = { fifths: +kt(ks, 'fifths') || 0, mode: kt(ks, 'mode') || undefined };
          const ti = kid(el, 'time');
          if (ti && kid(ti, 'beats')) { const bs = kids(ti, 'beats').map(x => x.textContent.split('+').reduce((a, c) => a + +c, 0)), bt = kids(ti, 'beat-type').map(x => +x.textContent); const mx = Math.max(...bt); M.time = { beats: bs.reduce((a, c, j) => a + c * mx / bt[j], 0), beatType: mx }; const sy = ti.getAttribute('symbol'); if (sy === 'common' || sy === 'cut') M.time.symbol = sy; }
          if (kid(el, 'staves')) p.staves = Math.max(p.staves, +kt(el, 'staves') || 1);
          for (const c of kids(el, 'clef')) { const s = kt(c, 'sign'); b.clefs.push({ staff: +(c.getAttribute('number') || 1), t, sign: s, line: +kt(c, 'line') || (s === 'G' ? 2 : s === 'F' ? 4 : s === 'C' ? 3 : 0), oct: +kt(c, 'clef-octave-change') || 0 }); if (s === 'percussion') p.perc = true; }
          const tr = kid(el, 'transpose');
          if (tr && !p.tr) { const o = +kt(tr, 'octave-change') || 0, c = (+kt(tr, 'chromatic') || 0) + 12 * o, d2 = (+kt(tr, 'diatonic') || 0) + 7 * o; if (c || d2) p.tr = { c, d: d2 }; }
          const ms = kid(el, 'measure-style'); if (ms && kid(ms, 'multiple-rest')) b.multi = +kt(ms, 'multiple-rest');
          break;
        }
        case 'backup': t = Math.max(0, t - Math.round(+kt(el, 'duration') * Q / div)); break;
        case 'forward': t += Math.round(+kt(el, 'duration') * Q / div); break;
        case 'note': {
          const v = +kt(el, 'voice') || 1, staff = +kt(el, 'staff') || 1, grace = kid(el, 'grace'), dur = Math.round(+kt(el, 'duration') * Q / div) || 0;
          if (staff > p.staves) p.staves = staff;
          if (kid(el, 'cue') && !dur) break;
          const vv = V(v);
          if (kid(el, 'chord') && last && !last.rest) { const n = readNote(el, unp); last.notes.push(n); marks(last, el); break; }
          if (!grace && t > pos[v] + 1) { const gap = t - pos[v]; vv.push({ id: uid('e'), type: typeOf(gap)[0], dots: typeOf(gap)[1], tup: null, d: gap, rest: true, hide: true, notes: [], staff, gap: true }); pos[v] = t; }
          const re = kid(el, 'rest'), tm = kid(el, 'time-modification');
          let type = kt(el, 'type'), dots = kids(el, 'dot').length;
          const tup = tm ? { a: +kt(tm, 'actual-notes') || 3, n: +kt(tm, 'normal-notes') || 2 } : null;
          if (type === '256th' || type === '512th' || type === '1024th') type = '128th';
          if (!TYPES[type]) [type, dots] = typeOf(tup ? dur * tup.a / tup.n : dur);
          const ev = { id: uid('e'), type, dots, tup: tup && tup.a !== tup.n ? tup : null, d: grace ? 0 : dur, rest: !!re, notes: re ? [] : [readNote(el, unp)], staff };
          if (grace) ev.grace = grace.getAttribute('slash') === 'yes' ? 'slash' : 'plain';
          if (re && (re.getAttribute('measure') === 'yes')) ev.full = true;
          if (el.getAttribute('print-object') === 'no') ev.hide = true;
          const st = kt(el, 'stem'); if (st) ev.stem = st;
          const be = kids(el, 'beam').find(x => (x.getAttribute('number') || '1') === '1'); if (be && ['begin', 'continue', 'end'].includes(be.textContent.trim())) ev.beam = be.textContent.trim();
          for (const l of kids(el, 'lyric')) (ev.lyr ||= []).push({ n: +(l.getAttribute('number') || 1) || 1, text: kids(l, 'text').map(x => x.textContent).join(' '), syl: kt(l, 'syllabic') || 'single', ext: !!kid(l, 'extend') });
          marks(ev, el);
          vv.push(ev); last = ev; if (!grace) { t += dur; pos[v] = t; b._len = Math.max(b._len, t); }
          break;
        }
        case 'direction': readDir(el, b, t + Math.round((+kt(el, 'offset') || 0) * Q / div)); break;
        case 'harmony': b.harm.push({ id: uid('h'), t: t + Math.round((+kt(el, 'offset') || 0) * Q / div), staff: +kt(el, 'staff') || 1, ...readHarm(el) }); break;
        case 'barline': {
          const loc = el.getAttribute('location') || 'right', o = {}, k = loc === 'left' ? 'barL' : loc === 'right' ? 'barR' : null; if (!k) break;
          if (kt(el, 'bar-style') && kt(el, 'bar-style') !== 'regular') o.style = kt(el, 'bar-style');
          const r = kid(el, 'repeat'); if (r) { o.repeat = r.getAttribute('direction'); if (r.getAttribute('times')) o.times = +r.getAttribute('times'); }
          const e = kid(el, 'ending'); if (e) o.ending = { type: e.getAttribute('type'), n: e.getAttribute('number') || '1', text: e.textContent.trim() };
          if (Object.keys(o).length) M[k] = { ...(M[k] || {}), ...o };
          if (kid(el, 'fermata')) o.ferm = true;
          break;
        }
        case 'print': if (el.getAttribute('new-system') === 'yes') M.sys = true; if (el.getAttribute('new-page') === 'yes') M.page = true; break;
        case 'sound': if (el.getAttribute('tempo')) b.dirs.push({ id: uid('d'), t, staff: 1, k: 'sound', v: { tempo: +el.getAttribute('tempo') } }); break;
      }
    }
    if (!Object.keys(b.voices).length && p.staves) b.voices = {};
    p.bars.push(b);
  });
  return p;
}
const typeOf = d => { for (const t in TYPES) for (const dots of [0, 1, 2]) if (Math.abs(nominal(t, dots) - d) < 2) return [t, dots]; let b = 'quarter'; for (const t in TYPES) if (TYPES[t] <= d) { b = t; break; } return [b, 0]; };

function readNote(el, unp) {
  const pi = kid(el, 'pitch'), un = kid(el, 'unpitched');
  const n = pi ? { id: uid(), s: kt(pi, 'step'), a: +kt(pi, 'alter') || 0, o: +kt(pi, 'octave') } : { id: uid(), s: kt(un, 'display-step') || 'B', a: 0, o: +(kt(un, 'display-octave') || 4), un: true };
  if (un) { const ins = kid(el, 'instrument')?.getAttribute('id'); if (ins && unp[ins] != null) n.midi = unp[ins]; }
  if (n.a % 1) n.a = Math.trunc(n.a);
  const ac = kid(el, 'accidental');
  if (ac) { const v = { sharp: 1, flat: -1, natural: 0, 'double-sharp': 2, 'sharp-sharp': 2, 'flat-flat': -2 }[ac.textContent.trim()]; if (v != null) { n.acc = { v }; if (ac.getAttribute('parentheses') === 'yes' || ac.getAttribute('cautionary') === 'yes') n.acc.par = 1; n.acc.force = 1; } }
  for (const x of kids(el, 'tie')) x.getAttribute('type') === 'start' ? n.ts = true : n.te = true;
  for (const x of el.querySelectorAll('notations > tied')) { const ty = x.getAttribute('type'); if (ty === 'start') n.ts = true; else if (ty === 'stop') n.te = true; }
  const h = kt(el, 'notehead'); if (h && h !== 'normal') n.head = h;
  return n;
}
function marks(ev, el) {
  for (const no of kids(el, 'notations')) for (const c of no.children) {
    if (c.tagName === 'slur') { const ty = c.getAttribute('type'); if (ty !== 'continue') (ev.slur ||= []).push({ k: ty, n: c.getAttribute('number') || '1' }); }
    else if (c.tagName === 'articulations') for (const a of c.children) { if (ARTS.has(a.tagName) && !(ev.art ||= []).includes(a.tagName)) ev.art.push(a.tagName); }
    else if (c.tagName === 'ornaments') for (const a of c.children) { if (ORNS.has(a.tagName)) (ev.art ||= []).push(a.tagName); else if (a.tagName === 'tremolo') ev.trem = { n: +a.textContent || 3, k: a.getAttribute('type') || 'single' }; else (ev.orn ||= []).push(raw(a)); }
    else if (c.tagName === 'fermata') ev.ferm = c.getAttribute('type') === 'inverted' ? 'inverted' : 'upright';
    else if (c.tagName === 'arpeggiate') ev.arp = true;
    else if (c.tagName === 'tuplet') { const k = c.getAttribute('type'); if (ev.tup) { if (k === 'start') ev.tup.s = (ev.tup.s || 0) + 1; else ev.tup.e = (ev.tup.e || 0) + 1; } }
    else if (c.tagName === 'technical' || c.tagName === 'glissando' || c.tagName === 'slide') (ev.raw ||= []).push(raw(c));
  }
}
function readDir(el, b, t) {
  const staff = +kt(el, 'staff') || 1, place = el.getAttribute('placement') || '', snd = kid(el, 'sound');
  const base = { t: Math.max(0, t), staff, place }, add = (k, v, x) => b.dirs.push({ id: uid('d'), ...base, k, v, ...(x ? { x } : {}) });
  const tempo = snd?.getAttribute('tempo'); let used = false;
  for (const [a, k] of [['dacapo', 'dacapo'], ['dalsegno', 'dalsegno'], ['fine', 'fine'], ['tocoda', 'tocoda']]) if (snd?.hasAttribute(a)) base.jump = k;
  const words = [];
  for (const dt of kids(el, 'direction-type')) for (const c of dt.children) {
    if (c.tagName === 'dynamics') { for (const d of c.children) add('dyn', d.tagName === 'other-dynamics' ? d.textContent : d.tagName); }
    else if (c.tagName === 'wedge') { const ty = c.getAttribute('type'); if (ty !== 'continue') add('wedge', ty, c.getAttribute('number') || '1'); }
    else if (c.tagName === 'words') words.push(c);
    else if (c.tagName === 'metronome') { const un = kt(c, 'beat-unit'), pm = parseFloat(kt(c, 'per-minute').replace(/[^\d.]/g, '')); if (un && pm && kids(c, 'beat-unit').length === 1) { add('tempo', { bpm: pm, unit: un, dots: kids(c, 'beat-unit-dot').length, words: words.map(w => w.textContent).join(' ').trim() }); words.length = 0; used = true; } else add('raw', null, raw(c)); }
    else if (c.tagName === 'rehearsal') add('reh', c.textContent.trim());
    else if (c.tagName === 'segno' || c.tagName === 'coda') add(c.tagName, '');
    else if (c.tagName === 'octave-shift') add('oct', c.getAttribute('type'), c.getAttribute('size') || '8');
    else if (c.tagName === 'pedal') add('pedal', c.getAttribute('type'), c.getAttribute('line') || '');
  }
  const w = words.map(x => x.textContent).join('').replace(/\s+/g, ' ').trim();
  if (w) {
    const jump = base.jump || (/^d\.? ?c\.?|da capo/i.test(w) ? 'dacapo' : /^d\.? ?s\.?|dal segno/i.test(w) ? 'dalsegno' : /^fine$/i.test(w) ? 'fine' : /to coda|al coda$/i.test(w) && !/^d/i.test(w) ? 'tocoda' : '');
    add(jump || 'words', w, words[0].getAttribute('font-style') === 'italic' ? 'i' : words[0].getAttribute('font-weight') === 'bold' ? 'b' : '');
    if (tempo && !used) { b.dirs[b.dirs.length - 1].tempo = +tempo; used = true; }
  }
  if (tempo && !used) add('sound', { tempo: +tempo });
}
const KIND = { major: '', minor: 'm', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7', diminished: 'dim', 'diminished-seventh': 'dim7', augmented: 'aug', 'half-diminished': 'm7b5', 'suspended-fourth': 'sus4', 'suspended-second': 'sus2', 'major-sixth': '6', 'minor-sixth': 'm6', 'dominant-ninth': '9', 'major-ninth': 'maj9', 'minor-ninth': 'm9', 'dominant-11th': '11', 'dominant-13th': '13', 'major-minor': 'm(maj7)', 'augmented-seventh': 'aug7', power: '5' };
function readHarm(el) {
  const al = a => a > 0 ? '#'.repeat(a) : 'b'.repeat(-a), r = kid(el, 'root'), k = kid(el, 'kind'), b = kid(el, 'bass');
  if (!r) return { text: kt(el, 'numeral') || kt(el, 'function') || '' };
  let s = kt(r, 'root-step') + al(+kt(r, 'root-alter') || 0) + (KIND[k?.textContent.trim()] ?? k?.getAttribute('text') ?? '');
  for (const d of kids(el, 'degree')) s += (kt(d, 'degree-type') === 'subtract' ? 'no' : kt(d, 'degree-type') === 'add' && !+kt(d, 'degree-alter') ? 'add' : '') + al(+kt(d, 'degree-alter') || 0) + kt(d, 'degree-value');
  if (b) s += '/' + kt(b, 'bass-step') + al(+kt(b, 'bass-alter') || 0);
  return { text: s };
}
export function harmXML(h, staff, off = '') {
  const m = /^([A-G])([#b♯♭]*)(.*?)(?:\/([A-G])([#b♯♭]*))?$/.exec(h.text.trim());
  const al = s => [...(s || '')].reduce((a, c) => a + ('#♯'.includes(c) ? 1 : -1), 0), tag = (n, s, a) => `<${n}><${n}-step>${s}</${n}-step>${al(a) ? `<${n}-alter>${al(a)}</${n}-alter>` : ''}</${n}>`;
  if (!m) return `<harmony id="${h.id}"><root><root-step text="">C</root-step></root><kind text="${esc(h.text)}">none</kind>${off}</harmony>`;
  const suf = m[3] || '', kind = Object.keys(KIND).find(k => KIND[k] === suf) || (/^m(?!aj)/.test(suf) ? 'minor' : /^maj/.test(suf) ? 'major-seventh' : /^\d/.test(suf) ? 'dominant' : 'other');
  return `<harmony id="${h.id}">${tag('root', m[1], m[2])}<kind text="${esc(suf)}">${kind}</kind>${m[4] ? tag('bass', m[4], m[5]) : ''}${off}<staff>${staff}</staff></harmony>`;
}

/* ---------- Exportar ---------- */
const ACC = { 1: 'sharp', '-1': 'flat', 0: 'natural', 2: 'double-sharp', '-2': 'flat-flat' };
const DYN = new Set('p pp ppp pppp ppppp f ff fff ffff fffff mp mf sf sfp sfpp fp rf rfz sfz sffz fz n pf sfzp'.split(' '));
const beamsOf = t => Math.max(0, Math.round(Math.log2(Q / TYPES[t])));

/** opts: concert (sonido real), multi (agrupar silencios), hidden (para el grabador), breaks */
export function toMusicXML(sc, opts = {}) {
  opts = { ...opts, guide: guideMap(sc) }; if (opts.guide.size) opts.verses = new Map(sc.parts.map(p => { let m = 0; for (const b of p.bars) for (const v in b.voices) for (const e of b.voices[v]) for (const l of e.lyr || []) m = Math.max(m, l.n); return [p.id, m]; }));
  const o = [];
  o.push('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="4.0">');
  if (sc.title) o.push(`<work><work-title>${esc(sc.title)}</work-title></work>`);
  if (opts.head) o.push(`<movement-title>${esc(sc.title || ' ')}</movement-title>`);
  else if (sc.subtitle && opts.partName == null) o.push(`<movement-title>${esc(sc.subtitle)}</movement-title>`);
  o.push('<identification>');
  if (sc.composer) o.push(`<creator type="composer">${esc(sc.composer)}</creator>`);
  if (sc.lyricist) o.push(`<creator type="lyricist">${esc(sc.lyricist)}</creator>`);
  if (sc.copyright) o.push(`<rights>${esc(sc.copyright)}</rights>`);
  o.push('<encoding><software>Atril</software></encoding></identification>');
  const cred = (t, s, sz, j, v, y) => s ? o.push(`<credit page="1"><credit-type>${t}</credit-type><credit-words font-size="${sz}" justify="${j}" halign="${j}" valign="${v}" default-x="${j === 'center' ? 600 : j === 'right' ? 1130 : 70}" default-y="${y}">${esc(s)}</credit-words></credit>`) : 0;
  if (opts.credits !== false) { cred('title', sc.title, 22, 'center', 'top', 1620); cred('subtitle', sc.subtitle, 13, 'center', 'top', 1570); cred('part name', opts.partName, 12, 'left', 'top', 1620); cred('composer', sc.composer, 11, 'right', 'bottom', 1530); cred('lyricist', sc.lyricist, 11, 'left', 'bottom', 1530); }
  o.push('<part-list>');
  sc.parts.forEach((p, i) => {
    (sc.groups || []).forEach((g, k) => { if (g.start === i) o.push(`<part-group type="start" number="${k + 1}">${g.name ? `<group-name>${esc(g.name)}</group-name>` : ''}<group-symbol>${g.symbol || 'bracket'}</group-symbol><group-barline>${g.barline || 'yes'}</group-barline></part-group>`); });
    const ch = p.perc ? 10 : (i % 15) + (i % 15 >= 9 ? 2 : 1);
    o.push(`<score-part id="P${i + 1}"><part-name>${esc(p.name)}</part-name>${p.abbr ? `<part-abbreviation>${esc(p.abbr)}</part-abbreviation>` : ''}<score-instrument id="P${i + 1}-I1"><instrument-name>${esc(p.name)}</instrument-name></score-instrument><midi-instrument id="P${i + 1}-I1"><midi-channel>${ch}</midi-channel><midi-program>${p.prog}</midi-program><volume>${Math.round(p.vol * 100)}</volume><pan>${Math.round(p.pan * 90)}</pan></midi-instrument></score-part>`);
    (sc.groups || []).forEach((g, k) => { if (g.end === i) o.push(`<part-group type="stop" number="${k + 1}"/>`); });
  });
  o.push('</part-list>');
  sc.parts.forEach((p, i) => { o.push(`<part id="P${i + 1}">`); writePart(sc, p, i, opts, o); o.push('</part>'); });
  o.push('</score-partwise>');
  return o.join('\n');
}

const emptyBar = (sc, p, i) => {
  const b = p.bars[i], m = sc.meas[i];
  return Object.values(b.voices).every(v => v.every(e => e.rest && !e.ferm)) && !b.dirs.some(d => d.k !== 'sound') && !b.harm.length;
};
export function restRun(sc, p, i) {
  let k = i;
  while (k < sc.meas.length && emptyBar(sc, p, k)) {
    const m = sc.meas[k];
    if (k > i && (m.time || p.bars[k].key || p.bars[k].clefs.length || m.barL)) break;
    k++;
    if (m.barR) break;
  }
  return k - i;
}

function writePart(sc, p, pi, opts, o) {
  let skip = 0;
  sc.meas.forEach((m, i) => {
    const b = p.bars[i];
    o.push(`<measure number="${m.implicit && i === 0 ? 0 : i + (sc.meas[0].implicit ? 0 : 1)}"${m.implicit ? ' implicit="yes"' : ''} id="${m.id}${pi ? '_' + pi : ''}">`);
    if (i && (m.page || m.sys) && opts.breaks !== false) o.push(`<print${m.page ? ' new-page="yes"' : ' new-system="yes"'}/>`);
    if (m.barL) writeBar(o, 'left', m.barL, pi);
    const at = [];
    if (i === 0) at.push(`<divisions>${Q}</divisions>`);
    if (b.key || i === 0) at.push(`<key><fifths>${b.key?.fifths ?? 0}</fifths>${b.key?.mode ? `<mode>${b.key.mode}</mode>` : ''}</key>`);
    if (m.time) at.push(`<time${m.time.symbol ? ` symbol="${m.time.symbol}"` : ''}><beats>${m.time.beats}</beats><beat-type>${m.time.beatType}</beat-type></time>`);
    if (i === 0 && p.staves > 1) at.push(`<staves>${p.staves}</staves>`);
    const c0 = b.clefs.filter(c => c.t <= 0).map(c => ({ ...c }));
    if (i === 0) for (let s = 1; s <= p.staves; s++) if (!c0.some(c => c.staff === s)) c0.push({ staff: s, t: 0, sign: s === 2 ? 'F' : 'G', line: s === 2 ? 4 : 2, oct: 0 });
    for (const c of c0) at.push(clefXML(c, p));
    if (i === 0 && p.tr && (p.tr.c || p.tr.d)) at.push(trXML(p.tr));
    if (opts.multi && !skip) { const r = restRun(sc, p, i); if (r > 1) { at.push(`<measure-style><multiple-rest>${r}</multiple-rest></measure-style>`); skip = r; } }
    if (skip) skip--;
    if (at.length) o.push(`<attributes>${at.join('')}</attributes>`);

    const pend = [...b.dirs.map(d => ({ t: d.t, staff: d.staff || 1, x: off => dirXML(d, off) })), ...b.harm.map(h => ({ t: h.t, staff: h.staff || 1, x: off => harmXML(h, h.staff || 1, off) }))].sort((a, c) => a.t - c.t);
    const clefs = b.clefs.filter(c => c.t > 0).sort((a, c) => a.t - c.t);
    const vs = Object.keys(b.voices).map(Number).sort((a, c) => a - c); let pos = 0;
    vs.forEach((v, vi) => {
      const evs = b.voices[v]; if (!evs.length) return;
      if (pos > 0) o.push(`<backup><duration>${pos}</duration></backup>`); pos = 0;
      const st = voiceStaff(v), multiV = vs.filter(x => voiceStaff(x) === st).length > 1, cur = {};
      const flush = lim => {
        for (let k = 0; k < clefs.length;) if (clefs[k].staff === st && clefs[k].t <= lim) { o.push(`<attributes>${clefXML(clefs[k], p)}</attributes>`); clefs.splice(k, 1); } else k++;
        for (let k = 0; k < pend.length;) if ((pend[k].staff === st || vi === vs.length - 1) && pend[k].t <= lim) { const df = pend[k].t - pos; o.push(pend[k].x(df ? `<offset>${df}</offset>` : '')); pend.splice(k, 1); } else k++;
      };
      evs.forEach((e, ei) => {
        flush(pos + 0.5);
        if (e.gap || (e.hide && e.rest && !e.tup)) { o.push(`<forward><duration>${e.d}</duration></forward>`); pos += e.d; return; }
        writeEv(o, e, v, evs, ei, p, multiV, opts);
        if (!e.grace) { const nx = pos + e.d; for (const x of pend) if ((x.staff === st || vi === vs.length - 1) && x.t > pos + 0.5 && x.t < nx - 0.5) { /* se emite con desplazamiento negativo antes del siguiente */ } pos = nx; }
      });
      if (vi === vs.length - 1 || !vs.slice(vi + 1).some(x => voiceStaff(x) === st)) flush(Infinity);
    });
    if (m.barR) writeBar(o, 'right', m.barR, pi);
    o.push('</measure>');
  });
}
const trXML = tr => { const oc = Math.trunc(tr.c / 12); return `<transpose><diatonic>${tr.d - oc * 7}</diatonic><chromatic>${tr.c - oc * 12}</chromatic>${oc ? `<octave-change>${oc}</octave-change>` : ''}</transpose>`; };
const clefXML = (c, p) => `<clef${p.staves > 1 ? ` number="${c.staff}"` : ''}><sign>${c.sign}</sign>${c.line ? `<line>${c.line}</line>` : ''}${c.oct ? `<clef-octave-change>${c.oct}</clef-octave-change>` : ''}</clef>`;
function writeBar(o, loc, b, pi) {
  const en = b.ending, x = [];
  const style = b.repeat === 'backward' ? 'light-heavy' : b.repeat === 'forward' ? 'heavy-light' : b.style;
  if (style) x.push(`<bar-style>${style}</bar-style>`);
  if (en && pi === 0) x.push(`<ending number="${esc(en.n)}" type="${en.type}">${en.type === 'start' ? esc(en.text || en.n + '.') : ''}</ending>`);
  if (b.repeat) x.push(`<repeat direction="${b.repeat}"${b.times ? ` times="${b.times}"` : ''}/>`);
  if (x.length) o.push(`<barline location="${loc}">${x.join('')}</barline>`);
}
function dirXML(d, off) {
  const pl = d.place || ({ dyn: 'below', wedge: 'below', pedal: 'below' }[d.k] || 'above'), w = (d, a = '') => `<words${a}>${esc(d)}</words>`;
  let t = '', snd = '';
  switch (d.k) {
    case 'dyn': t = `<dynamics>${DYN.has(d.v) ? `<${d.v}/>` : `<other-dynamics>${esc(d.v)}</other-dynamics>`}</dynamics>`; break;
    case 'wedge': t = `<wedge type="${d.v}" number="${d.x || 1}"/>`; break;
    case 'tempo': t = `<metronome><beat-unit>${d.v.unit || 'quarter'}</beat-unit>${'<beat-unit-dot/>'.repeat(d.v.dots || 0)}<per-minute>${d.v.bpm}</per-minute></metronome>`; if (d.v.words) t = w(d.v.words, ' font-weight="bold"') + '</direction-type><direction-type>' + t; snd = `<sound tempo="${+(d.v.bpm * nominal(d.v.unit || 'quarter', d.v.dots || 0) / Q).toFixed(3)}"/>`; break;
    case 'reh': t = `<rehearsal font-weight="bold">${esc(d.v)}</rehearsal>`; break;
    case 'segno': case 'coda': t = `<${d.k}/>`; snd = `<sound ${d.k}="1"/>`; break;
    case 'oct': t = `<octave-shift type="${d.v}" size="${d.x || 8}"/>`; break;
    case 'pedal': t = `<pedal type="${d.v}"${d.x ? ` line="${d.x}"` : ''}/>`; break;
    case 'dacapo': t = w(d.v || 'D.C.', ' font-weight="bold"'); snd = '<sound dacapo="yes"/>'; break;
    case 'dalsegno': t = w(d.v || 'D.S.', ' font-weight="bold"'); snd = '<sound dalsegno="1"/>'; break;
    case 'fine': t = w(d.v || 'Fine', ' font-weight="bold"'); snd = '<sound fine="yes"/>'; break;
    case 'tocoda': t = w(d.v || 'To Coda', ' font-weight="bold"'); snd = '<sound tocoda="1"/>'; break;
    case 'words': t = w(d.v, d.x === 'i' ? ' font-style="italic"' : d.x === 'b' ? ' font-weight="bold"' : ''); if (d.tempo) snd = `<sound tempo="${d.tempo}"/>`; break;
    case 'sound': return `<sound tempo="${d.v.tempo}"/>`;
    case 'raw': t = d.x; break;
  }
  return `<direction id="${d.id}" placement="${pl}"><direction-type>${t}</direction-type>${off}<staff>${d.staff || 1}</staff>${snd}</direction>`;
}
function writeEv(o, e, v, evs, ei, p, multiV, opts) {
  const list = e.rest ? [null] : [...e.notes].sort((a, b) => (a.o * 7 + 'CDEFGAB'.indexOf(a.s)) - (b.o * 7 + 'CDEFGAB'.indexOf(b.s)));
  list.forEach((n, k) => {
    const x = [`<note id="${n ? n.id : e.id}"${n?.col || e.col ? ` color="${n?.col || e.col}"` : ''}${e.hide && e.rest ? ' print-object="no"' : ''}>`];
    if (e.grace) x.push(e.grace === 'slash' ? '<grace slash="yes"/>' : '<grace/>');
    if (k) x.push('<chord/>');
    if (!n) x.push(e.full ? '<rest measure="yes"/>' : '<rest/>');
    else if (p.perc || n.un) x.push(`<unpitched><display-step>${n.s}</display-step><display-octave>${n.o}</display-octave></unpitched>`);
    else x.push(`<pitch><step>${n.s}</step>${n.a ? `<alter>${n.a}</alter>` : ''}<octave>${n.o}</octave></pitch>`);
    if (!e.grace) x.push(`<duration>${e.d}</duration>`);
    if (n?.te) x.push('<tie type="stop"/>'); if (n?.ts) x.push('<tie type="start"/>');
    x.push(`<voice>${v}</voice>`);
    if (!e.full) x.push(`<type>${e.type}</type>${'<dot/>'.repeat(e.dots)}`);
    if (n?.acc && !p.perc) x.push(`<accidental${n.acc.par ? ' parentheses="yes"' : ''}>${ACC[n.acc.v] || 'natural'}</accidental>`);
    if (e.tup) x.push(`<time-modification><actual-notes>${e.tup.a}</actual-notes><normal-notes>${e.tup.n}</normal-notes></time-modification>`);
    if (n) {
      if (TYPES[e.type] < 4 * Q) { const stem = e.stem || (multiV ? ((v - 1) % 2 ? 'down' : 'up') : ''); if (stem) x.push(`<stem>${stem}</stem>`); }
      if (n.head) x.push(`<notehead>${n.head}</notehead>`);
    }
    x.push(`<staff>${e.staff}</staff>`);
    if (!k && e.beam && !e.rest) x.push(beamXML(e, evs, ei));
    const N = [];
    if (n?.te) N.push('<tied type="stop"/>'); if (n?.ts) N.push('<tied type="start"/>');
    if (!k) {
      for (const s of e.slur || []) N.push(`<slur type="${s.k}" number="${s.n}"/>`);
      if (e.tup?.e) for (let q = 0; q < e.tup.e; q++) N.push(`<tuplet type="stop" number="${q + 1}"/>`);
      if (e.tup?.s) for (let q = 0; q < e.tup.s; q++) N.push(`<tuplet type="start" number="${q + 1}" bracket="${e.beam ? 'no' : 'yes'}"/>`);
      const orn = (e.art || []).filter(a => ORNS.has(a)), art = (e.art || []).filter(a => !ORNS.has(a));
      if (orn.length || e.trem || e.orn) N.push(`<ornaments>${orn.map(a => `<${a}/>`).join('')}${(e.orn || []).join('')}${e.trem ? `<tremolo type="${e.trem.k}">${e.trem.n}</tremolo>` : ''}</ornaments>`);
      for (const r of e.raw || []) N.push(r);
      if (art.length) N.push(`<articulations>${art.map(a => `<${a}/>`).join('')}</articulations>`);
      if (e.ferm) N.push(`<fermata type="${e.ferm}"/>`);
    }
    if (e.arp) N.push('<arpeggiate/>');
    if (N.length) x.push(`<notations>${N.join('')}</notations>`);
    if (!k) for (const l of e.lyr || []) if (l.text || l.ext) x.push(`<lyric number="${l.n}"><syllabic>${l.syl || 'single'}</syllabic><text>${esc(l.text)}</text>${l.ext ? '<extend/>' : ''}</lyric>`);
    const G = !k && opts.guide?.get(e.id); if (G) { const n0 = G.pos === 'below' ? Math.max(0, ...(e.lyr || []).map(l => l.n), opts.verses?.get(p.id) || 0) : 0; G.L.forEach((t, i) => x.push(`<lyric number="${n0 + i + 1}" placement="${G.pos}"><syllabic>single</syllabic><text font-weight="bold">${opts.head ? '\u2060' : ''}${esc(t)}</text></lyric>`)); }
    x.push('</note>'); o.push(x.join(''));
  });
}
function beamXML(e, evs, ei) {
  const near = dir => { for (let i = ei + dir; evs[i]; i += dir) { const x = evs[i]; if (x.grace !== e.grace && (x.grace || e.grace)) continue; if (x.rest) { continue; } return x.beam ? x : null; } return null; };
  const n = beamsOf(e.type), pv = e.beam !== 'begin' ? near(-1) : null, nx = e.beam !== 'end' ? near(1) : null, np = pv ? beamsOf(pv.type) : 0, nn = nx ? beamsOf(nx.type) : 0;
  let s = '';
  for (let k = 1; k <= n; k++) { const l = np >= k, r = nn >= k; s += `<beam number="${k}">${l && r ? 'continue' : r ? 'begin' : l ? 'end' : pv ? 'backward hook' : 'forward hook'}</beam>`; }
  return s;
}

/* ---------- MXL ---------- */
export async function readMXL(buf) {
  const zip = await JSZip.loadAsync(buf);
  let path = null; const c = zip.file('META-INF/container.xml');
  if (c) path = new DOMParser().parseFromString(await c.async('string'), 'text/xml').querySelector('rootfile')?.getAttribute('full-path');
  const f = (path && zip.file(path)) || Object.values(zip.files).find(f => /\.(musicxml|xml)$/i.test(f.name) && !/META-INF/.test(f.name));
  if (!f) throw new Error('El .mxl no contiene ninguna partitura.');
  return decodeXML(await f.async('uint8array'));
}
export function decodeXML(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8);
  const head = new TextDecoder('latin1').decode(u8.slice(0, 120)), enc = /encoding=["']([\w-]+)["']/.exec(head)?.[1] || 'utf-8';
  try { return new TextDecoder(/utf-16/i.test(enc) ? 'utf-8' : enc).decode(u8); } catch { return new TextDecoder().decode(u8); }
}
export async function writeMXL(xml) {
  const z = new JSZip();
  z.file('mimetype', 'application/vnd.recordare.musicxml', { compression: 'STORE' });
  z.file('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>');
  z.file('score.musicxml', xml);
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
