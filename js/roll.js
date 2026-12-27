/* Pantalla del piano roll: transcribe un audio, deja corregir las notas y las pasa al arreglador. */
import { $, $$, esc, toast, ask, confirmBox, fetchBytes, fmt } from './ui.js';
import { Q, INSTR } from './model.js';
import { Player } from './player.js';
import { KINDS, SR } from './audio-ai.js';
import * as G from './song.js';
import { arrangeBox, heardText } from './arrange-ui.js';

const NN = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'], RN = { m: 'Melodía', a: 'Armonía', b: 'Bajo' }, COL = { m: '#8fb8ff', a: '#8a9fc6', b: '#62cbb9' }, LET = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], SUF = { major: '', minor: 'm', dominant: '7', 'minor-seventh': 'm7', 'major-seventh': 'maj7', diminished: 'dim' };
const KW = 54, TOP = 50, RUL = 24, BLACK = [1, 3, 6, 8, 10], noteName = m => NN[m % 12] + (Math.floor(m / 12) - 1), chName = c => LET[c.r] + SUF[c.k];
const TM = ['4/4', '3/4', '2/4', '6/8'], KEYN = ['Sol♭', 'Re♭', 'La♭', 'Mi♭', 'Si♭', 'Fa', 'Do', 'Sol', 'Re', 'La', 'Mi', 'Si', 'Fa♯'], KEYm = ['Mi♭', 'Si♭', 'Fa', 'Do', 'Sol', 'Re', 'La', 'Mi', 'Si', 'Fa♯', 'Do♯', 'Sol♯', 'Re♯'];

/* ---------- lectura del audio ---------- */
export const isAudio = f => /^audio\//.test(f.type) && !/midi/.test(f.type) || /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|weba|aif|aiff)$/i.test(f.name) || /^video\/(mp4|webm|ogg)$/.test(f.type);
let files = null; const FILES = [['lib/ort-wasm-simd-threaded.wasm', 14.8], ['models/nota.onnx', .23], ['models/ins.onnx', 3.6]], getFiles = on => files ||= (async () => { let n = 0; const [wasm, model, ins] = await Promise.all(FILES.map((f, i) => { const p = fetchBytes(f[0], k => on?.((n += k) / 18.6e6)); return i < 2 ? p : p.catch(() => null); })); return { wasm, model, ins }; })().catch(e => { files = null; throw e; });
class Ear {
  constructor() { this.w = new Worker('js/audio.worker.js', { type: 'module' }); this.n = 0; this.p = {}; this.w.onmessage = ({ data: m }) => { const q = this.p[m.id]; if (!q) return; if ('p' in m) return q[2]?.(m.p, m.s); delete this.p[m.id]; m.e ? q[1](new Error(m.e)) : q[0](m.r); }; this.w.onerror = e => { for (const k in this.p) this.p[k][1](new Error('El transcriptor de audio se detuvo. ' + (e.message || ''))); this.p = {}; }; }
  call(o, tr, on) { return new Promise((a, b) => { this.p[++this.n] = [a, b, on]; this.w.postMessage({ id: this.n, ...o }, tr || []); }); }
  end() { this.w.terminate(); for (const k in this.p) this.p[k][1](new Error('cancelado')); this.p = {}; }
}
const MAXS = 600;
async function decode(f, ac) {
  let b; try { b = await ac.decodeAudioData(await f.arrayBuffer()); } catch { throw new Error('«' + f.name + '» no se pudo leer como audio. Prueba con MP3 o WAV.'); }
  const sec = Math.min(MAXS, b.duration); if (sec < .5) throw new Error('El audio es demasiado corto.'); const o = new OfflineAudioContext(1, Math.ceil(sec * SR), SR), s = o.createBufferSource(); s.buffer = b; s.connect(o.destination); s.start(); const x = (await o.startRendering()).getChannelData(0); let pk = 0; for (const v of x) if (Math.abs(v) > pk) pk = Math.abs(v); if (pk < 1e-4) throw new Error('El audio está en silencio.'); if (pk < .5) for (let i = 0; i < x.length; i++) x[i] *= .7 / pk; return { b, x: new Float32Array(x), cut: b.duration > MAXS };
}

/** Reproductor que puede sonar a la vez que la grabación original. */
class Duo extends Player {
  seek0(from, lead) { super.seek0(from, lead); this.src?.stop(); this.src = null; if (!this.audio) return; const s = this.ac.createBufferSource(), g = this.og ||= this.ac.createGain(); s.buffer = this.audio; s.playbackRate.value = this.rate; if (!g.on) { g.connect(this.ac.destination); g.on = true; } s.connect(g); s.start(this.t0, Math.max(0, from)); this.src = s; this.vols(); }
  kill() { super.kill(); try { this.src?.stop(); } catch { } this.src = null; }
  mix() { super.mix(); this.vols(); }
  vols() { if (this.og) this.og.gain.value = this.hear === 'notas' ? 0 : this.hear === 'ambos' ? .55 : .9; if (this.G) this.G.g.gain.value = this.hear === 'orig' ? 0 : this.G.v0 ??= this.G.g.gain.value; }
}

