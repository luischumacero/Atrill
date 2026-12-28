/* Atril dentro de la app de Android: guardar y compartir, botón atrás y archivos que llegan desde otras apps. */
import { $, $$, ask, toast } from './ui.js';
const A = window.AtrilApp, wait = new Map();
window.atrilSaved = (id, ok, error) => { const w = wait.get(id); wait.delete(id); if (w) error ? w[1](new Error(error)) : w[0](ok); };
const b64 = b => new Promise((r, x) => { const f = new FileReader(); f.onload = () => r(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => x(f.error); f.readAsDataURL(b); });
/** Pasa el archivo a la app por trozos; ella pregunta si se guarda o se comparte. */
export async function save(name, blob) {
  const id = A.empezar(name), N = 768 * 1024; for (let i = 0; i < blob.size; i += N) if (!A.trozo(id, await b64(blob.slice(i, i + N)))) { A.dejar(id); throw new Error('no hay espacio suficiente en el teléfono.'); }
  return new Promise((a, b) => { wait.set(id, [a, b]); A.terminar(id); });
}
export function init({ importFiles, player, isAudio }) {
  window.atrilBack = () => {
    const d = $$('dialog[open]').at(-1); if (d) { d.dispatchEvent(new Event('cancel', { cancelable: true })); return true; }
    const v = document.body.dataset.view, press = s => { const b = $(s); if (b && b.getClientRects().length) { b.click(); return true; } return false; };
    if (v === 'editor') return press('#tabs [aria-expanded=true]') || press('#panel [data-q=close]') || press('#e-back'); if (v === 'roll') return press('#roll [data-y=quit]') || press('#roll [data-a=back]'); if (v === 'import') return press('#import [data-a=back]'); return false;
  };
  let busy = false; window.atrilIncoming = async () => {
    if (busy) return; busy = true;
    try {
      const L = JSON.parse(A.entrantes()); if (!L.length) return; const F = []; for (const f of L) { const r = await fetch(f.url); if (!r.ok) { toast('No se pudo leer «' + f.nombre + '».', true); continue; } F.push(new File([await r.blob()], f.nombre, { type: f.tipo })); } if (!F.length) return;
      if (F.some(isAudio)) return await importFiles(F, 'audio');
      const m = await ask({ title: 'Abrir en Atril', ok: '', body: `<p>${F.length === 1 ? 'Este archivo es:' : 'Estos archivos son:'}</p><div class="pre"><button type="button" class="main" data-m="part">Partitura individual</button><button type="button" class="main" data-m="score">Score completo</button></div>`, init: (d, end) => $$('[data-m]', d).forEach(b => b.onclick = () => end(b.dataset.m)) }); if (m) await importFiles(F, m);
    } catch (e) { console.warn(e); toast('No se pudo abrir el archivo: ' + e.message, true); } finally { busy = false; }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && player.state === 'play') player.pause(); });
  if (!CSS.supports('color', 'light-dark(#000,#fff)')) ask({ title: 'Actualiza tu teléfono', ok: '', cancel: 'Entendido', body: '<p>Para que Atril se vea y funcione bien, actualiza «Android System WebView» y «Chrome» en Play Store.</p>' }); atrilIncoming();
}
