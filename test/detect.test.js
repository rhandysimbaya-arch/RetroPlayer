const assert = require('assert');
const { detectCore, prettyName } = require('../app/src/main/assets/app/detect.js');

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
console.log('more systems: passed');
