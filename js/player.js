import { Q, midiOf, walk, unfold, nominal, timeAt, keyAt, keyAlter, diatonic, fromDiatonic } from './model.js';
import { drumMidi } from './midi.js';
import * as SND from './sound.js';
import * as SYN from './synth.js';
import { audioOf, breathe, perform } from './human.js';

const DYN = { pppp: .16, ppp: .22, pp: .32, p: .44, mp: .56, mf: .68, f: .8, ff: .92, fff: 1, ffff: 1, sf: .92, sfz: .95, sffz: 1, fz: .9, fp: .6, rf: .85, rfz: .88, sfp: .6 };

/** Interpreta la partitura: repeticiones, ligaduras, dinámicas, articulaciones y tempo. Con `live`, también el rubato y el swing elegidos. */
export function buildTimeline(sc, live) {
  const A = live ? audioOf(sc) : { rub: 0, swing: sc.swing ? .84 : 0 };
  const order = unfold(sc), bars = [], tempos = [], notes = [], marks = [], holds = []; let T = 0;
  for (const mi of order) { bars.push({ t: T, mi, len: sc.meas[mi].len }); T += sc.meas[mi].len; }
  bars.forEach(b => { for (const p of sc.parts) for (const d of p.bars[b.mi].dirs) { const bpm = d.k === 'tempo' ? d.v.bpm * nominal(d.v.unit || 'quarter', d.v.dots || 0) / Q : d.k === 'sound' ? d.v.tempo : d.tempo; if (bpm > 0) tempos.push({ t: b.t + d.t, bpm }); } });
  tempos.sort((a, b) => a.t - b.t); if (!tempos.length || tempos[0].t > 0) tempos.unshift({ t: 0, bpm: tempos[0]?.bpm || 100 });
  sc.parts.forEach((p, pi) => {
    const pts = {}, open = {}, slur = {};
    bars.forEach(b => { for (const d of p.bars[b.mi].dirs) if (d.k === 'dyn' || d.k === 'wedge') for (let s = 1; s <= p.staves; s++) if (p.staves === 2 && d.staff === 2 && s === 1 ? false : true) (pts[s] ||= []).push({ t: b.t + d.t, ...(d.k === 'dyn' ? { v: DYN[d.v] || .68, hit: /^s?f+z|^sf|^rf/.test(d.v) } : { w: d.v }) }); });
    for (const s in pts) { const L = pts[s].sort((a, c) => a.t - c.t); let cur = .68; for (let i = 0; i < L.length; i++) { const x = L[i]; if (x.v != null) { if (!x.hit) cur = x.v; x.cur = x.hit ? cur : x.v; } else if (x.w !== 'stop') { let e = L.slice(i + 1).find(q => q.w === 'stop') || { t: x.t + 4 * Q }; const nx = L.slice(i + 1).find(q => q.v != null && !q.hit && q.t <= e.t + Q); x.from = cur; x.to = nx ? nx.v : Math.max(.2, Math.min(1, cur + (x.w === 'crescendo' ? .2 : -.2))); x.end = e.t; cur = x.to; } } }
    const level = (s, t) => { let v = .68; for (const x of pts[s] || []) { if (x.t > t + 1) break; if (x.v != null) v = x.hit && Math.abs(x.t - t) > 2 ? x.cur : x.v; else if (x.from != null) v = t >= x.end ? x.to : x.from + (x.to - x.from) * (t - x.t) / Math.max(1, x.end - x.t); } return v; };
    for (const b of bars) {
      const bar = p.bars[b.mi], tm = timeAt(sc, b.mi);
      for (const v in bar.voices) {
        let gr = [];
        for (const [e, t0] of walk(bar.voices[v])) {
          const t = b.t + t0; if (e.grace) { if (!e.rest) gr.push(e); continue; }
          if (!e.hide || !e.rest) marks.push({ t, d: e.d, ids: e.rest ? [e.id] : e.notes.map(n => n.id), pi, mi: b.mi });
          if (e.rest) { gr = []; continue; }
          let vel = level(e.staff, t); const A = e.art || [];
          if (A.includes('accent')) vel = Math.min(1, vel + .14); if (A.includes('strong-accent')) vel = Math.min(1, vel + .2); if (t0 === 0) vel = Math.min(1, vel + .03);
          const leg = Object.keys(slur).length > 0, stc = A.some(a => /^stacc/.test(a)) && !A.includes('tenuto'); for (const s of e.slur || []) if (s.k === 'stop') delete slur[s.n]; for (const s of e.slur || []) if (s.k === 'start') slur[s.n] = 1;
          let g = Object.keys(slur).length ? 1.02 : .93; if (A.includes('staccato')) g = A.includes('tenuto') ? .75 : .5; else if (A.includes('staccatissimo')) g = .3; else if (A.includes('tenuto')) g = 1; else if (A.includes('strong-accent')) g = .8;
          if (gr.length) { const gd = Math.min(Q / 8, Q / 5 / gr.length); gr.forEach((x, i) => x.notes.forEach(n => notes.push({ pi, t: Math.max(0, t - gd * (gr.length - i)), d: gd, m: snd(p, n), vel: vel * .85, id: n.id }))); gr = []; }
          if (e.ferm && !holds.includes(t)) { holds.push(t); marks.at(-1).ferm = true; }
          const ns = [...e.notes].sort((a, c) => midiOf(a) - midiOf(c));
          ns.forEach((n, i) => {
            const m = snd(p, n), at = t + (e.arp ? i * Q / 14 : 0), k = m + '/' + e.staff;
            if (n.te && open[k] && Math.abs(open[k].end - t) < 3) { const o = open[k]; o.d = t + e.d * (n.ts ? 1 : g) - o.t; o.end = t + e.d; o.lnk = Object.keys(slur).length > 0; if (!n.ts) delete open[k]; return; }
            const orn = A.find(a => /trill|mordent|turn|shake/.test(a));
            if (orn && !n.ts && i === ns.length - 1) { const up = nb(p, b.mi, n, 1), dn = nb(p, b.mi, n, -1), st = Q / 8; let seq; if (/trill|shake/.test(orn)) { seq = []; for (let q = 0; q < Math.max(2, Math.floor(e.d / st)); q++) seq.push(q % 2 ? up : m); } else seq = orn === 'mordent' ? [m, dn, m] : orn === 'inverted-mordent' ? [m, up, m] : orn === 'turn' ? [up, m, dn, m] : [dn, m, up, m]; seq.forEach((q, j) => { const a = j * st, last = j === seq.length - 1; if (a < e.d) notes.push({ pi, t: at + a, d: last ? e.d * g - a : st, m: q, vel, id: n.id }); }); return; }
            if (e.trem?.k === 'single' && !n.ts) { const st = Q / 2 ** Math.min(3, e.trem.n); for (let a = 0; a < e.d - 1; a += st) notes.push({ pi, t: at + a, d: st * .95, m, vel: vel * (a ? .85 : 1), id: n.id, stc: true }); return; }
            const o = { pi, t: at, d: e.d * (n.ts ? 1 : g), m, vel, id: n.id, leg, stc, lnk: Object.keys(slur).length > 0 }; notes.push(o); if (n.ts) { o.end = t + e.d; open[k] = o; }
          });
        }
      }
    }
  });
  for (const t of holds) { const m = marks.filter(x => x.ferm && x.t === t), d = Math.min(...m.map(x => x.d)); let i = tempos.length - 1; while (i > 0 && tempos[i].t > t) i--; const bpm = tempos[i].bpm; tempos.push({ t, bpm: bpm / 1.8, f: 1 }, { t: t + d, bpm: [...tempos].filter(x => !x.f && x.t <= t + d).sort((a, b) => a.t - b.t).pop().bpm, f: 1 }); }
  tempos.sort((a, b) => a.t - b.t);
  if (A.rub > .01 && bars.length) { const f = breathe(sc, bars, T, A.rub), at = new Set(tempos.map(x => x.t)); for (let t = 0; t < T; t += Q) at.add(t); let i = 0; const L = [...at].sort((a, b) => a - b).map(t => { while (i < tempos.length - 1 && tempos[i + 1].t <= t) i++; return { t, bpm: tempos[i].bpm * f(t) }; }); tempos.splice(0, tempos.length, ...L); }
  let s = 0; tempos.forEach((x, i) => { if (i) s += (x.t - tempos[i - 1].t) / Q * 60 / tempos[i - 1].bpm; x.s = s; });
  // Swing: la segunda corchea de cada pulso se retrasa hacia el tresillo.
  const mid = .5 + A.swing / 6, sw = A.swing > .01 ? t => { const b = Math.floor(t / Q + 1e-6), f = t / Q - b; return (b + (f <= .5 ? f * 2 * mid : mid + (f - .5) * 2 * (1 - mid))) * Q; } : t => t;
  const find = (k, v) => { let a = 0, b = tempos.length - 1; while (a < b) { const m = (a + b + 1) >> 1; tempos[m][k] <= v ? a = m : b = m - 1; } return a; };
  const sec0 = t => { const i = find('t', t); return tempos[i].s + (t - tempos[i].t) / Q * 60 / tempos[i].bpm; };
  const sec = t => sec0(sw(t));
  const tick = s => { const i = find('s', s); return tempos[i].t + (s - tempos[i].s) * tempos[i].bpm / 60 * Q; };
  for (const n of notes) { n.s = sec(n.t); n.e = sec(n.t + n.d); } for (const b of bars) { b.s = sec(b.t); b.e = sec(b.t + b.len); } for (const m of marks) { m.s = sec(m.t); m.e = sec(m.t + m.d); }
  notes.sort((a, b) => a.s - b.s); marks.sort((a, b) => a.s - b.s);
  return { notes, bars, tempos, marks, dur: sec(T), sec, tick };
}
const snd = (p, n) => p.perc ? drumMidi(n) : midiOf(n) + (p.tr?.c || 0);
const nb = (p, mi, n, d) => { const w = fromDiatonic(diatonic(n) + d); return midiOf({ ...w, a: keyAlter(w.s, keyAt(p, mi).fifths) }) + (p.tr?.c || 0); };

