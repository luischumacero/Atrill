/* Motor de sonido: grabaciones de instrumentos reales con varias intensidades y articulaciones,
   notas ligadas, pequeñas irregularidades humanas y acústica de sala. */
import { rng, perform } from './human.js';
const SUST = new Set(['trumpet', 'muted_trumpet', 'trombone', 'french_horn', 'tuba', 'flute', 'piccolo', 'oboe', 'clarinet', 'bassoon', 'recorder', 'soprano_sax', 'alto_sax', 'tenor_sax', 'baritone_sax', 'violin', 'violins', 'viola', 'cello', 'contrabass', 'church_organ']);
// Equilibrio, envío a la sala, posición y resonancia al soltar.
const MIX = { trumpet: [.95, .9, .18], muted_trumpet: [.7, .9, .18], trombone: [.95, .9, .42], french_horn: [.95, 1.25, -.38], tuba: [1.05, .85, .55], flute: [.75, 1, -.22], piccolo: [.6, 1, -.3], oboe: [.75, 1, -.08], clarinet: [.8, 1, .12], bassoon: [.85, .9, .28], recorder: [.75, 1, -.1], soprano_sax: [.75, .8, -.36], alto_sax: [.8, .8, -.3], tenor_sax: [.85, .8, -.2], baritone_sax: [.9, .75, -.42], violin: [.9, 1, -.45], violins: [1, 1.1, -.45], viola: [.95, 1.1, .22], cello: [1.05, 1, .42], contrabass: [1.05, .8, .55], acoustic_bass: [1.15, .35, .05], electric_bass_finger: [1.1, .2, 0], electric_guitar_clean: [.75, .4, .25], acoustic_guitar_nylon: [.85, .6, .2], acoustic_grand_piano: [1.05, .6, -.12], orchestral_harp: [.95, 1, -.4], vibraphone: [.8, .7, .25], marimba: [.9, .8, .2], glockenspiel: [.45, .9, -.2], xylophone: [.6, .8, .1], timpani: [1.2, .9, .1], church_organ: [.8, 1.3, 0], drums: [1, .45, 0] };
const REL = { acoustic_grand_piano: .2, acoustic_bass: .12, electric_bass_finger: .1, electric_guitar_clean: .16, acoustic_guitar_nylon: .3, marimba: 1.2, xylophone: 1, orchestral_harp: 2.2, vibraphone: 1.1, glockenspiel: 2.6, timpani: 1.8, church_organ: .16, violin: .14, violins: .2, viola: .2, cello: .2, contrabass: .18 };
/** Velocidad (Hz) y profundidad máxima (cents) del vibrato. */
const VIB = { trumpet: [5.4, 22], muted_trumpet: [5.4, 22], trombone: [5, 24], soprano_sax: [5.4, 30], alto_sax: [5.2, 30], tenor_sax: [5, 32], baritone_sax: [4.7, 26], flute: [5.2, 20], piccolo: [5.6, 16], oboe: [5.4, 20], bassoon: [5, 18], recorder: [5, 12] };
const BOWED = new Set(['violin', 'violins', 'viola', 'cello', 'contrabass']);
const mixOf = f => MIX[f] || [.8, .8, 0];
/** Un sonido "cuerdas" se reparte entre las secciones según la altura. */
const inst = (f, m) => f === 'string_ensemble_1' ? m < 43 ? 'contrabass' : m < 55 ? 'cello' : m < 67 ? 'viola' : 'violins' : f;
let ix = null, ixP = null; const raw = {}, dec = new Map();
export const ready = () => ixP ||= fetch('snd2/index.json').then(r => { if (!r.ok) throw new Error('faltan los sonidos'); return r.json(); }).then(j => ix = j).catch(e => { ixP = null; throw e; });
/** El saxo barítono sale del tenor una quinta más abajo: mismo músico, cuerpo más grande. */
const ALIAS = { baritone_sax: ['tenor_sax', 5] };
export const has = f => !!ix && (f === 'string_ensemble_1' || !!ix[f] || !!ALIAS[f]);
const file = n => raw[n] ||= fetch(`snd2/${n}.mp3`).then(r => { if (!r.ok) throw new Error('no se pudieron cargar los sonidos.'); return r.arrayBuffer(); }).catch(e => { delete raw[n]; throw e; });

