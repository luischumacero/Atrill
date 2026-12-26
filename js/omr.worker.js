import * as ort from '../lib/ort.wasm.min.mjs';
import { normalize, findStaves, findSystems, cropStaff } from './omr-image.js';
import { makeReader } from './omr-model.js';
ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
let reader = null; const pages = new Map();
onmessage = async ({ data: m }) => {
  const ok = (r, tr) => postMessage({ id: m.id, r }, tr || []);
  try {
    if (m.t === 'init') { ort.env.wasm.wasmBinary = m.files.wasm; reader = await makeReader(ort, m.files); ok(true); }
    else if (m.t === 'page') { const img = normalize({ g: new Uint8Array(m.g), w: m.w, h: m.h }), S = findStaves(img), sys = findSystems(img, S.staves); pages.set(m.key, { img, staves: S.staves }); ok({ staves: S.staves, sys, space: S.space }); }
    else if (m.t === 'load') { pages.set(m.key, { img: normalize({ g: new Uint8Array(m.g), w: m.w, h: m.h }), staves: m.staves }); ok(true); }
    else if (m.t === 'read') { const P = pages.get(m.key), c = cropStaff(P.img, P.staves, m.row), tokens = await reader.read(c, s => { if (s % 6 === 0) postMessage({ id: m.id, p: s }); }); ok({ tokens, X0: c.X0, sc: c.sc, bars: c.iv.length, xs: c.bars }); }
    else if (m.t === 'free') { pages.delete(m.key); ok(true); }
  } catch (e) { postMessage({ id: m.id, e: String(e?.message || e) }); }
};
