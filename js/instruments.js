import { INSTR } from './model.js';
const RX = [
  [/pic+olo|flaut[ií]n|ottavino/i, 'Flautín'], [/flauta dulce|recorder|blockfl/i, 'Flauta dulce'], [/quena|zampo|siku|pan ?flute/i, 'Zampoña / quena'], [/corno ingl|english horn|cor anglais/i, 'Corno inglés'], [/oboe|hautb/i, 'Oboe'],
  [/bass clar|clar.*baj|clar.*bass/i, 'Clarinete bajo'], [/clar.*(mi|e ?[b♭])/i, 'Clarinete en Mi♭'], [/clar/i, 'Clarinete en Si♭'], [/fagot|bassoon|basson/i, 'Fagot'],
  [/sop.*sax|sax.*sop/i, 'Saxo soprano'], [/alt.*sax|sax.*alt/i, 'Saxo alto'], [/ten.*sax|sax.*ten/i, 'Saxo tenor'], [/bar.*sax|sax.*bar/i, 'Saxo barítono'], [/sax/i, 'Saxo alto'],
  [/mel[oó]f|mell?ophon/i, 'Melófono en Fa'], [/fl[uü]gel|flisc/i, 'Fliscorno'], [/(trumpet|tromp|tpt|cornet).*\b(c|do)\b/i, 'Trompeta en Do'], [/trumpet|trompet|trompeta|\btpt|cornet|tromba/i, 'Trompeta en Si♭'], [/tromb[oó]n|posaune|\btbn/i, 'Trombón'], [/euphon|bombard|bar[ií]ton(?!.*(voz|voice|voc))|tenorhorn/i, 'Bombardino (clave de fa)'], [/tuba|sousa/i, 'Tuba'], [/horn|trompa|\bcorn[oi]\b|\bcor\b/i, 'Corno en Fa'],
  [/timpani|timbal|pauken/i, 'Timbales'], [/drum|bater|percus|bombo|redoblante|caja|platillo|cymbal|schlag/i, 'Batería'], [/glock|lira|campan/i, 'Glockenspiel'], [/xylo|xil/i, 'Xilófono'], [/marimba/i, 'Marimba'], [/vibr[aá]f?/i, 'Vibráfono'],
  [/violonc|cello|\bvc\b|\bvlc/i, 'Violonchelo'], [/contrab|double bass|string bass|kontrab/i, 'Contrabajo'], [/viola|bratsche|\bvla/i, 'Viola'], [/viol[ií]n|violon|\bvln/i, 'Violín'], [/bass ?guitar|electric bass|bajo el/i, 'Bajo eléctrico'], [/guitar.*(el|dist)|electric guitar/i, 'Guitarra eléctrica'], [/guitar/i, 'Guitarra'], [/charango|mandol|ukul/i, 'Charango'], [/harp|arpa/i, 'Arpa'], [/string|cuerda/i, 'Cuerdas'],
  [/[oó]rg/i, 'Órgano'], [/acorde|accord/i, 'Acordeón'], [/rhodes|e.?piano|electric piano/i, 'Piano eléctrico'], [/piano|klavier|teclad|keyb|\bpno/i, 'Piano'], [/flaut|flute|fl[oö]te|\bfl\b/i, 'Flauta'],
  [/sopran/i, 'Soprano'], [/contralt|\balto?\b/i, 'Contralto'], [/tenor/i, 'Tenor'], [/^(bass|bajo|baj[oa] ?\d?)$/i, 'Bajo (voz)'], [/voz|voice|vocal|canto|choir|coro|gesang|sing/i, 'Voz'], [/bass|bajo/i, 'Bajo eléctrico'],
];
export function guessInstrument(name) { for (const [r, n] of RX) if (r.test(name || '')) return INSTR.find(x => x.name === n); return null; }
