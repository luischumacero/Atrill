// Tablas de salida del modelo de lectura (pesos de homr, CC BY-SA 4.0).
// El orden de cada lista es el índice que devuelve la red.
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const kern = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 32, 64, 128].flatMap(d => ['', 'G'].flatMap(g => ['', '.', '..'].map(p => `${d}${g}${p}`)));
const odd = [7, 11, 13, 18, 20, 21, 22, 24, 26, 28, 30, 34, 36, 40, 48, 56, 96];

const rhythm = [
  'PAD', 'BOS', 'EOS', 'chord', 'barline', 'doublebarline', 'bolddoublebarline', 'repeatStart', 'repeatEnd', 'repeatEndStart', 'voltaStart', 'voltaStop', 'voltaDiscontinue',
  ...range(3, 6).map(c => 'clef_F' + c), ...range(1, 6).map(c => 'clef_C' + c), ...range(1, 3).map(c => 'clef_G' + c), 'clef_TAB5',
  ...range(-7, 8).map(c => 'keySignature_' + c), ...[1, 2, 3, 4, 6, 8, 12, 16, 32, 48].map(c => 'timeSignature/' + c), ...range(2, 11).map(c => `rest_${c}m`),
  ...kern.map(d => 'note_' + d), ...odd.map(d => 'note_' + d), ...kern.map(d => 'rest_' + d), ...odd.map(d => 'rest_' + d),
  ...['pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz', 'sffz', 'fp', 'sf', 'fz', 'rf', 'rfz', 'sfp', 'empty'].map(d => 'dynamic_' + d),
  'clef_G2_8vb', 'clef_G2_8va', 'clef_F4_8vb', 'clef_F4_8va', 'octaveShift_8va', 'octaveShift_8vb', 'octaveShiftStop',
];
const pitch = ['.', '_', ...range(0, 10).flatMap(o => [...'CDEFGAB'].map(n => n + o)).reverse()];
const lift = ['.', '_', '#', '##', 'N', 'b', 'bb'];
const position = ['.', 'upper', 'upper2', 'lower', 'lower2'];
const S = ['slurStart_slurStop', 'slurStart', 'slurStop'];
const slur = ['.', '_', ...S, ...['beamStart', 'beamContinue', 'beamStop'].flatMap(b => [b, ...S.map(s => `${b}_${s}`)])];
const articulation = ['.', '_', ...`accent accent_accentStrong accent_arpeggiate accent_arpeggiate_fermata accent_arpeggiate_staccato accent_arpeggiate_tenuto accent_breathMark accent_breathMark_fermata accent_fermata accent_fermata_tremolo accent_staccatissimo accent_staccato accent_staccato_tenuto accent_staccato_tremolo accent_staccato_trill accent_tenuto accent_tremolo accent_trill accentStrong accentStrong_arpeggiate accentStrong_arpeggiate_fermata accentStrong_arpeggiate_staccato accentStrong_arpeggiate_tenuto accentStrong_breathMark accentStrong_breathMark_fermata accentStrong_fermata accentStrong_fermata_tremolo accentStrong_staccatissimo accentStrong_staccato accentStrong_staccato_tenuto accentStrong_staccato_tremolo accentStrong_staccato_trill accentStrong_tenuto accentStrong_tremolo accentStrong_trill arpeggiate arpeggiate_breathMark arpeggiate_fermata arpeggiate_fermata_staccato arpeggiate_fermata_tenuto arpeggiate_staccatissimo arpeggiate_staccatissimo_staccato arpeggiate_staccato arpeggiate_staccato_tenuto arpeggiate_tenuto arpeggiate_tremolo arpeggiate_trill breathMark breathMark_fermata breathMark_fermata_tenuto breathMark_staccato breathMark_tenuto breathMark_tremolo breathMark_trill fermata fermata_staccato fermata_tenuto fermata_tremolo fermata_trill fermata_turn mordent staccatissimo staccatissimo_staccato staccatissimo_staccato_tenuto staccatissimo_staccato_tenuto_trill staccatissimo_tenuto staccato staccato_tenuto staccato_tremolo staccato_trill staccato_turn tenuto tenuto_tremolo tenuto_trill tremolo trill trill_turn turn`.split(' '),
  ...'piu dolce poco espress subito atempo leggiero pocopiu sempre'.split(' ').map(d => 'dynamic_' + d),
  ...'accent_accentStrong_tremolo accent_arpeggiate_staccatissimo accent_fermata_trill fermata_mordent_staccato_trill fermata_staccatissimo mordent_staccato mordent_trill'.split(' ')];

export const VOCAB = { rhythm, pitch, lift, articulation, slur, position };
