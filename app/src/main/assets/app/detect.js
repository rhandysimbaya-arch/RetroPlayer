// Maps a ROM file name to the EmulatorJS core that plays it, or null if unsupported.
// shortcut: any .zip is treated as Neo Geo (FBNeo), upgrade when other arcade sets are supported.
const CORES = {
  gb: 'gambatte', gbc: 'gambatte', gba: 'mgba', zip: 'fbneo',
  sfc: 'snes9x', smc: 'snes9x', nes: 'fceumm',
  md: 'genesis_plus_gx', gen: 'genesis_plus_gx', smd: 'genesis_plus_gx', sms: 'genesis_plus_gx', gg: 'genesis_plus_gx',
  // shortcut: PlayStation needs one self-contained disc file; .bin/.cue pairs are not supported, convert to .chd.
  chd: 'pcsx_rearmed', pbp: 'pcsx_rearmed', iso: 'pcsx_rearmed',
  cso: 'ppsspp', // PSP; .iso and .pbp are PlayStation by default and checked by sniffCore
};

function detectCore(fileName) {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  return CORES[fileName.slice(dot + 1).toLowerCase()] || null;
}

// Like detectCore, but looks inside .iso and .pbp files, which both PlayStation and PSP games use.
async function sniffCore(blob, fileName) {
  const core = detectCore(fileName);
  const ext = fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase();
  const read = async (start, len) => new Uint8Array(await blob.slice(start, start + len).arrayBuffer());
  const text = (bytes) => new TextDecoder('latin1').decode(bytes);
  try {
    if (ext === 'iso') { // PSP discs have a PSP_GAME folder in the root directory
      const pvd = await read(0x8000, 2048);
      if (text(pvd.slice(1, 6)) !== 'CD001') return core;
      const v = new DataView(pvd.buffer);
      const root = await read(v.getUint32(158, true) * 2048, Math.min(v.getUint32(166, true), 65536));
      return text(root).includes('PSP_GAME') ? 'ppsspp' : core;
    }
    if (ext === 'pbp') { // PlayStation 1 eboots hold a PSISOIMG/PSTITLEIMG image; PSP ones do not
      const head = await read(0, 0x28);
      if (text(head.slice(0, 4)) !== '\0PBP') return core;
      const data = text(await read(new DataView(head.buffer).getUint32(0x24, true), 16));
      return /^PS(ISOIMG|TITLEIMG)/.test(data) ? core : 'ppsspp';
    }
  } catch (e) { /* unreadable: keep the default */ }
  return core;
}

// Splits a ROM file name into a tile title and its "(USA)"-style tags.
function prettyName(fileName) {
  const base = fileName.replace(/\.[^.]+$/, '');
  const tags = [...base.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim()).filter(Boolean).join(', ');
  const title = base.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  return { title: title || base, tags: title ? tags : '' };
}

if (typeof module !== 'undefined') module.exports = { detectCore, prettyName, sniffCore };
