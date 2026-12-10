// Maps a ROM file name to the EmulatorJS core that plays it, or null if unsupported.
// shortcut: any .zip is treated as Neo Geo (FBNeo), upgrade when other arcade sets are supported.
const CORES = { gb: 'gambatte', gbc: 'gambatte', gba: 'mgba', zip: 'fbneo' };

function detectCore(fileName) {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  return CORES[fileName.slice(dot + 1).toLowerCase()] || null;
}

// Splits a ROM file name into a tile title and its "(USA)"-style tags.
function prettyName(fileName) {
  const base = fileName.replace(/\.[^.]+$/, '');
  const tags = [...base.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim()).filter(Boolean).join(', ');
  const title = base.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  return { title: title || base, tags: title ? tags : '' };
}

if (typeof module !== 'undefined') module.exports = { detectCore, prettyName };