/** Elige la grabación para una nota. `alt` hace que dos partes iguales al unísono no usen la misma. */
function pick(name, m, vel, dur, o, R, alt, plain) {
  const [src, up] = ALIAS[name] || [name, 0]; m += up; const A = ix[src].a, near = k => Math.min(...A[k].map(e => Math.abs(e[0] - m))); let role = A.hit ? 'hit' : 'sus'; if (role === 'sus') { const d0 = near('sus') + 2, ok = k => A[k] && near(k) <= d0; if (o.trem && ok('trem')) role = 'trem'; else if (!o.leg && (o.stc || (o.crisp && dur < .24)) && ok('stac')) role = 'stac'; else if (!plain && dur > 1.05 && ok('vib')) role = 'vib'; }
  const L = A[role], K = 1 + Math.max(...L.map(e => e[1])), want = K === 1 ? 0 : K === 2 ? +(vel > .62) : vel > .8 ? 2 : vel > .52 ? 1 : 0;
  const S = L.map(e => [Math.abs(e[0] - m) + 2.6 * Math.abs(e[1] - want), e]).sort((a, b) => a[0] - b[0]); let e = S[0][1];
  if (alt) { const q = S.find(x => Math.abs(x[1][0] - e[0]) > .7 && x[0] < S[0][0] + 2.6); if (q) e = q[1]; }
  const rr = L.filter(x => x[1] === e[1] && Math.abs(x[0] - e[0]) < .7); return { name, src, role, e: rr[Math.floor(R() * rr.length)] || e };
}
/** Batería: el índice guarda, para cada número MIDI, sus golpes por intensidad. */
const drumKey = m => { const D = ix.drums.d; return D[m] ? m : D[{ 35: 36, 40: 38, 39: 37, 43: 41, 45: 47, 48: 50, 57: 49, 55: 49, 52: 49, 59: 51, 58: 56 }[m]] ? { 35: 36, 40: 38, 39: 37, 43: 41, 45: 47, 48: 50, 57: 49, 55: 49, 52: 49, 59: 51, 58: 56 }[m] : 42; };
function pickDrum(m, vel, R) { const k = drumKey(m), L = ix.drums.d[k], K = 1 + Math.max(...L.map(e => e[1])), w = Math.min(K - 1, Math.floor(Math.max(0, (vel - .3) / .68) * K)), rr = L.filter(e => e[1] === w); return { name: 'drums', src: 'drums', role: 'dr', k, e: rr[Math.floor(R() * rr.length)] || L[0] }; }

