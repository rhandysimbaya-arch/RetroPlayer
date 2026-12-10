// On-screen controls: what each system has, the default layout, and the user's saved layout.
// Positions are fractions of the screen (0..1, centre of the control), sizes are css pixels.
// shortcut: one layout for all orientations, tuned for landscape, upgrade if portrait play matters.

const MIN_SIZE = 40;
const MAX_SIZE = 240;

const SYSTEM_OF_CORE = { gambatte: 'gb', mgba: 'gba', fbneo: 'neogeo', snes9x: 'snes', fceumm: 'nes', genesis_plus_gx: 'genesis', pcsx_rearmed: 'psx', ppsspp: 'psp' };

// value = RetroPad input id: B=0, Y=1, select=2, start=3, A=8, X=9, L=10, R=11, fast=27, slow=29.
const face = (id, label, value) => ({ id, label, value, shape: 'round' });
const pill = (id, label, value) => ({ id, label, value, shape: 'pill' });
const menu = [pill('select', 'Select', 2), pill('start', 'Start', 3), pill('fast', 'Fast', 27), pill('slow', 'Slow', 29)];

const DEFS = {
  gb: [face('a', 'A', 8), face('b', 'B', 0), ...menu],
  gba: [face('a', 'A', 8), face('b', 'B', 0), pill('l', 'L', 10), pill('r', 'R', 11), ...menu],
  // Neo Geo A, B, C, D are RetroPad B, A, Y, X.
  neogeo: [face('a', 'A', 0), face('b', 'B', 8), face('c', 'C', 1), face('d', 'D', 9), ...menu],
  nes: [face('a', 'A', 8), face('b', 'B', 0), ...menu],
  snes: [face('a', 'A', 8), face('b', 'B', 0), face('x', 'X', 9), face('y', 'Y', 1), pill('l', 'L', 10), pill('r', 'R', 11), ...menu],
  // Genesis A, B, C are RetroPad Y, B, A.
  genesis: [face('a', 'A', 1), face('b', 'B', 0), face('c', 'C', 8), ...menu],
  psx: [face('cross', '✕', 0), face('circle', '○', 8), face('square', '□', 1), face('triangle', '△', 9),
        pill('l1', 'L1', 10), pill('r1', 'R1', 11), pill('l2', 'L2', 12), pill('r2', 'R2', 13), ...menu],
  psp: [face('cross', '✕', 0), face('circle', '○', 8), face('square', '□', 1), face('triangle', '△', 9),
        pill('l', 'L', 10), pill('r', 'R', 11), ...menu],
};

const at = (x, y, size) => ({ x, y, size });
const MENU_POS = { select: at(0.42, 0.93, 64), start: at(0.58, 0.93, 64), fast: at(0.3, 0.93, 56), slow: at(0.7, 0.93, 56) };

// A sits up and to the right, B down and to the left: the thumb's natural arc.
const GB_POS = { a: at(0.9, 0.62, 68), b: at(0.79, 0.78, 68), ...MENU_POS };
const DEFAULTS = {
  gb: GB_POS,
  gba: { ...GB_POS, l: at(0.07, 0.12, 64), r: at(0.93, 0.12, 64) },
  neogeo: { c: at(0.75, 0.58, 60), d: at(0.88, 0.5, 60), a: at(0.75, 0.8, 60), b: at(0.88, 0.72, 60), ...MENU_POS },
};
// Four face buttons in a diamond: top, left, right, bottom.
const diamond = (top, left, right, bottom) => ({ [top]: at(0.84, 0.5, 56), [left]: at(0.76, 0.66, 56), [right]: at(0.92, 0.66, 56), [bottom]: at(0.84, 0.82, 56) });
DEFAULTS.nes = { ...GB_POS };
DEFAULTS.genesis = { a: at(0.72, 0.74, 62), b: at(0.82, 0.62, 62), c: at(0.92, 0.5, 62), ...MENU_POS };
DEFAULTS.snes = { ...diamond('x', 'y', 'a', 'b'), l: at(0.07, 0.12, 64), r: at(0.93, 0.12, 64), ...MENU_POS };
DEFAULTS.psx = { ...diamond('triangle', 'square', 'circle', 'cross'), l1: at(0.07, 0.12, 64), r1: at(0.93, 0.12, 64), l2: at(0.07, 0.27, 64), r2: at(0.93, 0.27, 64), ...MENU_POS };
DEFAULTS.psp = { ...diamond('triangle', 'square', 'circle', 'cross'), l: at(0.07, 0.12, 64), r: at(0.93, 0.12, 64), ...MENU_POS };
const STICK = at(0.13, 0.7, 150);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const control = (c, base) => ({
  x: clamp(num(c && c.x, base.x), 0, 1),
  y: clamp(num(c && c.y, base.y), 0, 1),
  size: clamp(num(c && c.size, base.size), MIN_SIZE, MAX_SIZE),
});

const systemOf = (core) => SYSTEM_OF_CORE[core] || null;
const controlDefs = (system) => DEFS[system];
const storageKey = (system) => 'rp.controls.v1.' + system;

function defaultLayout(system) {
  return { stickKind: 'joystick', stick: { ...STICK }, controls: JSON.parse(JSON.stringify(DEFAULTS[system])) };
}

// Fills gaps from the defaults and clamps anything out of range, so a bad save can never break the player.
function sanitize(system, saved) {
  const base = defaultLayout(system);
  const s = saved && typeof saved === 'object' ? saved : {};
  const controls = {};
  for (const id of Object.keys(base.controls)) controls[id] = control(s.controls && s.controls[id], base.controls[id]);
  return { stickKind: s.stickKind === 'cross' ? 'cross' : 'joystick', stick: control(s.stick, base.stick), controls };
}

function loadLayout(system, storage = localStorage) {
  try {
    return sanitize(system, JSON.parse(storage.getItem(storageKey(system))));
  } catch (e) {
    return defaultLayout(system);
  }
}

const saveLayout = (system, layout, storage = localStorage) => storage.setItem(storageKey(system), JSON.stringify(sanitize(system, layout)));
const resetLayout = (system, storage = localStorage) => storage.removeItem(storageKey(system));

const API = { MIN_SIZE, MAX_SIZE, systemOf, controlDefs, defaultLayout, loadLayout, saveLayout, resetLayout, storageKey };
if (typeof module !== 'undefined') module.exports = API;
else window.Layouts = API;
