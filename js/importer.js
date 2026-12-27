import { $, $$, esc, toast, ask, fetchBytes, loadScript, fmt } from './ui.js';
import { INSTR } from './model.js';
import { guessInstrument } from './instruments.js';
import { parseMusicXML, readMXL, decodeXML } from './musicxml.js';
import { readMidi, midiToScore } from './midi.js';
import { readMusx } from './musx.js';
import { mergeScores, extractParts } from './edit.js';
import { buildScore } from './omr-score.js';

export const ACCEPT = 'image/*,audio/*,.mp3,.wav,.ogg,.m4a,.flac,.pdf,.mid,.midi,.kar,.xml,.musicxml,.mxl,.musx,application/pdf';
const ext = f => (/\.([a-z0-9]+)$/i.exec(f.name)?.[1] || '').toLowerCase(), base = f => f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
const isPage = f => /^image\//.test(f.type) || ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'heif', 'tif', 'tiff'].includes(ext(f));
export const insOptions = sel => { const g = {}; INSTR.forEach((i, k) => (g[i.fam] ||= []).push(`<option value="${k}"${k === sel ? ' selected' : ''}>${esc(i.name.replace('Bombardino', 'Bombardino o barítono'))}</option>`)); return Object.entries(g).map(([n, o]) => `<optgroup label="${esc(n)}">${o.join('')}</optgroup>`).join(''); };

/** Archivos con notas (no imágenes): MusicXML, MIDI, Finale. */
export async function readSymbolic(f) {
  const e = ext(f), buf = await f.arrayBuffer(), u = new Uint8Array(buf); let sc;
  const zip = u[0] === 0x50 && u[1] === 0x4b;
  if (e === 'musx') sc = await readMusx(buf);
  else if (['mid', 'midi', 'kar'].includes(e) || (u[0] === 0x4d && u[1] === 0x54 && u[2] === 0x68)) { const m = readMidi(buf); const v = await ask({ title: 'Convertir MIDI', ok: 'Convertir', body: `<p>Un MIDI guarda sonidos, no figuras escritas. Elige cómo ajustar el ritmo de «${esc(f.name)}».</p><label>Figura más corta<select name="grid"><option value="2">Corchea</option><option value="4" selected>Semicorchea</option><option value="8">Fusa</option></select></label><label class="chk"><input type="checkbox" name="trip" checked> Reconocer tresillos</label><label class="chk"><input type="checkbox" name="split" checked> Escribir el piano en dos pentagramas</label>` }); if (!v) return null; sc = midiToScore(m, { grid: +v.grid, triplets: !!v.trip, split: !!v.split }, base(f)); }
  else if (e === 'mxl' || zip) sc = parseMusicXML(await readMXL(buf));
  else if (['xml', 'musicxml'].includes(e)) sc = parseMusicXML(decodeXML(u));
  else if (e === 'mus') throw new Error('«' + f.name + '» es de un Finale antiguo (.mus). Ábrelo en Finale y guárdalo como .musx o MusicXML.');
  else if (['mscz', 'mscx', 'sib', 'gp', 'gpx', 'gp5', 'dorico', 'enc'].includes(e)) throw new Error('«' + f.name + '» no se puede leer directamente. Expórtalo como MusicXML desde su programa.');
  else throw new Error('No reconozco el tipo de archivo de «' + f.name + '».');
  if (!sc.title) sc.title = base(f); return sc;
}

