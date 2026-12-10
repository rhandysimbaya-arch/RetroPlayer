// The systems the app can play, in display order. Add a system here when a new core is supported.
// tab = short label in the controls editor.
const SYSTEMS = [
  { core: 'mgba', name: 'Game Boy Advance', mark: 'GBA', tab: 'GBA', a: '#5b4ee0', b: '#1b1850' },
  { core: 'gambatte', name: 'Game Boy / Color', mark: 'GB', tab: 'Game Boy', a: '#6aa84f', b: '#17331a' },
  { core: 'snes9x', name: 'Super Nintendo', mark: 'SNES', tab: 'SNES', a: '#8e6bd1', b: '#2b1d4a' },
  { core: 'fceumm', name: 'Nintendo (NES)', mark: 'NES', tab: 'NES', a: '#c0392b', b: '#3b1410' },
  { core: 'genesis_plus_gx', name: 'Sega Genesis / Master System', mark: 'SEGA', tab: 'Genesis', a: '#2d7dd2', b: '#0d2748' },
  { core: 'pcsx_rearmed', name: 'PlayStation', mark: 'PS1', tab: 'PS1', a: '#4a5568', b: '#14171d' },
  { core: 'ppsspp', name: 'PSP (experimental)', mark: 'PSP', tab: 'PSP', a: '#1f9d8b', b: '#0a2f2a' },
  { core: 'fbneo', name: 'Neo Geo', mark: 'NEO GEO', tab: 'Neo Geo', a: '#d9473d', b: '#3a1212' },
];
