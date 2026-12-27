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
const canTab = () => { if (!navigator.mediaDevices?.getDisplayMedia || touch()) return false; const p = document.permissionsPolicy || document.featurePolicy; return p?.allowsFeature ? p.allowsFeature('display-capture') : window.top === window; };

export class Recorder {
  constructor(root, { ctx, done, back }) { this.r = root; this.ctx = ctx; this.done = done; this.back = back; root.addEventListener('click', e => { const y = e.target.closest('[data-y]')?.dataset.y; if (!y || !this.v) return; if (y === 'mic' || y === 'tab') this.start(y); else if (y === 'stop') this.finish(); else if (y === 'quit') { this.end(); this.back(); } }); }
  open(v, again) {
    this.end(); this.v = v; const tab = canTab(), mic = !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder, mob = touch();
    this.r.innerHTML = `<div class="work rec"><h1>Escuchar el video</h1><p>YouTube no entrega el audio a otras páginas, así que Atril lo graba mientras suena.</p><ol>
      <li><div><b>Abre el video y déjalo en pausa al principio.</b>${mob ? '<span>Ábrelo en otro equipo: si cambias de app en este, la grabación se corta.</span>' : ''}<a class="ghost" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener noreferrer">Abrir en YouTube</a></div></li>
      <li><div><b>Vuelve aquí y empieza a grabar.</b>${tab ? '<span>Con el sonido de la pestaña queda más limpio: elige la pestaña de YouTube y activa «Compartir también el audio».</span>' : '<span>Usa altavoces, no audífonos, con buen volumen y sin ruido alrededor.</span>'}<div class="recb">${tab ? '<button class="main" data-y="tab">Grabar la pestaña</button>' : ''}${mic ? `<button class="${tab ? 'ghost' : 'main'}" data-y="mic">Grabar con el micrófono</button>` : ''}${tab || mic ? '' : '<span>Este navegador no permite grabar. Prueba en Chrome o Edge en una computadora, o sube un archivo de audio.</span>'}</div></div></li>
      <li><div><b>Reproduce el video.</b><span>Cuando termine, vuelve aquí y pulsa «Terminar y transcribir».</span></div></li></ol><p id="rec-st" role="status">${again ? 'Si acabas de permitir el micrófono, pulsa otra vez el botón para grabar.' : ''}</p><button class="ghost" data-y="quit">Cancelar</button></div>`;
  }
  say(t) { const e = $('#rec-st', this.r); if (e && e.textContent !== t) e.textContent = t; }
  async start(kind) {
    if (this.busy) return; this.busy = true; const v = this.v; this.say(kind === 'tab' ? 'Elige la pestaña del video.' : 'Pidiendo permiso para el micrófono…'); let s;
    try {
      const ac = this.ctx(); ac.resume?.(); if (kind === 'mic') keep(v);
      s = kind === 'tab' ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: RAW, systemAudio: 'include', selfBrowserSurface: 'exclude' }) : await navigator.mediaDevices.getUserMedia({ audio: { ...RAW, channelCount: 1 } }); keep(null);
      if (this.v !== v) { s.getTracks().forEach(t => t.stop()); return; } if (!s.getAudioTracks().length) { s.getTracks().forEach(t => t.stop()); this.busy = false; return this.say('Se compartió la pestaña sin sonido. Inténtalo otra vez y activa «Compartir también el audio de la pestaña».'); }
      this.s = s; const A = new MediaStream(s.getAudioTracks()), type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)); this.ch = []; const m = this.m = new MediaRecorder(A, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 256000 });
      m.ondataavailable = e => { if (e.data.size && this.m === m) this.ch.push(e.data); }; s.getAudioTracks()[0].addEventListener('ended', () => { if (this.m === m) this.finish(); });
      const an = this.an = ac.createAnalyser(); an.fftSize = 2048; this.src = ac.createMediaStreamSource(A); this.src.connect(an); m.start(1000); this.live(kind);
    } catch (e) {
      this.busy = false; s?.getTracks().forEach(t => t.stop()); if (this.v !== v) return; const n = e.name; console.warn(e);
      this.say(kind === 'tab' ? 'No se compartió ninguna pestaña. Puedes intentarlo otra vez.' : n === 'NotFoundError' ? 'No encontré ningún micrófono en este equipo.' : n === 'NotAllowedError' ? 'No hay permiso para usar el micrófono. Si lo acabas de aceptar, la página se recarga sola. En la app de Claude no está disponible: abre Atril en el navegador, o sube un archivo de audio.' : 'No se pudo grabar. Prueba en otro navegador o sube un archivo de audio.');
    }
  }
  live(kind) {
    this.r.innerHTML = `<div class="work rec on"><h1><i class="dot" aria-hidden="true"></i>Grabando</h1><p class="rect">0:00</p><div class="bar lvl" aria-hidden="true"><i></i></div><p id="rec-st" role="status">Reproduce el video.</p><div class="recb"><button class="main" data-y="stop">Terminar y transcribir</button><button class="ghost" data-y="quit">Cancelar</button></div></div>`;
    const t0 = performance.now(), b = new Float32Array(2048); this.peak = 0; let last = t0, clip = 0, heard = false;
    this.tm = setInterval(() => {
      const t = performance.now(), sec = (t - t0) / 1000; this.an.getFloatTimeDomainData(b); let pk = 0; for (const x of b) if (Math.abs(x) > pk) pk = Math.abs(x); this.peak = Math.max(this.peak, pk); if (pk > .012) { last = t; heard = true; } if (pk > .985) clip = t;
      $('.rect', this.r).textContent = fmt(sec); $('.lvl i', this.r).style.width = Math.max(0, Math.min(100, (20 * Math.log10(pk + 1e-6) + 60) / 60 * 100)) + '%';
      this.say(clip && t - clip < 2500 ? 'Suena demasiado fuerte y se distorsiona. Baja un poco el volumen.' : t - last > 5000 ? (heard ? 'Ya no se oye nada. Si el video terminó, pulsa «Terminar y transcribir».' : kind === 'mic' ? 'No se oye nada. Sube el volumen y no uses audífonos.' : 'No se oye nada. Comprueba que el video está sonando.') : heard ? 'Se oye bien. Deja que el video termine.' : 'Reproduce el video.'); if (sec >= MAX) { toast('Se grabaron los primeros 10 minutos.'); this.finish(); }
    }, 100); addEventListener('beforeunload', this.warn = e => e.preventDefault());
  }
  async finish() {
    const m = this.m, v = this.v; if (!m || this.fin) return; this.fin = true; clearInterval(this.tm); await new Promise(r => { if (m.state === 'inactive') return r(); m.onstop = r; m.stop(); }); if (this.m !== m) return; const f = new File(this.ch, v.title || 'Video de YouTube', { type: m.mimeType }), pk = this.peak; this.end();
    if (pk < .004 || !f.size) { this.open(v); return this.say('La grabación quedó en silencio. Comprueba el volumen e inténtalo otra vez.'); } this.done(f);
  }
  end() { clearInterval(this.tm); if (this.warn) removeEventListener('beforeunload', this.warn); const m = this.m; this.m = this.warn = this.v = null; this.busy = this.fin = false; try { if (m && m.state !== 'inactive') m.stop(); } catch { } this.src?.disconnect(); this.s?.getTracks().forEach(t => t.stop()); this.s = this.src = this.an = null; this.ch = []; }
}
