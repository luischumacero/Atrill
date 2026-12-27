/* Transcripción de audio fuera del hilo principal. Guarda las activaciones para poder
   repetir el análisis con otro nivel de detalle sin volver a pasar el modelo. */
import * as ort from '../lib/ort.wasm.min.mjs';
import { hear } from './timbre.js';
import { secOf } from './song.js';
import { HOP, WIN, KEEP, spectrum, analyze, toNotes, deharm, beats, drumHits, follow, gridOf, FPS, SR } from './audio-ai.js';
ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; let ses = null, ins = null, A = null;
onmessage = async ({ data: m }) => {
  const say = (p, s) => postMessage({ id: m.id, p, s });
  try {
    if (m.t === 'init') { ort.env.wasm.wasmBinary = m.wasm; ses = await ort.InferenceSession.create(m.model, { executionProviders: ['wasm'] }); try { if (m.ins) ins = await ort.InferenceSession.create(m.ins, { executionProviders: ['wasm'] }); } catch (e) { console.warn(e); } postMessage({ id: m.id, r: true }); return; }
    if (m.t === 'run') {
      const x = m.x, T = Math.floor(x.length / HOP) + 1, N = new Float32Array(T * 88), O = new Float32Array(T * 88), n = Math.ceil(T / KEEP), w = new Float32Array(WIN), iname = ses.inputNames[0];
      for (let i = 0; i < n; i++) {
        w.fill(0); const a = i * KEEP * HOP - 15 * HOP, s = Math.max(0, a), e = Math.min(x.length, a + WIN); if (e > s) w.set(x.subarray(s, e), s - a);
        const r = await ses.run({ [iname]: new ort.Tensor('float32', w, [1, WIN, 1]) }, ['StatefulPartitionedCall:1', 'StatefulPartitionedCall:2']), k = Math.min(KEEP, T - i * KEEP), at = i * KEEP * 88;
        N.set(r['StatefulPartitionedCall:1'].data.subarray(15 * 88, (15 + k) * 88), at); O.set(r['StatefulPartitionedCall:2'].data.subarray(15 * 88, (15 + k) * 88), at); say((i + 1) / n * .85, 'notas');
      }
      say(.86, 'ritmo'); A = { x, N, O, T, S: spectrum(x) };
    }
    if (!A) throw new Error('Falta el audio.');
    // Vuelve a seguir el pulso con el tempo que indicó la persona.
    if (m.t === 'beat') { if (!A.raw) { A.raw = deharm(toNotes(A.N, A.O, A.T)); const b = beats(A.S, A.raw); A.hits = drumHits(A.S, b.at).map(h => ({ k: h.k, s: h.s })); } const six = m.time.beatType === 8, end = Math.max(...A.raw.map(n => n.b)) / FPS, first = m.first, { bt, r } = follow(A.S, A.raw, A.hits, { bpm: m.bpm, taps: m.taps, beats: six ? 2 : m.time.beats }); postMessage({ id: m.id, r: { ...gridOf(bt, r, first, end, six), time: m.time } }); return; }
    say(.88, 'ritmo'); const g = analyze(A.x, A.N, A.O, A.T, A.S, m.opt || {});
    if (ins && !A.heard) try { A.heard = await hear(ort, ins, A.x, SR, g, secOf(g), p => say(.9 + p * .1, 'timbre')); } catch (e) { console.warn(e); }
    if (A.heard) g.heard = A.heard; postMessage({ id: m.id, r: g });
  } catch (e) { postMessage({ id: m.id, e: String(e?.message || e) }); }
};