/** Segundos de grabación que consume una nota de duración `dur`. */
const secs = (s, m, dur) => s.role === 'dr' ? 99 : (dur + .16 + (REL[s.name] || .12) * 1.8) * 2 ** ((m - s.e[0]) / 12) + .3;
/** Descodifica una grabación y guarda solo el trozo que se usa, para no llenar la memoria. */
async function decode(ac, s, need = 99) {
  const k = s.src + s.e[3]; let d = dec.get(k); if (d?.then) d = await d; if (d && (d.full || d.b.duration >= need)) return d;
  const w = (async () => { const a = await file(s.src), b = await ac.decodeAudioData(a.slice(s.e[3], s.e[3] + s.e[4])), o = { b, off: onset(b), long: null, full: true, lv: s.role === 'stac' ? level(b, s.name) : 1 }, n = Math.ceil((o.off + need) * b.sampleRate); if (n < b.length * .6) { const c = ac.createBuffer(b.numberOfChannels, n, b.sampleRate); for (let i = 0; i < b.numberOfChannels; i++) c.copyToChannel(b.getChannelData(i).subarray(0, n), i); o.b = c; o.full = false; } dec.set(k, o); return o; })().catch(e => { dec.delete(k); throw e; }); dec.set(k, w); return w;
}
const bytes = () => { let n = 0; for (const d of dec.values()) if (d.b) n += (d.b.length * d.b.numberOfChannels + (d.long ? d.long.length * d.long.numberOfChannels : 0)) * 4; return n; };
export const stats = () => ({ n: dec.size, mb: Math.round(bytes() / 1e6) });
const got = s => { const d = dec.get(s.src + s.e[3]); return d?.b ? d : null; };
/** Las tomas cortas se grabaron más fuertes: se igualan al nivel (dB) de las notas tenidas de su instrumento. */
const HELD = { soprano_sax: -17.9, violin: -17.7, trombone: -18, bassoon: -18.9, flute: -18.9, contrabass: -14.5, clarinet: -18.7, tenor_sax: -18, tuba: -16.5, oboe: -18.3, cello: -16.8, trumpet: -17.7, violins: -15.2, viola: -15.7, french_horn: -17.8, piccolo: -18.7 };
const level = (b, name) => { const x = b.getChannelData(0), W = Math.floor(b.sampleRate * .03); let m = 0; for (let a = 0; a + W < x.length; a += W >> 1) { let s = 0; for (let i = 0; i < W; i++) s += x[a + i] ** 2; m = Math.max(m, s / W); } return 10 ** (Math.max(-9, Math.min(3, (HELD[ALIAS[name]?.[0] || name] ?? -18) - 10 * Math.log10(m + 1e-9))) / 20); };
const onset = b => { const d = b.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i += 7) pk = Math.max(pk, Math.abs(d[i])); let i = 0; while (i < d.length && Math.abs(d[i]) < pk * .025) i++; return Math.max(0, i / b.sampleRate - .003); };
/** Prolonga la parte tenida con fundidos cruzados para notas muy largas. */
function long(ac, d, need) {
  if (d.long && d.long.duration >= need) return d.long; const b = d.b, R = b.sampleRate, N = Math.ceil(Math.max(need, 8) * R), a = Math.floor((d.off + (b.duration - d.off) * .3) * R), z = Math.floor((b.duration - .12) * R), x = Math.floor(Math.min(.45, (z - a) / R * .3) * R), out = ac.createBuffer(b.numberOfChannels, N, R);
  for (let c = 0; c < b.numberOfChannels; c++) { const s = b.getChannelData(c), o = out.getChannelData(c); o.set(s.subarray(0, Math.min(z, N))); let p = z; while (p < N) { for (let i = 0; i < z - a && p - x + i < N; i++) { const q = p - x + i; if (i < x) { const k = i / x * Math.PI / 2; o[q] = o[q] * Math.cos(k) + s[a + i] * Math.sin(k); } else o[q] = s[a + i]; } p += z - a - x; } }
  return d.long = out;
}

