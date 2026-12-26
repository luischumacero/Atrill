/* Ventanas de acompañamiento, voces e historial de versiones. */
import { $, esc, ask, toast } from './ui.js';
import { INSTR, midiOf } from './model.js';
import { RHY, USUAL, melodies, songFor, chordText, parseChords, accompany, addVoices } from './band.js';
import { guessInstrument } from './instruments.js';
import * as store from './store.js';

const FROM = { cifrados: 'Son los cifrados que ya tiene la partitura.', partes: 'Salen de lo que tocan los instrumentos.', 'melodía': 'Son una propuesta para tu melodía.' };
const chordField = g => `<label>Acordes en sonido real, cuatro compases por línea<textarea name="ch" id="bd-ch" rows="5" spellcheck="false" autocapitalize="off">${esc(chordText(g))}</textarea></label><p class="hint" id="bd-from">${FROM[g.from]} Cámbialos si quieres otros: la barra separa compases y dos acordes en uno lo parten a la mitad.</p>`;
const rangeField = (n, r) => `<div class="two"><label>Del compás<input name="a" id="bd-a" type="number" min="1" max="${n}" value="${r ? r[0] + 1 : 1}"></label><label>Al compás<input name="z" id="bd-z" type="number" min="1" max="${n}" value="${r ? r[1] + 1 : n}"></label></div>`;
const partField = (L, pi) => L.length > 1 ? `<label>Melodía<select name="p" id="bd-p">${L.map(([p, i]) => `<option value="${i}"${i === pi ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : `<input type="hidden" name="p" id="bd-p" value="${pi}">`;
/** Prepara la canción de la melodía elegida y la vuelve a leer si cambia de instrumento. */
function setup(sc, pi) { const L = melodies(sc); if (!L.length) { toast('Primero escribe una melodía: esta partitura no tiene notas.'); return null; } if (!L.some(x => x[1] === pi)) pi = L[0][1]; return { L, pi, g: songFor(sc, pi) }; }
const watch = (d, sc, S) => $('select#bd-p', d)?.addEventListener('change', e => { try { S.pi = +e.target.value; S.g = songFor(sc, S.pi); $('#bd-ch', d).value = chordText(S.g); $('#bd-from', d).textContent = FROM[S.g.from]; } catch (x) { $('.derr', d).textContent = x.message; } });
const checkAll = (v, S, sc) => { const r = parseChords(v.ch, S.g), a = +v.a, z = +v.z; if (r.error) return r.error; if (!(a >= 1 && z >= a && z <= sc.meas.length)) return `Escribe un tramo entre el compás 1 y el ${sc.meas.length}.`; S.g.chords = r.chords; return ''; };
const opt = (L, cur, none) => (none ? `<option value="">${none}</option>` : '') + L.map(n => `<option${n === cur ? ' selected' : ''}>${n}</option>`).join('');

export async function bandBox(ed, pi, sel) {
  const sc = ed.sc, S = setup(sc, pi); if (!S) return null; const per = S.g.time.beats * 4 / S.g.time.beatType, three = per === 3, six = S.g.time.beatType === 8, was = sc.parts.some(p => p.auto === 'acomp'), last = sc.rhythm && !three ? sc.rhythm : S.g.key.minor ? 'huayno' : 'cumbia', U = USUAL[last]; let touched = false;
  const v = await ask({
    title: 'Acompañamiento', ok: was ? 'Cambiar' : 'Agregar', wide: true, check: v => checkAll(v, S, sc) || (v.bass || v.chord || v.drums ? '' : 'Elige al menos un instrumento.'),
    body: (three ? `<p>Por su compás, esta obra lleva ritmo de <b>${six ? 'seis por ocho' : 'vals'}</b>.</p><input type="hidden" name="st" value="vals">` : `<div class="kinds rhy" role="radiogroup" aria-label="Ritmo">${RHY.map(([k, n]) => `<label><input type="radio" name="st" value="${k}"${k === last ? ' checked' : ''}><span><b>${n}</b></span></label>`).join('')}</div>`)
      + partField(S.L, S.pi) + `<div class="two"><label>Bajo<select name="bass" id="bd-b">${opt(['Bajo eléctrico', 'Contrabajo', 'Tuba'], U[0], 'Sin bajo')}</select></label><label>Acordes<select name="chord" id="bd-c">${opt(['Piano', 'Piano eléctrico', 'Guitarra', 'Guitarra eléctrica', 'Charango', 'Acordeón', 'Órgano'], U[1], 'Sin acordes')}</select></label></div><label class="chk"><input type="checkbox" name="drums" id="bd-d" checked> Batería y percusión</label>`
      + chordField(S.g) + rangeField(sc.meas.length, sel) + '<label class="chk"><input type="checkbox" name="w" checked> Escribir los acordes sobre la melodía</label>' + (was ? '<p class="hint">Reemplaza el acompañamiento anterior en esos compases.</p>' : ''),
    init: d => { watch(d, sc, S); d.addEventListener('change', e => { if (e.target.id === 'bd-b' || e.target.id === 'bd-c') touched = true; if (e.target.name === 'st' && !touched) { const [b, c] = USUAL[e.target.value]; $('#bd-b', d).value = b; $('#bd-c', d).value = c; } }); }
  }); if (!v) return null;
  ed.do('acompañamiento', () => { accompany(ed.sc, S.pi, S.g, { style: v.st, bass: v.bass, chord: v.chord, drums: !!v.drums, a: +v.a - 1, z: +v.z - 1, write: !!v.w }); if (!three) ed.sc.rhythm = v.st; return true; });
  return { tag: `Antes del acompañamiento (${three ? 'vals' : RHY.find(r => r[0] === v.st)[1].toLowerCase()})`, msg: `Acompañamiento de ${three ? (six ? 'seis por ocho' : 'vals') : RHY.find(r => r[0] === v.st)[1].toLowerCase()} listo. Deshacer lo quita.` };
}
export async function voicesBox(ed, pi, sel) {
  const sc = ed.sc, S = setup(sc, pi); if (!S) return null; const me = i => guessInstrument(sc.parts[i].name)?.name || INSTR.find(x => x.prog === sc.parts[i].prog && !x.perc)?.name || 'Flauta', L = INSTR.filter(i => !i.perc && i.staves === 1 && i.name !== 'Timbales').map(i => i.name), had = sc.parts.some(p => p.auto === 'voz' && p.autoOf === sc.parts[S.pi].id);
  const v = await ask({
    title: 'Segunda y tercera voz', ok: 'Escribir voces', wide: true, check: v => checkAll(v, S, sc),
    body: partField(S.L, S.pi) + `<div class="two"><label>Cuántas<select name="n" id="bd-n"><option value="1">Solo la segunda voz</option><option value="2" selected>Segunda y tercera voz</option></select></label><label>Dónde suenan<select name="up"><option value="0">Debajo de la melodía</option><option value="1">Encima de la melodía</option></select></label><label>Cómo se escriben<select name="w" id="bd-w"><option value="new">En pentagramas aparte</option><option value="same">Junto a la melodía</option></select></label></div>
      <div class="two" id="bd-ins"><label>Segunda voz<select name="i1" id="bd-1">${opt(L, me(S.pi))}</select></label><label id="bd-l2">Tercera voz<select name="i2" id="bd-2">${opt(L, me(S.pi))}</select></label></div>` + chordField(S.g) + rangeField(sc.meas.length, sel) + (had ? '<p class="hint">Si escribes toda la obra, reemplaza las voces que la app hizo antes para esta melodía.</p>' : ''),
    init: d => { watch(d, sc, S); d.addEventListener('change', e => { if (e.target.id === 'bd-p') for (const k of ['1', '2']) $('#bd-' + k, d).value = me(S.pi); $('#bd-ins', d).hidden = $('#bd-w', d).value === 'same'; $('#bd-l2', d).hidden = $('#bd-n', d).value === '1'; }); }
  }); if (!v) return null;
  const n = +v.n, same = v.w === 'same'; let bad = 0; const id = sc.parts[S.pi].id; ed.do('voces', () => { addVoices(ed.sc, S.pi, S.g, { ins: same ? null : [v.i1, v.i2].slice(0, n), n, above: v.up === '1', a: +v.a - 1, z: +v.z - 1 }); return true; });
  if (!same) { const P = ed.sc.parts, k = P.findIndex(p => p.id === id), top = (p, b) => (p.bars[b].voices[1] || []).filter(e => !e.rest && !e.grace).map(e => Math.max(...e.notes.map(midiOf)) + (p.tr?.c || 0)); for (let j = 1; j <= n; j++) for (let b = +v.a - 1; b < +v.z; b++) { const A = top(P[k], b), B = top(P[k + j], b); A.forEach((m, i) => { if (v.up === '1' ? B[i] < m : B[i] > m) bad++; }); } }
  return { tag: 'Antes de las voces', msg: bad ? `Listo, pero en ${bad} ${bad === 1 ? 'nota' : 'notas'} el instrumento no alcanza y la voz cruza la melodía. Prueba con otro.` : same ? 'Voces escritas en el mismo pentagrama.' : n === 1 ? 'Segunda voz escrita.' : 'Segunda y tercera voz escritas.' };
}

/* ---------- Historial ---------- */
const day = t => { const d = new Date(t), n = new Date(), k = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return k === 0 ? 'Hoy' : k === 1 ? 'Ayer' : d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase()); }, hour = t => new Date(t).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });
const sig = (p, b) => { const o = p.bars[b]; if (!o) return ''; let s = ''; for (const v of Object.keys(o.voices).sort()) { s += v + ':'; for (const e of o.voices[v]) s += e.type + e.dots + (e.tup ? 't' : '') + (e.rest ? 'r' : e.notes.map(n => midiOf(n)).sort().join('+')) + (e.art || []).join('') + (e.lyr || []).map(l => l.text).join('') + ' '; } return s + o.dirs.map(d => d.k + JSON.stringify(d.v ?? '')).join() + o.harm.map(h => h.text).join(); };
const list = L => { const o = []; for (const n of L) { const l = o.at(-1); if (l && l[1] === n - 1) l[1] = n; else o.push([n, n]); } const s = o.slice(0, 6).map(([a, b]) => a === b ? a : `${a} a ${b}`).join(', '); return s + (o.length > 6 ? ' y otros' : ''); };
/** Explica con palabras en qué se diferencia una versión de lo que hay ahora. */
export function compare(old, now) {
  const O = [], P = new Map(old.parts.map(p => [p.id, p])), Q0 = new Map(now.parts.map(p => [p.id, p])), more = now.parts.filter(p => !P.has(p.id)).map(p => p.name), less = old.parts.filter(p => !Q0.has(p.id)).map(p => p.name), ch = new Set();
  if (less.length) O.push(`Tiene ${less.join(', ')}, que ahora no está${less.length > 1 ? 'n' : ''}.`); if (more.length) O.push(`Todavía no tiene ${more.join(', ')}.`); if (old.meas.length !== now.meas.length) O.push(`Tiene ${old.meas.length} compases; ahora hay ${now.meas.length}.`); if (old.title !== now.title) O.push(`Se llamaba «${old.title}».`);
  for (const [id, p] of P) { const q = Q0.get(id); if (q) for (let b = 0; b < Math.min(p.bars.length, q.bars.length); b++) if (sig(p, b) !== sig(q, b)) ch.add(b + 1); } if (ch.size) O.push(`${ch.size === 1 ? 'Cambia el compás' : 'Cambian los compases'} ${list([...ch].sort((a, b) => a - b))}.`); return O.length ? O.join(' ') : 'Tiene las mismas notas que ahora.';
}
export async function versionsBox({ id, sc, kind, restore, open }) {
  let L = await store.versions(id), cur = null; const row = v => `<div class="vr${v.t === cur ? ' on' : ''}"><button type="button" class="vo" data-v="${v.t}" aria-expanded="${v.t === cur}"><b>${hour(v.t)}</b><span>${esc(v.name || 'Automática')}</span><small>${+v.bars} compases, ${+v.parts} ${v.parts === 1 ? 'instrumento' : 'instrumentos'}</small></button><div class="vd" ${v.t === cur ? '' : 'hidden'}></div></div>`;
  const html = () => { let d = ''; return L.length ? L.map(v => { const k = day(v.t), h = k !== d ? `<h3>${k}</h3>` : ''; d = k; return h + row(v); }).join('') : '<p class="none">Todavía no hay versiones. La app guarda una sola cada 10 minutos de trabajo y antes de los cambios grandes.</p>'; };
  return ask({
    title: 'Versiones', ok: '', cancel: 'Cerrar', wide: true, body: `<p>Copias de esta obra para volver a como estaba. Se guardan solas mientras trabajas.</p><div class="vn"><input id="vr-n" aria-label="Nombre de la versión" placeholder="Nombre, por ejemplo: antes del ensayo" autocomplete="off" maxlength="60"><button type="button" class="main" data-save>Guardar versión</button></div><div class="vl">${html()}</div>`,
    init: (d, end) => {
      const box = $('.vl', d), dr = () => { box.innerHTML = html(); }, save = async () => { const n = $('#vr-n', d); try { await store.addVersion(id, sc(), kind(), n.value.trim() || 'Guardada a mano', true); n.value = ''; L = await store.versions(id); cur = null; dr(); toast('Versión guardada.'); } catch { $('.derr', d).textContent = 'No se pudo guardar la versión en este navegador.'; } };
      $('#vr-n', d).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
      d.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return; if ('save' in b.dataset) return save();
        try {
          if (b.dataset.v) { cur = cur === +b.dataset.v ? null : +b.dataset.v; dr(); if (!cur) return; const q = $('.vr.on .vd', d), t = cur; q.textContent = 'Comparando…'; const o = await store.openVersion(id, t); if (cur !== t) return; q.innerHTML = `<p>${esc(compare(o.sc, sc()))}</p><div class="pre"><button type="button" class="main" data-r="${t}">Volver a esta versión</button><button type="button" class="ghost" data-c="${t}">Abrir como obra nueva</button><button type="button" class="ghost" data-x2="${t}">Borrar</button></div>`; $(`[data-v="${t}"]`, d)?.focus(); }
          else if (b.dataset.r) { const o = await store.openVersion(id, +b.dataset.r); end(null); await restore(o); }
          else if (b.dataset.c) { const o = await store.openVersion(id, +b.dataset.c); end(null); await open(o, +b.dataset.c); }
          else if (b.dataset.x2) { if (b.dataset.sure) { await store.delVersion(id, +b.dataset.x2); L = await store.versions(id); cur = null; dr(); } else { b.dataset.sure = 1; b.textContent = 'Toca otra vez para borrar'; } }
        } catch (x) { $('.derr', d).textContent = x.message; }
      });
    }
  });
}