/* ---------- Sonido ---------- */
const FOLDER = [[1, 4, 'acoustic_grand_piano'], [5, 8, 'electric_piano_1'], [9, 11, 'glockenspiel'], [12, 12, 'vibraphone'], [13, 13, 'marimba'], [14, 15, 'xylophone'], [16, 21, 'church_organ'], [22, 24, 'accordion'], [25, 26, 'acoustic_guitar_nylon'], [27, 32, 'electric_guitar_clean'], [33, 33, 'acoustic_bass'], [34, 40, 'electric_bass_finger'], [41, 41, 'violin'], [42, 42, 'viola'], [43, 43, 'cello'], [44, 44, 'contrabass'], [45, 46, 'string_ensemble_1'], [47, 47, 'orchestral_harp'], [48, 48, 'timpani'], [49, 52, 'string_ensemble_1'], [53, 56, 'choir_aahs'], [57, 57, 'trumpet'], [58, 58, 'trombone'], [59, 59, 'tuba'], [60, 60, 'muted_trumpet'], [61, 61, 'french_horn'], [62, 64, 'trumpet'], [65, 65, 'soprano_sax'], [66, 66, 'alto_sax'], [67, 67, 'tenor_sax'], [68, 68, 'baritone_sax'], [69, 70, 'oboe'], [71, 71, 'bassoon'], [72, 72, 'clarinet'], [73, 73, 'piccolo'], [74, 74, 'flute'], [75, 75, 'recorder'], [76, 80, 'pan_flute'], [81, 128, 'lead_2_sawtooth']];
export const SOUNDS = [['Piano', 1], ['Piano eléctrico', 5], ['Órgano', 20], ['Acordeón', 22], ['Guitarra', 25], ['Guitarra eléctrica', 28], ['Contrabajo pizzicato', 33], ['Bajo eléctrico', 34], ['Violín', 41], ['Viola', 42], ['Violonchelo', 43], ['Contrabajo', 44], ['Cuerdas', 49], ['Arpa', 47], ['Timbales', 48], ['Coro', 53], ['Trompeta', 57], ['Trompeta con sordina', 60], ['Trombón', 58], ['Tuba', 59], ['Corno', 61], ['Saxo soprano', 65], ['Saxo alto', 66], ['Saxo tenor', 67], ['Saxo barítono', 68], ['Oboe', 69], ['Fagot', 71], ['Clarinete', 72], ['Flautín', 73], ['Flauta', 74], ['Flauta dulce', 75], ['Zampoña', 76], ['Glockenspiel', 10], ['Vibráfono', 12], ['Marimba', 13], ['Xilófono', 14], ['Sintetizador', 82]];
export const folderOf = prog => (FOLDER.find(f => prog >= f[0] && prog <= f[1]) || FOLDER[0])[2];
const SUSTAIN = /violin|viola|cello|contrabass|string|choir|trump|trombone|tuba|horn|sax|oboe|bassoon|clarinet|flute|piccolo|recorder|organ|accordion|lead/;
const NN = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const nameMidi = s => { const m = /^([A-G]b?)(\d)$/.exec(s); return (+m[2] + 1) * 12 + NN[m[1]]; };

