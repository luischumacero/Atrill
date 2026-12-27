/* Paquete para la banda: el PDF de cada músico y sus audios para estudiar, en carpetas dentro de un ZIP. */
import { $, $$, esc, toast, ask, confirmBox, fmt } from './ui.js';
import { extractParts } from './edit.js';
import { buildTimeline, clicksFor } from './player.js';
import { PAPER } from './view.js';
import { toPDF, toMP3, saveFile, safe } from './export.js';
import { guideSet, methodOf } from './guide.js';

const KBPS = 128, FAR = .28;
export const KIND = { alta: ['Su parte fuerte y la banda de fondo', 'su parte fuerte'], sola: ['Solo su parte', 'solo'], sin: ['La banda sin su parte, para tocar encima', 'para tocar encima'] };
const DEF = { score: true, pdf: true, num: 'as', alta: true, sola: false, sin: false, todos: true, slow: '', count: true, metro: false };
const saved = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('atril-pack') || '{}') }; } catch { return DEF; } };
const mb = b => b < 95e4 ? Math.max(1, Math.round(b / 1e3)) + ' kB' : (b / 1e6).toFixed(b < 1e7 ? 1 : 0).replace('.', ',') + ' MB';

/** Nombres distintos para archivos y carpetas, aunque dos partes se llamen igual. */
export function names(sc) { const n = {}; const L = sc.parts.map(p => safe(p.name)), low = L.map(x => x.toLowerCase()); return L.map((x, i) => { const k = low[i]; n[k] = (n[k] || 0) + 1; return low.indexOf(k) !== low.lastIndexOf(k) ? `${x} (${n[k]})` : x; }); }
/** Lista de lo que hay que hacer. `o.parts` son los índices de los músicos. */
export function plan(sc, o) {
  const T = safe(sc.title), N = names(sc), many = sc.parts.length > 1, has = i => sc.parts[i].bars.some(b => Object.values(b.voices).some(L => L.some(e => !e.rest && e.notes.length))), rates = o.slow ? [1, +o.slow] : [1], J = [];
  const heard = i => !sc.parts[i].mute && has(i), any = sc.parts.some((p, i) => heard(i));
  if (many && o.score) J.push({ t: 'pdf', who: null, name: `${T} - score.pdf` });
  if (o.pdf) for (const i of o.parts) J.push({ t: 'pdf', who: i, name: `${T} - ${N[i]}.pdf` });
  if (o.todos && any) J.push({ t: 'mp3', who: null, k: 'todos', rate: 1, name: `${T} - ${many ? 'todos juntos' : 'audio'}.mp3` });
  for (const i of o.parts) for (const k of ['alta', 'sola', 'sin']) {
    if (!o[k] || k !== 'sin' && !has(i) || k !== 'sola' && !sc.parts.some((p, j) => j !== i && heard(j))) continue;
    for (const r of rates) J.push({ t: 'mp3', who: i, k, rate: r, name: `${T} - ${N[i]} - ${KIND[k][1]}${r < 1 ? ` - lento ${Math.round(r * 100)}` : ''}.mp3` });
  }
  return J;
}
/** Volumen de cada parte en un audio. Respeta los volúmenes de la obra y las partes en silencio, no los solos. */
export const level = (j, p, i) => j.k !== 'todos' && i === j.who ? j.k === 'sin' ? 0 : Math.max(.8, p.vol) : j.k === 'sola' || p.mute ? 0 : p.vol * (j.k === 'alta' ? FAR : 1);

