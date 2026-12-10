// Maps a ROM file name to the EmulatorJS core that plays it, or null if unsupported.
// shortcut: any .zip is treated as Neo Geo (FBNeo), upgrade when other arcade sets are supported.
const CORES = {
  gb: 'gambatte', gbc: 'gambatte', gba: 'mgba', zip: 'fbneo',
  sfc: 'snes9x', smc: 'snes9x', nes: 'fceumm',
  md: 'genesis_plus_gx', gen: 'genesis_plus_gx', smd: 'genesis_plus_gx', sms: 'genesis_plus_gx', gg: 'genesis_plus_gx',
  // shortcut: PlayStation needs one self-contained disc file; .bin/.cue pairs are not supported, convert to .chd.
  chd: 'pcsx_rearmed', pbp: 'pcsx_rearmed', iso: 'pcsx_rearmed',
};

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