export class Roll {
  constructor(root, { done, back, show }) {
    this.r = root; this.done = done; this.back = back; this.show = show; this.pl = new Duo({ time: s => { this.now = s; const e = $('#rl-time', root); if (e) e.textContent = fmt(s) + ' / ' + fmt(this.tl?.dur || 0); this.follow(); this.paint(); }, state: s => { this.playing = s === 'play'; this.icons(); }, load: v => $('#rl-play', root)?.classList.toggle('wait', v), end: () => { this.now = 0; } }); this.pl.hear = 'ambos';
    root.addEventListener('click', e => this.click(e)); root.addEventListener('change', e => this.change(e)); root.addEventListener('pointerdown', e => { if (e.target.closest('[data-tap=hit]')) { e.preventDefault(); this.tap('hit'); } }); addEventListener('keydown', e => { if (document.body.dataset.view === 'roll') this.key(e); }); addEventListener('resize', () => { if (!root.hidden && this.g) { this.size(); this.paint(); } }); matchMedia('(prefers-color-scheme:dark)').addEventListener?.('change', () => { this.C = null; this.paint(); });
  }
  /* ---------- entrada ---------- */
  async audio(f) {
    this.close(); const run = this.run = {}; this.show('roll'); const title = f.name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ').trim();
    this.r.innerHTML = `<div class="work" role="status"><h1>Escuchando el audio</h1><p>${esc(title)}</p><div class="bar"><i></i></div><p id="rl-st">Abriendo el archivo…</p><button class="ghost" data-a="cancel">Cancelar</button></div>`;
    const st = (t, p) => { if (this.run !== run) return; $('#rl-st', this.r).textContent = t; $('.bar i', this.r).style.width = p * 100 + '%'; };
    try {
      const ac = this.pl.ctx(), fl = getFiles(p => { if (this.st0) st(`Preparando el transcriptor: ${Math.round(Math.min(1, p) * 19)} de 19 MB`, p * .15); }); fl.catch(() => { }); const { b, x, cut } = await decode(f, ac); if (this.run !== run) return; this.st0 = true; st('Preparando el transcriptor…', .02); const F = await fl; if (this.run !== run) return; this.st0 = false;
      this.ear = new Ear(); await this.ear.call({ t: 'init', wasm: F.wasm.slice(), model: F.model.slice(), ins: F.ins?.slice() }); const t0 = performance.now(); const g = await this.ear.call({ t: 'run', x }, [x.buffer], (p, s) => { const el = (performance.now() - t0) / 1000, left = p > .06 && s === 'notas' ? Math.ceil(el / p * (1 - p)) : null; st(s === 'timbre' ? 'Reconociendo los instrumentos…' : s === 'ritmo' ? 'Buscando el pulso, los acordes y la melodía…' : `Detectando notas: ${Math.round(p / .85 * 100)} %` + (left > 2 ? `. Faltan unos ${left} s` : ''), .15 + p * .85); });
      if (this.run !== run) return; g.title = title; this.pl.audio = b; this.open(g, true); if (cut) toast('Se transcribieron los primeros 10 minutos.');
    } catch (e) { if (this.run !== run) return; console.warn(e); this.close(); this.back(); toast(e.message || 'No se pudo transcribir el audio.', true); }
  }
  /** Abre una canción ya hecha (desde una partitura). */
  song(g, back) { this.close(); this.ret = back; this.show('roll'); this.open(g, false); }
  close() { this.tapEnd(); this.pan = null; this.fix = false; this.pl.metro = false; this.run = null; this.st0 = false; if (this.pl.state !== 'stop') this.pl.stop(); this.pl.audio = null; this.pl.pos = 0; this.ear?.end(); this.ear = this.g = this.ret = null; this.now = 0; this.made = false; }

  open(g, aud) {
    this.g = g; this.aud = aud; this.sel = new Set(); this.un = []; this.re = []; this.tool = 'sel'; this.draw1 = 'm'; this.len = Q; this.off = {}; this.pb = innerWidth < 700 ? 44 : 60; this.rh = matchMedia('(pointer:coarse)').matches ? 17 : 14; this.now = 0; this.edited = false; if (!aud && this.pl.hear !== 'notas') this.pl.hear = 'notas'; if (aud) this.pl.hear = 'ambos';
    const b = (a, h, t, c = '') => `<button data-a="${a}" title="${esc(t)}" aria-label="${esc(t)}" class="${c}">${h}</button>`, sv = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
    this.r.innerHTML = `<header class="top">${b('back', sv('<path d="M15 5l-7 7 7 7"/>'), 'Volver', 'ic')}<button class="ttl" data-a="title" title="Cambiar el título">${esc(g.title || 'Sin título')}</button>
      <div class="tp">${b('start', sv('<path d="M6 5v14M19 5l-9 7 9 7z"/>'), 'Al principio', 'ic')}<button data-a="play" id="rl-play" class="ic play" aria-label="Reproducir" title="Reproducir (espacio)"></button><span id="rl-time">0:00</span></div>
      ${aud ? `<div class="hear" role="group" aria-label="Qué se escucha">${[['orig', 'Original'], ['notas', 'Notas'], ['ambos', 'Ambos']].map(([k, n]) => `<button data-h="${k}">${n}</button>`).join('')}</div>` : ''}
      <div class="rt">${b('undo', sv('<path d="M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3"/>'), 'Deshacer (Ctrl+Z)', 'ic')}${b('redo', sv('<path d="M16 5l4 4-4 4M20 9H10a5 5 0 000 10h3"/>'), 'Rehacer (Ctrl+Y)', 'ic')}<button class="main" data-a="make">Crear partitura</button></div></header>
      <div class="rltools"><div class="rg" role="group" aria-label="Herramienta">${[['sel', 'Mover', 'Seleccionar, mover y alargar notas'], ['add', 'Dibujar', 'Dibujar notas nuevas'], ['del', 'Borrar', 'Borrar las notas que toques']].map(([k, n, t]) => `<button data-t="${k}" title="${t}">${n}</button>`).join('')}</div>
      <div class="rg" role="group" aria-label="Papel de las notas"><small>Marcar como</small>${Object.keys(RN).map(k => `<button data-r="${k}"><i style="background:${COL[k]}"></i>${RN[k]}</button>`).join('')}</div>
      <button class="rbt big2" data-p="tempo" aria-expanded="false" aria-controls="rl-pan">Tempo y compás <b id="rl-bpm"></b></button><button class="rbt big2" data-p="sq" aria-expanded="false" aria-controls="rl-pan">Cuadrar notas</button>
      <label class="rg"><small>Tonalidad</small><select id="rl-key"></select></label><button class="rbt" data-a="chords" title="Vuelve a deducir los acordes a partir de las notas">Recalcular acordes</button>
      ${aud ? '<label class="rg"><small>Detalle</small><select id="rl-det"><option value="0">Solo lo más claro</option><option value="1">Pocas notas</option><option value="2" selected>Normal</option><option value="3">Muchas notas</option></select></label>' : ''}</div>
      <section id="rl-pan" class="rlpan" hidden></section>
      <div class="rlbox" tabindex="0" aria-label="Piano roll"><div class="rlsz"><canvas></canvas></div></div>
      <footer class="rlfoot"><div class="rg" role="group" aria-label="Capas visibles">${Object.keys(RN).map(k => `<button data-v="${k}" aria-pressed="true"><i style="background:${COL[k]}"></i>${RN[k]} <span></span></button>`).join('')}</div><p id="rl-info" role="status"></p><div class="rg">${b('z-', '−', 'Alejar')}${b('z+', '+', 'Acercar')}</div></footer>`;
    this.box = $('.rlbox', this.r); this.cv = $('canvas', this.r); this.cx = this.cv.getContext('2d'); this.bind(); this.ro?.disconnect(); (this.ro = new ResizeObserver(() => { if (this.g && !this.r.hidden) { this.size(); this.paint(); } })).observe(this.box); this.size(); this.sync(); const L = g.notes.filter(n => n.r === 'm'), M = (L.length ? L : g.notes).map(n => n.m).sort((a, b) => a - b), mid = M[Math.floor(M.length / 2)] || 62; this.box.scrollTop = (108.5 - mid) * this.rh - (this.H - TOP) * .42; this.paint();
    if (aud) this.info(`${g.notes.length} notas encontradas. ${g.groove ? 'Parece haber batería. ' : ''}${heardText(g)}¿Los compases no coinciden? Abre «Tempo y compás».`);
  }
  info(t) { this.msg = t; $('#rl-info', this.r).textContent = t; }