/** Hace los archivos. Mientras se toca un audio, los anteriores se pasan a MP3 en otros hilos. */
export async function make(sc, o, { player, paper, signal, on }) {
  const J = plan(sc, o), tl = buildTimeline(sc, true), out = [], small = /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) || (navigator.deviceMemory || 8) < 4, W = small ? 1 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  const cost = j => j.t === 'pdf' ? j.who == null ? 4 : 1 : 6 + (tl.dur / j.rate) / 8, total = J.reduce((a, j) => a + cost(j), 0), t0 = performance.now(); let done = 0, run = new Set(), bad = null; const stop = () => { if (signal?.aborted) throw new Error('cancelado'); if (bad) throw bad; };
  const tell = (msg, part = 0) => { const f = Math.min(1, (done + part) / total), s = (performance.now() - t0) / 1000; on?.({ f, msg, left: s > 12 && f > .08 ? s / f - s : null }); }, end = (j, blob, k = 1) => { out.push({ ...j, blob }); done += cost(j) * k; };
  const g = guideSet(sc), num = o.num === 'as' ? {} : { guide: { ...sc.guide, m: o.num === 'no' ? 'no' : g.m === 'no' ? 'auto' : g.m } };
  for (const j of J.filter(j => j.t === 'pdf')) { stop(); tell(`Partitura: ${j.who == null ? 'score' : sc.parts[j.who].name}`); const L = j.who == null ? { sc, breaks: true } : { sc: { ...extractParts(sc, [j.who]), ...num }, part: sc.parts[j.who].name, multi: true }; end(j, await toPDF([L], paper)); }
  try {
    for (const j of J.filter(j => j.t === 'mp3')) {
      while (run.size >= W) await Promise.race(run); stop(); const msg = `Audio: ${j.who == null ? 'todos juntos' : sc.parts[j.who].name}`; tell(msg);
      const { lead, L } = clicksFor(sc, tl, { count: o.count, metro: o.metro, rate: j.rate }), buf = await player.bounce(sc, tl, false, { rate: j.rate, lead, clicks: L, gain: (p, i) => level(j, p, i) }); stop(); done += cost(j) * .5;
      const p = toMP3(buf, null, { kbps: KBPS, signal }).then(b => { end(j, b, .5); tell(msg); }, e => { bad ||= e; }).finally(() => run.delete(p)); run.add(p);
    }
    while (run.size) { tell('Terminando los audios'); await Promise.race(run); } stop();
  } finally { await Promise.allSettled(run); }
  return J.map(j => out.find(x => x.name === j.name));
}
/** ZIP con una carpeta por músico; con `who`, solo lo suyo y sin carpetas. */
export function zip(sc, files, who) {
  const z = new JSZip(), N = names(sc), order = [...new Set(files.filter(f => f.who != null).map(f => f.who))].sort((a, b) => a - b);
  for (const f of files) if (who == null) z.file((f.who == null ? '' : `${String(order.indexOf(f.who) + 1).padStart(2, '0')} ${N[f.who]}/`) + f.name, f.blob, { createFolders: false }); else if (f.who === who) z.file(f.name, f.blob); return z.generateAsync({ type: 'blob', compression: 'STORE' });
}