/** Decide de antemano cómo suena cada nota y descarga solo lo que hace falta. */
export async function prepare(ac, sc, tl, folder, on, A) {
  await ready(); perform(sc, tl, A, folder); const RR = sc.parts.map((_, i) => rng(7919 * (i + 1))), seen = {}, alt = sc.parts.map(p => { const f = p.perc ? 'drums' : folder(p); return (seen[f] = (seen[f] || 0) + 1) % 2 === 0; }), need = new Map(), files = new Set();
  for (const n of tl.notes) {
    const p = sc.parts[n.pi], f = folder(p), R = RR[n.pi]; if (!p.perc && !has(f)) { n.smp = null; continue; }
    const v = Math.max(.05, Math.min(1, (p.perc ? n.hv : n.lv) + A.touch)); n.fv = Math.max(.05, Math.min(1, n.hv + A.touch * .7));
    n.smp = p.perc ? pickDrum(n.m, v, R) : pick(inst(f, n.m), n.m, v, n.e - n.s, n, R, alt[n.pi], A.vib < .02); files.add(n.smp.src); { const k = n.smp.src + n.smp.e[3], w = secs(n.smp, n.m, n.e - n.s), o = need.get(k); if (!o || o[1] < w) need.set(k, [n.smp, w]); }
  }
  if (bytes() > 9e7) for (const k of [...dec.keys()]) if (!need.has(k)) dec.delete(k);
  let k = 0; const F = [...files]; await Promise.all(F.map(x => file(x).then(() => on?.(++k / F.length * .7)))); const L = [...need.values()]; let d = 0; for (let i = 0; i < L.length; i += 16) { await Promise.all(L.slice(i, i + 16).map(([s, w]) => decode(ac, s, w))); d += 16; on?.(.7 + .3 * Math.min(1, d / L.length)); }
}
/** Una nota suelta, para oír lo que se escribe. */
export async function single(ac, dest, p, f, m, vel, at, dur, live, touch = 0) { await ready(); if (!p.perc && !has(f)) return false; const s = p.perc ? pickDrum(m, vel + touch, Math.random) : pick(inst(f, m), m, vel + touch, dur, {}, Math.random, false); await decode(ac, s, secs(s, m, dur)); play(ac, dest, { m, smp: s, hv: vel, ct: 0, jt: 0 }, Math.max(at, ac.currentTime), dur, live); return true; }

export function play(ac, dest, n, at, dur, live) {
  const s = n.smp, d = got(s); if (!d) return; const e = s.e, src = ac.createBufferSource(), g = ac.createGain(), dr = s.role === 'dr', sus = SUST.has(s.name) && s.role !== 'stac', cell = mixOf(s.name)[0];
  const rate = dr ? 1 : 2 ** ((n.m - e[0]) / 12 + n.ct / 1200), v = 10 ** (-(1 - n.hv) * (dr ? 20 : 25) / 20) * cell * (dr ? e[5] : d.lv || 1), quick = sus && !n.leg && dur < .26, sf = n.soft || 0; let b = d.b, off = d.off, t = at + n.jt, fade = .003 + (dr || !SUST.has(s.name) ? .002 : .014) * sf; dur += n.dl || 0;
  if (sus) { const a = e[5]; if (n.leg) { off += Math.min(.16, a * .9 + .03); fade = .05; t -= .025; dur += .025; } else if (quick) { off += BOWED.has(s.name) ? a + .07 : a * .55; const pre = Math.min(.03, .008 + a * .2); t -= pre; dur += pre; fade = Math.max(fade, .008); } else { const pre = Math.min(.07, .01 + a * .7); t -= pre; dur += pre; } if (n.lnk) dur += .045; if (dur * rate > b.duration - off - .1) b = long(ac, d, dur * rate + off + .4); }
  t = Math.max(ac.currentTime, t); dur = Math.max(.05, dur); const rel = dr ? 0 : s.role === 'stac' ? .12 : n.lnk ? .07 : quick ? .06 : REL[s.name] || .085, ring = dr ? b.duration - off : dur, end = t + ring, G = g.gain;
  G.setValueAtTime(0, t); if (sus && dur > .7 && !n.leg) { G.linearRampToValueAtTime(v * .94, t + fade); G.linearRampToValueAtTime(v * 1.05, t + dur * .4); G.linearRampToValueAtTime(v * .9, end); } else { G.linearRampToValueAtTime(v, t + fade); G.setValueAtTime(v, Math.max(t + fade, end)); } if (!dr) G.setTargetAtTime(0, end, rel / 3);
  src.buffer = b; const P = src.playbackRate; P.value = rate; if (n.sc && sus && !n.leg) { P.setValueAtTime(rate * 2 ** (-n.sc / 1200), t); P.setTargetAtTime(rate, t + .015, .035); }
  // Vibrato para las grabaciones que se hicieron sin él.
  if (n.vb && VIB[s.name] && s.role === 'sus' && dur > .5) { const l = ac.createOscillator(), dp = ac.createGain(), on = t + Math.min(.45, dur * .35); l.frequency.value = VIB[s.name][0] * (.94 + n.vb * .1); dp.gain.value = 0; dp.gain.setValueAtTime(0, t); dp.gain.setValueAtTime(0, on); /* en cero desde el ataque: un nodo nuevo vale 1 */ dp.gain.linearRampToValueAtTime(rate * VIB[s.name][1] * n.vb / 1731, on + .45); l.connect(dp); dp.connect(P); l.start(t); l.stop(end + rel * 1.8); if (live) { live.add(l); l.onended = () => live.delete(l); } }
   let out = src; const fv = n.fv ?? n.hv; if (!dr && fv < .93) { const q = ac.createBiquadFilter(); q.type = 'lowpass'; q.Q.value = .3; q.frequency.value = Math.min(19000, Math.max(440 * 2 ** ((n.m - 69) / 12) * 5, 2600 + 15500 * fv ** 1.4)); src.connect(q); out = q; }
  out.connect(g); g.connect(dest); src.start(t, off); src.stop(end + (dr ? 0 : rel * 1.8)); if (live) { live.add(src); src.onended = () => live.delete(src); }
}