let pdfjs; async function pdf() { if (!pdfjs) { pdfjs = await import('../lib/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href; } return pdfjs; }
const grey = (cv) => { const { width: w, height: h } = cv, d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, g = new Uint8Array(w * h); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 151 + d[j + 2] * 28) >> 8; return { g, w, h }; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return [c, x]; };
const blobOf = (c, q = .82) => new Promise(r => c.toBlob(r, 'image/jpeg', q));

/** Convierte PDF e imágenes en páginas en gris. */
async function* rasterize(files, on) {
  for (const f of files) {
    if (ext(f) === 'pdf' || f.type === 'application/pdf') {
      const P = await pdf(), url = p => new URL('../lib/' + p, import.meta.url).href; let doc; try { doc = await P.getDocument({ data: new Uint8Array(await f.arrayBuffer()), wasmUrl: url('pdfwasm/'), standardFontDataUrl: url('pdffonts/'), isEvalSupported: false }).promise; } catch (e) { throw new Error(/password/i.test(e.name + e.message) ? '«' + f.name + '» tiene contraseña. Quítasela y vuelve a intentarlo.' : '«' + f.name + '» no se pudo abrir como PDF.'); }
      for (let i = 1; i <= doc.numPages; i++) { on?.(`${f.name}: página ${i} de ${doc.numPages}`); const p = await doc.getPage(i), v1 = p.getViewport({ scale: 1 }), k = 2300 / Math.min(v1.width, v1.height) * Math.min(1, 1.5 / (Math.max(v1.width, v1.height) / Math.min(v1.width, v1.height))), v = p.getViewport({ scale: k }), [c, x] = canvas(Math.round(v.width), Math.round(v.height)); await p.render({ canvasContext: x, canvas: c, viewport: v }).promise; let text = []; try { text = (await p.getTextContent()).items.filter(t => t.str.trim()).map(t => { const m = P.Util.transform(v.transform, t.transform); return { s: t.str.trim(), x: m[4], y: m[5], h: Math.hypot(m[2], m[3]), w: t.width * k }; }); } catch { } yield { c, text, name: f.name }; p.cleanup(); }
      doc.destroy?.();
    } else {
      on?.(f.name); let b; try { b = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { throw new Error(/hei[cf]/.test(ext(f)) ? '«' + f.name + '» está en formato HEIC. Guárdala como JPG o haz una captura de pantalla.' : '«' + f.name + '» no se pudo abrir como imagen.'); }
      const m = Math.max(b.width, b.height), k = m > 3400 ? 3400 / m : m < 1500 ? Math.min(2.5, 2200 / m) : 1, [c, x] = canvas(Math.round(b.width * k), Math.round(b.height * k)); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); b.close(); yield { c, text: [], name: f.name };
    }
  }
}

class Reader {
  constructor() { this.w = new Worker('js/omr.worker.js', { type: 'module' }); this.n = 0; this.p = {}; this.w.onmessage = ({ data: m }) => { const q = this.p[m.id]; if (!q) return; if ('p' in m) return q[2]?.(m.p); delete this.p[m.id]; m.e ? q[1](new Error(m.e)) : q[0](m.r); }; this.w.onerror = e => { for (const k in this.p) this.p[k][1](new Error('El lector de partituras se detuvo. ' + (e.message || ''))); this.p = {}; }; }
  call(o, tr, on) { return new Promise((a, b) => { this.p[++this.n] = [a, b, on]; this.w.postMessage({ id: this.n, ...o }, tr || []); }); }
}
let model = null; const FILES = [['wasm', 'lib/ort-wasm-simd-threaded.wasm', 14.8], ['foto', 'models/foto-1.bin', 24.6], ['foto', 'models/foto-2.bin', 24.6], ['foto', 'models/foto-3.bin', 24.6], ['num', 'models/num.onnx', 7.1]];
const TOTAL = FILES.reduce((a, f) => a + f[2], 0);
const loadModel = on => model ||= (async () => { let n = 0; const r = await Promise.all(FILES.map(f => fetchBytes(f[1], k => on?.((n += k) / 1e6, TOTAL)))), d = new Uint8Array(r[1].length + r[2].length + r[3].length); d.set(r[1]); d.set(r[2], r[1].length); d.set(r[3], r[1].length + r[2].length); return { wasm: r[0], enc: d.slice(0, 26444742), dec: d.slice(26444742), num: r[4] }; })().catch(e => { model = null; throw e; });

export class Importer {
  constructor(root, done, back) { this.r = root; this.done = done; this.back = back; this.pages = []; this.mode = 'part'; root.addEventListener('click', e => this.click(e)); root.addEventListener('change', e => { if (e.target.name === 'imode') { this.mode = e.target.value; for (const p of this.pages) this.links(p); this.draw(); } else if (e.target.id === 'im-add') { this.add([...e.target.files]); e.target.value = ''; } else if (e.target.dataset?.ni) { const i = +e.target.dataset.ni; this.names[i] = { k: +e.target.value, own: true }; } }); }
  reset(mode) { this.mode = mode; this.pages = []; this.names = {}; this.title = ''; this.composer = ''; this.stopRun(); }
  stopRun() { this.run = null; for (const w of this.ws || []) w.w.terminate(); this.ws = null; this.det?.w.terminate(); this.det = null; }
  /** Punto de entrada: reparte archivos con notas y archivos con páginas. */
  async files(files, mode) {
    this.reset(mode); const pg = files.filter(isPage), sy = files.filter(f => !isPage(f)); const out = [];
    for (const f of sy) { const s = await readSymbolic(f); if (s) out.push(s); } if (pg.length && out.length) toast('Primero se transcriben las imágenes. Importa los otros archivos por separado.');
    if (pg.length) { this.draw(); await this.add(pg); return; } if (!out.length) return this.back();
    if (mode === 'score') return this.done(out.length > 1 ? mergeScores(out) : out[0], 'score');
    const all = out.flatMap(s => s.parts.map((p, i) => ({ s, i, n: p.name }))); if (all.length === 1) return this.done(out[0], 'part');
    const v = await ask({ title: '¿Qué partitura quieres?', ok: 'Abrir', body: `<p>El archivo tiene ${all.length} instrumentos. Elige uno para abrir su partitura individual.</p><div class="pick">${all.map((a, i) => `<label class="chk"><input type="radio" name="p" value="${i}"${i ? '' : ' checked'}> ${esc(a.n || 'Parte ' + (i + 1))}</label>`).join('')}<label class="chk"><input type="radio" name="p" value="all"> Abrir todos juntos, como score</label></div>` });
    if (!v) return this.back(); if (v.p === 'all') return this.done(out.length > 1 ? mergeScores(out) : out[0], 'score'); const a = all[+v.p]; this.done(extractParts(a.s, [a.i]), 'part');
  }
  async add(files) {
    files = files.filter(isPage); if (!files.length) return toast('Aquí solo se añaden imágenes o PDF.', true); this.busy = 'Abriendo…'; this.draw(); this.det ||= new Reader();
    try { for await (const q of rasterize(files, s => { this.busy = s; const b = $('#im-busy'); if (b) b.textContent = s; })) { const p = { id: Math.random().toString(36).slice(2), text: q.text, name: q.name, ...grey(q.c), url: null }; if (!this.title) this.title = ''; p.blob = await blobOf(q.c); p.url = URL.createObjectURL(p.blob); this.pages.push(p); if (!this.det) return; await this.analyze(p); this.draw(); } } catch (e) { toast(e.message, true); }
    this.busy = null; this.guess(); this.draw();
  }
  async analyze(p) { const g = p.g.slice(); const r = await this.det.call({ t: 'page', key: p.id, g: g.buffer, w: p.w, h: p.h }, [g.buffer]); this.det.call({ t: 'free', key: p.id }); p.staves = r.staves; p.sys = r.sys; this.links(p); }
  /** Unión entre pentagramas vecinos: '' separados, 'j' mismo sistema, 'p' piano. */
  links(p) { const n = p.staves?.length || 0; p.link = Array(Math.max(0, n - 1)).fill(''); for (const s of p.sys || []) { const f = s.rows.flat(); for (let i = 1; i < f.length; i++) p.link[f[i] - 1] = this.mode === 'score' ? 'j' : ''; for (const r of s.rows) if (r.length > 1) p.link[r[0]] = 'p'; } }
  systems(p) { const o = []; let s = null; p.staves.forEach((_, i) => { const l = i ? p.link[i - 1] : ''; if (!s || !l) { s = { rows: [[i]] }; o.push(s); } else if (l === 'p' && s.rows.at(-1).length === 1) s.rows.at(-1).push(i); else s.rows.push([i]); }); return o; }
  big() { let b = null; for (const p of this.pages) for (const s of this.systems(p)) if (!b || s.rows.length > b.s.rows.length) b = { p, s }; return b; }
  guess() {
    const p0 = this.pages[0]; if (!p0) return; const top = p0.staves[0] ? this.yOf(p0, 0)[0] : p0.h * .2, T = p0.text.filter(t => t.y < top), ln = {}; for (const t of T) { const k = Object.keys(ln).find(y => Math.abs(y - t.y) < t.h * .5) || t.y; (ln[k] ||= []).push(t); }
    const L = Object.values(ln).map(a => { a.sort((x, y) => x.x - y.x); const g = []; for (const t of a) { const l = g.at(-1); if (l && t.x - (l.x + l.w) < t.h * 1.2) { l.s += (t.x - (l.x + l.w) > t.h * .15 ? ' ' : '') + t.s; l.w = t.x + t.w - l.x; } else g.push({ ...t }); } return g; }).flat().filter(t => /\p{L}{2}/u.test(t.s) && t.s.length < 90);
    if (!this.title && L.length) this.title = L.reduce((a, b) => b.h > a.h * 1.05 ? b : a).s; if (!this.title) this.title = base({ name: p0.name }); if (!this.composer) { const c = L.filter(t => t.x > p0.w * .55 && t.s !== this.title).pop(); if (c && !guessInstrument(c.s)) this.composer = c.s; }
    const b = this.big(); if (!b) return; const left = L.filter(t => t.x < p0.w * .45 && t.s !== this.title);
    if (this.mode === 'part') { const i = left.map(t => guessInstrument(t.s)).find(Boolean) || guessInstrument(p0.name); if (i && !this.names[0]?.own) this.names[0] = { k: INSTR.indexOf(i) }; }
    else b.s.rows.forEach((r, i) => { if (this.names[i]?.own) return; const [y0] = this.yOf(b.p, r[0]), y1 = this.yOf(b.p, r.at(-1))[1], x = b.p.staves[r[0]].x0 ?? b.p.w * .15, h = (y1 - y0) / 2, t = b.p.text.filter(t => t.x < x && t.y > y0 - h * .4 && t.y < y1 + h * .6).map(t => t.s).join(' '), g = guessInstrument(t); if (g) this.names[i] = { k: INSTR.indexOf(g), label: t.length < 40 ? t : '' }; });
  }
  yOf(p, i) { const s = p.staves[i], u = s.u || s.space || p.h / 120, xs = s.y || s.top; const a = Array.isArray(xs) || ArrayBuffer.isView(xs) ? xs[xs.length >> 1] : xs; return [a, a + u * 4]; }
  draw() {
    const n = this.pages.reduce((a, p) => a + (p.staves?.length || 0), 0), b = !this.busy && this.big();
    this.r.innerHTML = `<div class="imh"><button class="ghost" data-a="back">Volver</button><h1>Revisa las páginas</h1></div>
    <div class="imgrid"><section class="pages" aria-label="Páginas">${this.pages.map((p, i) => this.card(p, i)).join('')}${this.busy ? `<div class="pgload"><i class="spin"></i><span id="im-busy">${esc(this.busy)}</span></div>` : ''}</section>
    <aside class="imside"><fieldset class="seg" ><legend>Tipo de partitura</legend><label><input type="radio" name="imode" value="part"${this.mode === 'part' ? ' checked' : ''}><span>Individual</span></label><label><input type="radio" name="imode" value="score"${this.mode === 'score' ? ' checked' : ''}><span>Score</span></label></fieldset>
    <p class="hint">${this.mode === 'part' ? 'Cada pentagrama continúa al anterior. Une dos solo si es piano o arpa.' : 'Los pentagramas unidos suenan a la vez. Toca la marca entre dos para cambiarla.'}</p>
    <label>Título<input id="im-title" value="${esc(this.title)}"></label><label>Compositor<input id="im-comp" value="${esc(this.composer)}"></label>
    ${b ? `<div class="names"><b>${this.mode === 'part' ? 'Instrumento' : 'Instrumentos, de arriba abajo'}</b>${(this.mode === 'part' ? [b.s.rows.find(r => r.length > 1) || b.s.rows[0]] : b.s.rows).map((r, i) => { const d = r.length > 1 ? INSTR.findIndex(x => x.name === 'Piano') : -1; const k = this.names[i]?.k ?? d; return `<label>${this.mode === 'part' ? '' : `<span>${i + 1}. ${r.length > 1 ? 'Doble pentagrama' : 'Pentagrama'}</span>`}<select data-ni="${i}" aria-label="Instrumento ${i + 1}"><option value="-1">Sin indicar</option>${insOptions(k)}</select></label>`; }).join('')}</div>` : ''}
    <button class="main big" data-a="go" ${n && !this.busy ? '' : 'disabled'}>Transcribir ${n ? n + (n === 1 ? ' pentagrama' : ' pentagramas') : ''}</button><p class="hint">${n && !this.busy ? 'La primera vez se descarga el lector (' + Math.round(TOTAL) + ' MB). Todo se procesa en tu dispositivo.' : ''}</p>
    <label class="ghost filebtn">Añadir páginas<input type="file" id="im-add" accept="image/*,.pdf" multiple></label></aside></div>`;
    $('#im-title')?.addEventListener('input', e => this.title = e.target.value); $('#im-comp')?.addEventListener('input', e => this.composer = e.target.value);
  }
  card(p, i) {
    const pc = (v, t) => (v / t * 100).toFixed(2) + '%'; const S = p.staves ? this.systems(p) : [];
    const y = p.staves?.map((_, k) => this.yOf(p, k)) || [];
    return `<figure class="pcard" data-p="${i}"><div class="pimg" style="aspect-ratio:${p.w}/${p.h}"><img src="${p.url}" alt="Página ${i + 1}">${S.map((s, k) => { const f = s.rows.flat(), a = y[f[0]], z = y[f.at(-1)], u = (a[1] - a[0]) / 4; return `<i class="sysb k${k % 2}" style="top:${pc(a[0] - u * 2, p.h)};height:${pc(z[1] - a[0] + u * 4, p.h)}"></i>`; }).join('')}
    ${y.map((q, k) => `<button class="sdel" data-a="sdel" data-k="${k}" style="top:${pc((q[0] + q[1]) / 2, p.h)}" aria-label="Quitar pentagrama ${k + 1}" title="Quitar este pentagrama">×</button>${k < y.length - 1 ? `<button class="slink l${p.link[k] || 'n'}" data-a="link" data-k="${k}" style="top:${pc((q[1] + y[k + 1][0]) / 2, p.h)}">${{ '': 'Separados', j: 'Juntos', p: 'Piano' }[p.link[k]]}</button>` : ''}`).join('')}</div>
    <figcaption><span>Página ${i + 1}. ${p.staves ? p.staves.length ? p.staves.length + (p.staves.length === 1 ? ' pentagrama' : ' pentagramas') : 'No encuentro pentagramas' : ''}</span><span class="pa"><button data-a="up" aria-label="Subir página" title="Subir">↑</button><button data-a="down" aria-label="Bajar página" title="Bajar">↓</button><button data-a="rot" title="Girar 90°">Girar</button><button data-a="rm" title="Quitar página">Quitar</button></span></figcaption></figure>`;
  }
  async click(e) {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, i = +b.closest('[data-p]')?.dataset.p, p = this.pages[i];
    if (a === 'back') { this.stopRun(); this.back(); } else if (a === 'go') this.transcribe(); else if (a === 'cancel') { this.stopRun(); this.draw(); }
    else if (a === 'link') { const k = +b.dataset.k, o = this.mode === 'part' ? ['', 'p'] : ['', 'j', 'p']; p.link[k] = o[(o.indexOf(p.link[k]) + 1) % o.length]; this.draw(); } else if (a === 'sdel') { const k = +b.dataset.k; p.staves.splice(k, 1); p.link.splice(k < p.link.length ? k : k - 1, 1); p.sys = this.systems(p).map(s => ({ rows: s.rows })); this.draw(); }
    else if (a === 'rm') { this.pages.splice(i, 1); this.draw(); if (!this.pages.length) this.back(); } else if (a === 'up' || a === 'down') { const j = i + (a === 'up' ? -1 : 1); if (this.pages[j]) { [this.pages[i], this.pages[j]] = [this.pages[j], this.pages[i]]; this.draw(); } }
    else if (a === 'rot') { const im = await createImageBitmap(p.blob), [c, x] = canvas(p.h, p.w); x.translate(p.h, 0); x.rotate(Math.PI / 2); x.drawImage(im, 0, 0); Object.assign(p, grey(c), { blob: await blobOf(c), text: [], staves: null, sys: null }); URL.revokeObjectURL(p.url); p.url = URL.createObjectURL(p.blob); this.busy = 'Buscando pentagramas…'; this.draw(); this.det ||= new Reader(); await this.analyze(p); this.busy = null; this.guess(); this.draw(); }
  }
  async transcribe() {
    const run = this.run = {}, jobs = []; const pages = this.pages.map((p, pi) => ({ p, systems: this.systems(p).map(s => { const f = s.rows.flat(), a = this.yOf(p, f[0]), z = this.yOf(p, f.at(-1)), u = (a[1] - a[0]) / 4; const S = { box: { x: 0, y: Math.max(0, a[0] - u * 6), w: p.w, h: z[1] - a[0] + u * 12 }, rows: [] }; s.rows.forEach((row, k) => { const j = { pi, row, S, k }; jobs.push(j); }); return S; }) })); if (!jobs.length) return;
    this.r.innerHTML = `<div class="work"><h1 id="wk-t">Preparando el lector</h1><div class="bar"><i id="wk-b"></i></div><p id="wk-s" role="status">Descargando…</p><div class="wimg"><img id="wk-i" alt="" hidden></div><button class="ghost" data-a="cancel">Cancelar</button></div>`; const T = $('#wk-t'), B = $('#wk-b'), S = $('#wk-s'), I = $('#wk-i');
    try {
      const F = await loadModel((n, t) => { if (this.run !== run || !B.isConnected) return; B.style.width = Math.min(100, n / t * 100) + '%'; S.textContent = `${Math.min(n, t).toFixed(0)} de ${t.toFixed(0)} MB. Solo la primera vez.`; }); if (this.run !== run) return; S.textContent = 'Encendiendo el lector…';
      const cores = navigator.hardwareConcurrency || 2, mob = matchMedia('(pointer:coarse)').matches, nw = Math.max(1, Math.min(jobs.length, mob ? 1 : cores >= 8 && (navigator.deviceMemory || 8) >= 8 ? 3 : cores >= 4 ? 2 : 1)); this.det?.w.terminate(); this.det = null; this.ws = Array.from({ length: nw }, () => new Reader()); await Promise.all(this.ws.map(w => w.call({ t: 'init', files: F }))); if (this.run !== run) return;
      let nx = 0, dn = 0, fail = 0; const t0 = performance.now(), frac = new Map(), upd = () => { const f = (dn + [...frac.values()].reduce((a, b) => a + b, 0)) / jobs.length; B.style.width = f * 100 + '%'; const el = (performance.now() - t0) / 1000; T.textContent = `Leyendo pentagrama ${Math.min(jobs.length, dn + 1)} de ${jobs.length}`; S.textContent = el > 4 && f > .02 ? 'Quedan unos ' + fmt(el / f - el) + ' minutos.' : ''; }; upd();
      await Promise.all(this.ws.map(async w => { let last = null; for (;;) { const j = jobs[nx++]; if (!j || this.run !== run) return; const P = pages[j.pi].p; if (last !== j.pi) { if (last != null) w.call({ t: 'free', key: last }); const g = P.g.slice(); await w.call({ t: 'load', key: j.pi, g: g.buffer, w: P.w, h: P.h, staves: P.staves }, [g.buffer]); last = j.pi; } if (I.src !== P.url) { I.src = P.url; I.hidden = false; } const [y] = this.yOf(P, j.row[0]); I.style.objectPosition = '50% ' + Math.max(0, Math.min(100, (y / P.h) * 100)) + '%'; try { const q = await w.call({ t: 'read', key: j.pi, row: j.row }, null, s => { frac.set(j, Math.min(.95, .25 + s / 260)); upd(); }); j.S.rows[j.k] = { grand: j.row.length > 1, tokens: q.tokens, bars: q.bars, pageX: x => q.X0 + x / q.sc, box: { x: 0, w: P.w, ...(b => ({ y: Math.max(0, b[0] - (b[1] - b[0]) * 1.5), h: (b[1] - b[0]) * 4 }))([y, this.yOf(P, j.row.at(-1))[1]]) } }; } catch (e) { if (this.run !== run) return; fail++; j.S.rows[j.k] = { grand: j.row.length > 1, tokens: [], bars: 0 }; console.warn(e); } frac.delete(j); dn++; upd(); } }));
      if (this.run !== run) return; S.textContent = 'Armando la partitura…'; const b = this.big(), rows = this.mode === 'part' ? [0] : b.s.rows.map((_, i) => i), used = {}; const nm = rows.map(i => { const ins = INSTR[this.names[i]?.k ?? -1]; if (!ins) return null; return { ins, name: ins.name }; }), cnt = {}; nm.forEach(n => n && (cnt[n.name] = (cnt[n.name] || 0) + 1)); nm.forEach(n => { if (n && cnt[n.name] > 1) { const base = n.name; used[base] = (used[base] || 0) + 1; n.name = base + ' ' + used[base]; } });
      const sc = buildScore(pages, { mode: this.mode, title: this.title, composer: this.composer, names: nm }); if (fail) toast(fail + (fail === 1 ? ' pentagrama no se pudo leer.' : ' pentagramas no se pudieron leer.'), true); const pics = this.pages.map(p => ({ w: p.w, h: p.h, blob: p.blob })); const mode = this.mode; this.stopRun(); this.done(sc, mode, pics);
    } catch (e) { if (this.run !== run) return; this.stopRun(); toast(e.message || 'No se pudo transcribir.', true); this.draw(); }
  }
}
