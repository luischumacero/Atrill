/* Pasa el audio a MP3 fuera de la página, para no trabarla y poder hacer varios a la vez. */
importScripts('../lib/lame.js');
onmessage = ({ data: { L, R, rate, kbps } }) => {
  try {
    const e = new lamejs.Mp3Encoder(2, rate, kbps), N = L.length, B = 1152, out = []; let last = 0;
    for (let i = 0; i < N; i += B) { const x = e.encodeBuffer(L.subarray(i, i + B), R.subarray(i, i + B)); if (x.length) out.push(new Uint8Array(x)); if (i / N - last > .02) postMessage({ p: last = i / N }); }
    const z = e.flush(); if (z.length) out.push(new Uint8Array(z)); postMessage({ blob: new Blob(out, { type: 'audio/mpeg' }) });
  } catch (e) { postMessage({ e: String(e?.message || e) }); }
};