/* ---------- Sala y color ---------- */
/** Duración, retardo, brillo y fuerza de las primeras reflexiones de cada sala. */
const HALL = { estudio: [.55, .006, .8, 1.25, .45], sala: [1.9, .024, .62, 1, 1], teatro: [2.9, .034, .5, .85, 1.35], iglesia: [5, .045, .4, .6, 1.5] };
const hallB = {};
function hall(ac, kind = 'sala') {
  const R = ac.sampleRate, id = kind + R; if (hallB[id]) return hallB[id]; const [T, pre, br, er, sz] = HALL[kind] || HALL.sala, n = Math.floor(R * (T * 1.05 + .1)), b = ac.createBuffer(2, n, R);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), r = rng(101 + c * 77); let lp = 0, lp2 = 0; const p0 = Math.floor(pre * R), q = 1.9 / T;
    for (let i = p0; i < n; i++) { const t = (i - p0) / R, k = br * Math.exp(-t * 1.7 * q) + .07; lp += (r() * 2 - 1 - lp) * k; lp2 += (lp - lp2) * .012; d[i] = (lp - lp2) * Math.exp(-6.9 * t / T) * Math.min(1, t / (.045 * sz) + .15) / Math.sqrt(k) * .55 * q ** .4; }
    for (const [ms, a] of [[13, .5], [19, -.42], [27, .38], [34, .3], [43, -.27], [57, .22], [71, -.17], [88, .12]]) { const i = Math.floor((ms * sz + (c ? 1 : -1) * (1 + ms * .06) * r()) / 1000 * R); for (let j = 0; j < 10 && i + j < n; j++) d[i + j] += a * .8 * er * (1 - j / 10) * (r() * 1.6 - .5); }
  } return hallB[id] = b;
}
const curve = k => { const c = new Float32Array(1025), g = 1 + k * 5; for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * g) / Math.tanh(g) * (.62 + .38 / g) ; } return c; };
/** Roce y chasquidos de un disco gastado. */
function crackle(ac) { const R = ac.sampleRate, b = ac.createBuffer(1, R * 7, R), d = b.getChannelData(0), r = rng(5); let l = 0; for (let i = 0; i < d.length; i++) { l += (r() * 2 - 1 - l) * .25; d[i] = l * .02; } for (let k = 0; k < 90; k++) { const i = Math.floor(r() * (d.length - 60)), a = .05 + .22 * r() ** 4; for (let j = 0; j < 40; j++) d[i + j] += a * Math.exp(-j / 5) * (r() * 2 - 1); } return b; }
/** Los conjuntos no se graban igual de fuerte: aquí se igualan (dB). */
const KITDB = { piano: -6, cuerdas: -3, coro: 9, sinte: -8, ocho: -9 };
export const kitGain = (kit, perc) => perc && kit !== 'sinte' && kit !== 'ocho' ? 1 : 10 ** ((KITDB[kit] || 0) / 20);
const NEUTRAL = { room: 'sala', wet: .5, low: 0, high: 0, drive: 0, comp: 0, old: 0, width: 1 };
/** Mesa general. `set` cambia sala, graves y brillo mientras suena. */
export function graph(ac, parts = 1, A = NEUTRAL, run = false) {
  const g = ac.createGain(), body = ac.createBiquadFilter(), low = ac.createBiquadFilter(), air = ac.createBiquadFilter(), glue = ac.createDynamicsCompressor(), lim = ac.createDynamicsCompressor(), post = ac.createGain();
  g.gain.value = 1.9 / Math.max(1, parts) ** .42; body.type = 'peaking'; body.frequency.value = 320; body.Q.value = .8; body.gain.value = -1.5; low.type = 'lowshelf'; low.frequency.value = 190; air.type = 'highshelf'; glue.threshold.value = A.comp ? -27 : -20; glue.ratio.value = A.comp ? 3.6 : 2; glue.attack.value = A.comp ? .012 : .03; glue.release.value = A.comp ? .16 : .25; glue.knee.value = 12; lim.threshold.value = -3; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .08; lim.knee.value = 0; post.gain.value = .92 * 10 ** ((A.trim || 0) / 20);
  let x = g; const to = n => { x.connect(n); x = n; return n; }, stop = [], filt = (type, f, q = .7) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; to(n); };
  if (A.old) { const m = ac.createGain(); m.channelCount = 1; m.channelCountMode = 'explicit'; to(m); const d = ac.createDelay(.05), l = ac.createOscillator(), a = ac.createGain(); d.delayTime.value = .008; l.frequency.value = .56; a.gain.value = .0011; l.connect(a); a.connect(d.delayTime); l.start(); stop.push(l); to(d); filt('highpass', 260); filt('highpass', 200); }
  to(body); to(low); if (A.drive) { const w = ac.createWaveShaper(); w.curve = curve(A.drive); w.oversample = '2x'; to(w); } to(air); if (A.old) { filt('lowpass', 4200); filt('peaking', 1500, .8); x.gain.value = 4; filt('lowpass', 5200); }
  if (A.old && run) { const s = ac.createBufferSource(); s.buffer = crackle(ac); s.loop = true; s.connect(glue); s.start(); stop.push(s); }
  to(glue); to(lim); to(post); post.connect(ac.destination); const rv = ac.createConvolver(), wet = ac.createGain(); rv.connect(wet); wet.connect(g); let room = null;
  const G = { g, rv, set(A, t) { const v = (p, q) => t ? p.setTargetAtTime(q, ac.currentTime, .03) : p.value = q; if (room !== A.room) rv.buffer = hall(ac, room = A.room); v(wet.gain, .5 * (A.wet * 2) ** 1.6); v(low.gain, A.low * 10); air.frequency.value = A.high < 0 ? 4200 : A.high ? 6500 : 9000; v(air.gain, (A.high < 0 ? 0 : 1.5 * (1 - A.high)) + A.high * (A.high < 0 ? 13 : 9)); }, stop() { for (const s of stop) try { s.stop(); } catch { } } }; G.set(A); return G;
}
/** Canal de una parte: volumen, colocación en el escenario y cantidad de sala. */
export function strip(ac, G, p, i, folder, solo, width = 1, kit = 'obra') { const M = mixOf(p.perc ? 'drums' : folder === 'string_ensemble_1' ? 'violins' : folder), g = ac.createGain(), pn = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(), s = ac.createGain(); if (pn.pan) pn.pan.value = Math.max(-1, Math.min(1, p.pan || (solo ? 0 : (M[2] + ((i % 3) - 1) * .07) * width))); s.gain.value = M[1]; const k = ac.createGain(); k.gain.value = kitGain(kit, p.perc); g.connect(k); k.connect(pn); pn.connect(G.g); pn.connect(s); s.connect(G.rv); return g; }
