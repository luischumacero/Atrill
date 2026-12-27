/* Ventana del arreglador: elegir instrumentos, repartir papeles por frases, estilo y nivel. */
import { $, $$, esc, ask } from './ui.js';
import { INSTR } from './model.js';
import { arrange, asPiano, plan, phrases, rolesFor, ROLES, STYLES, autoStyle, base, range } from './arrange.js';
import { insOptions } from './importer.js';
import { perOf } from './song.js';

const T = 'Trompeta en Si♭', C = 'Clarinete en Si♭', SETS = {
  'Banda': ['Flauta', C, C, 'Saxo alto', 'Saxo tenor', 'Saxo barítono', T, T, 'Corno en Fa', 'Trombón', 'Trombón', 'Bombardino (clave de fa)', 'Tuba', 'Batería'],
  'Big band': ['Saxo alto', 'Saxo alto', 'Saxo tenor', 'Saxo tenor', 'Saxo barítono', T, T, T, T, 'Trombón', 'Trombón', 'Trombón', 'Trombón', 'Piano', 'Contrabajo', 'Batería'],
  'Metales': [T, T, 'Corno en Fa', 'Trombón', 'Tuba'], 'Maderas': ['Flauta', 'Oboe', C, 'Corno en Fa', 'Fagot'], 'Saxos': ['Saxo soprano', 'Saxo alto', 'Saxo tenor', 'Saxo barítono'], 'Cuerdas': ['Violín', 'Violín', 'Viola', 'Violonchelo'],
  'Grupo tropical': [T, T, 'Trombón', 'Piano', 'Bajo eléctrico', 'Batería'], 'Andino': ['Zampoña / quena', 'Charango', 'Guitarra', 'Bajo eléctrico', 'Batería'], 'Instrumento y piano': [T, 'Piano'], 'Coro': ['Soprano', 'Contralto', 'Tenor', 'Bajo (voz)'],
};
const NN = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'], nn = m => NN[m % 12] + (Math.floor(m / 12) - 1), CLS = { m: 'rm', o: 'rm', h: 'rh', c: 'rc', p: 'rp', s: 'rp', b: 'rb', k: 'rk', d: 'rk', '-': 'r0' };
/** Qué instrumentos cantan la melodía en su zona cómoda, sin cambiarla de octava. */
export function fitMelody(g) {
  const M = g.notes.filter(n => n.r === 'm'); if (!M.length) return { list: [], lo: 60, hi: 72 }; const S = M.map(n => n.m).sort((a, b) => a - b), lo = S[Math.floor(S.length * .02)], hi = S[Math.floor(S.length * .98)];
  const list = ['Flauta', 'Violín', C, 'Oboe', T, 'Saxo alto', 'Saxo tenor', 'Fliscorno', 'Corno en Fa', 'Trombón', 'Violonchelo', 'Voz'].map(n => { const r = range({ name: n }); let s = 0; for (const x of M) s += x.m >= r[2] && x.m <= r[3] ? 1 : x.m >= r[0] && x.m <= r[1] ? .3 : -1.5; return [n, s / M.length]; }).sort((a, b) => b[1] - a[1]); return { list, lo, hi };
}
/** Conjunto sugerido según el carácter y el registro de la canción. */
export function suggest(g) {
  const soft = g.bpm < 88 && !g.groove, f = fitMelody(g), top = f.list.filter(x => x[1] > .55).map(x => x[0]), has = n => top.includes(n);
  const L = soft ? ['Flauta', C, has('Violín') ? 'Violín' : 'Saxo alto', T, 'Violonchelo', 'Piano', 'Contrabajo'] : ['Flauta', C, 'Saxo alto', 'Saxo tenor', T, T, 'Trombón', 'Piano', 'Bajo eléctrico']; if (!soft) L.push('Batería');
  const st = STYLES[autoStyle(g)]?.n || (perOf(g) === 3 ? (g.time.beatType === 8 ? 'Seis por ocho' : 'Vals') : ''); return { L, why: `La melodía va de ${nn(f.lo)} a ${nn(f.hi)}` + (top.length ? `: queda cómoda en ${top.slice(0, 3).map(x => x.replace(/ en .*/, '').toLowerCase()).join(', ')}.` : '. Se cambia de octava para cada instrumento.') + ` Tempo ${Math.round(g.time.beatType === 8 ? g.bpm / 1.5 : g.bpm)}, acompañamiento parecido a ${st.toLowerCase()}.` };
}
const low1 = n => n.replace(/ en .*/, '').toLowerCase(), listed = L => L.length > 1 ? L.slice(0, -1).join(', ') + ' y ' + L.at(-1) : L[0];
export const heardText = g => g.heard?.list.length ? `Parecen sonar ${listed(g.heard.list.map(x => low1(x.n)))}. ` : '';
/** Conjunto lo más parecido posible a lo que se reconoció en la grabación, completado si falta quien cubra una parte. */
export function asHeard(g) {
  const H = g.heard; if (!H?.list.length && !H?.strings) return null; const L = [], add = [], has = r => L.some(n => r.test(n)); let lead = H.lead;
  if (H.strings) L.push('Violín', 'Violín', 'Viola', 'Violonchelo'); for (const { n } of H.list) if (n === 'Coro') L.push('Soprano', 'Contralto', 'Tenor', 'Bajo (voz)'); else if (!L.includes(n)) L.push(n); if (lead === 'Coro') lead = 'Soprano';
  const chord = /^(Piano|Órgano|Guitarra|Charango|Arpa|Marimba|Vibráfono|Acordeón)/, bass = /^(Bajo|Contrabajo|Tuba|Violonchelo)/, drums = has(/^Batería/), solo = L.length === 1 && !drums && !has(/^Bajo eléctrico/);
  if (!lead && !H.strings && !has(chord)) { lead = fitMelody(g).list[0]?.[0] || T; add.push(lead); } if (drums && !has(chord) && !add.some(n => chord.test(n))) add.push('Piano'); if (H.low && !solo && !has(bass) && (drums || !has(/^(Piano|Órgano)/))) add.push(!drums && L.filter(n => /^(Trompeta|Trombón|Corno)/.test(n)).length > 1 ? 'Tuba' : 'Bajo eléctrico');
  const all = [...L, ...add].sort((a, b) => ORD(a) - ORD(b)); return { L: all, lead, why: `En la grabación ${L.length > 1 ? 'parecen sonar' : 'parece sonar'} ${listed(H.strings ? ['cuerdas', ...L.slice(4).map(low1)] : L.map(low1))}.` + (add.length ? ` Añadí ${listed(add.map(low1))} para cubrir lo que falta.` : '') + ' Es una estimación: cambia lo que no coincida.' };
}
const ORD = n => { const i = INSTR.findIndex(x => x.name === n); return i < 0 ? 999 : i; };
export async function arrangeBox(g, { title = 'Crear partitura', plain = true } = {}) {
  const sg = suggest(g), hd = plain ? asHeard(g) : null; let ld = hd?.lead, L = [...(hd || sg).L], P = plan(g, L, ld), own = {}; const styles = perOf(g) === 3 ? { auto: g.time.beatType === 8 ? 'Seis por ocho' : 'Vals' } : Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, v.n])), au = perOf(g) === 3 ? 'auto' : autoStyle(g);
  const re = () => { P = plan(g, L, ld); for (const k in own) { const [i, p] = k.split(',').map(Number); if (P.G[i]) P.G[i][p] = own[k]; } };
  const table = () => `<table class="plan"><thead><tr><th>Instrumento</th>${P.P.map((x, p) => `<th title="Compases ${x.a + 1} a ${x.a + x.n}">${String.fromCharCode(65 + p % 26)}<small>${x.a + 1}</small></th>`).join('')}<th></th></tr></thead><tbody>${L.map((n, i) => `<tr><th>${esc(n)}${L.filter(x => x === n).length > 1 ? ' ' + L.slice(0, i + 1).filter(x => x === n).length : ''}</th>${P.G[i].map((r, p) => `<td><select data-i="${i}" data-p="${p}" class="${CLS[r]}" aria-label="${esc(n)}, frase ${String.fromCharCode(65 + p % 26)}">${rolesFor(n).map(k => `<option value="${k}"${k === r ? ' selected' : ''}>${ROLES[k]}</option>`).join('')}</select></td>`).join('')}<td><button type="button" data-rm="${i}" aria-label="Quitar ${esc(n)}">×</button></td></tr>`).join('')}</tbody></table>`;
  const v = await ask({
    title, ok: 'Crear partitura', wide: true, body: `${plain ? `<div class="kinds" role="radiogroup" aria-label="Qué crear">${[['arr', 'Arreglo', 'Reparte la música entre varios instrumentos'], ['one', 'Solo la melodía', 'Para un instrumento'], ['raw', 'Tal cual, en piano', 'Todas las notas detectadas']].map(([k, n, t], i) => `<label><input type="radio" name="kind" value="${k}"${i ? '' : ' checked'}><span><b>${n}</b>${t}</span></label>`).join('')}</div>` : '<input type="hidden" name="kind" value="arr">'}
    <div data-for="arr"><p>${esc(hd ? hd.why : sg.why)}</p><div class="pre">${hd ? '<button type="button" class="ghost" data-s="=">Como la grabación</button>' : ''}<button type="button" class="ghost" data-s="*">Sugerido</button>${Object.keys(SETS).map(k => `<button type="button" class="ghost" data-s="${esc(k)}">${esc(k)}</button>`).join('')}</div>
    <label>Añadir instrumento<select id="ar-add"><option value="">Elige…</option>${insOptions(-1)}</select></label><div class="planbox" tabindex="0" aria-label="Papeles por frase"></div><div class="planfoot"><p class="hint">Cada columna es una frase. Toca un papel para cambiarlo.</p><button type="button" class="ghost" id="ar-re">Volver al reparto automático</button></div>
    <div class="two"><label>Estilo del acompañamiento<select name="style"><option value="original">Como el original</option>${Object.entries(styles).map(([k, n]) => `<option value="${k}">${n}${k === au ? ' (parecido)' : ''}</option>`).join('')}</select></label><label>Nivel<select name="level"><option value="0">Fácil</option><option value="1" selected>Medio</option><option value="2">Avanzado</option></select></label><label>Adornos<select name="orn"><option value="0">Sin adornos</option><option value="1" selected>Algunos</option><option value="2">Muchos</option></select></label></div></div>
    <div data-for="one" hidden><label>Instrumento<select name="ins">${insOptions(Math.max(0, INSTR.findIndex(x => x.name === (fitMelody(g).list[0]?.[0] || T))))}</select></label><label>Nivel<select name="level1"><option value="0">Fácil</option><option value="1" selected>Medio</option><option value="2">Avanzado</option></select></label></div><div data-for="raw" hidden><p>Se escriben las ${g.notes.length} notas del piano roll en dos pentagramas, sin repartir ni adornar.</p></div>`,
    init: d => {
      d.classList.add('arr'); const box = $('.planbox', d), dr = () => { box.innerHTML = L.length ? table() : '<p class="none">Añade al menos un instrumento.</p>'; }; dr();
      d.addEventListener('click', e => { const s = e.target.dataset?.s, r = e.target.closest?.('[data-rm]')?.dataset.rm; if (s) { ld = s === '=' ? hd.lead : null; L = s === '=' ? [...hd.L] : s === '*' ? [...sg.L] : [...SETS[s]]; own = {}; re(); dr(); } else if (r) { L.splice(+r, 1); const o = {}; for (const k in own) { const [i, p] = k.split(',').map(Number); if (i !== +r) o[(i > +r ? i - 1 : i) + ',' + p] = own[k]; } own = o; re(); dr(); } else if (e.target.id === 'ar-re') { own = {}; re(); dr(); } });
      d.addEventListener('change', e => { const t = e.target; if (t.id === 'ar-add') { if (t.value) { if (L.length < 30) L.push(INSTR[+t.value].name); t.value = ''; re(); dr(); box.scrollTop = 1e6; } } else if (t.dataset.p) { own[t.dataset.i + ',' + t.dataset.p] = t.value; P.G[t.dataset.i][t.dataset.p] = t.value; t.className = CLS[t.value]; } else if (t.name === 'kind') $$('[data-for]', d).forEach(x => x.hidden = x.dataset.for !== t.value); });
    }, check: x => x.kind !== 'arr' ? '' : !L.length ? 'Añade al menos un instrumento.' : P.G.every(r => r.every(q => q === '-')) ? 'Todos los instrumentos están en silencio.' : ''
  }); if (!v) return null;
  if (v.kind === 'raw') return asPiano(g); if (v.kind === 'one') { const n = INSTR[+v.ins].name; if (INSTR[+v.ins].perc) return asPiano(g); return arrange(g, [n], [phrases(g).map(() => 'm')], { style: 'original', level: +v.level1, orn: 0 }); }
  return arrange(g, L, P.G, { style: v.style, level: +v.level, orn: +v.orn });
}