const read = (v, sc) => ({ ...Object.fromEntries(['score', 'pdf', 'alta', 'sola', 'sin', 'todos', 'count', 'metro'].map(k => [k, !!v[k]])), num: v.num, slow: v.slow, parts: sc.parts.map((p, i) => i).filter(i => v['p' + i]) });
export async function packBox(sc, { player, paper }) {
  const d0 = saved(), many = sc.parts.length > 1, tl = buildTimeline(sc, true), any = sc.parts.some(p => methodOf(p, { ...guideSet(sc), m: 'auto' })); if (!tl.notes.length) return toast('Esta obra todavía no tiene notas.'); if (tl.dur > 1500) return toast('La obra dura más de 25 minutos: es demasiado larga para hacer los audios.', true);
  const chk = (n, t, on) => `<label class="chk"><input type="checkbox" name="${n}"${on ? ' checked' : ''}> ${t}</label>`;
  const v = await ask({
    title: 'Paquete para la banda', ok: 'Crear paquete', wide: true, body: `<p>Un ZIP con una carpeta para cada músico: su partitura y sus audios para estudiar.</p>
    <fieldset class="pk"><legend>Músicos</legend>${many ? '<button type="button" class="lnk" data-all>Quitar todos</button>' : ''}<div class="pkl">${sc.parts.map((p, i) => chk('p' + i, esc(p.name), true)).join('')}</div></fieldset>
    <fieldset class="pk"><legend>Partituras en PDF</legend>${chk('pdf', 'La de cada músico', d0.pdf)}${many ? chk('score', 'El score completo', d0.score) : ''}<div class="two"><label>Papel<select name="paper">${Object.entries(PAPER).map(([i, p]) => `<option value="${i}"${i === paper ? ' selected' : ''}>${p[2]}</option>`).join('')}</select></label>${any ? `<label>Numeración<select name="num">${[['as', 'Como está en la obra'], ['si', 'Con numeración'], ['no', 'Sin numeración']].map(([k, t]) => `<option value="${k}"${k === d0.num ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}</div></fieldset>
    <fieldset class="pk"><legend>Audios en MP3</legend>${(many ? ['alta', 'sola', 'sin'] : ['sola']).map(k => chk(k, KIND[k][0], many ? d0[k] : false)).join('')}${chk('todos', many ? 'Todos juntos' : 'La obra completa', d0.todos)}<label>Velocidad<select name="slow"><option value="">Solo la normal</option>${[['0.75', 'Normal y una lenta al 75 %'], ['0.5', 'Normal y una lenta al 50 %']].map(([k, t]) => `<option value="${k}"${k === d0.slow ? ' selected' : ''}>${t}</option>`).join('')}</select></label>${chk('count', 'Claqueta antes de empezar', d0.count)}${chk('metro', 'Metrónomo durante toda la obra', d0.metro)}</fieldset><p class="hint" id="pk-s" role="status"></p>`,
    init: d => { const f = $('form', d), u = () => { $('.derr', d).textContent = ''; const o = read(Object.fromEntries(new FormData(f)), sc), J = plan(sc, o), a = J.filter(j => j.t === 'mp3'), b = a.reduce((x, j) => x + tl.dur / j.rate, 0) * KBPS * 125 + (J.length - a.length) * 3e5; $('#pk-s', d).textContent = J.length ? `${J.length === 1 ? '1 archivo' : J.length + ' archivos'}, unos ${mb(b)}.${a.length > 8 ? ' Con tantos audios puede tardar varios minutos.' : ''}` : 'Elige al menos una partitura o un audio.'; const all = $('[data-all]', d); if (all) all.textContent = o.parts.length ? 'Quitar todos' : 'Marcar todos'; }; f.addEventListener('change', u); $('[data-all]', d)?.addEventListener('click', () => { const L = $$('.pkl input', d), on = !L.some(x => x.checked); L.forEach(x => x.checked = on); u(); }); u(); },
    check: v => plan(sc, read(v, sc)).length ? '' : 'Elige al menos una partitura o un audio.',
  }); if (!v) return;
  const o = read(v, sc); o.num ||= 'as'; if (!many) { o.alta = d0.alta; o.sin = d0.sin; o.score = d0.score; } try { const { parts, ...k } = o; localStorage.setItem('atril-pack', JSON.stringify(k)); } catch { } if (!many) o.alta = o.sin = o.score = false;
  const C = new AbortController(); let close, files, err; const box = ask({ title: 'Creando el paquete', ok: '', body: '<progress id="pk-b" max="1" value="0" aria-label="Avance"></progress><p id="pk-m" role="status">Preparando</p><p class="hint" id="pk-l">Deja esta página abierta hasta que termine.</p>', init: (d, end) => close = end }).then(r => { if (!r) { C.abort(); toast('Paquete cancelado.'); } });
  try { files = await make(structuredClone(sc), o, { player, paper: v.paper, signal: C.signal, on: ({ f, msg, left }) => { const b = $('#pk-b'); if (!b) return; b.value = f; $('#pk-m').textContent = msg; if (left != null) $('#pk-l').textContent = `${left < 5 ? 'Faltan unos segundos' : left < 90 ? `Faltan unos ${Math.ceil(left / 5) * 5} segundos` : `Faltan unos ${Math.round(left / 60)} minutos`}. Deja esta página abierta.`; } }); } catch (e) { err = e; }
  if (C.signal.aborted) return; close(true); await box; if (err) { console.warn(err); return toast('No se pudo crear el paquete: ' + err.message, true); }
  const T = safe(sc.title), N = names(sc), who = [...new Set(files.filter(f => f.who != null).map(f => f.who))], size = files.reduce((a, f) => a + f.blob.size, 0); let ok = false;
  const save = async (b, w) => { b.disabled = true; try { if (await saveFile(`${T} - ${w == null ? 'paquete para la banda' : N[w]}.zip`, await zip(sc, files, w))) { ok = true; b.textContent = 'Guardado'; } } catch (e) { const m = $('dialog[open] .derr'); if (m) m.textContent = 'No se pudo guardar: ' + e.message + (w == null && who.length > 1 ? ' Prueba a guardar músico por músico.' : ''); } b.disabled = false; };
  do await ask({
    title: 'Paquete listo', ok: '', cancel: 'Cerrar', wide: true, body: `<p>${files.length === 1 ? '1 archivo' : files.length + ' archivos'}, ${mb(size)}.</p><div><button type="button" class="main" data-w="">Guardar todo</button></div>${who.length > 1 ? `<p>O guarda solo lo de un músico, por ejemplo para mandárselo:</p><ul class="pkr">${who.map(i => `<li><span>${esc(N[i])}<small>${files.filter(f => f.who === i).length === 1 ? '1 archivo' : files.filter(f => f.who === i).length + ' archivos'}, ${mb(files.filter(f => f.who === i).reduce((a, f) => a + f.blob.size, 0))}</small></span><button type="button" data-w="${i}" aria-label="Guardar lo de ${esc(N[i])}">Guardar</button></li>`).join('')}</ul>` : ''}`,
    init: d => d.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) save(b, b.dataset.w === '' ? null : +b.dataset.w); }),
  }); while (!ok && !await confirmBox('Cerrar sin guardar', 'El paquete todavía no se guardó. Si cierras, tendrás que crearlo otra vez.', 'Cerrar sin guardar'));
}
