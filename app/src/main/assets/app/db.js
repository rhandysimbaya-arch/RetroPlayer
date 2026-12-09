// Library storage: ROM files and the Neo Geo BIOS live in IndexedDB on the device.
// shortcut: listRoms loads every ROM record (blobs stay lazy in Chromium), upgrade if libraries grow past a few hundred games.
const DB = (() => {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open('retroplayer', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('roms', { keyPath: 'id', autoIncrement: true });
      r.result.createObjectStore('bios');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

  const run = async (store, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => { db.close(); res(req.result); };
      t.onerror = t.onabort = () => { db.close(); rej(t.error); };
    });
  };

  return {
    addRom: (rom) => run('roms', 'readwrite', (s) => s.add(rom)),
    getRom: (id) => run('roms', 'readonly', (s) => s.get(id)),
    listRoms: () => run('roms', 'readonly', (s) => s.getAll()),
    delRom: (id) => run('roms', 'readwrite', (s) => s.delete(id)),
    setBios: (blob) => run('bios', 'readwrite', (s) => s.put(blob, 'neogeo')),
    getBios: () => run('bios', 'readonly', (s) => s.get('neogeo')),
  };
})();
