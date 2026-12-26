import { $, $$ } from './ui.js';
export const PAPER = { carta: [2159, 2794, 'Carta'], a4: [2100, 2970, 'A4'], oficio: [2159, 3300, 'Oficio'], a3: [2970, 4200, 'A3'] };
let W, seq = 0; const wait = {};
const call = (o) => { W ||= Object.assign(new Worker('js/render.worker.js'), { onmessage: ({ data: m }) => { const w = wait[m.id]; delete wait[m.id]; m.e ? w[1](new Error(m.e)) : w[0](m.r); }, onerror: () => { for (const k in wait) { wait[k][1](new Error('el grabador se detuvo')); delete wait[k]; } W = null; } }); return new Promise((a, b) => { wait[++seq] = [a, b]; W.postMessage({ id: seq, ...o }); }); };
/** La numeración va en letra de palo seco, para no confundirla con la letra de la canción. */
export const guideFont = svg => svg.replace(/(<tspan font-size="[^"]+")>\u2060/g, '$1 font-family="Arial, Helvetica, sans-serif">');
export function options(mode, paper, staves, hostW, zoom, lyr = 4.5, harm = false) {
  const o = { svgViewBox: true, lyricSize: lyr, footer: 'none', scale: 100, unit: 9, spacingSystem: 14, spacingStaff: 10, multiRestStyle: 'block', condenseNotLastSystem: false };
  if (mode === 'strip') return { ...o, breaks: 'none', header: 'none', pageWidth: 100000, pageHeight: Math.max(1500, Math.min(60000, staves * 300)), adjustPageWidth: true, adjustPageHeight: true, pageMarginLeft: 60, pageMarginRight: 60, pageMarginTop: 60, pageMarginBottom: 60 };
  if (mode === 'flow') { const pw = Math.max(700, Math.min(6000, hostW / (.40 * zoom))); return { ...o, breaks: 'auto', header: 'none', pageWidth: Math.round(pw), pageHeight: Math.min(60000, Math.max(2200, staves * 260)), adjustPageHeight: true, pageMarginLeft: 40, pageMarginRight: 40, pageMarginTop: 60, pageMarginBottom: 30 }; }
  const [w, h] = PAPER[paper] || PAPER.carta, need = staves * 175 + 420, f = Math.max(1, need / h);
  return { ...o, breaks: 'smart', header: 'auto', bottomMarginHeader: harm ? 13 : 7, pageWidth: Math.round(w * f), pageHeight: Math.round(h * f), pageMarginLeft: 110 * f, pageMarginRight: 110 * f, pageMarginTop: 100 * f, pageMarginBottom: 90 * f, justifyVertically: false };
}
export class ScoreView {
  constructor(host, cb) { this.h = host; this.cb = cb; this.gen = 0; this.el = new Map(); this.sel = []; this.on = []; this.io = new IntersectionObserver(es => { for (const e of es) { e.target.vis = e.isIntersecting; if (e.isIntersecting) this.need(e.target); } }, { root: host.parentElement, rootMargin: '700px' }); this.cur = document.createElement('div'); this.cur.className = 'cursor'; this.events(); }
  /** Graba de nuevo; las páginas viejas siguen a la vista hasta tener las nuevas. */
  async render(xml, o, dw, measIds, hd) {
    const g = ++this.gen; if (this.busy) { this.next = [xml, o, dw, measIds, hd]; return this.busy; }
    return this.busy = (async () => { let a = [xml, o, dw, measIds, hd], r; do { this.next = null; r = await call({ t: 'load', xml: a[0], o: a[1], ids: a[3] }); if (this.next) a = this.next; else break; } while (true); this.hd = a[4]; this.apply(r, a[1], a[2], a[3]); })().finally(() => { this.busy = null; });
  }
  apply(r, o, dw, ids) {
    this.o = o; this.pageOf = new Map(ids.map((m, i) => [m, r.map[i]])); const n = r.pages; this.stamp = (this.stamp || 0) + 1; while (this.h.children.length > n) { const e = this.h.lastChild; this.io.unobserve(e); e.remove(); }
    while (this.h.children.length < n) { const d = document.createElement('div'); d.className = 'pg'; d.n = this.h.children.length + 1; this.h.append(d); this.io.observe(d); }
    for (const d of this.h.children) { d.style.width = dw ? dw + 'px' : ''; if (!d.firstChild) d.style.aspectRatio = o.pageWidth + '/' + (o.adjustPageHeight ? o.pageWidth * .6 : o.pageHeight); }
    this.fill(this.h.children[0], r.first); for (const d of this.h.children) if (d.vis) this.need(d);
  }
  async need(d) { if (d.st === this.stamp || d.ask === this.stamp) return d.wait; const s = d.ask = this.stamp; return d.wait = (async () => { const svg = await call({ t: 'page', n: d.n }); if (s === this.stamp && d.isConnected) this.fill(d, svg); })().catch(() => { }); }
  fill(d, svg) {
    svg = guideFont(svg);
    if (d.n === 1) svg = head(svg, this.o, this.hd);
    const s = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, vb = s.getAttribute('viewBox').split(' '); d.style.aspectRatio = vb[2] + '/' + vb[3]; if (this.o.breaks === 'none') d.style.width = vb[2] * (this.z || .4) + 'px'; d.replaceChildren(document.importNode(s, true)); d.st = this.stamp; this.mark(this.sel); this.warn(this.w || {}); this.cb.filled?.(d);
  }
  get(id) { return id && this.h.querySelector('#' + CSS.escape(id)); }
  mark(ids) { for (const e of $$('.sel', this.h)) e.classList.remove('sel'); this.sel = ids; for (const i of ids) this.get(i)?.classList.add('sel'); }
  warn(w) { this.w = w; for (const e of $$('.doubt', this.h)) e.classList.remove('doubt'); for (const i in w) this.get(i)?.classList.add('doubt'); }
  async show(measId, id, block = 'nearest') { const p = this.pageOf?.get(measId); if (!p) return null; const d = this.h.children[p - 1]; if (d.st !== this.stamp) { const r0 = d.getBoundingClientRect(), H = this.h.parentElement.getBoundingClientRect(); if (r0.bottom < H.top || r0.top > H.bottom) d.scrollIntoView({ block: 'start' }); await this.need(d); } const e = this.get(id) || this.get(measId); if (e) this.reveal(e, block); return e; }
  reveal(e, block) { const S = this.h.parentElement, H = S.getBoundingClientRect(), sy = e.closest('g.system') || e, a = e.getBoundingClientRect(), b = sy.getBoundingClientRect(), big = b.height > H.height - 40, r = big ? a : b; let dy = 0, dx = 0; if (r.top < H.top + 10 || r.bottom > H.bottom - 10) dy = r.top - H.top - (block === 'center' ? Math.max(20, (H.height - r.height) / 2) : 30); if (a.left < H.left + 30 || a.right > H.right - 60) dx = a.left - H.left - (this.o.breaks === 'none' ? H.width * .25 : 40); if (dx || dy) S.scrollBy({ left: dx, top: dy, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
  /* reproducción */
  play(ids, measId, lead) { for (const e of this.on) e.classList.remove('on'); this.on = ids.map(i => this.get(i)).filter(Boolean); for (const e of this.on) e.classList.add('on'); const m = this.get(measId); if (!m) { if (this.pm !== measId) { this.pm = measId; this.show(measId); } return; } if (this.pm !== measId) { this.pm = measId; this.reveal(m); } const d = m.closest('.pg'); if (!d) return; const D = d.getBoundingClientRect(), L = lead.map(i => this.get(i)).filter(Boolean), xs = (L.length ? L : this.on).map(e => e.getBoundingClientRect().left); if (!xs.length) return; const G = $$('g.staff', m), A = this.staffAt(G[0]), Z = this.staffAt(G.at(-1)); if (this.cur.parentElement !== d) d.append(this.cur); this.cur.style.cssText = `left:${Math.min(...xs) - D.left - 3}px;top:${A.top - D.top - A.half * 3}px;height:${Z.bot - A.top + A.half * 6}px`; }
  stop() { for (const e of this.on) e.classList.remove('on'); this.on = []; this.cur.remove(); this.pm = null; }
  /* puntero */
  events() {
    let s = null; const K = 'g.note,g.rest,g.mRest,g.multiRest,g.dynam,g.hairpin,g.tempo,g.reh,g.harm,g.dir';
    this.h.addEventListener('pointerdown', e => { if (e.button) return; const n = e.target.closest?.('g.note'); s = { x: e.clientX, y: e.clientY, e }; if (n && e.pointerType === 'mouse' && !this.cb.input?.()) { s.n = n; const st = this.staffAt(n.closest('g.staff')); s.h = st?.half; } });
    addEventListener('pointermove', e => { if (!s?.n || !s.h) return; const d = Math.round((s.y - e.clientY) / s.h); if (d !== s.d && (s.d != null || d)) { s.d = d; s.n.style.transform = `translateY(${-d * s.h * (this.o.pageWidth / s.n.ownerSVGElement.getBoundingClientRect().width) * 10}px)`; this.cb.drag?.(s.n.id, d); } });
    addEventListener('pointerup', e => { const q = s; s = null; if (!q) return; if (q.d != null) { q.n.style.transform = ''; if (q.d) this.cb.dragged?.(q.n.id, q.d); return; } if (Math.hypot(e.clientX - q.x, e.clientY - q.y) > 8 || !this.h.contains(q.e.target)) return; this.cb.hit?.(this.hit(q.e, K)); });
    addEventListener('pointercancel', () => s = null);
  }
  staffAt(g) { if (!g) return null; const p = [...g.children].filter(c => c.tagName === 'path'); if (p.length < 2) return null; const a = p[0].getBoundingClientRect(), b = p[Math.min(4, p.length - 1)].getBoundingClientRect(), n = Math.min(4, p.length - 1), y0 = (a.top + a.bottom) / 2, y1 = (b.top + b.bottom) / 2; return { top: y0, bot: y1, half: (y1 - y0) / n / 2, x0: a.left, x1: a.right }; }
  hit(e, K) {
    const o = { x: e.clientX, y: e.clientY, shift: e.shiftKey, add: e.ctrlKey || e.metaKey }, t = e.target.closest?.(K), pg = e.target.closest?.('.pg'); if (!pg) return o;
    let M = t?.closest('g.measure'); if (!M) for (const m of $$('g.measure', pg)) { const st = $('g.staff', m), a = this.staffAt(st); if (!a || o.x < a.x0 || o.x > a.x1) continue; const L = $$('g.staff', m), z = this.staffAt(L.at(-1)); if (o.y > a.top - a.half * 12 && o.y < z.bot + z.half * 12) { const c = Math.max(0, a.top - o.y, o.y - z.bot); if (!M || c < M.c) { M = m; M.c = c; } } }
    if (M) { delete M.c; o.meas = M.id; const L = $$('g.staff', M); let best = null; const own = t?.closest('g.staff'); L.forEach((g, i) => { const s = this.staffAt(g); if (!s) return; const d = own ? (g === own ? 0 : 1e9) : Math.max(0, s.top - o.y, o.y - s.bot); if (!best || d < best.d) best = { d, i, s }; }); if (best) { o.staff = best.i; o.step = Math.round((best.s.bot - o.y) / best.s.half); o.x0 = best.s.x0; o.x1 = best.s.x1; o.st = best.s; } }
    if (t) { o.id = t.id; o.cls = t.classList[0]; if (!/note|rest/i.test(o.cls) && M) o.nth = $$('g.' + o.cls, M).indexOf(t); }
    else if (M) { let b = null; for (const n of $$('g.note,g.rest', $$('g.staff', M)[o.staff] || M)) { const h = n.querySelector('.notehead') || n, r = h.getBoundingClientRect(), d = Math.hypot((r.left + r.right) / 2 - o.x, (r.top + r.bottom) / 2 - o.y); if (d < (e.pointerType === 'mouse' ? 9 : 22) && (!b || d < b.d)) b = { d, n }; } if (b) { o.id = b.n.id; o.cls = b.n.classList[0]; o.near = true; } }
    return o;
  }
}
const X = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Añade subtítulo, autores y nombre de la parte a la cabecera de la primera página. */
export function head(svg, o, h) { if (!h) return svg; const L = o.pageMarginLeft, R = o.pageWidth - o.pageMarginRight, y = o.pageMarginTop, t = (x, v, a, s, e = '') => s ? `<text x="${x}" y="${v}" text-anchor="${a}" ${e} fill="#000">${X(s)}</text>` : ''; const g = '<g font-family="Times New Roman, Times, serif">' + t(o.pageWidth / 2, y + 88, 'middle', h.sub, 'font-size="36" font-style="italic"') + t(L, y + 38, 'start', h.part, 'font-size="38" font-weight="bold"') + t(R, y + 122, 'end', h.comp, 'font-size="34"') + t(L, y + 122, 'start', h.lyr, 'font-size="34"') + '</g>', i = svg.lastIndexOf('</svg>'); return svg.slice(0, i) + g + svg.slice(i); }
/** ¿Hay cifrados en los primeros compases? Entonces la cabecera necesita más aire. */
export const chordsUp = sc => sc.parts[0]?.bars.slice(0, 6).some(b => b.harm.length);
export const headOf = (sc, part) => ({ sub: sc.subtitle, comp: sc.composer, lyr: sc.lyricist, part });
/** Graba una versión aparte (para exportar), página a página. */
export async function engrave(xml, o, on) { const w = new Worker('js/render.worker.js'); let id = 0; const c = m => new Promise((a, b) => { const k = ++id; w.onerror = () => b(new Error('no arrancó el grabador.')); w.onmessage = ({ data: d }) => d.e ? b(new Error(d.e)) : a(d.r); w.postMessage({ id: k, ...m }); }); try { const r = await c({ t: 'load', xml, o, ids: [] }); await on(r.first, 0, r.pages); for (let i = 2; i <= r.pages; i++) await on(await c({ t: 'page', n: i }), i - 1, r.pages); } finally { w.terminate(); } }