  /* ---------- estado y botones ---------- */
  sync() {
    const g = this.g, r = this.r, k = g.key, n = { m: 0, a: 0, b: 0 }; for (const x of g.notes) n[x.r]++; $('#rl-bpm', r).textContent = this.bpm() + ' en ' + g.time.beats + '/' + g.time.beatType; this.panSync();
    const K = $('#rl-key', r), v = Math.round(k.fifths) + (k.minor ? 'm' : ''); K.innerHTML = [0, 1].map(m => `<optgroup label="${m ? 'Menores' : 'Mayores'}">` + KEYN.map((_, i) => `<option value="${i - 6}${m ? 'm' : ''}"${(i - 6) + (m ? 'm' : '') === v ? ' selected' : ''}>${(m ? KEYm : KEYN)[i]} ${m ? 'menor' : 'mayor'}</option>`).join('') + '</optgroup>').join('');
    $$('[data-t]', r).forEach(b => b.setAttribute('aria-pressed', b.dataset.t === this.tool)); $$('[data-h]', r).forEach(b => b.setAttribute('aria-pressed', b.dataset.h === this.pl.hear)); $$('[data-v]', r).forEach(b => { b.setAttribute('aria-pressed', !this.off[b.dataset.v]); $('span', b).textContent = n[b.dataset.v]; });
    const S = [...this.sel], one = S.length && S.every(x => x.r === S[0].r) ? S[0].r : S.length ? '' : this.tool === 'add' ? this.draw1 : ''; $$('[data-r]', r).forEach(b => { b.setAttribute('aria-pressed', b.dataset.r === one); b.disabled = !S.length && this.tool !== 'add'; }); $('[data-a=undo]', r).disabled = !this.un.length; $('[data-a=redo]', r).disabled = !this.re.length; this.cv.style.cursor = this.tool === 'add' ? 'crosshair' : this.tool === 'del' ? 'not-allowed' : 'default'; this.icons();
    if (S.length) $('#rl-info', r).textContent = S.length === 1 ? `${noteName(S[0].m)}, compás ${Math.floor(S[0].t / Q / G.perOf(g)) + 1}, ${+(S[0].d / Q).toFixed(2)} ${S[0].d === Q ? 'tiempo' : 'tiempos'}, ${RN[S[0].r].toLowerCase()}` : `${S.length} notas seleccionadas`; else $('#rl-info', r).textContent = this.msg || '';
  }
  icons() { const b = $('#rl-play', this.r); if (!b) return; b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="${this.playing ? 'M7 5h4v14H7zM14 5h4v14h-4z' : 'M8 5l12 7-12 7z'}"/></svg>`; b.setAttribute('aria-label', this.playing ? 'Pausar' : 'Reproducir'); }
  /** Todo cambio pasa por aquí para poder deshacerlo. */
  do(f) { const was = JSON.stringify(this.g); if (f(this.g) === false) return; this.un.push(was); if (this.un.length > 40) this.un.shift(); this.re = []; this.edited = true; this.after(); }
  after() { G.tidy(this.g); for (const n of [...this.sel]) if (!this.g.notes.includes(n)) this.sel.delete(n); const p = this.pl.state === 'play' ? this.pl.now() : null; this.tl = null; this.size(); this.sync(); this.paint(); if (p != null) { clearTimeout(this.rp); this.rp = setTimeout(() => { if (this.pl.state === 'play') this.start(this.pl.now()); }, 250); } }
  hist(a, b) { if (!a.length) return; b.push(JSON.stringify(this.g)); this.g = JSON.parse(a.pop()); this.sel.clear(); this.after(); }
  async click(e) {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, a = d.a; if (a === 'cancel') { this.close(); return this.back(); } if (!this.g) return;
    if (d.p) return this.panel(this.pan === d.p ? null : d.p); if (this.panClick(b)) return;
    if (d.t) { this.tool = d.t; if (d.t !== 'sel') this.sel.clear(); this.sync(); this.paint(); } else if (d.h) { this.pl.hear = d.h; this.pl.vols(); this.sync(); } else if (d.v) { this.off[d.v] = !this.off[d.v]; for (const n of [...this.sel]) if (this.off[n.r]) this.sel.delete(n); this.mutes(); this.sync(); this.paint(); }
    else if (d.r) { this.draw1 = d.r; if (this.sel.size) this.do(() => { for (const n of this.sel) n.r = d.r; }); else this.sync(); }
    else if (a === 'back') this.leave(); else if (a === 'play') this.play(); else if (a === 'start') { this.pl.seek(0); this.box.scrollLeft = 0; } else if (a === 'undo') this.hist(this.un, this.re); else if (a === 'redo') this.hist(this.re, this.un);
    else if (a === 'half' || a === 'dbl') { const x = this.bpm() * (a === 'dbl' ? 2 : .5); if (x < 28 || x > 330) return toast('El tempo quedaría fuera de lo que se puede escribir.'); this.do(g => { G.rescale(g, a === 'dbl' ? 2 : .5); this.fix = true; }); } else if (a === 's-' || a === 's+') this.do(g => { G.shift(g, (a === 's+' ? 1 : -1) * (g.time.beatType === 8 ? 1.5 : 1)); this.fix = true; }); else if (a === 'chords') this.do(g => { G.rechord(g); });
    else if (a === 'z+' || a === 'z-') { const t = (this.box.scrollLeft + this.W / 2) / this.pb; this.pb = Math.max(14, Math.min(220, this.pb * (a === 'z+' ? 1.35 : 1 / 1.35))); this.size(); this.box.scrollLeft = t * this.pb - this.W / 2; this.paint(); }
    else if (a === 'title') { const v = await ask({ title: 'Título', body: `<label>Título<input name="t" id="rl-tt" value="${esc(this.g.title)}"></label><label>Autor o intérprete<input name="c" value="${esc(this.g.composer || '')}"></label>` }); if (v) { this.g.title = v.t.trim() || 'Sin título'; this.g.composer = v.c.trim(); b.textContent = this.g.title; } } else if (a === 'make') this.make();
  }
  async leave() { if (this.aud && !this.made && !await confirmBox('Salir del piano roll', 'La transcripción se pierde si todavía no creaste una partitura.', 'Salir')) return; const r = this.ret; this.close(); r ? r() : this.back(); }
  async make() { if (!this.g.notes.length) return toast('No hay notas.'); this.pl.pause(); const g = structuredClone(this.g); const sc = await arrangeBox(g); if (!sc) return; sc.song = G.pack(this.g); this.made = true; this.close(); this.done(sc, sc.parts.length > 1 ? 'score' : 'part'); }
  async change(e) {
    const t = e.target, g = this.g; if (!g) return; if (this.panChange(t)) return; if (t.id === 'rl-key') { const f = parseInt(t.value), mn = t.value.endsWith('m'), maj = ((f * 7) % 12 + 12) % 12; this.do(g => { g.key = { fifths: f, minor: mn, tonic: mn ? (maj + 9) % 12 : maj }; }); }
    else if (t.id === 'rl-det') { if (this.edited && !await confirmBox('Cambiar el detalle', 'Se vuelve a transcribir y se reemplazan tus correcciones. Puedes deshacerlo.', 'Reemplazar')) { t.value = this.det ?? 2; return; } this.det = t.value; try { const n = await this.ear.call({ t: 'again', opt: [{ on: .75, fr: .4, min: 12, har: .75, rep: .75, one: .6 }, { on: .66, fr: .32, min: 10, har: .64, rep: .7, one: .45 }, {}, { on: .42, fr: .22, min: 6, har: .35, rep: .55, one: .15 }][t.value] }); n.title = g.title; n.composer = g.composer; n.q = { ...g.q }; if (this.fix && g.map) G.regrid(n, g); else G.square(n); this.do(() => { this.g = n; }); this.edited = false; this.info(n.notes.length + ' notas encontradas.'); } catch (x) { toast(x.message, true); } }
  }
  key(e) {
    if (!this.g || $('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return; const k = e.key, c = e.ctrlKey || e.metaKey, S = [...this.sel]; let ok = true;
    if (c && k.toLowerCase() === 'z') e.shiftKey ? this.hist(this.re, this.un) : this.hist(this.un, this.re); else if (c && k.toLowerCase() === 'y') this.hist(this.re, this.un); else if (c && k.toLowerCase() === 'a') { this.sel = new Set(this.g.notes.filter(n => !this.off[n.r])); this.sync(); this.paint(); }
    else if (this.taps && (k === ' ' || k === 'Enter' || k === 't')) { if (!e.repeat) this.tap('hit'); }
    else if (k === ' ') { if (e.target.tagName === 'BUTTON') e.target.blur(); this.play(); } else if ((k === 'Delete' || k === 'Backspace') && S.length) this.do(g => { g.notes = g.notes.filter(n => !this.sel.has(n)); }); else if (k === 'Escape') { this.sel.clear(); this.sync(); this.paint(); }
    else if (/^Arrow(Up|Down)$/.test(k) && S.length) { const d = (k === 'ArrowUp' ? 1 : -1) * (c ? 12 : 1); this.do(() => { if (S.some(n => n.m + d < 21 || n.m + d > 108)) return false; for (const n of S) n.m += d; }); this.hearN(S); } else if (/^Arrow(Left|Right)$/.test(k) && S.length) { const d = (k === 'ArrowRight' ? 1 : -1) * Math.round(this.unit()); this.do(() => { if (S.some(n => n.t + d < 0)) return false; for (const n of S) { if (e.shiftKey) n.d = Math.max(Math.round(this.unit()), n.d + d); else n.t += d; n.x = n.t; n.y = n.t + n.d; } }); } else ok = false; if (ok) e.preventDefault();
  }

  /* ---------- sonido ---------- */
  part() { return this.pts ||= ['m', 'a', 'b'].map((k, i) => ({ id: 'r' + k, name: RN[k], prog: 1, vol: k === 'm' ? .95 : k === 'b' ? .85 : .6, pan: 0, staves: 1, bars: [] })); }
  mutes() { this.part().forEach((p, i) => p.mute = !!this.off['mab'[i]]); this.pl.mix(); }
  line() { const g = this.g, sec = G.secOf(g), per = G.perOf(g), bars = Array.from({ length: g.bars }, (_, i) => ({ mi: 0, t: i * per * Q, len: per * Q, s: sec(i * per * Q), e: sec((i + 1) * per * Q) })); return { notes: g.notes.map(n => ({ pi: 'mab'.indexOf(n.r), m: n.m, vel: .42 + .45 * n.v, s: Math.max(0, sec(n.t)), e: sec(n.t + n.d), t: n.t, d: n.d })).sort((a, b) => a.s - b.s), bars, tempos: [{ t: 0, s: 0, bpm: g.bpm }], sec, dur: Math.max(bars.at(-1).e, this.pl.audio ? Math.min(MAXS, this.pl.audio.duration) : 0) }; }
  async start(at) { this.tl = this.line(); this.mutes(); try { await this.pl.start({ parts: this.part(), meas: [{ time: this.g.time }] }, this.tl, at); } catch (e) { console.warn(e); toast('No se pudo reproducir: ' + e.message, true); } }
  play() { if (this.pl.state === 'play') this.pl.pause(); else { let p = this.pl.pos || 0; if (this.tl && p >= this.tl.dur - .1) p = 0; this.start(p); } }
  hearN(S) { if (!S.length || S.length > 6 || this.pl.state === 'play') return; this.pl.preview(this.part()[0], S.map(n => n.m), .4).catch(() => { }); }

  /* ---------- dibujo ---------- */
  size() { const b = this.box, w = b.clientWidth, h = b.clientHeight, k = Math.min(3, devicePixelRatio || 1); this.W = w; this.H = h; if (this.cv.width !== Math.round(w * k) || this.cv.height !== Math.round(h * k)) { this.cv.width = Math.round(w * k); this.cv.height = Math.round(h * k); this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px'; } this.k = k; const Z = $('.rlsz', this.r); Z.style.width = KW + (this.g.bars * G.perOf(this.g) + 2) * this.pb + 'px'; Z.style.height = TOP + 88 * this.rh + 'px'; }
  /** Paso de la rejilla visible: tercios de pulso cuando la música va en tresillos. */
  unit() { const g = this.g; if (this.uq !== g.notes) { this.uq = g.notes; const k = g.notes.filter(n => { const f = n.t % (Q / 4); return f > 40 && f < Q / 4 - 40; }).length; this.tri = k > g.notes.length * .15; } return this.tri ? Q / 3 : Q / 4; }
  X(t) { return KW + t / Q * this.pb - this.box.scrollLeft; } Y(m) { return TOP + (108 - m) * this.rh - this.box.scrollTop; }
  cols() { if (this.C) return this.C; const e = document.createElement('i'); this.r.append(e); const q = v => { e.style.color = v; return getComputedStyle(e).color; }; this.C = { card: q('var(--card)'), bg: q('var(--bg)'), line: q('var(--line)'), ink: q('var(--ink)'), soft: q('var(--soft)'), navy: q('var(--navy)'), bar: q('light-dark(#8fa0b8,#4d6283)'), font: getComputedStyle(this.r).fontFamily }; e.remove(); return this.C; }
  paint() { cancelAnimationFrame(this.q); this.q = requestAnimationFrame(() => this.g && this.draw()); }
  follow() { if (this.pl.state !== 'play' || this.held) return; const x = this.X(G.tickOf(this.g)(this.now)); if (x > this.W * .82 || x < KW) this.box.scrollLeft += x - KW - this.W * .12; }
  draw() {
    const c = this.cx, g = this.g, C = this.cols(), { W, H, rh, pb } = this, per = G.perOf(g), t0 = Math.max(0, this.box.scrollLeft / pb), t1 = Math.min(g.bars * per, t0 + (W - KW) / pb), beat = g.time.beatType === 8 ? 1.5 : 1; c.setTransform(this.k, 0, 0, this.k, 0, 0); c.fillStyle = C.bg; c.fillRect(0, 0, W, H);
    const xe = this.X(g.bars * per * Q); c.fillStyle = C.card; c.fillRect(KW, TOP, Math.min(W, xe) - KW, H - TOP); for (let m = 108; m >= 21; m--) { const y = this.Y(m); if (y > H || y + rh < TOP) continue; if (BLACK.includes(m % 12)) { c.globalAlpha = .55; c.fillStyle = C.bg; c.fillRect(KW, y, Math.min(W, xe) - KW, rh); c.globalAlpha = 1; } if (m % 12 === 0 || m % 12 === 5) { c.fillStyle = C.line; c.fillRect(KW, y + rh - 1, Math.min(W, xe) - KW, 1); } }
    const stp = this.unit() === Q / 3 ? (pb >= 50 ? 1 / 3 : 1) : pb >= 90 ? .25 : pb >= 44 ? .5 : 1; for (let b = Math.floor(t0 / stp) * stp; b <= t1 + 1e-6; b += stp) { const x = Math.round(this.X(b * Q)), bar = Math.abs(b / per - Math.round(b / per)) < 1e-6, bt = Math.abs(b / beat - Math.round(b / beat)) < 1e-6; if (!bt && !bar && pb < 60) continue; c.fillStyle = bar ? C.bar : C.line; c.globalAlpha = bar || bt ? 1 : .45; c.fillRect(x, bar ? 0 : TOP, bar ? 2 : 1, H); c.globalAlpha = 1; }
    c.textBaseline = 'middle'; const order = { a: 0, b: 1, m: 2 }; for (const n of [...g.notes].sort((a, b) => order[a.r] - order[b.r])) { if (this.off[n.r]) continue; const x = this.X(n.t), w = Math.max(4, n.d / Q * pb - 1.5), y = this.Y(n.m); if (x > W || x + w < KW || y > H || y + rh < TOP) continue; const s = this.sel.has(n); c.globalAlpha = s ? 1 : .7 + .3 * Math.min(1, n.v * 1.2); c.fillStyle = COL[n.r]; c.beginPath(); c.roundRect(x + 1, y + 1, w, rh - 2, 3); c.fill(); c.globalAlpha = 1; if (s) { c.strokeStyle = C.ink; c.lineWidth = 2; c.stroke(); } if (w > 34 && rh >= 13) { c.fillStyle = '#06142e'; c.font = '600 11px ' + C.font; c.fillText(noteName(n.m), x + 5, y + rh / 2 + .5); } }
    if (this.mq) { const [a, b, x, y] = this.mq; c.strokeStyle = COL.m; c.fillStyle = '#2f74f022'; c.lineWidth = 1; c.beginPath(); c.rect(Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b)); c.fill(); c.stroke(); }
    // números de compás y acordes
    c.fillStyle = C.navy; c.fillRect(0, 0, W, RUL); c.fillStyle = C.card; c.fillRect(0, RUL, W, TOP - RUL); c.fillStyle = C.line; c.fillRect(0, TOP - 1, W, 1); const every = per * pb < 30 ? 4 : 1; c.font = '600 13px ' + C.font; for (let i = Math.floor(t0 / per); i <= g.bars && i * per <= t1 + per; i++) { const x = this.X(i * per * Q); if (i === g.bars) break; c.fillStyle = '#ffffff66'; c.fillRect(x, 0, 1, RUL); if (i % every === 0) { c.fillStyle = '#fff'; c.fillText(i + 1, x + 6, RUL / 2 + 1); } }
    c.font = '600 14px ' + C.font; let lx = -99; for (const h of g.chords) { const x = this.X(h.t); if (x > W || this.X(h.t + h.d) < KW) continue; c.fillStyle = C.line; c.fillRect(x, RUL, 1, TOP - RUL); const s = chName(h).replace(/([A-G])b/, '$1♭').replace('#', '♯'), px = Math.max(x + 6, Math.min(KW + 6, this.X(h.t + h.d) - 30)); if (px > lx) { c.fillStyle = C.ink; c.fillText(s, px, RUL + 13); lx = px + c.measureText(s).width + 4; } }
    const p = this.X(G.tickOf(g)(this.now || 0)); if (p >= KW - 1 && p < W) { c.fillStyle = '#e0392b'; c.fillRect(p - 1, 0, 2, H); }
    // teclado
    c.fillStyle = '#fff'; c.fillRect(0, TOP, KW, H - TOP); for (let m = 108; m >= 21; m--) { const y = this.Y(m); if (y > H || y + rh < TOP) continue; if (BLACK.includes(m % 12)) { c.fillStyle = '#16233a'; c.fillRect(0, Math.max(TOP, y), KW * .6, Math.min(rh, y + rh - TOP)); } else if (m % 12 === 0 || m % 12 === 5) { c.fillStyle = '#b8c3d4'; c.fillRect(0, y + rh - 1, KW, 1); } if (m % 12 === 0 && y > TOP - 4) { c.fillStyle = '#16233a'; c.font = '600 11px ' + C.font; c.textAlign = 'right'; c.fillText(noteName(m), KW - 4, y + rh / 2); c.textAlign = 'left'; } }
    c.fillStyle = C.navy; c.fillRect(0, 0, KW, RUL); c.fillStyle = C.card; c.fillRect(0, RUL, KW, TOP - RUL - 1); c.fillStyle = '#fff'; c.font = '600 12px ' + C.font; c.fillText('Compás', 4, RUL / 2 + 1, KW - 6); c.fillStyle = C.soft; c.fillText('Acordes', 4, RUL + 13, KW - 6); c.fillStyle = C.bar; c.fillRect(KW - 1, 0, 1, H);
  }

  /* ---------- puntero ---------- */
  at(e) { const r = this.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return { x, y, t: (x - KW + this.box.scrollLeft) / this.pb * Q, m: 108 - Math.floor((y - TOP + this.box.scrollTop) / this.rh) }; }
  hit(p) { if (p.x < KW || p.y < TOP) return null; const f = 6 / this.pb * Q; let b = null; for (const n of this.g.notes) if (!this.off[n.r] && n.m === p.m && p.t >= n.t - f && p.t <= n.t + Math.max(n.d, 10 / this.pb * Q) + f && (!b || Math.abs(n.t + n.d / 2 - p.t) < Math.abs(b.t + b.d / 2 - p.t))) b = n; return b; }
  bind() {
    const cv = this.cv, snap = (t, f = Math.round) => { const u = this.unit(); return Math.round(f(t / u + (f === Math.floor ? 1e-6 : 0)) * u); }; let D = null; this.box.addEventListener('scroll', () => this.paint(), { passive: true });
    this.box.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const p = this.at(e), t = p.t / Q; this.pb = Math.max(14, Math.min(220, this.pb * Math.exp(-e.deltaY / 300))); this.size(); this.box.scrollLeft = t * this.pb - (p.x - KW); this.paint(); }, { passive: false });
    cv.addEventListener('touchstart', e => { if (e.touches.length > 1) return; const p = this.at(e.touches[0]); if (p.y >= TOP && p.x >= KW && (this.tool !== 'sel' || this.hit(p))) e.preventDefault(); }, { passive: false });
    cv.addEventListener('pointerdown', e => {
      if (e.button) return; this.box.focus({ preventScroll: true }); const p = this.at(e), n = this.hit(p), g = this.g; D = { p, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
      if (p.x < KW) { if (p.y > TOP && p.m >= 21 && p.m <= 108) this.hearN([{ m: p.m }]); D = null; return; } if (p.y < TOP) { D.head = p.y < RUL ? 'seek' : 'chord'; return; }
      const cap = () => { try { cv.setPointerCapture(e.pointerId); } catch { } }; if (this.tool === 'del') { cap(); D.del = new Set(n ? [n] : []); if (n) { this.sel = new Set([n]); this.paint(); } return; }
      if (this.tool === 'add' && !n) { cap(); if (p.m < 21 || p.m > 108 || p.t < 0) { D = null; return; } const t = snap(p.t, Math.floor); D.was = JSON.stringify(g); const k = { t, d: this.len, m: p.m, v: .8, r: this.draw1, x: t, y: t + this.len }; g.notes.push(k); this.off[k.r] = false; this.sel = new Set([k]); D.neu = k; D.kind = 'len'; D.o = [[k, k.t, k.d, k.m]]; this.hearN([k]); this.held = true; this.paint(); return; }
      if (n) { cap(); if (e.shiftKey) { this.sel.has(n) ? this.sel.delete(n) : this.sel.add(n); this.sync(); this.paint(); D = null; return; } if (!this.sel.has(n)) this.sel = new Set([n]); D.was = JSON.stringify(g); D.kind = p.t > n.t + n.d - Math.min(n.d * .3, 9 / this.pb * Q) ? 'len' : 'mov'; D.n = n; D.o = [...this.sel].map(k => [k, k.t, k.d, k.m]); this.hearN([n]); this.held = true; this.sync(); this.paint(); return; }
      if (!D.touch) { cap(); D.mq = true; if (!e.shiftKey) this.sel.clear(); D.base = new Set(this.sel); this.sync(); this.paint(); }
    });
    cv.addEventListener('pointermove', e => {
      const p = this.at(e); if (!D) { if (this.tool === 'sel' && e.pointerType === 'mouse') { const n = this.hit(p); cv.style.cursor = n ? (p.t > n.t + n.d - Math.min(n.d * .3, 9 / this.pb * Q) ? 'ew-resize' : 'grab') : p.y < TOP && p.x > KW ? 'pointer' : 'default'; } return; }
      if (D.del) { const n = this.hit(p); if (n) { D.del.add(n); this.sel = new Set(D.del); this.paint(); } return; } if (Math.hypot(e.clientX - D.x, e.clientY - D.y) < 4 && !D.mv) return; D.mv = true;
      if (D.kind === 'len') { const d = D.neu ? Math.max(this.unit(), snap(p.t - D.neu.t)) - D.o[0][2] : snap(p.t - D.p.t); for (const [k, , d0] of D.o) k.d = Math.max(Math.round(this.unit()), d0 + d); this.paint(); }
      else if (D.kind === 'mov') { let dt = snap(p.t - D.p.t), dm = p.m - D.p.m; dt = Math.max(dt, -Math.min(...D.o.map(o => o[1]))); dm = Math.max(21 - Math.min(...D.o.map(o => o[3])), Math.min(108 - Math.max(...D.o.map(o => o[3])), dm)); if (dm !== D.dm) { D.dm = dm; this.hearN([{ m: D.o.find(o => o[0] === D.n)[3] + dm }]); } for (const [k, t0, , m0] of D.o) { k.t = t0 + dt; k.m = m0 + dm; } this.paint(); }
      else if (D.mq) { this.mq = [D.p.x, D.p.y, p.x, p.y]; const a = Math.min(D.p.t, p.t), b = Math.max(D.p.t, p.t), lo = Math.min(D.p.m, p.m), hi = Math.max(D.p.m, p.m); this.sel = new Set(D.base); for (const n of this.g.notes) if (!this.off[n.r] && n.m >= lo && n.m <= hi && n.t < b && n.t + n.d > a) this.sel.add(n); this.paint(); }
    });
    const up = e => {
      const d = D; D = null; this.held = false; this.mq = null; if (!d) return; if (e.type === 'pointercancel') { if (d.was) { this.g = JSON.parse(d.was); this.sel.clear(); this.after(); } return; }
      if (d.head) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return; if (d.head === 'seek') { this.pl.seek(Math.max(0, G.secOf(this.g)(d.p.t))); this.now = this.pl.pos; this.paint(); } else this.chord(d.p.t); return; }
      if (d.del) { this.sel.clear(); if (d.del.size) this.do(g => { g.notes = g.notes.filter(n => !d.del.has(n)); }); else this.paint(); return; }
      if (d.was && (d.mv || d.neu)) { for (const [k] of d.o) { k.x = k.t; k.y = k.t + k.d; } if (d.neu) this.len = d.neu.d; this.un.push(d.was); if (this.un.length > 40) this.un.shift(); this.re = []; this.edited = true; this.after(); } else if (d.touch && !d.mv && !d.was) { this.sel.clear(); } this.sync(); this.paint();
    }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }
  async chord(t) {
    const g = this.g, per = G.perOf(g) * Q, b0 = Math.floor(t / Q) * Q, cur = g.chords.find(c => c.t <= t && c.t + c.d > t); if (t < 0 || t >= g.bars * per) return; const at = cur && t - cur.t < Q ? cur.t : b0;
    const v = await ask({ title: 'Acorde', ok: 'Cambiar', body: `<p>Compás ${Math.floor(at / per) + 1}, tiempo ${Math.floor(at % per / Q) + 1}.</p><div class="two"><label>Nota<select name="r" id="rl-cr">${NN.map((n, i) => `<option value="${i}"${i === cur?.r ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label>Tipo<select name="k">${[['major', 'Mayor'], ['minor', 'Menor'], ['dominant', 'Séptima (7)'], ['minor-seventh', 'Menor séptima (m7)'], ['major-seventh', 'Séptima mayor (maj7)'], ['diminished', 'Disminuido']].map(([k, n]) => `<option value="${k}"${k === cur?.k ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>` });
    if (v) this.do(g => { const k = { t: at, r: +v.r, k: v.k }, L = g.chords.filter(c => c.t !== at); L.push(k); L.sort((a, b) => a.t - b.t); L.forEach((c, i) => c.d = (L[i + 1]?.t ?? g.bars * per) - c.t); g.chords = L; g.own = true; });
  }

  /* ---------- tempo, compás y ajuste ---------- */
  bpm() { const g = this.g; return Math.round(g.time.beatType === 8 ? g.bpm / 1.5 : g.bpm); }
  panel(k) {
    this.tapEnd(); this.pan = k; const P = $('#rl-pan', this.r); P.hidden = !k; $$('[data-p]', this.r).forEach(b => b.setAttribute('aria-expanded', b.dataset.p === k)); if (!k) return; const g = this.g, seg = (n, l, o) => `<div class="rg" role="group" aria-label="${l}"><small>${l}</small>${o.map(([v, t, h]) => `<button data-${n}="${v}" title="${esc(h || t)}">${t}</button>`).join('')}</div>`;
    P.innerHTML = k === 'tempo' ? `${this.aud && g.alts?.length > 1 ? `<div class="rg alts"><small>¿Cuál coincide con la canción?</small>${g.alts.map((a, i) => `<button data-alt="${i}"><b>${a.bpm}</b> en ${a.time.beats}/${a.time.beatType}</button>`).join('')}</div>` : ''}
      <div class="prow"><div class="rg"><small>Tempo</small><button data-a="half" title="La mitad de rápido">÷2</button><input id="rl-tp" type="number" min="28" max="330" inputmode="numeric" aria-label="Tempo, pulsos por minuto"><button data-a="dbl" title="El doble de rápido">×2</button></div>${this.aud && this.ear ? '<button class="rbt" data-tap="go">Marcar el pulso tocando</button>' : ''}<button class="rbt" data-metro aria-pressed="false">Metrónomo</button>
      ${seg('tm', 'Compás', [...new Set([...TM, g.time.beats + '/' + g.time.beatType])].map(t => [t, t]))}
      <div class="rg"><small>Mover el tiempo 1</small><button data-a="s-" aria-label="Correr la música un tiempo a la izquierda">←</button><button data-a="s+" aria-label="Correr la música un tiempo a la derecha">→</button><button data-one title="El tiempo donde está la línea roja pasa a ser el primero del compás">Poner el 1 en la línea roja</button></div></div>
      <div class="tap" hidden><button data-tap="hit"><b>Toca aquí</b><span>en cada tiempo, empezando en el 1</span></button><p role="status"></p><button class="rbt" data-tap="no">Cancelar</button></div>`
      : `<div class="prow">${seg('len', 'Duraciones', [['even', 'Parejas', 'Iguala las que son casi iguales y cierra los huecos pequeños'], ['fill', 'Hasta la nota siguiente', 'Cada nota dura hasta que empieza la próxima'], ['raw', 'Como suenan', 'Respeta la duración detectada']])}${seg('grid', 'Figura más corta', [['1', 'Negra'], ['2', 'Corchea'], ['4', 'Semicorchea'], ['8', 'Fusa']])}${seg('tri', 'Tresillos', [['auto', 'Automático'], ['yes', 'Sí'], ['no', 'No']])}<button class="main" data-sq>Cuadrar todo</button></div><p class="hint">Lleva cada nota a su lugar en el compás. Si seleccionas notas, solo se cuadran esas.</p>`; this.panSync();
  }
  panSync() {
    const P = $('#rl-pan', this.r), g = this.g; if (!P || P.hidden) return; const on = (q, f) => $$(q, P).forEach(b => b.setAttribute('aria-pressed', !!f(b.dataset))), o = { grid: 4, tri: 'auto', len: 'even', ...g.q }, t = g.time.beats + '/' + g.time.beatType;
    if (this.pan === 'tempo') { const i = $('#rl-tp', P); if (document.activeElement !== i) i.value = this.bpm(); if (![...$$('[data-tm]', P)].some(b => b.dataset.tm === t)) return this.panel('tempo'); on('[data-tm]', d => d.tm === t); on('[data-alt]', d => { const a = g.alts?.[d.alt]; return a && a.time.beats === g.time.beats && a.time.beatType === g.time.beatType && Math.abs(a.bpm / this.bpm() - 1) < .05; }); on('[data-metro]', () => this.pl.metro); }
    else { on('[data-len]', d => d.len === o.len); on('[data-grid]', d => +d.grid === o.grid); on('[data-tri]', d => d.tri === o.tri); $('[data-sq]', P).textContent = this.sel.size ? `Cuadrar ${this.sel.size === 1 ? 'la nota' : 'las ' + this.sel.size + ' notas'}` : 'Cuadrar todo'; }
  }
  panClick(b) {
    const d = b.dataset, g = this.g; if (!b.closest('#rl-pan')) return false;
    if (d.alt != null) { const a = g.alts[d.alt]; this.do(g => { G.regrid(g, a); this.fix = true; }); this.info(`Tempo ${this.bpm()} en ${g.time.beats}/${g.time.beatType}.`); }
    else if (d.tm) { const [n, u] = d.tm.split('/').map(Number); if (n !== g.time.beats || u !== g.time.beatType) this.do(g => { G.meter(g, n, u); this.fix = true; }); }
    else if (d.one != null) { const per = G.perOf(g), u = g.time.beatType === 8 ? 1.5 : 1, k = Math.round(G.tickOf(g)(this.now || 0) / Q / u) * u; if (Math.abs(k % per) < 1e-6) this.info('El tiempo 1 ya está en la línea roja.'); else { this.do(g => { G.shift(g, -k); this.fix = true; }); this.info('Listo: el tiempo 1 está en la línea roja.'); } }
    else if (d.metro != null) { this.pl.metro = !this.pl.metro; this.panSync(); if (this.pl.metro && this.pl.state !== 'play') this.play(); }
    else if (d.len) this.square({ len: d.len }); else if (d.grid) this.square({ grid: +d.grid }); else if (d.tri) this.square({ tri: d.tri }); else if (d.sq != null) this.square({}); else if (d.tap) { if (d.tap !== 'hit') this.tap(d.tap); } else return false; return true;
  }
  panChange(t) { if (t.id !== 'rl-tp') return false; const v = Math.round(+t.value); if (!(v >= 28 && v <= 330)) { t.value = this.bpm(); toast('El tempo va de 28 a 330.'); } else if (v !== this.bpm()) this.setBpm(v); return true; }
  square(q) { const was = new Map(this.g.notes.map(n => [n, n.t + '/' + n.d])), part = this.sel.size, sel = new Set(this.sel); this.do(g => { G.square(g, q, sel); }); const c = [...was].filter(([n, v]) => n.t + '/' + n.d !== v).length; this.info(c ? `${c === 1 ? 'Se ajustó 1 nota' : `Se ajustaron ${c} notas`}. Si no te convence, usa Deshacer.` : part ? 'Esas notas ya estaban cuadradas.' : 'Las notas ya estaban cuadradas así.'); }
  /** Cerca del tempo actual solo cambia el número; lejos, se vuelve a buscar el pulso en el audio. */
  async setBpm(v, taps, time = this.g.time) {
    const g = this.g, k = g.time.beatType === 8 ? 1.5 : 1; if (!taps && Math.abs(v / this.bpm() - 1) < .07 || !this.ear || !g.map) return this.do(g => { const old = g.bpm; g.bpm = Math.round(v * k); if (!this.ear && g.map) { const s = G.secOf(g), f = old / g.bpm; g.map = g.map.map((_, i) => +(s(i * Q) * f).toFixed(4)); } });
    try { const s = G.secOf(g), first = Math.min(...g.notes.map(n => s(n.x))), r = await this.ear.call({ t: 'beat', bpm: v, taps, time, first }); if (this.g !== g) return; this.do(g => { G.regrid(g, r); if (Math.abs(v / this.bpm() - 1) < .07 && !taps) g.bpm = Math.round(v * k); this.fix = true; }); this.info(`Compases rehechos con tempo ${this.bpm()} en ${g.time.beats}/${g.time.beatType}.`); } catch (e) { toast(e.message, true); }
  }
  tap(k) {
    if (k === 'no') return this.tapEnd(); const P = $('#rl-pan', this.r), B = $('.tap', P), st = $('p', B);
    if (k === 'go') { this.tapEnd(); this.taps = []; B.hidden = false; for (const x of P.children) if (x !== B) x.hidden = true; st.textContent = 'Suena la grabación original.'; this.heard = this.pl.hear; this.pl.hear = 'orig'; this.metro0 = this.pl.metro; this.pl.metro = false; this.sync(); if (this.pl.state !== 'play') this.play(); else this.pl.vols(); $('[data-tap=hit]', B).focus(); return; }
    if (!this.taps || this.pl.state !== 'play') return; const L = this.taps, t = this.pl.now() - (this.pl.ac.outputLatency || 0) - .02; if (L.length && t - L.at(-1) < .17) return; if (L.length && t - L.at(-1) > 3) L.length = 0; L.push(t); const n = L.length, v = this.tapBpm(); st.textContent = n < 5 ? `Van ${n}. Sigue unos compases más.` : `Van ${n}. Tempo ${v}. Deja de tocar cuando quieras.`; clearTimeout(this.tq); this.tq = setTimeout(() => { if (!this.taps) return; const T = [...this.taps], v = this.tapBpm(); if (T.length < 5) { st.textContent = 'Hacen falta al menos 5 toques. Empieza de nuevo en un tiempo 1.'; this.taps.length = 0; return; } this.tapEnd(); if (v < 28 || v > 330) return toast('No se entendió el pulso. Prueba otra vez.'); this.setBpm(v, T); }, Math.max(1400, 2.2 * (n > 1 ? (L[n - 1] - L[0]) / (n - 1) : 1) * 1000));
  }
  tapBpm() { const L = this.taps, n = L.length; if (n < 2) return 0; let a = 0, b = 0; const m = (n - 1) / 2, s = L.reduce((x, y) => x + y, 0) / n; L.forEach((t, i) => { a += (i - m) * (t - s); b += (i - m) ** 2; }); return Math.round(60 * b / a); }
  tapEnd() { clearTimeout(this.tq); if (!this.taps) return; this.taps = null; this.pl.hear = this.heard; this.pl.metro = this.metro0; if (this.pl.state === 'play') this.pl.pause(); const P = $('#rl-pan', this.r); if (P) for (const x of P.children) x.hidden = x.classList.contains('tap'); this.sync(); }
}
