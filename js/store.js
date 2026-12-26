import { useCap } from './ui.js';
// Obras guardadas: siempre en este navegador; además en la cuenta del lector cuando la página lo permite.
const CH = 600000; let dbp; const mem = { works: new Map(), pages: new Map() };
const idb = () => dbp ||= new Promise((r) => { try { const q = indexedDB.open('atril', 1); q.onupgradeneeded = () => { q.result.createObjectStore('works', { keyPath: 'id' }); q.result.createObjectStore('pages', { keyPath: 'id' }); }; q.onsuccess = () => r(q.result); q.onerror = q.onblocked = () => r(null); } catch { r(null); } });
const tx = async (s, m, f) => { const d = await idb(); if (!d) { const o = mem[s]; return f({ get: k => o.get(k), put: v => o.set(v.id, v), delete: k => o.delete(k), getAll: () => [...o.values()] }); } return new Promise((r, x) => { const t = d.transaction(s, m), q = f(t.objectStore(s)); t.oncomplete = () => r(q?.result); t.onerror = t.onabort = () => x(t.error); }); };
const pack = async o => { const s = new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('gzip')); return new Uint8Array(await new Response(s).arrayBuffer()); };
const unpack = async u => JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

let cloud = null; export const cloudReady = (async () => { const [db, user] = await Promise.all([useCap('db', 60000), useCap('user', 60000)]); if (!db || !user) return null; try { const id = await user.id(); if (!id) return null; const root = 'data/users/' + id + '/lists/'; cloud = { db, w: root + 'works', b: root + 'blobs', v: root + 'versions' }; return cloud; } catch { return null; } })();
const lim = (p, ms = 10000) => Promise.race([p, new Promise((_, x) => setTimeout(() => x(new Error('tiempo agotado')), ms))]);
const meta = w => ({ id: w.id, title: w.title, composer: w.composer, kind: w.kind, parts: w.parts, bars: w.bars, upd: w.upd });

export async function list() {
  const loc = (await tx('works', 'readonly', s => s.getAll()).catch(() => [])) || [], m = new Map(loc.map(w => [w.id, { ...meta(w), local: true }]));
  if (cloud) try { const s = await lim(cloud.db.collection(cloud.w).get()); for (const d of s.docs) { const w = d.data(), o = m.get(d.id); if (!o || o.upd < w.upd) m.set(d.id, { ...w, id: d.id, cloud: true }); else o.cloud = o.upd === w.upd; } } catch { }
  return [...m.values()].sort((a, b) => b.upd - a.upd);
}
export async function save(id, sc, kind) { const w = { id, title: sc.title || 'Sin título', composer: sc.composer || '', kind, parts: sc.parts.length, bars: sc.meas.length, upd: Date.now(), z: await pack(sc) }; await tx('works', 'readwrite', s => s.put(w)); return w; }
let chain = Promise.resolve();
export const push = id => cloud ? (chain = chain.catch(() => { }).then(async () => {
  const w = await tx('works', 'readonly', s => s.get(id)); if (!w) return false; const { db } = cloud, ref = db.doc(cloud.w + '/' + id), old = await lim(ref.get()).then(s => s.exists ? s.data() : null); if (old && old.upd >= w.upd) return true;
  const s = b64(w.z), n = Math.ceil(s.length / CH); for (let i = 0; i < n; i++) await lim(db.doc(`${cloud.b}/${id}-${w.upd}-${i}`).set({ s: s.slice(i * CH, (i + 1) * CH) }), 30000);
  await lim(ref.set({ ...meta(w), n })); if (old) for (let i = 0; i < old.n; i++) await db.doc(`${cloud.b}/${id}-${old.upd}-${i}`).delete().catch(() => { }); return true;
})) : Promise.resolve(false);
export async function open(id) {
  const w = await tx('works', 'readonly', s => s.get(id)).catch(() => null);
  if (cloud) try { const c = await lim(cloud.db.doc(cloud.w + '/' + id).get()); if (c.exists && (!w || c.data().upd > w.upd)) { const d = c.data(); let s = ''; for (let i = 0; i < d.n; i++) s += (await lim(cloud.db.doc(`${cloud.b}/${id}-${d.upd}-${i}`).get(), 20000)).data().s; const z = unb(s), sc = await unpack(z); await tx('works', 'readwrite', q => q.put({ ...meta({ ...d, id }), z })).catch(() => { }); return { sc, kind: d.kind }; } } catch (e) { if (!w) throw new Error('No se pudo traer la obra de tu cuenta: ' + e.message); }
  if (!w) throw new Error('Esta obra ya no está guardada.'); return { sc: await unpack(w.z), kind: w.kind };
}
export async function remove(id) { await tx('works', 'readwrite', s => s.delete(id)); await tx('pages', 'readwrite', s => s.delete(id)).catch(() => { }); await clearVersions(id).catch(() => { }); if (cloud) { const r = cloud.db.doc(cloud.w + '/' + id), s = await lim(r.get()); if (s.exists) { const d = s.data(); await r.delete(); for (let i = 0; i < d.n; i++) await cloud.db.doc(`${cloud.b}/${id}-${d.upd}-${i}`).delete().catch(() => { }); } } }
export const savePages = (id, pages) => tx('pages', 'readwrite', s => s.put({ id, pages })).catch(() => { });
export const getPages = id => tx('pages', 'readonly', s => s.get(id)).then(r => r?.pages || null).catch(() => null);

/* Versiones. En este navegador se guardan todas las que caben en el plan; en la cuenta, las más útiles.
   Van en el almacén 'pages' con claves propias para no cambiar la base que ya tiene abierta otra pestaña. */
