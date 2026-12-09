// Maps a ROM file name to the EmulatorJS core that plays it, or null if unsupported.
// shortcut: any .zip is treated as Neo Geo (FBNeo), upgrade when other arcade sets are supported.
const CORES = { gb: 'gambatte', gbc: 'gambatte', gba: 'mgba', zip: 'fbneo' };

function detectCore(fileName) {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  return CORES[fileName.slice(dot + 1).toLowerCase()] || null;
}

if (typeof module !== 'undefined') module.exports = { detectCore };
