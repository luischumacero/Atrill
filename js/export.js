import { toMusicXML, writeMXL } from './musicxml.js';
import { writeMidi } from './midi.js';
import { extractParts } from './edit.js';
import { buildTimeline } from './player.js';
import { engrave, options, PAPER, head, headOf, guideFont, chordsUp } from './view.js';
import { lyrSize } from './guide.js';
import { useCap } from './ui.js';
export const safe = s => (s || 'partitura').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'partitura';
export async function saveFile(name, blob) {
  if (window.AtrilApp) return (await import('./android.js')).save(name, blob);
  const d = await useCap('downloads', 6000);
  if (d) { try { await d.save({ filename: name, data: blob }); return true; } catch (e) { if (/declin|cancel|abort|denied/i.test((e.code || '') + (e.name || '') + e.message)) return false; throw new Error({ rate_limited: 'ya hay una descarga pendiente. Espera un momento y repite.', host_unavailable: 'esta aplicación no permite guardar archivos. Abre Atril en un navegador.', too_large: 'el archivo es demasiado grande para esta vista.' }[e.code] || 'no se pudo guardar el archivo aquí. ' + (e.message || e.code || '')); } }
  if (window.claude?.use) throw new Error('Esta vista no permite guardar archivos. Abre la página en claude.ai con tu cuenta.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return true;
}
/** PDF a 300 ppp: cada página es una imagen en grises sin pérdida. */
export async function toPDF(list, paper, on) {
  const enc = new TextEncoder(), chunks = [], off = []; let pos = 0; const w = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); pos += b.length; }, obj = (n, f) => { off[n] = pos; w(n + ' 0 obj\n'); f(); w('\nendobj\n'); };
  const [pw, ph] = PAPER[paper], X = Math.round(pw / 254 * 300), Y = Math.round(ph / 254 * 300), P = [pw / 254 * 72, ph / 254 * 72]; w('%PDF-1.5\n%\xE2\xE3\n'); let n = 3; const kids = [], c = document.createElement('canvas'); c.width = X; c.height = Y; const g = c.getContext('2d', { willReadFrequently: true });
  for (let k = 0; k < list.length; k++) { const s = list[k], st = s.sc.parts.reduce((a, p) => a + p.staves, 0), O = options('page', paper, st, 0, 1, lyrSize(s.sc), chordsUp(s.sc)); await engrave(toMusicXML(s.sc, { credits: false, head: true, multi: s.multi, breaks: s.breaks }), O, async (svg, i, tot) => { svg = guideFont(svg); if (!i) svg = head(svg, O, headOf(s.sc, s.part));
    const im = new Image(), u = URL.createObjectURL(new Blob([svg.replace('<svg ', `<svg width="${X}" height="${Y}" `)], { type: 'image/svg+xml' })); im.src = u; await im.decode(); g.fillStyle = '#fff'; g.fillRect(0, 0, X, Y); g.drawImage(im, 0, 0, X, Y); URL.revokeObjectURL(u); if (tot > 1) { g.fillStyle = '#000'; g.font = '34px serif'; g.textAlign = 'center'; g.fillText(String(i + 1), X / 2, Y - 60); }
    const d = g.getImageData(0, 0, X, Y).data, R = X + 1, o = new Uint8Array(R * Y); for (let y = 0; y < Y; y++) { o[y * R] = 2; for (let x = 0; x < X; x++) { const v = (d[(y * X + x) * 4] >> 4) * 17, q = y ? (d[((y - 1) * X + x) * 4] >> 4) * 17 : 0; o[y * R + 1 + x] = v - q; } }
    const z = new Uint8Array(await new Response(new Blob([o]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()), a = n++, b = n++, q = n++; kids.push(a);
    obj(a, () => w(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${P[0].toFixed(2)} ${P[1].toFixed(2)}]/Resources<</XObject<</I ${b} 0 R>>>>/Contents ${q} 0 R>>`)); obj(b, () => { w(`<</Type/XObject/Subtype/Image/Width ${X}/Height ${Y}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode/DecodeParms<</Predictor 15/Colors 1/BitsPerComponent 8/Columns ${X}>>/Length ${z.length}>>\nstream\n`); w(z); w('\nendstream'); }); const t = `q ${P[0].toFixed(2)} 0 0 ${P[1].toFixed(2)} 0 0 cm /I Do Q`; obj(q, () => w(`<</Length ${t.length}>>\nstream\n${t}\nendstream`)); on?.(k, list.length, i + 1, tot);
  }); }
  obj(1, () => w('<</Type/Catalog/Pages 2 0 R>>')); obj(2, () => w(`<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`)); const x = pos; w(`xref\n0 ${n}\n0000000000 65535 f \n`); for (let i = 1; i < n; i++) w(String(off[i]).padStart(10, '0') + ' 00000 n \n'); w(`trailer<</Size ${n}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(chunks, { type: 'application/pdf' });
}
/** MP3 en otro hilo. `signal` lo corta. */
export function toMP3(buf, on, { kbps = 160, signal } = {}) {
  const C = [buf.getChannelData(0), buf.getChannelData(1)], N = buf.length; let pk = .05; for (const c of C) for (let i = 0; i < N; i++) { const x = Math.abs(c[i]); if (x > pk) pk = x; }
  const [L, R] = C.map(c => { const o = new Int16Array(N), k = 32000 / pk; for (let i = 0; i < N; i++) o[i] = c[i] * k; return o; }), w = new Worker('js/mp3.worker.js');
  return new Promise((a, b) => { const stop = () => b(new Error('cancelado')); if (signal?.aborted) return stop(); signal?.addEventListener('abort', stop, { once: true }); w.onerror = () => b(new Error('no arrancó el conversor a MP3.')); w.onmessage = ({ data: d }) => d.blob ? a(d.blob) : d.e ? b(new Error(d.e)) : on?.(d.p); w.postMessage({ L, R, rate: buf.sampleRate, kbps }, [L.buffer, R.buffer]); }).finally(() => w.terminate());
}
/** Zip con los formatos pedidos: xml, mxl, mid; y las partes sueltas si se piden. */
export async function toZip(sc, fmts, parts) {
  const z = new JSZip(), add = async (s, n) => { const x = toMusicXML(s, { credits: true }); if (fmts.includes('xml')) z.file(n + '.musicxml', x); if (fmts.includes('mxl')) z.file(n + '.mxl', await writeMXL(x)); if (fmts.includes('mid')) z.file(n + '.mid', writeMidi(s, buildTimeline(s))); };
  await add(sc, safe(sc.title)); if (parts && sc.parts.length > 1) for (let i = 0; i < sc.parts.length; i++) await add(extractParts(sc, [i]), 'partes/' + String(i + 1).padStart(2, '0') + ' ' + safe(sc.parts[i].name)); return z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