const VK = id => 'ver:' + id, VD = (id, t) => 'ver:' + id + ':' + t, getP = k => tx('pages', 'readonly', s => s.get(k)).catch(() => null), putP = o => tx('pages', 'readwrite', s => s.put(o)), delP = k => tx('pages', 'readwrite', s => s.delete(k)).catch(() => { });
const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) + c | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const cloudV = async id => { if (!cloud) return []; try { const s = await lim(cloud.db.doc(cloud.v + '/' + id).get()); return s.exists ? [...s.data().l] : []; } catch { return []; } };
const byT = L => [...new Map(L.map(v => [v.t, v])).values()].sort((a, b) => b.t - a.t);
/** Se queda con todas las que tienen nombre, las 12 últimas y una por día de las demás. */
export function thin(L, max = 40) { const seen = new Set(); let n = 0; const K = byT(L).filter(v => { if (v.keep) return true; if (n++ < 12) return true; const d = new Date(v.t).toDateString(); return seen.has(d) ? false : seen.add(d); }); while (K.length > max) { let i = K.findLastIndex(v => !v.keep); if (i < 0) i = K.length - 2; K.splice(i, 1); } return K; }
export async function versions(id) { const [a, b] = await Promise.all([getP(VK(id)), cloudV(id)]), gone = new Set(a?.gone || []); return byT([...b.map(v => ({ ...v, cloud: true })), ...(a?.l || [])]).filter(v => !gone.has(v.t)); }
let vch = Promise.resolve(); const inV = f => (vch = vch.catch(() => { }).then(f));
/** Guarda una copia si algo cambió desde la última. Devuelve false si no hacía falta. */
export function addVersion(id, sc, kind, name = '', keep = false) {
  const { audio, guide, ...rest } = sc, h = hash(JSON.stringify(rest)), z = pack(sc), m = { t: Date.now(), name, kind, parts: sc.parts.length, bars: sc.meas.length, h, ...(keep ? { keep: 1 } : {}) };
  return inV(async () => {
    const o = await getP(VK(id)) || { id: VK(id), l: [] }, last = o.l[0]; if (last && last.h === h) { if (!keep) return false; if (!last.keep) { last.name = name; last.keep = 1; await putP(o); push2(id); return true; } }
    while (o.l.some(v => v.t === m.t)) m.t++; await putP({ id: VD(id, m.t), z: await z }); const all = [m, ...o.l], K = thin(all); o.l = K; await putP(o); for (const v of all) if (!K.includes(v)) await delP(VD(id, v.t)); push2(id); return true;
  });
}
export async function openVersion(id, t) { const a = await getP(VD(id, t)), v = (await versions(id)).find(x => x.t === t); if (a) return { sc: await unpack(a.z), kind: v?.kind, t }; if (cloud && v?.n) { let s = ''; for (let i = 0; i < v.n; i++) s += (await lim(cloud.db.doc(`${cloud.b}/v-${id}-${t}-${i}`).get(), 20000)).data().s; return { sc: await unpack(unb(s)), kind: v.kind, t }; } throw new Error('Esa versión ya no está guardada.'); }
export const delVersion = (id, t) => inV(async () => { const o = await getP(VK(id)) || { id: VK(id), l: [] }; o.l = o.l.filter(v => v.t !== t); o.gone = [...(o.gone || []), t].slice(-200); await putP(o); await delP(VD(id, t)); push2(id); });
const clearVersions = id => inV(async () => { const o = await getP(VK(id)); for (const v of o?.l || []) await delP(VD(id, v.t)); await delP(VK(id)); clearTimeout(vt[id]); for (const v of await cloudV(id)) for (let i = 0; i < v.n; i++) await cloud.db.doc(`${cloud.b}/v-${id}-${v.t}-${i}`).delete().catch(() => { }); if (cloud) await cloud.db.doc(cloud.v + '/' + id).delete().catch(() => { }); });
/** Copia a la cuenta hasta 8 versiones por obra (primero las que tienen nombre), con calma. */
const vt = {}, push2 = id => { if (!cloud) return; clearTimeout(vt[id]); vt[id] = setTimeout(() => pushVersions(id).catch(() => { }), 8000); };
export const pushVersions = id => cloud ? inV(async () => {
  const o = await getP(VK(id)); if (!o) return; const old = await lim(cloud.db.doc(cloud.v + '/' + id).get()).then(s => s.exists ? [...s.data().l] : []), gone = new Set(o.gone || []), all = byT([...o.l, ...old]).filter(v => !gone.has(v.t)), K = [...all.filter(v => v.keep), ...all.filter(v => !v.keep)].slice(0, 8), out = [];
  for (const v of K) { const c = old.find(x => x.t === v.t); if (c) { out.push({ ...c, name: v.name, ...(v.keep ? { keep: 1 } : {}) }); continue; } const a = await getP(VD(id, v.t)); if (!a) continue; const s = b64(a.z); if (s.length > 2e6) continue; const n = Math.ceil(s.length / CH); for (let i = 0; i < n; i++) await lim(cloud.db.doc(`${cloud.b}/v-${id}-${v.t}-${i}`).set({ s: s.slice(i * CH, (i + 1) * CH) }), 30000); out.push({ ...v, n }); }
  if (JSON.stringify(out) !== JSON.stringify(old)) await lim(cloud.db.doc(cloud.v + '/' + id).set({ l: out })); for (const v of old) if (!out.some(x => x.t === v.t)) for (let i = 0; i < v.n; i++) await cloud.db.doc(`${cloud.b}/v-${id}-${v.t}-${i}`).delete().catch(() => { });
}) : Promise.resolve();
