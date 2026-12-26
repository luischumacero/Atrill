// Grabado musical con Verovio, fuera del hilo principal.
importScripts('../lib/verovio-toolkit-wasm.js');
let tk; const ready = new Promise(r => { verovio.module.onRuntimeInitialized = () => { verovio.enableLog(verovio.LOG_OFF); tk = new verovio.toolkit(); r(); }; });
onmessage = async ({ data: m }) => {
  await ready;
  try {
    if (m.t === 'load') { tk.resetOptions(); tk.setOptions(m.o); if (!tk.loadData(m.xml)) throw new Error('El grabador no pudo leer la partitura.'); postMessage({ id: m.id, r: { pages: tk.getPageCount(), map: (m.ids || []).map(i => tk.getPageWithElement(i)), first: tk.renderToSVG(1) } }); }
    else if (m.t === 'page') postMessage({ id: m.id, r: tk.renderToSVG(m.n) });
    else if (m.t === 'find') postMessage({ id: m.id, r: tk.getPageWithElement(m.el) });
  } catch (e) { postMessage({ id: m.id, e: String(e?.message || e) }); }
};
