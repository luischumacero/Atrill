export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let tt; export function toast(m, bad) { const t = $('#toast'); t.textContent = m; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => t.className = '', bad ? 7000 : 3200); }
/** Diálogo modal. `body` es HTML ya escapado; devuelve los valores del formulario o null. */
export function ask({ title, body, ok = 'Aceptar', cancel = 'Cancelar', init, wide, check }) {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = wide ? 'wide' : ''; d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><div class="dbody">${body}</div><p class="derr" role="alert"></p><footer>${cancel ? `<button type="button" class="ghost" data-x>${esc(cancel)}</button>` : ''}${ok ? `<button class="main" value="ok">${esc(ok)}</button>` : ''}</footer></form>`;
    document.body.append(d); const f = $('form', d), end = v => { d.close(); d.remove(); res(v); };
    d.addEventListener('cancel', e => { e.preventDefault(); end(null); }); $('[data-x]', d)?.addEventListener('click', () => end(null)); d.addEventListener('keydown', e => e.stopPropagation());
    f.addEventListener('submit', e => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); const m = check?.(v, d); if (m) { $('.derr', d).textContent = m; return; } end(v); });
    init?.(d, end); d.showModal();
  });
}
export const confirmBox = (title, text, ok) => ask({ title, body: `<p>${esc(text)}</p>`, ok }).then(v => !!v);
export const fmt = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
/** Descarga un archivo propio mostrando los bytes recibidos. */
export async function fetchBytes(url, on) { const r = await fetch(url); if (!r.ok) throw new Error(r.status === 415 || r.status === 403 ? 'Esta vista no permite cargar el transcriptor. Si abriste un enlace público, usa la cuenta dueña de Atril. MIDI, MusicXML y Finale sí funcionan.' : 'No se pudo cargar ' + url); const rd = r.body.getReader(), ch = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); n += value.length; on?.(value.length); } const o = new Uint8Array(n); let p = 0; for (const c of ch) { o.set(c, p); p += c.length; } return o; }
export const loadScript = src => new Promise((r, x) => { const s = document.createElement('script'); s.src = src; s.onload = r; s.onerror = () => x(new Error('No se pudo cargar ' + src)); document.head.append(s); });
export const useCap = (n, ms = 12000) => Promise.race([Promise.resolve(window.claude?.use?.(n) ?? null).catch(() => null), new Promise(r => setTimeout(() => r(null), ms))]);
export const untoast = () => { clearTimeout(tt); $('#toast').className = ''; };
