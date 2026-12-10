// Library storage: ROM files and the Neo Geo BIOS live in IndexedDB on the device.
// shortcut: listRoms loads every ROM record (blobs stay lazy in Chromium), upgrade if libraries grow past a few hundred games.
const DB = (() => {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open('retroplayer', 2);
    r.onupgradeneeded = () => {
      const names = r.result.objectStoreNames;
      if (!names.contains('roms')) r.result.createObjectStore('roms', { keyPath: 'id', autoIncrement: true });
      if (!names.contains('bios')) r.result.createObjectStore('bios');
      if (!names.contains('covers')) r.result.createObjectStore('covers'); // screenshot per game id, taken while playing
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
    delRom: async (id) => { await run('roms', 'readwrite', (s) => s.delete(id)); await run('covers', 'readwrite', (s) => s.delete(id)); },
    setCover: (id, blob) => run('covers', 'readwrite', (s) => s.put(blob, id)),
    getCover: (id) => run('covers', 'readonly', (s) => s.get(id)),
    // Games added before PSP support may be filed as PlayStation; look inside .iso/.pbp once and fix them.
    // shortcut: rewrites the whole record (ROM included) once per such game, upgrade if that is too slow for very large discs.
    fixDiscCores: async () => {
      for (const r of await run('roms', 'readonly', (s) => s.getAll())) {
        if (r.core !== 'pcsx_rearmed' || r.sniffed || !/\.(iso|pbp)$/i.test(r.name)) continue;
        const core = await sniffCore(r.blob, r.name);
        await run('roms', 'readwrite', (s) => s.put({ ...r, core, sniffed: true }));
      }
    },
    setBios: (blob) => run('bios', 'readwrite', (s) => s.put(blob, 'neogeo')),
    getBios: () => run('bios', 'readonly', (s) => s.get('neogeo')),
  };
})();
