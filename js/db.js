// Lokale Speicherung in IndexedDB. Videos werden nie gespeichert.
const NAME = 'race-analyzer', VER = 1;
let dbp = null, mem = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      const r = indexedDB.open(NAME, VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('analyses')) d.createObjectStore('analyses', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('goals')) d.createObjectStore('goals', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'k' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch (e) { res(null); }
  });
  return dbp;
}
const memStore = () => (mem ||= { analyses: new Map(), goals: new Map(), kv: new Map() });

async function tx(store, mode, fn) {
  const d = await open();
  if (!d) return fn(null, memStore()[store]);
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s, null)).then((v) => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const persistent = async () => !!(await open());
export async function all(store) {
  return tx(store, 'readonly', (s, m) => (m ? [...m.values()] : req(s.getAll())));
}
export async function put(store, val) {
  return tx(store, 'readwrite', (s, m) => (m ? m.set(val[store === 'kv' ? 'k' : 'id'], val) : req(s.put(val))));
}
export async function putMany(store, vals) {
  return tx(store, 'readwrite', (s, m) => { for (const v of vals) m ? m.set(v.id, v) : s.put(v); });
}
export async function del(store, key) {
  return tx(store, 'readwrite', (s, m) => (m ? m.delete(key) : req(s.delete(key))));
}
export async function getKV(k) {
  const r = await tx('kv', 'readonly', (s, m) => (m ? m.get(k) : req(s.get(k))));
  return r ? r.v : null;
}
export const setKV = (k, v) => put('kv', { k, v });
/** Bittet den Browser, die Daten nicht automatisch zu löschen. */
export async function askPersist() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch (e) { /* egal */ }
}
