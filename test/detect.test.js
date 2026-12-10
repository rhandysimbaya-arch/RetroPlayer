const assert = require('assert');
const { detectCore, prettyName, sniffCore } = require('../app/src/main/assets/app/detect.js');

const cases = [
  ['Pokemon Red.gb', 'gambatte'],
  ['Pokemon Gold.GBC', 'gambatte'],
  ['Pokemon Emerald.gba', 'mgba'],
  ['mslug.zip', 'fbneo'],
  ['MSLUG3.ZIP', 'fbneo'],
  ['archive.tar.gz', null],
  ['readme.txt', null],
  ['noextension', null],
  ['', null],
];

for (const [name, expected] of cases) {
  assert.strictEqual(detectCore(name), expected, `detectCore(${JSON.stringify(name)})`);
}
console.log(`detect: ${cases.length} cases passed`);

// Tile titles: no extension, region/version tags moved out of the title.
assert.deepStrictEqual(prettyName('Super Mario Advance 2 - Super Mario World (USA, Australia).gba'),
  { title: 'Super Mario Advance 2 - Super Mario World', tags: 'USA, Australia' });
assert.deepStrictEqual(prettyName('Pokemon Red.gb'), { title: 'Pokemon Red', tags: '' });
assert.deepStrictEqual(prettyName('Game (Rev 1) (Europe).GBC'), { title: 'Game', tags: 'Rev 1, Europe' });
assert.deepStrictEqual(prettyName('mslug.zip'), { title: 'mslug', tags: '' });
assert.deepStrictEqual(prettyName('(USA).gba'), { title: '(USA)', tags: '' }); // never an empty title
console.log('prettyName: 5 cases passed');

// More systems.
const more = { 'Super Mario World.sfc': 'snes9x', 'x.SMC': 'snes9x', 'Mario.nes': 'fceumm', 'Sonic.md': 'genesis_plus_gx',
  'a.gen': 'genesis_plus_gx', 'a.smd': 'genesis_plus_gx', 'a.sms': 'genesis_plus_gx', 'a.gg': 'genesis_plus_gx',
  'Tekken 3.chd': 'pcsx_rearmed', 'Tekken 3.pbp': 'pcsx_rearmed', 'Tekken 3.iso': 'pcsx_rearmed' };
for (const [name, core] of Object.entries(more)) assert.strictEqual(detectCore(name), core, name);
// Every core a file can map to ships in the app, for both the normal and the legacy build.
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '../app/src/main/assets/emu/cores');
for (const core of new Set(Object.values(more).concat(['gambatte', 'mgba', 'fbneo']))) {
  for (const suffix of ['-wasm.data', '-legacy-wasm.data']) assert.ok(fs.existsSync(path.join(dir, core + suffix)), core + suffix + ' missing');
}
for (const f of ['ppsspp-thread-wasm.data', 'ppsspp-assets.zip']) assert.ok(fs.existsSync(path.join(dir, f)), f + ' missing'); // PSP runs threaded
console.log('more systems: passed');

// PlayStation and PSP discs share .iso and .pbp, so the file is looked at.
const iso = (rootNames) => { // minimal ISO9660: volume descriptor at sector 16, root directory at sector 20
  const b = Buffer.alloc(24 * 2048);
  b[16 * 2048] = 1; b.write('CD001', 16 * 2048 + 1, 'latin1');
  b.writeUInt32LE(20, 16 * 2048 + 156 + 2); b.writeUInt32LE(2048, 16 * 2048 + 156 + 10);
  b.write(rootNames, 20 * 2048, 'latin1');
  return new Blob([b]);
};
const pbp = (marker) => { // header with the data-section offset at 0x24
  const b = Buffer.alloc(0x200);
  b.write('\0PBP', 0, 'latin1'); b.writeUInt32LE(0x100, 0x24); b.write(marker, 0x100, 'latin1');
  return new Blob([b]);
};
(async () => {
  assert.strictEqual(await sniffCore(iso('SYSTEM.CNF;1 TEKKEN3.EXE'), 'a.iso'), 'pcsx_rearmed');
  assert.strictEqual(await sniffCore(iso('PSP_GAME'), 'a.iso'), 'ppsspp');
  assert.strictEqual(await sniffCore(new Blob([Buffer.alloc(5000)]), 'junk.iso'), 'pcsx_rearmed'); // not an ISO: default
  assert.strictEqual(await sniffCore(pbp('PSISOIMG0000'), 'a.pbp'), 'pcsx_rearmed');
  assert.strictEqual(await sniffCore(pbp('NPUMDIMG'), 'a.pbp'), 'ppsspp');
  assert.strictEqual(await sniffCore(new Blob([Buffer.alloc(10)]), 'a.chd'), 'pcsx_rearmed'); // other types pass through detectCore
  assert.strictEqual(await sniffCore(new Blob([Buffer.alloc(10)]), 'a.cso'), 'ppsspp');
  console.log('sniffCore: passed');
})();