let index = null; const banks = {}, packs = {};
async function bank(ctx, folder) {
  return banks[folder] ||= (async () => {
    index ||= await (await fetch('snd/index.json')).json(); const F = index[folder] || index.acoustic_grand_piano, P = await (packs[F.p] ||= fetch(`snd/${F.p}.mp3`).then(r => { if (!r.ok) throw new Error('faltan los sonidos'); return r.arrayBuffer(); }).catch(e => { delete packs[F.p]; throw e; }));
    const out = await Promise.all(Object.entries(F.n).map(async ([n, [o, l]]) => { const a = P.slice(o, o + l); let b = await ctx.decodeAudioData(a); if (SUSTAIN.test(folder)) b = extend(ctx, b); return { m: nameMidi(n), b, off: lead(b) }; }));
    return out.sort((a, b) => a.m - b.m);
  })().catch(e => { delete banks[folder]; throw e; });
}
const lead = b => { const d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < .004) i++; return Math.max(0, i / b.sampleRate - .004); };
/** Alarga las notas tenidas repitiendo su parte estable con fundido cruzado. */
function extend(ctx, b) {
  const R = b.sampleRate, a = Math.floor(.9 * R), z = Math.floor(Math.min(2.3, b.duration - .6) * R), x = Math.floor(.25 * R); if (z - a < x * 2) return b;
  const N = Math.floor(11 * R), out = ctx.createBuffer(b.numberOfChannels, N, R);
  for (let c = 0; c < b.numberOfChannels; c++) { const s = b.getChannelData(c), o = out.getChannelData(c); o.set(s.subarray(0, z)); let p = z; while (p < N) { for (let i = 0; i < z - a && p - x + i < N; i++) { const q = p - x + i; if (i < x) { const k = i / x; o[q] = o[q] * Math.cos(k * Math.PI / 2) + s[a + i] * Math.sin(k * Math.PI / 2); } else o[q] = s[a + i]; } p += z - a - x; } }
  return out;
}
/** Los tiempos de cada compás, en segundos. */
export function beatsOf(sc, tl) { const o = []; for (const b of tl.bars) { const tm = timeAt(sc, b.mi), cp = tm.beatType >= 8 && tm.beats % 3 === 0, u = cp ? Q * 12 / tm.beatType : Q * 4 / tm.beatType; for (let t = 0; t < b.len - 1; t += u) o.push({ s: tl.sec(b.t + t), hi: t === 0 }); } return o; }
/** Claqueta y metrónomo para un audio. Con anacrusa cuenta también los tiempos que faltan en ella. */
export function clicksFor(sc, tl, { count, metro, rate = 1 }) {
  const L = []; let lead = 0; if (count && tl.bars.length) { const b = tl.bars[0], tm = timeAt(sc, b.mi), cp = tm.beatType >= 8 && tm.beats % 3 === 0, n = cp ? tm.beats / 3 : tm.beats, q = cp ? Q * 12 / tm.beatType : Q * 4 / tm.beatType, u = q / Q * 60 / (tl.tempos[0]?.bpm || 100) / rate, more = Math.max(0, Math.round(n - b.len / q)); for (let i = 0; i < n + (more < n ? more : 0); i++) L.push({ s: i * u, hi: i % n === 0 }); lead = L.length * u; }
  if (metro) for (const b of beatsOf(sc, tl)) L.push({ s: lead + b.s / rate, hi: b.hi }); return { lead, L };
}
export class Player {
  constructor(cb) { this.cb = cb; this.rate = 1; this.metro = false; this.count = false; this.loop = null; this.reh = null; this.state = 'stop'; this.pos = 0; this.master = .9; }
  ctx() { if (!this.ac) { this.ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } if (this.ac.state !== 'running') this.ac.resume(); return this.ac; }
  /** Ajustes de audio de la obra. Lo que ya suena cambia de sala y de tono sin cortarse. */
  setAudio(sc) { this.A = audioOf(sc); this.G?.set(this.A, true); if (this.pg) { this.pg.stop(); this.pg.g.disconnect(); this.pg = null; } }
  /** Con qué sonido toca una parte, según el conjunto elegido. */
  fold(p) { const k = this.A?.kit; return p.perc ? 'drums' : k === 'piano' ? 'acoustic_grand_piano' : k === 'cuerdas' ? 'string_ensemble_1' : k === 'coro' ? 'choir_aahs' : folderOf(p.prog); }
  synth() { const k = this.A?.kit; return k === 'sinte' || k === 'ocho' ? k : null; }
  graph(ac) { return SND.graph(ac, this.sc?.parts.length || 1, this.A, true); }
  /** Descarga las grabaciones que usa la obra; los pocos sonidos sin grabación usan el banco General MIDI. */
  async prepare(sc, tl) { const ac = this.ctx(), F = p => this.fold(p); this.A = audioOf(sc); if (this.synth()) { perform(sc, tl, this.A, F); return {}; } await SND.prepare(ac, sc, tl, F, x => this.cb.progress?.(x), this.A); const B = {}; for (const p of sc.parts) { const f = F(p); if (!p.perc && !SND.has(f)) B[f] = await bank(ac, f); } return B; }
  strips(ac, G, sc) { return sc.parts.map((p, i) => SND.strip(ac, G, p, i, folderOf(p.prog), sc.parts.length === 1, this.A?.width ?? 1, this.A?.kit)); }
  mix() { if (!this.str) return; const solo = this.sc.parts.some(p => p.solo); this.sc.parts.forEach((p, i) => this.str[i]?.gain.setTargetAtTime(this.reh?.id === p.id ? p.vol * this.reh.level : p.mute || (solo && !p.solo) ? 0 : p.vol, this.ac.currentTime, .02)); }
  fire(ac, dest, p, B, n, at, dur, live) { const k = this.synth(); if (k) return SYN.play(ac, dest, n, at, dur, live, k, this.fold(p)); if (n.smp) return SND.play(ac, dest, n, at, dur, live); const L = B[this.fold(p)]; if (!L?.length) return; let s = L[0]; for (const x of L) if (Math.abs(x.m - n.m) < Math.abs(s.m - n.m)) s = x; return this.play1(ac, dest, s.b, 2 ** ((n.m - s.m) / 12 + (n.ct || 0) / 1200), s.off, (n.hv ?? n.vel) * .62, Math.max(ac.currentTime, at + (n.jt || 0)), dur + (n.dl || 0), .14, live); }
  play1(ac, dest, b, rate, off, vel, at, dur, rel, live) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = rate; const v = vel ** 1.6 * 1.1, end = at + Math.max(.04, dur); g.gain.setValueAtTime(v, at); g.gain.setValueAtTime(v, end); g.gain.setTargetAtTime(0, end, rel / 3.5); s.connect(g); g.connect(dest); s.start(at, off); s.stop(end + rel * 1.6); if (live) { live.add(s); s.onended = () => live.delete(s); } return s; }
  click(ac, dest, at, hi) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = hi ? 1650 : 1100; g.gain.setValueAtTime(.16, at); g.gain.exponentialRampToValueAtTime(.001, at + .05); o.connect(g); g.connect(dest); o.start(at); o.stop(at + .06); if (this.live) { this.live.add(o); o.onended = () => this.live?.delete(o); } }
  beats() { return beatsOf(this.sc, this.tl); }
  async start(sc, tl, from = 0) {
    this.stop(true); const ac = this.ctx(), run = this.run = {}; this.sc = sc; this.tl = tl; this.cb.load?.(true); let B; try { B = await this.prepare(sc, tl); } finally { this.cb.load?.(false); } if (this.run !== run) return;
    this.B = B; this.G = this.graph(ac); this.str = this.strips(ac, this.G, sc); this.mix(); this.live = new Set(); this.bt = this.beats(); this.state = 'play'; let lead = .12;
    if (this.reh ? this.reh.count : this.count) lead = .1 + this.countIn(from, ac.currentTime + .1);
    this.seek0(from, lead); this.timer = setInterval(() => this.tickOut(), 40); this.tickOut(); const fr = () => { if (this.run !== run || this.state !== 'play') return; this.cb.time?.(this.now()); requestAnimationFrame(fr); }; fr(); this.cb.state?.('play');
  }
  /** Un compás de claqueta a la velocidad del pasaje. Devuelve lo que dura. */
  countIn(from, at) { const { tl, sc } = this, bi = tl.bars.findIndex(b => b.e > from + .001), mi = tl.bars[Math.max(0, bi)].mi, tm = timeAt(sc, mi), cp = tm.beatType >= 8 && tm.beats % 3 === 0, n = cp ? tm.beats / 3 : tm.beats, bpm = tl.tempos.filter(x => x.s <= from + .01).pop()?.bpm || 100, u = 60 / bpm * (cp ? 6 / (tm.beatType / 2) : 4 / tm.beatType) / this.rate; for (let i = 0; i < n; i++) this.click(this.ac, this.G.g, at + i * u, !i); return n * u; }
  /** Vuelve al principio del pasaje justo cuando acaba, sin hueco; en un ensayo puede cambiar la velocidad. */
  wrap(end) { const at = Math.max(this.ac.currentTime + .02, this.t0 + (end - this.p0) / this.rate), prev = { t0: this.t0, p0: this.p0, rate: this.rate, end }; let lead = 0; if (this.reh) { this.cb.lap?.(); if (this.reh.count) lead = this.countIn(this.loop[0], at); } this.seek0(this.loop[0], at + lead - this.ac.currentTime); this.prev = { ...prev, at }; }
  seek0(from, lead) { this.prev = null; this.t0 = this.ac.currentTime + lead; this.p0 = from; this.ni = this.tl.notes.findIndex(n => n.s >= from - .02); if (this.ni < 0) this.ni = this.tl.notes.length; this.bi = this.bt.findIndex(n => n.s >= from - .02); if (this.bi < 0) this.bi = 1e9; }
  now() { const q = this.prev; if (q && this.state === 'play' && this.ac.currentTime < q.at) return Math.min(q.end - .01, q.p0 + (this.ac.currentTime - q.t0) * q.rate); return this.state === 'play' ? Math.max(this.p0, this.p0 + (this.ac.currentTime - this.t0) * this.rate) : this.pos; }
  tickOut() {
    const ac = this.ac, h = this.p0 + (ac.currentTime + .25 - this.t0) * this.rate, end = this.loop ? this.loop[1] : this.tl.dur; let n;
    while ((n = this.tl.notes[this.ni]) && n.s < Math.min(h, end - .005)) { const at = Math.max(ac.currentTime, this.t0 + (n.s - this.p0) / this.rate), p = this.sc.parts[n.pi]; this.fire(ac, this.str[n.pi], p, this.B, n, at, (Math.min(n.e, end) - n.s) / this.rate, this.live); this.ni++; }
    while (this.bi < this.bt.length && this.bt[this.bi].s < Math.min(h, end - .005)) { if (this.metro) this.click(ac, this.G.g, Math.max(ac.currentTime, this.t0 + (this.bt[this.bi].s - this.p0) / this.rate), this.bt[this.bi].hi); this.bi++; }
    if (this.loop ? h >= end && end > this.loop[0] + .05 : this.now() >= end + .3) { if (this.loop) this.wrap(end); else { this.stop(); this.pos = 0; this.cb.time?.(0); this.cb.end?.(); } }
  }
  setRate(r) { if (this.state === 'play') { const p = this.now(); this.rate = r; this.kill(); this.seek0(p, .05); } else this.rate = r; }
  seek(s) { this.pos = s; if (this.state === 'play') { this.kill(); this.seek0(s, .05); } this.cb.time?.(s); }
  kill() { for (const s of this.live || []) try { s.stop(); } catch { } this.live?.clear(); }
  pause() { if (this.state !== 'play') return; this.pos = this.now(); this.stop(true, this.pos); this.cb.state?.('pause'); }
  stop(silent, keep) { this.run = null; clearInterval(this.timer); this.kill(); if (this.G) { const g = this.G; g.g.gain.setTargetAtTime(0, this.ac.currentTime, .03); setTimeout(() => { g.g.disconnect(); g.stop(); }, 300); this.G = this.str = null; } this.state = 'stop'; if (keep == null && !silent) this.pos = 0; if (!silent) this.cb.state?.('stop'); }
  async preview(part, ms, dur = .5) { const ac = this.ctx(); if (!this.pg) { this.pg = SND.graph(ac, 2, this.A); this.ps = ac.createGain(); this.ps.gain.value = SND.kitGain(this.A?.kit); this.ps.connect(this.pg.g); const w = ac.createGain(); w.gain.value = .7; this.ps.connect(w); w.connect(this.pg.rv); } const f = this.fold(part), at = ac.currentTime + .03; for (const m of ms) if (this.synth() || !await SND.single(ac, this.ps, part, f, m, .72, at, dur, null, this.A?.touch || 0)) this.fire(ac, this.ps, part, this.synth() ? {} : { [f]: await bank(ac, f) }, { m, vel: .7, hv: .72 }, ac.currentTime + .01, dur); }
  /** Renderiza toda la obra a un AudioBuffer. */
  async bounce(sc, tl, raw, { rate = 1, lead = 0, gain, clicks } = {}) {
    const R = 44100; this.sc = sc; const B = await this.prepare(sc, tl), ac = new OfflineAudioContext(2, Math.ceil((lead + tl.dur / rate + (audioOf(sc).room === 'iglesia' ? 5 : 2.8)) * R), R);
    const G = this.graph(ac), S = this.strips(ac, G, sc), solo = sc.parts.some(p => p.solo); sc.parts.forEach((p, i) => S[i].gain.value = gain ? gain(p, i) : p.mute || (solo && !p.solo) ? 0 : p.vol);
    const N = tl.notes.filter(n => S[n.pi].gain.value).sort((x, y) => x.s - y.s), len = ac.length / R, W = 1.5; let k = 0; const feed = t => { while (k < N.length && lead + N[k].s / rate < t) { const n = N[k++]; this.fire(ac, S[n.pi], sc.parts[n.pi], B, n, lead + n.s / rate + .08, (n.e - n.s) / rate); } };
    // Se programa por tramos: con miles de notas a la vez el navegador tarda muchísimo más.
    if (ac.suspend) { feed(W + .5); for (let t = W; t < len - .1; t += W) ac.suspend(t).then(() => { feed(t + W + .5); ac.resume(); }); } else feed(1e9);
    const out = await ac.startRendering();
    let pk = 0; for (let c = 0; c < 2; c++) for (const x of out.getChannelData(c)) if (Math.abs(x) > pk) pk = Math.abs(x); if (raw) return out; if (pk > .01) for (let c = 0; c < 2; c++) { const d = out.getChannelData(c), k = .94 / pk; for (let i = 0; i < d.length; i++) d[i] *= k; }
    for (const q of clicks || []) for (let c = 0; c < 2; c++) { const d = out.getChannelData(c), a = Math.round((q.s + .08) * R), f = 2 * Math.PI * (q.hi ? 1650 : 1100) / R; for (let i = 0; i < 2600 && a + i < d.length; i++) d[a + i] += (q.hi ? .34 : .24) * Math.exp(-i / 420) * (Math.sin(f * i) + Math.sin(3 * f * i) / 3); }
    return out;
  }
}
