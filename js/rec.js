/* Enlaces de YouTube: Atril escucha el video mientras suena y pasa la grabación al transcriptor. */
import { $, esc, ask, fmt, toast } from './ui.js';

/** Id del video si el texto es un enlace de YouTube; si no, null. */
export function ytId(s) {
  let u; try { u = new URL(/^https?:\/\//i.test(s = String(s).trim()) ? s : 'https://' + s); } catch { return null; } const h = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), p = u.pathname.split('/').filter(Boolean);
  const id = h === 'youtu.be' ? p[0] : h === 'youtube.com' || h === 'youtube-nocookie.com' ? (p[0] === 'watch' ? u.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(p[0]) ? p[1] : null) : null; return /^[\w-]{11}$/.test(id || '') ? id : null;
}
/** Pregunta de dónde sale el audio. Devuelve 'file', { id, title } o null. */
export const sourceBox = (link = '') => ask({
  title: 'Transcribir un audio', ok: 'Continuar', body: `<button type="button" class="ghost srcf" data-file><b>Elegir un archivo</b>MP3, WAV, M4A, OGG o FLAC. Es lo que mejor se transcribe.</button><label>O pega un enlace de YouTube<input name="u" id="src-u" inputmode="url" autocomplete="off" placeholder="https://www.youtube.com/watch?v=…" value="${esc(link)}"></label><label>Título de la obra (opcional)<input name="t" autocomplete="off" maxlength="120"></label>`,
  init: (d, end) => { $('[data-file]', d).onclick = () => end('file'); setTimeout(() => $('#src-u', d)?.focus(), 30); }, check: v => ytId(v.u) ? '' : v.u.trim() ? 'Ese enlace no es de un video de YouTube.' : 'Elige un archivo o pega un enlace.'
}).then(v => v && v !== 'file' ? { id: ytId(v.u), title: v.t.trim() } : v);

const PEND = 'atril-video', keep = v => { try { v ? sessionStorage.setItem(PEND, JSON.stringify({ ...v, at: Date.now() })) : sessionStorage.removeItem(PEND); } catch { } };
/** Video que quedó pendiente si la página se recargó al dar permiso para el micrófono. */
export const pending = () => { try { const v = JSON.parse(sessionStorage.getItem(PEND)); sessionStorage.removeItem(PEND); return v && Date.now() - v.at < 18e4 && ytId('youtu.be/' + v.id) ? v : null; } catch { return null; } };
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, touch = () => matchMedia('(pointer:coarse)').matches, MAX = 600;
/** Solo Chrome, Edge y parecidos entregan el sonido de una pestaña, y solo fuera de marcos que lo prohíben (claude.ai). */
const canTab = () => { if (!navigator.mediaDevices?.getDisplayMedia || !('CaptureController' in window) || touch()) return false; const p = document.permissionsPolicy || document.featurePolicy; return p?.allowsFeature ? p.allowsFeature('display-capture') : window.top === window; };

/** Reproductor de YouTube dentro de la página, manejado por mensajes. */
class Tube {
  constructor(el, id, on) {
    this.on = on; this.state = -1; this.time = 0; this.title = ''; this.alive = false; const f = this.f = document.createElement('iframe'); f.title = 'Video de YouTube'; f.allow = 'autoplay; encrypted-media'; f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.src = `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`; addEventListener('message', this.h = e => this.hear(e)); el.append(f);
    f.onload = () => { let n = 0; clearInterval(this.k); this.k = setInterval(() => { if (this.alive || ++n > 60) return clearInterval(this.k); this.post({ event: 'listening', id: 1, channel: 'widget' }); }, 250); };
  }
  post(o) { this.f.contentWindow?.postMessage(JSON.stringify(o), 'https://www.youtube-nocookie.com'); }
  cmd(func, ...args) { this.post({ event: 'command', func, args, id: 1, channel: 'widget' }); }
  hear(e) {
    if (e.source !== this.f.contentWindow || !/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return; let m; try { m = JSON.parse(e.data); } catch { return; }
    if (!this.alive) { this.alive = true; for (const n of ['onStateChange', 'onError']) this.cmd('addEventListener', n); }
    const i = m.info; if (m.event === 'onError') return this.on('error', +i); if (m.event === 'onStateChange') this.state = +i; else if (i && typeof i === 'object') { if (typeof i.currentTime === 'number') this.time = i.currentTime; if (typeof i.playerState === 'number') this.state = i.playerState; if (typeof i.videoData?.title === 'string') this.title = i.videoData.title.slice(0, 120); } this.on('state');
  }
  end() { clearInterval(this.k); removeEventListener('message', this.h); this.f.remove(); }
}

export class Recorder {
  constructor(root, { ctx, done, back }) { this.r = root; this.ctx = ctx; this.done = done; this.back = back; root.addEventListener('click', e => { const y = e.target.closest('[data-y]')?.dataset.y; if (!y || !this.v) return; if (['self', 'tab', 'mic'].includes(y)) this.start(y); else if (y === 'stop') this.finish(); else if (y === 'steps') this.steps(); else if (y === 'quit') { this.end(); this.back(); } }); }
  open(v, again) { this.end(); this.v = v; canTab() && !again ? this.inside() : this.steps(again); }
  /** El video suena aquí mismo y se graba el sonido de esta pestaña. */
  inside() {
    const v = this.v; this.r.innerHTML = `<div class="work rec"><h1>Escuchar el video</h1><div class="ply"></div><div class="recbody"><p>Pulsa el botón y, en la ventana del navegador, acepta con <b>Compartir</b>. Atril oye solo esta pestaña y no usa el micrófono.</p><div class="recb"><button class="main" data-y="self">Reproducir y grabar</button><button class="ghost" data-y="quit">Cancelar</button></div><p id="rec-st" role="status"></p><button class="lnk" data-y="steps">Grabar de otra forma</button></div></div>`;
    this.tube = new Tube($('.ply', this.r), v.id, (k, c) => { if (this.v !== v) return; if (k === 'error') { this.stopRec(); this.steps(false, [101, 150].includes(c) ? 'Este video no permite verse fuera de YouTube. Grábalo desde su propia pestaña.' : c === 100 ? 'Ese video no existe o es privado.' : 'El video no se pudo abrir aquí. Grábalo desde su propia pestaña.'); } else this.sync(); });
  }
  /** Con el video en otra pestaña, o con el micrófono. */
  steps(again, note = '') {
    this.tube?.end(); this.tube = null; const v = this.v, tab = canTab(), mic = !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder, mob = touch();
    this.r.innerHTML = `<div class="work rec"><h1>Escuchar el video</h1><p>${note ? esc(note) : tab ? 'Atril graba el sonido mientras el video se reproduce.' : window.claude ? 'En claude.ai Atril solo puede escuchar con el micrófono. Para grabar sin micrófono, usa Atril en tu computadora o en GitHub, con Chrome o Edge.' : window.AtrilApp ? 'En la app, Atril escucha el video con el micrófono. Para grabarlo sin micrófono, usa Atril en una computadora, con Chrome o Edge.' : 'Este navegador solo permite escuchar con el micrófono. Para grabar sin él, usa Chrome o Edge en una computadora.'}</p><ol>
      <li><div><b>Abre el video y déjalo en pausa al principio.</b>${mob ? '<span>Ábrelo en otro equipo: si cambias de app en este, la grabación se corta.</span>' : ''}<a class="ghost" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener noreferrer">Abrir en YouTube</a></div></li>
      <li><div><b>Vuelve aquí y empieza a grabar.</b>${tab ? '<span>Elige la pestaña de YouTube, o la pantalla completa, y activa la opción de compartir el audio.</span>' : '<span>Usa altavoces, no audífonos, con buen volumen y sin ruido alrededor.</span>'}<div class="recb">${tab ? '<button class="main" data-y="tab">Grabar pestaña o pantalla</button>' : ''}${mic ? `<button class="${tab ? 'ghost' : 'main'}" data-y="mic">Grabar con el micrófono</button>` : ''}${tab || mic ? '' : '<span>Este navegador no permite grabar. Prueba en Chrome o Edge en una computadora, o sube un archivo de audio.</span>'}</div></div></li>
      <li><div><b>Reproduce el video.</b><span>Cuando termine, vuelve aquí y pulsa «Terminar y transcribir».</span></div></li></ol><div class="recbody"><p id="rec-st" role="status">${again ? 'Si acabas de permitir el micrófono, pulsa otra vez el botón para grabar.' : ''}</p><button class="ghost" data-y="quit">Cancelar</button></div></div>`;
  }
  say(t) { const e = $('#rec-st', this.r); if (e && e.textContent !== t) e.textContent = t; }
  async start(kind) {
    if (this.busy) return; this.busy = true; const v = this.v; let s;
    try {
      if (kind === 'mic') keep(v); const ask = kind === 'mic' ? navigator.mediaDevices.getUserMedia({ audio: { ...RAW, channelCount: 1 } }) : navigator.mediaDevices.getDisplayMedia({ video: true, audio: RAW, ...(kind === 'self' ? { preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude' } : { systemAudio: 'include', selfBrowserSurface: 'exclude' }) });
      this.say(kind === 'mic' ? 'Pidiendo permiso para el micrófono…' : kind === 'self' ? 'Acepta con «Compartir» en la ventana del navegador.' : 'Elige la pestaña del video o la pantalla.'); const ac = this.ctx(); ac.resume?.(); s = await ask; keep(null);
      if (this.v !== v) { s.getTracks().forEach(t => t.stop()); return; } if (!s.getAudioTracks().length) { s.getTracks().forEach(t => t.stop()); this.busy = false; return this.say('Se compartió sin sonido. Inténtalo otra vez y activa la opción de compartir el audio.'); }
      this.s = s; const A = new MediaStream(s.getAudioTracks()), type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)); this.ch = []; const m = this.m = new MediaRecorder(A, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 256000 });
      m.ondataavailable = e => { if (e.data.size && this.m === m) this.ch.push(e.data); }; for (const t of s.getTracks()) t.addEventListener('ended', () => { if (this.m === m) this.finish(); });
      const an = this.an = ac.createAnalyser(); an.fftSize = 2048; this.src = ac.createMediaStreamSource(A); this.src.connect(an); this.self = kind === 'self' && !!this.tube; m.start(1000); if (this.self) m.pause(); this.live(kind); if (this.self) { this.tube.cmd('unMute'); this.tube.cmd('setVolume', 100); this.tube.cmd('seekTo', 0, true); this.tube.cmd('playVideo'); }
    } catch (e) {
      keep(e.name === 'NotAllowedError' && kind === 'mic' ? v : null); this.busy = false; s?.getTracks().forEach(t => t.stop()); if (this.v !== v) return; const n = e.name; console.warn(e);
      this.say(kind !== 'mic' ? 'No se compartió el sonido. Puedes intentarlo otra vez.' : n === 'NotFoundError' ? 'No encontré ningún micrófono en este equipo.' : n === 'NotAllowedError' ? 'No hay permiso para usar el micrófono. Si lo acabas de aceptar, la página se recarga sola. En la app de Claude no está disponible: abre Atril en el navegador, o sube un archivo de audio.' : 'No se pudo grabar. Prueba en otro navegador o sube un archivo de audio.');
    }
  }
  /** Solo se graba mientras el video avanza: así no entran esperas ni pausas. */
  sync() {
    const m = this.m, t = this.tube; if (!m || !this.self || this.fin || !t) return; if (t.state === 0 && this.sec > 1) return this.finish(); const go = t.state === 1 && t.time > 0;
    if (go && m.state === 'paused') { m.resume(); this.t0 = performance.now(); } else if (!go && m.state === 'recording') { this.acc = this.sec; m.pause(); }
  }
  get sec() { return this.acc + (this.m?.state === 'recording' ? (performance.now() - this.t0) / 1000 : 0); }
  live(kind) {
    const w = $('.work', this.r); if (!this.self) w.innerHTML = '<h1></h1><div class="recbody"></div>'; w.classList.add('on'); $('h1', w).innerHTML = '<i class="dot" aria-hidden="true"></i>Grabando';
    $('.recbody', w).innerHTML = `<p class="rect">0:00</p><div class="bar lvl" aria-hidden="true"><i></i></div><p id="rec-st" role="status">Reproduce el video.</p><div class="recb"><button class="main" data-y="stop">Terminar y transcribir</button><button class="ghost" data-y="quit">Cancelar</button></div>`;
    const begin = performance.now(), b = new Float32Array(2048); this.acc = 0; this.t0 = begin; this.peak = 0; let last = begin, clip = 0, heard = false;
    this.tm = setInterval(() => {
      const t = performance.now(), sec = this.sec; this.an.getFloatTimeDomainData(b); let pk = 0; for (const x of b) if (Math.abs(x) > pk) pk = Math.abs(x); this.peak = Math.max(this.peak, pk); if (pk > .012) { last = t; heard = true; } if (kind === 'mic' && pk > .985) clip = t;
      // Si el reproductor no informa de su estado pero ya suena, se graba igual.
      if (this.self && !this.tube?.alive && heard && this.m.state === 'paused' && t - begin > 3000) { this.self = false; this.m.resume(); this.t0 = t; }
      $('.rect', this.r).textContent = fmt(sec); $('.lvl i', this.r).style.width = Math.max(0, Math.min(100, (20 * Math.log10(pk + 1e-6) + 60) / 60 * 100)) + '%'; const wait = this.self && this.m.state === 'paused';
      this.say(wait ? (sec ? 'En pausa. Sigue cuando el video continúe.' : t - begin > 5000 ? 'Pulsa reproducir en el video. Si sale un anuncio, espera a que termine.' : 'Esperando a que empiece el video…') : clip && t - clip < 2500 ? 'Suena demasiado fuerte y se distorsiona. Baja un poco el volumen.' : t - last > 5000 ? (heard ? 'Ya no se oye nada. Si el video terminó, pulsa «Terminar y transcribir».' : kind === 'mic' ? 'No se oye nada. Sube el volumen y no uses audífonos.' : 'No se oye nada. Comprueba que el video no está silenciado y que compartiste el audio.') : heard ? (this.self ? 'Se oye bien. Al terminar el video se transcribe solo.' : 'Se oye bien. Deja que el video termine.') : 'Reproduce el video.');
      if (sec >= MAX) { toast('Se grabaron los primeros 10 minutos.'); this.finish(); }
    }, 100); addEventListener('beforeunload', this.warn = e => e.preventDefault());
  }
  async finish() {
    const m = this.m, v = this.v; if (!m || this.fin) return; this.fin = true; const name = v.title || this.tube?.title || 'Video de YouTube'; clearInterval(this.tm); this.tube?.cmd('pauseVideo'); await new Promise(r => { if (m.state === 'inactive') return r(); m.onstop = r; m.stop(); }); if (this.m !== m) return; const f = new File(this.ch, name, { type: m.mimeType }), pk = this.peak; this.end();
    if (pk < .004 || !f.size) { this.open(v); return this.say('La grabación quedó en silencio. Comprueba el volumen e inténtalo otra vez.'); } this.done(f);
  }
  stopRec() { clearInterval(this.tm); if (this.warn) removeEventListener('beforeunload', this.warn); const m = this.m; this.m = this.warn = null; this.busy = this.fin = this.self = false; try { if (m && m.state !== 'inactive') m.stop(); } catch { } this.src?.disconnect(); this.s?.getTracks().forEach(t => t.stop()); this.s = this.src = this.an = null; this.ch = []; }
  end() { this.stopRec(); this.tube?.end(); this.tube = this.v = null; }
}
